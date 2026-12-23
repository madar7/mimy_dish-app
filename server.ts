import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { Server as SocketIOServer } from 'socket.io';
import { z } from 'zod';
import {
  type AuthenticatedRequest,
  createAuthMiddleware,
  extractBearer,
  hashPassword,
  issueTokenPair,
  sanitizeUser,
  verifyAccessToken,
  verifyPassword,
  verifyRefreshToken,
  verifyWebhookSignature,
} from './server/auth';
import { store } from './server/store';
import {
  UPLOADS_DIR,
  initiateSomaliaPayment,
  normalizeSomaliaPhone,
  sendSmsOtp,
  uploadImageAsset,
} from './server/payments';
import type { Order, OrderStatus, Restaurant, UserRole } from './server/types';

const app = express();
app.set('trust proxy', 1);

const server = http.createServer(app);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Security headers (allow iframe embedding in AI Studio preview and Google Fonts)
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    frameguard: false,
  })
);

// Origin-aware CORS (never wildcard * with authenticated requests)
app.use((req: Request, res: Response, next: NextFunction) => {
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (origin) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host || originHost.startsWith('localhost:') || originHost.endsWith('.run.app')) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      }
    } catch {
      // Ignore malformed origin header
    }
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

// Serve uploaded local images safely (fallback when Cloudinary env vars are unset)
app.use('/uploads', express.static(UPLOADS_DIR, { dotfiles: 'ignore', fallthrough: true }));

// Route-scoped higher limit for base64 image uploads
app.use('/api/uploads/image', express.json({ limit: '6mb' }));

// Capture raw body for payment webhook HMAC verification
app.use(
  express.json({
    limit: '1mb',
    verify: (req: Request & { rawBody?: string }, _res, buf) => {
      req.rawBody = buf.toString('utf8');
    },
  })
);

// Simple sliding-window rate limiter per IP
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${req.ip || 'unknown'}:${req.baseUrl}${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    bucket.count += 1;
    next();
  };
}

// Socket.IO real-time synchronization
const io = new SocketIOServer(server, {
  cors: {
    origin: true,
    credentials: false,
  },
  path: '/socket.io',
});

io.use((socket, next) => {
  const token = typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : '';
  if (token) {
    const payload = verifyAccessToken(token);
    if (payload && !store.data.meta.revokedTokens.includes(payload.jti)) {
      socket.data.userId = payload.sub;
      socket.data.role = payload.role;
      socket.join(`user:${payload.sub}`);
      socket.join(`role:${payload.role}`);
      const user = store.data.users.find((u) => u.id === payload.sub);
      if (user?.restaurantId) socket.join(`restaurant:${user.restaurantId}`);
      if (user?.driverId) socket.join(`driver:${user.driverId}`);
    }
  }
  next();
});

io.on('connection', (socket) => {
  socket.on('order:subscribe', (orderId: unknown) => {
    if (typeof orderId === 'string' && /^ord_[a-zA-Z0-9_]+$/.test(orderId)) {
      socket.join(`order:${orderId}`);
    }
  });
});

function broadcastOrderEvent(event: 'order:created' | 'order:updated', order: Order) {
  io.to(`order:${order.id}`).emit(event, order);
  io.to(`user:${order.customerId}`).emit(event, order);
  io.to(`restaurant:${order.restaurantId}`).emit(event, order);
  io.to('role:admin').emit(event, order);
  io.to('role:driver').emit(event, order);
}

function broadcastCatalogEvent(event: 'catalog:updated' | 'restaurant:updated', payload: unknown) {
  io.emit(event, payload);
}

const { requireAuth, requireRole } = createAuthMiddleware(
  (id) => store.data.users.find((u) => u.id === id),
  (jti) => store.data.meta.revokedTokens.includes(jti)
);

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function safeImageUrl(url: string | undefined): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/uploads/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
    return '';
  } catch {
    return '';
  }
}

function csvSafeCell(val: unknown): string {
  const str = String(val ?? '');
  const guarded = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${guarded.replace(/"/g, '""')}"`;
}

function statusLabel(status: OrderStatus): string {
  const map: Record<OrderStatus, string> = {
    pending: 'Order placed',
    confirmed: 'Confirmed by restaurant',
    preparing: 'Preparing in kitchen',
    ready: 'Ready for pickup',
    picked_up: 'Picked up by driver',
    out_for_delivery: 'Out for delivery',
    delivered: 'Delivered',
    cancelled: 'Cancelled',
    rejected: 'Rejected by restaurant',
  };
  return map[status];
}

function isEnvAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_INITIAL_PASSWORD && process.env.ADMIN_INITIAL_PASSWORD.trim().length > 0);
}

function hasClaimedAdmin(): boolean {
  return store.data.meta.adminClaimed || store.data.users.some((u) => u.role === 'admin');
}

function computeOrderTotals(input: {
  items: Array<{ productId: string; quantity: number }>;
  restaurant: Restaurant;
  couponCode?: string | null;
}) {
  let subtotal = 0;
  const resolvedItems = input.items.map((item) => {
    const product = store.data.products.find(
      (p) => p.id === item.productId && p.restaurantId === input.restaurant.id && p.isAvailable
    );
    if (!product) {
      throw new Error('One or more items are unavailable or belong to a different restaurant.');
    }
    const lineTotal = roundMoney(product.price * item.quantity);
    subtotal += lineTotal;
    return {
      productId: product.id,
      name: product.name,
      unitPrice: product.price,
      quantity: item.quantity,
      lineTotal,
    };
  });

  subtotal = roundMoney(subtotal);
  let deliveryFee =
    subtotal >= store.data.app_settings.freeDeliveryThreshold ? 0 : input.restaurant.deliveryFee;
  let discount = 0;
  let appliedCoupon: string | null = null;

  if (input.couponCode && input.couponCode.trim()) {
    const code = input.couponCode.trim().toUpperCase();
    const coupon = store.data.coupons.find((c) => c.code === code && c.active);
    if (!coupon) throw new Error('Coupon code is invalid or inactive.');
    if (new Date(coupon.expiresAt).getTime() < Date.now()) throw new Error('Coupon has expired.');
    if (coupon.usageCount >= coupon.usageLimit) throw new Error('Coupon usage limit reached.');
    if (subtotal < coupon.minOrderAmount) {
      throw new Error(`Minimum order of $${coupon.minOrderAmount.toFixed(2)} required for ${code}.`);
    }
    if (coupon.discountType === 'free_delivery') {
      deliveryFee = 0;
    } else if (coupon.discountType === 'percent') {
      discount = roundMoney((subtotal * coupon.value) / 100);
      if (coupon.maxDiscount) discount = Math.min(discount, coupon.maxDiscount);
    } else {
      discount = roundMoney(Math.min(coupon.value, subtotal));
    }
    appliedCoupon = code;
  }

  const taxableBase = Math.max(0, subtotal - discount);
  const tax = roundMoney(taxableBase * store.data.app_settings.taxRate);
  const total = roundMoney(taxableBase + deliveryFee + tax);
  const commissionAmount = roundMoney(subtotal * input.restaurant.commissionRate);
  const restaurantPayout = roundMoney(Math.max(0, subtotal - commissionAmount));
  const driverPayout = roundMoney(store.data.app_settings.driverBasePayout + (deliveryFee > 0 ? deliveryFee * 0.4 : 0));

  return {
    resolvedItems,
    subtotal,
    discount,
    deliveryFee: roundMoney(deliveryFee),
    tax,
    total,
    commissionAmount,
    restaurantPayout,
    driverPayout,
    appliedCoupon,
  };
}

// ==========================================
// 1. HEALTH & AUTH ROUTES
// ==========================================
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'FoodFuse API', time: new Date().toISOString() });
});

app.get('/api/auth/setup-status', (_req, res) => {
  res.json({
    adminConfigured: isEnvAdminConfigured() || hasClaimedAdmin(),
    envAdminOverride: isEnvAdminConfigured(),
    restaurantCount: store.data.restaurants.length,
  });
});

const claimAdminSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  password: z.string().min(8).max(128),
  phone: z.string().trim().min(5).max(30).optional().default('+1 (555) 000-0100'),
});

app.post('/api/auth/claim-admin', rateLimit(10, 60_000), (req, res) => {
  if (isEnvAdminConfigured() || hasClaimedAdmin()) {
    res.status(409).json({ error: 'Administrator access is already configured.' });
    return;
  }
  const parsed = claimAdminSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid admin details' });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  if (store.data.users.some((u) => u.email === email)) {
    res.status(409).json({ error: 'Email is already registered.' });
    return;
  }
  const now = new Date().toISOString();
  const adminUser = {
    id: store.genId('usr'),
    name: parsed.data.name,
    email,
    phone: parsed.data.phone,
    passwordHash: hashPassword(parsed.data.password),
    role: 'admin' as UserRole,
    favoriteRestaurantIds: [],
    active: true,
    createdAt: now,
    updatedAt: now,
  };
  store.data.users.push(adminUser);
  store.data.meta.adminClaimed = true;
  store.addAudit(adminUser.id, adminUser.email, 'admin.claimed', 'user', adminUser.id, 'First-run administrator claimed');
  store.save();

  const tokens = issueTokenPair(adminUser);
  res.status(201).json({ user: sanitizeUser(adminUser), ...tokens });
});

const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  phone: z.string().trim().min(5).max(30),
  password: z.string().min(6).max(128),
  role: z.enum(['customer', 'restaurant', 'driver']).default('customer'),
  restaurantId: z.string().trim().optional(),
  restaurantName: z.string().trim().min(2).max(80).optional(),
  cuisine: z.string().trim().min(2).max(50).optional(),
  vehicleType: z.enum(['bike', 'scooter', 'car']).optional(),
  plateNumber: z.string().trim().max(24).optional(),
});

app.post('/api/auth/register', rateLimit(20, 60_000), (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  if (store.data.users.some((u) => u.email === email)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const now = new Date().toISOString();
  const userId = store.genId('usr');
  let restaurantId: string | undefined;
  let driverId: string | undefined;

  if (parsed.data.role === 'restaurant') {
    if (parsed.data.restaurantId) {
      const existing = store.data.restaurants.find((r) => r.id === parsed.data.restaurantId);
      if (!existing) {
        res.status(404).json({ error: 'Selected restaurant not found.' });
        return;
      }
      restaurantId = existing.id;
      existing.ownerId = userId;
      existing.updatedAt = now;
    } else {
      const name = parsed.data.restaurantName || `${parsed.data.name}'s Kitchen`;
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || store.genId('slug');
      const newRest: Restaurant = {
        id: store.genId('rest'),
        ownerId: userId,
        name,
        slug,
        description: 'Freshly prepared signature dishes delivered straight from our kitchen.',
        cuisine: parsed.data.cuisine || 'Kitchen & Grill',
        address: 'New Partner Address',
        city: 'City Center',
        phone: parsed.data.phone,
        coverImage: '/src/assets/images/hero_foodfuse_spread_1797967621160.jpg',
        logoText: name
          .split(' ')
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() || '')
          .join(''),
        openingHours: '11:00 AM – 10:00 PM',
        isOpen: true,
        approvalStatus: 'pending',
        rating: 5.0,
        reviewCount: 0,
        deliveryTimeMin: 28,
        deliveryFee: store.data.app_settings.defaultDeliveryFee,
        minOrderAmount: 12,
        commissionRate: store.data.app_settings.defaultCommissionRate,
        lat: 40.728,
        lng: -73.99,
        createdAt: now,
        updatedAt: now,
      };
      store.data.restaurants.push(newRest);
      restaurantId = newRest.id;
    }
  }

  if (parsed.data.role === 'driver') {
    const newDriver = {
      id: store.genId('drv'),
      userId,
      name: parsed.data.name,
      phone: parsed.data.phone,
      vehicleType: parsed.data.vehicleType || 'scooter',
      plateNumber: parsed.data.plateNumber || 'FF-' + Math.floor(1000 + Math.random() * 8999),
      isOnline: true,
      isVerified: true,
      rating: 4.9,
      reviewCount: 0,
      completedDeliveries: 0,
      totalEarnings: 0,
      currentLat: 40.7282,
      currentLng: -73.9942,
      activeOrderId: null,
      createdAt: now,
      updatedAt: now,
    };
    store.data.drivers.push(newDriver);
    driverId = newDriver.id;
  }

  const user = {
    id: userId,
    name: parsed.data.name,
    email,
    phone: parsed.data.phone,
    passwordHash: hashPassword(parsed.data.password),
    role: parsed.data.role,
    restaurantId,
    driverId,
    favoriteRestaurantIds: [],
    active: true,
    createdAt: now,
    updatedAt: now,
  };

  store.data.users.push(user);
  store.addNotification(user.id, 'Welcome to FoodFuse', `Your ${user.role} account is active and ready.`);
  store.save();

  const tokens = issueTokenPair(user);
  res.status(201).json({ user: sanitizeUser(user), ...tokens });
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

app.post('/api/auth/login', rateLimit(30, 60_000), (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password are required.' });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  const envAdminPass = process.env.ADMIN_INITIAL_PASSWORD?.trim();

  // If ADMIN_INITIAL_PASSWORD is set, it overrides fallback admin password checks
  let user = store.data.users.find((u) => u.email === email);
  if (envAdminPass && user?.role === 'admin') {
    const providedBuf = Buffer.from(parsed.data.password);
    const envBuf = Buffer.from(envAdminPass);
    const match = providedBuf.length === envBuf.length && crypto.timingSafeEqual(providedBuf, envBuf);
    if (!match) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
  } else if (envAdminPass && !user && email === 'admin@foodfuse.local') {
    const providedBuf = Buffer.from(parsed.data.password);
    const envBuf = Buffer.from(envAdminPass);
    if (providedBuf.length === envBuf.length && crypto.timingSafeEqual(providedBuf, envBuf)) {
      const now = new Date().toISOString();
      user = {
        id: store.genId('usr'),
        name: 'Platform Administrator',
        email,
        phone: '+1 (555) 000-0100',
        passwordHash: hashPassword(envAdminPass),
        role: 'admin',
        favoriteRestaurantIds: [],
        active: true,
        createdAt: now,
        updatedAt: now,
      };
      store.data.users.push(user);
      store.data.meta.adminClaimed = true;
      store.save();
    } else {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
  } else {
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
  }

  if (!user.active) {
    res.status(403).json({ error: 'This account has been deactivated by an administrator.' });
    return;
  }

  const tokens = issueTokenPair(user);
  res.json({ user: sanitizeUser(user), ...tokens });
});

app.post('/api/auth/logout', (req, res) => {
  const token = extractBearer(req);
  if (token) {
    const payload = verifyAccessToken(token);
    if (payload && !store.data.meta.revokedTokens.includes(payload.jti)) {
      store.data.meta.revokedTokens.push(payload.jti);
      if (store.data.meta.revokedTokens.length > 500) {
        store.data.meta.revokedTokens = store.data.meta.revokedTokens.slice(-500);
      }
      store.save();
    }
  }
  res.json({ success: true });
});

app.post('/api/auth/refresh-token', (req, res) => {
  const token = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : '';
  const payload = verifyRefreshToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid refresh token.' });
    return;
  }
  const user = store.data.users.find((u) => u.id === payload.sub && u.active);
  if (!user) {
    res.status(401).json({ error: 'Account not found.' });
    return;
  }
  const tokens = issueTokenPair(user);
  res.json({ user: sanitizeUser(user), ...tokens });
});

app.post('/api/auth/forgot-password', rateLimit(10, 60_000), (_req, res) => {
  res.json({
    message: 'If an account matches that email, password reset instructions have been queued.',
  });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: sanitizeUser(req.user!) });
});

// Phone OTP (+252) Authentication
const OTP_PEPPER = process.env.JWT_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
function hashOtp(phone: string, code: string): string {
  return crypto.createHmac('sha256', OTP_PEPPER).update(`${phone}:${code}`).digest('hex');
}

const otpRequestSchema = z.object({
  phone: z.string().trim().min(7).max(24),
});

app.post('/api/auth/otp/request', rateLimit(8, 60_000), async (req, res) => {
  const parsed = otpRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid Somalia phone number (+252...).' });
    return;
  }
  const phone = normalizeSomaliaPhone(parsed.data.phone);
  if (!/^\+\d{9,15}$/.test(phone)) {
    res.status(400).json({ error: 'Phone number format is invalid.' });
    return;
  }
  const code = String(crypto.randomInt(100000, 999999));
  const now = Date.now();
  if (!Array.isArray(store.data.otp_codes)) {
    store.data.otp_codes = [];
  }
  // Remove expired or prior OTPs for the same phone
  store.data.otp_codes = store.data.otp_codes.filter(
    (entry) => entry.phone !== phone && new Date(entry.expiresAt).getTime() > now
  );
  store.data.otp_codes.push({
    id: store.genId('otp'),
    phone,
    codeHash: hashOtp(phone, code),
    expiresAt: new Date(now + 5 * 60_000).toISOString(),
    attempts: 0,
    createdAt: new Date(now).toISOString(),
  });
  store.save();

  const sms = await sendSmsOtp(phone, code);
  res.json({
    sent: true,
    phone,
    mode: sms.mode,
    delivered: sms.delivered,
    ...(IS_PROD ? {} : { devPreviewCode: code }),
  });
});

const otpVerifySchema = z.object({
  phone: z.string().trim().min(7).max(24),
  code: z.string().trim().regex(/^\d{6}$/),
  name: z.string().trim().min(2).max(80).optional(),
});

app.post('/api/auth/otp/verify', rateLimit(15, 60_000), (req, res) => {
  const parsed = otpVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Phone number and 6-digit code are required.' });
    return;
  }
  const phone = normalizeSomaliaPhone(parsed.data.phone);
  const list = Array.isArray(store.data.otp_codes) ? store.data.otp_codes : [];
  const record = list.find((entry) => entry.phone === phone);
  if (!record) {
    res.status(400).json({ error: 'No active OTP found for this phone number. Request a new code.' });
    return;
  }
  if (new Date(record.expiresAt).getTime() < Date.now()) {
    store.data.otp_codes = list.filter((e) => e.id !== record.id);
    store.save();
    res.status(400).json({ error: 'OTP code expired. Please request a new one.' });
    return;
  }
  if (record.attempts >= 5) {
    store.data.otp_codes = list.filter((e) => e.id !== record.id);
    store.save();
    res.status(429).json({ error: 'Too many invalid attempts. Request a new OTP code.' });
    return;
  }
  const providedBuf = Buffer.from(hashOtp(phone, parsed.data.code), 'hex');
  const storedBuf = Buffer.from(record.codeHash, 'hex');
  const valid = providedBuf.length === storedBuf.length && crypto.timingSafeEqual(providedBuf, storedBuf);
  if (!valid) {
    record.attempts += 1;
    store.save();
    res.status(401).json({ error: 'Incorrect verification code.' });
    return;
  }

  // Consume OTP once verified
  store.data.otp_codes = list.filter((e) => e.id !== record.id);

  let user = store.data.users.find((u) => normalizeSomaliaPhone(u.phone) === phone);
  if (!user) {
    const now = new Date().toISOString();
    const digitsOnly = phone.replace(/[^\d]/g, '');
    user = {
      id: store.genId('usr'),
      name: parsed.data.name || `Customer ${digitsOnly.slice(-4)}`,
      email: `phone.${digitsOnly}@foodfuse.local`,
      phone,
      passwordHash: hashPassword(crypto.randomBytes(18).toString('hex')),
      role: 'customer',
      favoriteRestaurantIds: [],
      pushTokens: [],
      active: true,
      createdAt: now,
      updatedAt: now,
    };
    store.data.users.push(user);
    store.addNotification(user.id, 'Welcome to FoodFuse', 'Your phone number is verified and ready for fast checkout.');
  }
  if (!user.active) {
    res.status(403).json({ error: 'This account has been deactivated by an administrator.' });
    return;
  }
  store.save();
  const tokens = issueTokenPair(user);
  res.json({ user: sanitizeUser(user), ...tokens });
});

// ==========================================
// 2. USERS, ADDRESSES, FAVORITES, NOTIFICATIONS
// ==========================================
app.get('/api/users/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const addresses = store.data.addresses.filter((a) => a.userId === req.user!.id);
  res.json({ user: sanitizeUser(req.user!), addresses });
});

const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  phone: z.string().trim().min(5).max(30).optional(),
});

app.put('/api/users/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile details' });
    return;
  }
  const user = req.user!;
  if (parsed.data.name) user.name = parsed.data.name;
  if (parsed.data.phone) user.phone = parsed.data.phone;
  user.updatedAt = new Date().toISOString();
  store.save();
  res.json({ user: sanitizeUser(user) });
});

app.get('/api/users/orders', requireAuth, (req: AuthenticatedRequest, res) => {
  const orders = store.data.orders
    .filter((o) => o.customerId === req.user!.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ orders });
});

app.get('/api/users/addresses', requireAuth, (req: AuthenticatedRequest, res) => {
  const addresses = store.data.addresses.filter((a) => a.userId === req.user!.id);
  res.json({ addresses });
});

const addressSchema = z.object({
  label: z.string().trim().min(1).max(30),
  city: z.string().trim().min(2).max(80),
  neighborhood: z.string().trim().min(2).max(120),
  nearbyPlace: z.string().trim().min(2).max(120),
  landmark: z.string().trim().min(2).max(160),
  instructions: z.string().trim().max(240).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  isDefault: z.boolean().optional(),
});

app.post('/api/users/addresses', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = addressSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid address' });
    return;
  }
  const userId = req.user!.id;
  const existingCount = store.data.addresses.filter((a) => a.userId === userId).length;
  const isDefault = parsed.data.isDefault ?? existingCount === 0;
  if (isDefault) {
    store.data.addresses.forEach((a) => {
      if (a.userId === userId) a.isDefault = false;
    });
  }
  const address = {
    id: store.genId('adr'),
    userId,
    label: parsed.data.label,
    city: parsed.data.city,
    neighborhood: parsed.data.neighborhood,
    nearbyPlace: parsed.data.nearbyPlace,
    landmark: parsed.data.landmark,
    instructions: parsed.data.instructions || '',
    lat: parsed.data.lat ?? 2.0469,
    lng: parsed.data.lng ?? 45.3182,
    isDefault,
    createdAt: new Date().toISOString(),
  };
  store.data.addresses.push(address);
  store.save();
  res.status(201).json({ address });
});

app.delete('/api/users/addresses/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const idx = store.data.addresses.findIndex(
    (a) => a.id === req.params.id && a.userId === req.user!.id
  );
  if (idx === -1) {
    res.status(404).json({ error: 'Address not found' });
    return;
  }
  store.data.addresses.splice(idx, 1);
  store.save();
  res.json({ success: true });
});

app.post('/api/users/favorites/:restaurantId', requireAuth, (req: AuthenticatedRequest, res) => {
  const restId = req.params.restaurantId;
  if (!store.data.restaurants.some((r) => r.id === restId)) {
    res.status(404).json({ error: 'Restaurant not found' });
    return;
  }
  const user = req.user!;
  const has = user.favoriteRestaurantIds.includes(restId);
  user.favoriteRestaurantIds = has
    ? user.favoriteRestaurantIds.filter((id) => id !== restId)
    : [...user.favoriteRestaurantIds, restId];
  store.save();
  res.json({ favoriteRestaurantIds: user.favoriteRestaurantIds, favorited: !has });
});

app.get('/api/users/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
  const notifications = store.data.notifications
    .filter((n) => n.userId === req.user!.id)
    .slice(0, 50);
  res.json({ notifications });
});

app.post('/api/users/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
  store.data.notifications.forEach((n) => {
    if (n.userId === req.user!.id) n.read = true;
  });
  store.save();
  res.json({ success: true });
});

app.post('/api/users/push-token', requireAuth, (req: AuthenticatedRequest, res) => {
  const token = typeof req.body?.token === 'string' ? req.body.token.trim().slice(0, 512) : '';
  if (!token) {
    res.status(400).json({ error: 'Push token is required.' });
    return;
  }
  const user = req.user!;
  const existing = Array.isArray(user.pushTokens) ? user.pushTokens : [];
  if (!existing.includes(token)) {
    user.pushTokens = [...existing.slice(-4), token];
    user.updatedAt = new Date().toISOString();
    store.save();
  }
  res.json({ saved: true, count: user.pushTokens?.length || 1 });
});

// Image upload endpoint (Cloudinary when configured, safe local public/uploads/ fallback)
app.post('/api/uploads/image', requireAuth, rateLimit(20, 60_000), async (req: AuthenticatedRequest, res) => {
  const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
  if (!dataUrl) {
    res.status(400).json({ error: 'Image data is required.' });
    return;
  }
  try {
    const result = await uploadImageAsset(dataUrl);
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Image upload failed.' });
  }
});

// ==========================================
// 3. PUBLIC CATALOG, RESTAURANTS, PRODUCTS, COUPONS
// ==========================================
app.get('/api/settings/public', (_req, res) => {
  const s = store.data.app_settings;
  res.json({
    platformName: s.platformName,
    defaultDeliveryFee: s.defaultDeliveryFee,
    freeDeliveryThreshold: s.freeDeliveryThreshold,
    taxRate: s.taxRate,
    currency: s.currency,
    sosExchangeRate: s.sosExchangeRate || 27000,
    supportEmail: s.supportEmail,
    codEnabled: s.codEnabled,
    onlinePaymentEnabled: s.onlinePaymentEnabled,
  });
});

app.get('/api/categories', (_req, res) => {
  const categories = store.data.categories
    .filter((c) => c.active)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  res.json({ categories });
});

app.get('/api/banners', (_req, res) => {
  const banners = store.data.banners
    .filter((b) => b.active)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  res.json({ banners });
});

app.get('/api/coupons/public', (_req, res) => {
  const now = Date.now();
  const coupons = store.data.coupons
    .filter((c) => c.active && new Date(c.expiresAt).getTime() > now)
    .map(({ code, title, discountType, value, minOrderAmount }) => ({
      code,
      title,
      discountType,
      value,
      minOrderAmount,
    }));
  res.json({ coupons });
});

app.post('/api/coupons/validate', (req, res) => {
  const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
  const subtotal = Number(req.body?.subtotal || 0);
  const coupon = store.data.coupons.find((c) => c.code === code && c.active);
  if (!coupon) {
    res.status(404).json({ error: 'Coupon code not found or inactive.' });
    return;
  }
  if (new Date(coupon.expiresAt).getTime() < Date.now()) {
    res.status(400).json({ error: 'Coupon has expired.' });
    return;
  }
  if (subtotal < coupon.minOrderAmount) {
    res.status(400).json({ error: `Requires a minimum subtotal of $${coupon.minOrderAmount.toFixed(2)}.` });
    return;
  }
  let discount = 0;
  if (coupon.discountType === 'percent') {
    discount = roundMoney((subtotal * coupon.value) / 100);
    if (coupon.maxDiscount) discount = Math.min(discount, coupon.maxDiscount);
  } else if (coupon.discountType === 'fixed') {
    discount = roundMoney(Math.min(coupon.value, subtotal));
  }
  res.json({
    valid: true,
    coupon: {
      code: coupon.code,
      title: coupon.title,
      discountType: coupon.discountType,
      value: coupon.value,
      freeDelivery: coupon.discountType === 'free_delivery',
      discount,
    },
  });
});

app.get('/api/restaurants', (req, res) => {
  const q = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : '';
  const includeAll = req.query.includeAll === 'true';

  let list = store.data.restaurants.filter((r) => includeAll || r.approvalStatus === 'approved');
  if (category && category !== 'all') {
    const matchedCat = store.data.categories.find((c) => c.slug === category || c.id === category);
    const matchingRestIds = new Set(
      store.data.products
        .filter((p) => (matchedCat ? p.categoryId === matchedCat.id : false))
        .map((p) => p.restaurantId)
    );
    list = list.filter(
      (r) => matchingRestIds.has(r.id) || r.cuisine.toLowerCase().includes(category)
    );
  }
  if (q) {
    const matchingProductRestIds = new Set(
      store.data.products
        .filter((p) => p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q))
        .map((p) => p.restaurantId)
    );
    list = list.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.cuisine.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        matchingProductRestIds.has(r.id)
    );
  }
  res.json({ restaurants: list, total: list.length });
});

app.get('/api/restaurants/:id', (req, res) => {
  const restaurant = store.data.restaurants.find((r) => r.id === req.params.id);
  if (!restaurant) {
    res.status(404).json({ error: 'Restaurant not found' });
    return;
  }
  const products = store.data.products.filter((p) => p.restaurantId === restaurant.id);
  const reviews = store.data.reviews
    .filter((rv) => rv.restaurantId === restaurant.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ restaurant, products, reviews });
});

const restaurantBodySchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().min(5).max(400),
  cuisine: z.string().trim().min(2).max(60),
  address: z.string().trim().min(3).max(160),
  city: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(5).max(30),
  openingHours: z.string().trim().min(3).max(60),
  coverImage: z.string().trim().optional(),
  logoUrl: z.string().trim().optional(),
  isOpen: z.boolean().optional(),
  deliveryFee: z.number().min(0).max(25).optional(),
  minOrderAmount: z.number().min(0).max(200).optional(),
  deliveryTimeMin: z.number().min(10).max(120).optional(),
});

app.post('/api/restaurants', requireRole('restaurant', 'admin'), (req: AuthenticatedRequest, res) => {
  const parsed = restaurantBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid restaurant details' });
    return;
  }
  const now = new Date().toISOString();
  const rest: Restaurant = {
    id: store.genId('rest'),
    ownerId: req.user!.id,
    name: parsed.data.name,
    slug: parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    description: parsed.data.description,
    cuisine: parsed.data.cuisine,
    address: parsed.data.address,
    city: parsed.data.city,
    phone: parsed.data.phone,
    coverImage: safeImageUrl(parsed.data.coverImage) || '/src/assets/images/hero_foodfuse_spread_1797967621160.jpg',
    logoText: parsed.data.name.slice(0, 2).toUpperCase(),
    openingHours: parsed.data.openingHours,
    isOpen: parsed.data.isOpen ?? true,
    approvalStatus: req.user!.role === 'admin' ? 'approved' : 'pending',
    rating: 5.0,
    reviewCount: 0,
    deliveryTimeMin: parsed.data.deliveryTimeMin ?? 25,
    deliveryFee: parsed.data.deliveryFee ?? store.data.app_settings.defaultDeliveryFee,
    minOrderAmount: parsed.data.minOrderAmount ?? 12,
    commissionRate: store.data.app_settings.defaultCommissionRate,
    lat: 40.728,
    lng: -73.99,
    createdAt: now,
    updatedAt: now,
  };
  store.data.restaurants.push(rest);
  if (req.user!.role === 'restaurant') {
    req.user!.restaurantId = rest.id;
  }
  store.save();
  broadcastCatalogEvent('restaurant:updated', rest);
  res.status(201).json({ restaurant: rest });
});

app.put('/api/restaurants/:id', requireRole('restaurant', 'admin'), (req: AuthenticatedRequest, res) => {
  const rest = store.data.restaurants.find((r) => r.id === req.params.id);
  if (!rest) {
    res.status(404).json({ error: 'Restaurant not found' });
    return;
  }
  if (req.user!.role === 'restaurant' && req.user!.restaurantId !== rest.id && rest.ownerId !== req.user!.id) {
    res.status(403).json({ error: 'You can only update your own restaurant.' });
    return;
  }
  const parsed = restaurantBodySchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid updates' });
    return;
  }
  Object.assign(rest, {
    ...parsed.data,
    ...(parsed.data.coverImage !== undefined ? { coverImage: safeImageUrl(parsed.data.coverImage) || rest.coverImage } : {}),
    ...(parsed.data.logoUrl !== undefined ? { logoUrl: safeImageUrl(parsed.data.logoUrl) || rest.logoUrl } : {}),
    updatedAt: new Date().toISOString(),
  });
  store.save();
  broadcastCatalogEvent('restaurant:updated', rest);
  res.json({ restaurant: rest });
});

app.get('/api/products', (req, res) => {
  const restaurantId = typeof req.query.restaurantId === 'string' ? req.query.restaurantId : '';
  const categoryId = typeof req.query.categoryId === 'string' ? req.query.categoryId : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  let list = store.data.products;
  if (restaurantId) list = list.filter((p) => p.restaurantId === restaurantId);
  if (categoryId && categoryId !== 'all') {
    const cat = store.data.categories.find((c) => c.id === categoryId || c.slug === categoryId);
    if (cat) list = list.filter((p) => p.categoryId === cat.id);
  }
  if (search) {
    list = list.filter(
      (p) => p.name.toLowerCase().includes(search) || p.description.toLowerCase().includes(search)
    );
  }
  res.json({ products: list });
});

app.get('/api/products/:id', (req, res) => {
  const product = store.data.products.find((p) => p.id === req.params.id);
  if (!product) {
    res.status(404).json({ error: 'Product not found' });
    return;
  }
  res.json({ product });
});

const productSchema = z.object({
  restaurantId: z.string().trim().min(1).optional(),
  categoryId: z.string().trim().min(1),
  name: z.string().trim().min(2).max(90),
  description: z.string().trim().min(4).max(320),
  price: z.number().positive().max(999),
  imageUrl: z.string().trim().optional(),
  isAvailable: z.boolean().optional(),
  isPopular: z.boolean().optional(),
  prepTimeMin: z.number().min(1).max(120).optional(),
  dietaryTags: z.array(z.string().trim().max(24)).max(5).optional(),
});

app.post('/api/products', requireRole('restaurant', 'admin'), (req: AuthenticatedRequest, res) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product details' });
    return;
  }
  const restaurantId = req.user!.role === 'admin' ? parsed.data.restaurantId || '' : req.user!.restaurantId || '';
  if (!restaurantId || !store.data.restaurants.some((r) => r.id === restaurantId)) {
    res.status(400).json({ error: 'Valid restaurant is required.' });
    return;
  }
  const now = new Date().toISOString();
  const product = {
    id: store.genId('prod'),
    restaurantId,
    categoryId: parsed.data.categoryId,
    name: parsed.data.name,
    description: parsed.data.description,
    price: roundMoney(parsed.data.price),
    imageUrl: safeImageUrl(parsed.data.imageUrl),
    isAvailable: parsed.data.isAvailable ?? true,
    isPopular: parsed.data.isPopular ?? false,
    prepTimeMin: parsed.data.prepTimeMin ?? 12,
    dietaryTags: parsed.data.dietaryTags ?? [],
    createdAt: now,
    updatedAt: now,
  };
  store.data.products.push(product);
  store.save();
  broadcastCatalogEvent('catalog:updated', { type: 'created', product });
  res.status(201).json({ product });
});

app.put('/api/products/:id', requireRole('restaurant', 'admin'), (req: AuthenticatedRequest, res) => {
  const product = store.data.products.find((p) => p.id === req.params.id);
  if (!product) {
    res.status(404).json({ error: 'Product not found' });
    return;
  }
  if (req.user!.role === 'restaurant' && req.user!.restaurantId !== product.restaurantId) {
    res.status(403).json({ error: 'You can only edit products from your restaurant.' });
    return;
  }
  const parsed = productSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product update' });
    return;
  }
  Object.assign(product, {
    ...parsed.data,
    ...(parsed.data.price !== undefined ? { price: roundMoney(parsed.data.price) } : {}),
    ...(parsed.data.imageUrl !== undefined ? { imageUrl: safeImageUrl(parsed.data.imageUrl) } : {}),
    updatedAt: new Date().toISOString(),
  });
  store.save();
  broadcastCatalogEvent('catalog:updated', { type: 'updated', product });
  res.json({ product });
});

app.delete('/api/products/:id', requireRole('restaurant', 'admin'), (req: AuthenticatedRequest, res) => {
  const idx = store.data.products.findIndex((p) => p.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Product not found' });
    return;
  }
  const product = store.data.products[idx];
  if (req.user!.role === 'restaurant' && req.user!.restaurantId !== product.restaurantId) {
    res.status(403).json({ error: 'You can only delete products from your restaurant.' });
    return;
  }
  store.data.products.splice(idx, 1);
  store.save();
  broadcastCatalogEvent('catalog:updated', { type: 'deleted', productId: product.id });
  res.json({ success: true });
});

// ==========================================
// 4. CART (MULTI-RESTAURANT SUPPORT)
// ==========================================
function getOrCreateCart(userId: string) {
  let cart = store.data.carts.find((c) => c.userId === userId);
  if (!cart) {
    cart = { userId, items: [], updatedAt: new Date().toISOString() };
    store.data.carts.push(cart);
  }
  return cart;
}

app.get('/api/cart', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ cart: getOrCreateCart(req.user!.id) });
});

app.post('/api/cart/items', requireAuth, (req: AuthenticatedRequest, res) => {
  const productId = typeof req.body?.productId === 'string' ? req.body.productId : '';
  const qty = Math.max(1, Math.min(20, Number(req.body?.quantity || 1)));
  const product = store.data.products.find((p) => p.id === productId && p.isAvailable);
  if (!product) {
    res.status(404).json({ error: 'Dish not available.' });
    return;
  }
  const cart = getOrCreateCart(req.user!.id);
  const existing = cart.items.find((i) => i.productId === productId);
  if (existing) {
    existing.quantity = Math.min(20, existing.quantity + qty);
  } else {
    cart.items.push({
      productId: product.id,
      restaurantId: product.restaurantId,
      name: product.name,
      price: product.price,
      quantity: qty,
      imageUrl: product.imageUrl,
    });
  }
  cart.updatedAt = new Date().toISOString();
  store.save();
  res.json({ cart });
});

app.patch('/api/cart/items/:productId', requireAuth, (req: AuthenticatedRequest, res) => {
  const qty = Number(req.body?.quantity);
  const cart = getOrCreateCart(req.user!.id);
  if (qty <= 0) {
    cart.items = cart.items.filter((i) => i.productId !== req.params.productId);
  } else {
    const item = cart.items.find((i) => i.productId === req.params.productId);
    if (item) item.quantity = Math.min(20, qty);
  }
  cart.updatedAt = new Date().toISOString();
  store.save();
  res.json({ cart });
});

app.delete('/api/cart/restaurant/:restaurantId', requireAuth, (req: AuthenticatedRequest, res) => {
  const cart = getOrCreateCart(req.user!.id);
  cart.items = cart.items.filter((i) => i.restaurantId !== req.params.restaurantId);
  cart.updatedAt = new Date().toISOString();
  store.save();
  res.json({ cart });
});

// ==========================================
// 5. ORDERS & REAL-TIME LIFECYCLE
// ==========================================
const createOrderSchema = z.object({
  restaurantId: z.string().trim().min(1),
  items: z
    .array(
      z.object({
        productId: z.string().trim().min(1),
        quantity: z.number().int().min(1).max(20),
      })
    )
    .min(1),
  paymentMethod: z.enum(['cod', 'evc_plus', 'zaad', 'sahal', 'edahab', 'card', 'wallet']),
  paymentPhone: z.string().trim().max(24).optional().nullable(),
  couponCode: z.string().trim().max(24).optional().nullable(),
  scheduledFor: z.string().trim().max(60).optional().nullable(),
  deliveryAddress: z.object({
    label: z.string().trim().min(1).max(40),
    city: z.string().trim().min(2).max(80),
    neighborhood: z.string().trim().min(2).max(120),
    nearbyPlace: z.string().trim().min(2).max(120),
    landmark: z.string().trim().min(2).max(160),
    instructions: z.string().trim().max(240).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
  }),
});

app.post('/api/orders', requireAuth, rateLimit(20, 60_000), async (req: AuthenticatedRequest, res) => {
  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid order request' });
    return;
  }
  const restaurant = store.data.restaurants.find(
    (r) => r.id === parsed.data.restaurantId && r.approvalStatus === 'approved'
  );
  if (!restaurant) {
    res.status(404).json({ error: 'Restaurant is unavailable or not yet approved.' });
    return;
  }
  if (!restaurant.isOpen) {
    res.status(400).json({ error: `${restaurant.name} is currently closed.` });
    return;
  }
  if (parsed.data.paymentMethod === 'cod' && !store.data.app_settings.codEnabled) {
    res.status(400).json({ error: 'Cash on Delivery is currently disabled.' });
    return;
  }
  if (parsed.data.paymentMethod !== 'cod' && !store.data.app_settings.onlinePaymentEnabled) {
    res.status(400).json({ error: 'Online payments are currently disabled.' });
    return;
  }

  let totals;
  try {
    totals = computeOrderTotals({
      items: parsed.data.items,
      restaurant,
      couponCode: parsed.data.couponCode,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Order calculation failed.' });
    return;
  }

  if (totals.subtotal < restaurant.minOrderAmount) {
    res.status(400).json({
      error: `Minimum order for ${restaurant.name} is $${restaurant.minOrderAmount.toFixed(2)}.`,
    });
    return;
  }

  const now = new Date().toISOString();
  const orderId = store.genId('ord');
  const orderNumber = store.nextOrderNumber();
  const gateway = await initiateSomaliaPayment({
    orderId,
    orderNumber,
    amount: totals.total,
    currency: store.data.app_settings.currency,
    method: parsed.data.paymentMethod,
    phone: parsed.data.paymentPhone || undefined,
  });

  const order: Order = {
    id: orderId,
    orderNumber,
    customerId: req.user!.id,
    customerName: req.user!.name,
    customerPhone: req.user!.phone,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    restaurantPhone: restaurant.phone,
    driverId: null,
    driverName: null,
    driverPhone: null,
    items: totals.resolvedItems,
    subtotal: totals.subtotal,
    discount: totals.discount,
    deliveryFee: totals.deliveryFee,
    tax: totals.tax,
    total: totals.total,
    commissionAmount: totals.commissionAmount,
    restaurantPayout: totals.restaurantPayout,
    driverPayout: totals.driverPayout,
    couponCode: totals.appliedCoupon,
    scheduledFor: parsed.data.scheduledFor || null,
    deliveryAddress: {
      ...parsed.data.deliveryAddress,
      lat: parsed.data.deliveryAddress.lat ?? restaurant.lat + 0.012,
      lng: parsed.data.deliveryAddress.lng ?? restaurant.lng - 0.008,
    },
    paymentMethod: parsed.data.paymentMethod,
    paymentPhone: parsed.data.paymentPhone || undefined,
    paymentStatus: gateway.status,
    status: 'pending',
    progressStep: 0,
    customerRated: false,
    timeline: [
      {
        status: 'pending',
        label: 'Order placed',
        timestamp: now,
        actorRole: req.user!.role,
        note: `Payment via ${parsed.data.paymentMethod.replace('_', ' ').toUpperCase()}${parsed.data.paymentPhone ? ` (${parsed.data.paymentPhone})` : ''}${parsed.data.scheduledFor ? ` · Scheduled: ${parsed.data.scheduledFor}` : ''}`,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  store.data.orders.unshift(order);

  // Create payment record
  const payment = {
    id: store.genId('pay'),
    orderId,
    customerId: req.user!.id,
    method: parsed.data.paymentMethod,
    paymentPhone: parsed.data.paymentPhone || undefined,
    amount: totals.total,
    currency: store.data.app_settings.currency,
    status: gateway.status,
    providerRef: gateway.providerRef,
    providerMode: gateway.providerMode,
    ussdHint: gateway.ussdHint,
    webhookVerified: gateway.providerMode === 'live' && gateway.status === 'paid',
    createdAt: now,
    updatedAt: now,
  };
  store.data.payments.unshift(payment);

  if (totals.appliedCoupon) {
    const cpn = store.data.coupons.find((c) => c.code === totals.appliedCoupon);
    if (cpn) cpn.usageCount += 1;
  }

  // Remove checked-out restaurant's items from user's server cart
  const cart = store.data.carts.find((c) => c.userId === req.user!.id);
  if (cart) {
    cart.items = cart.items.filter((i) => i.restaurantId !== restaurant.id);
    cart.updatedAt = now;
  }

  // Notifications
  store.addNotification(req.user!.id, `Order ${orderNumber} placed`, `Sent to ${restaurant.name} for confirmation.`, orderId);
  if (restaurant.ownerId && restaurant.ownerId !== 'system_partner') {
    store.addNotification(restaurant.ownerId, `New order ${orderNumber}`, `$${totals.total.toFixed(2)} · ${totals.resolvedItems.length} item(s)`, orderId);
  }

  store.save();
  broadcastOrderEvent('order:created', order);
  res.status(201).json({
    order,
    payment,
    ussdHint: gateway.ussdHint,
    gatewayMode: gateway.providerMode,
    paymentMessage: gateway.message,
  });
});

app.get('/api/orders', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  let orders = store.data.orders;
  if (user.role === 'customer') {
    orders = orders.filter((o) => o.customerId === user.id);
  } else if (user.role === 'restaurant') {
    orders = orders.filter((o) => o.restaurantId === user.restaurantId);
  } else if (user.role === 'driver') {
    orders = orders.filter((o) => o.driverId === user.driverId || o.status === 'ready');
  }
  orders = [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ orders });
});

app.get('/api/orders/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const order = store.data.orders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ error: 'Order not found' });
    return;
  }
  const user = req.user!;
  const allowed =
    user.role === 'admin' ||
    order.customerId === user.id ||
    (user.role === 'restaurant' && order.restaurantId === user.restaurantId) ||
    (user.role === 'driver' && (order.driverId === user.driverId || order.status === 'ready'));
  if (!allowed) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  res.json({ order });
});

const statusUpdateSchema = z.object({
  status: z.enum(['confirmed', 'preparing', 'ready', 'picked_up', 'out_for_delivery', 'delivered', 'rejected', 'cancelled']),
  note: z.string().trim().max(200).optional(),
});

const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['confirmed', 'rejected', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['picked_up'],
  picked_up: ['out_for_delivery', 'delivered'],
  out_for_delivery: ['delivered'],
  delivered: [],
  cancelled: [],
  rejected: [],
};

function applyOrderStatusTransition(order: Order, nextStatus: OrderStatus, actorId: string, actorRole: UserRole, note?: string) {
  const now = new Date().toISOString();
  order.status = nextStatus;
  order.progressStep = store.getProgressStep(nextStatus);
  order.updatedAt = now;
  order.timeline.push({
    status: nextStatus,
    label: statusLabel(nextStatus),
    timestamp: now,
    actorRole,
    note,
  });

  if (nextStatus === 'delivered') {
    order.paymentStatus = 'paid';
    if (order.driverId) {
      const driver = store.data.drivers.find((d) => d.id === order.driverId);
      if (driver) {
        driver.completedDeliveries += 1;
        driver.totalEarnings = roundMoney(driver.totalEarnings + order.driverPayout);
        driver.activeOrderId = null;
        driver.updatedAt = now;
      }
    }
    store.data.transactions.unshift(
      {
        id: store.genId('txn'),
        orderId: order.id,
        type: 'restaurant_payout',
        amount: order.restaurantPayout,
        recipientRole: 'restaurant',
        recipientId: order.restaurantId,
        description: `Payout for ${order.orderNumber}`,
        createdAt: now,
      },
      {
        id: store.genId('txn'),
        orderId: order.id,
        type: 'platform_commission',
        amount: order.commissionAmount,
        recipientRole: 'platform',
        recipientId: 'foodfuse',
        description: `Commission for ${order.orderNumber}`,
        createdAt: now,
      }
    );
    if (order.driverId) {
      store.data.transactions.unshift({
        id: store.genId('txn'),
        orderId: order.id,
        type: 'driver_payout',
        amount: order.driverPayout,
        recipientRole: 'driver',
        recipientId: order.driverId,
        description: `Delivery payout for ${order.orderNumber}`,
        createdAt: now,
      });
    }
  }

  if (nextStatus === 'cancelled' || nextStatus === 'rejected') {
    order.cancelReason = note || statusLabel(nextStatus);
    if (order.paymentStatus === 'paid') {
      order.paymentStatus = 'refunded';
      const pay = store.data.payments.find((p) => p.orderId === order.id);
      if (pay) pay.status = 'refunded';
    }
  }

  store.addNotification(order.customerId, `${order.orderNumber}: ${statusLabel(nextStatus)}`, note || `Updated by ${actorRole}.`, order.id);
  if (actorRole === 'admin') {
    const adminUser = store.data.users.find((u) => u.id === actorId);
    store.addAudit(actorId, adminUser?.email || 'admin', 'order.status_updated', 'order', order.id, `${order.orderNumber} → ${nextStatus}`);
  }
}

app.put('/api/orders/:id/status', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = statusUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid order status' });
    return;
  }
  const order = store.data.orders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ error: 'Order not found' });
    return;
  }
  const user = req.user!;
  const nextStatus = parsed.data.status;

  if (user.role === 'restaurant' && order.restaurantId !== user.restaurantId) {
    res.status(403).json({ error: 'Order does not belong to your restaurant.' });
    return;
  }
  if (user.role === 'driver' && order.driverId !== user.driverId) {
    res.status(403).json({ error: 'You are not assigned to this delivery.' });
    return;
  }
  if (user.role === 'customer') {
    res.status(403).json({ error: 'Customers may only cancel eligible orders.' });
    return;
  }

  const allowedNext = ALLOWED_TRANSITIONS[order.status];
  if (user.role !== 'admin' && !allowedNext.includes(nextStatus)) {
    res.status(409).json({ error: `Cannot transition order from ${order.status} to ${nextStatus}.` });
    return;
  }

  applyOrderStatusTransition(order, nextStatus, user.id, user.role, parsed.data.note);
  store.save();
  broadcastOrderEvent('order:updated', order);
  res.json({ order });
});

app.post('/api/orders/:id/cancel', requireAuth, (req: AuthenticatedRequest, res) => {
  const order = store.data.orders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ error: 'Order not found' });
    return;
  }
  const user = req.user!;
  if (user.role === 'customer' && order.customerId !== user.id) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  if (!['pending', 'confirmed'].includes(order.status) && user.role !== 'admin') {
    res.status(409).json({ error: 'Orders already being prepared or in transit cannot be cancelled.' });
    return;
  }
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 200) : 'Cancelled by customer';
  applyOrderStatusTransition(order, 'cancelled', user.id, user.role, reason);
  store.save();
  broadcastOrderEvent('order:updated', order);
  res.json({ order });
});

// ==========================================
// 6. PAYMENTS
// ==========================================
app.post('/api/payments', requireAuth, (req: AuthenticatedRequest, res) => {
  const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId : '';
  const order = store.data.orders.find((o) => o.id === orderId && o.customerId === req.user!.id);
  if (!order) {
    res.status(404).json({ error: 'Order not found' });
    return;
  }
  let payment = store.data.payments.find((p) => p.orderId === order.id);
  if (!payment) {
    const now = new Date().toISOString();
    payment = {
      id: store.genId('pay'),
      orderId: order.id,
      customerId: req.user!.id,
      method: order.paymentMethod,
      amount: order.total,
      currency: store.data.app_settings.currency,
      status: 'paid',
      providerRef: `FFPAY-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      webhookVerified: true,
      createdAt: now,
      updatedAt: now,
    };
    store.data.payments.unshift(payment);
  } else {
    payment.status = 'paid';
    payment.webhookVerified = true;
    payment.updatedAt = new Date().toISOString();
  }
  order.paymentStatus = 'paid';
  store.save();
  broadcastOrderEvent('order:updated', order);
  res.json({ payment });
});

app.post('/api/payments/:id/confirm-sandbox', requireAuth, (req: AuthenticatedRequest, res) => {
  const payment = store.data.payments.find((p) => p.id === req.params.id);
  if (!payment) {
    res.status(404).json({ error: 'Payment not found' });
    return;
  }
  if (req.user!.role !== 'admin' && payment.customerId !== req.user!.id) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  if (payment.providerMode !== 'sandbox') {
    res.status(409).json({ error: 'Live payments must be confirmed by the provider webhook.' });
    return;
  }
  payment.status = 'paid';
  payment.updatedAt = new Date().toISOString();
  const order = store.data.orders.find((o) => o.id === payment.orderId);
  if (order) {
    order.paymentStatus = 'paid';
    order.updatedAt = payment.updatedAt;
    order.timeline.push({
      status: order.status,
      label: 'Sandbox payment confirmed',
      timestamp: payment.updatedAt,
      actorRole: req.user!.role,
      note: `${payment.method.replace('_', ' ').toUpperCase()} (${payment.providerRef})`,
    });
    broadcastOrderEvent('order:updated', order);
  }
  store.save();
  res.json({ payment, order });
});

app.get('/api/payments/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const payment = store.data.payments.find((p) => p.id === req.params.id);
  if (!payment) {
    res.status(404).json({ error: 'Payment not found' });
    return;
  }
  if (req.user!.role !== 'admin' && payment.customerId !== req.user!.id) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  res.json({ payment });
});

app.post('/api/payments/webhook', (req: Request & { rawBody?: string }, res) => {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET?.trim() || '';
  const sig = req.headers['x-foodfuse-signature'] as string | undefined;
  if (secret && !verifyWebhookSignature(req.rawBody || '', sig, secret)) {
    res.status(401).json({ error: 'Invalid webhook signature' });
    return;
  }
  const providerRef = typeof req.body?.providerRef === 'string' ? req.body.providerRef : '';
  const status = typeof req.body?.status === 'string' ? req.body.status : '';
  const payment = store.data.payments.find((p) => p.providerRef === providerRef);
  if (!payment) {
    res.status(404).json({ error: 'Payment reference not found' });
    return;
  }
  if (['paid', 'failed', 'refunded'].includes(status)) {
    payment.status = status as typeof payment.status;
    payment.webhookVerified = true;
    payment.updatedAt = new Date().toISOString();
    const order = store.data.orders.find((o) => o.id === payment.orderId);
    if (order) {
      order.paymentStatus = payment.status;
      broadcastOrderEvent('order:updated', order);
    }
    store.save();
  }
  res.json({ received: true });
});

// ==========================================
// 7. RESTAURANT OWNER WORKSPACE
// ==========================================
app.get('/api/restaurant/dashboard', requireRole('restaurant', 'admin'), (req: AuthenticatedRequest, res) => {
  const restId =
    req.user!.role === 'admin'
      ? (req.query.restaurantId as string) || store.data.restaurants[0]?.id
      : req.user!.restaurantId;
  const restaurant = store.data.restaurants.find((r) => r.id === restId);
  if (!restaurant) {
    res.status(404).json({ error: 'No restaurant linked to this account.' });
    return;
  }
  const orders = store.data.orders
    .filter((o) => o.restaurantId === restaurant.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const products = store.data.products.filter((p) => p.restaurantId === restaurant.id);
  const completedOrders = orders.filter((o) => o.status === 'delivered');
  const grossSales = roundMoney(completedOrders.reduce((s, o) => s + o.subtotal, 0));
  const netEarnings = roundMoney(completedOrders.reduce((s, o) => s + o.restaurantPayout, 0));
  const pendingCount = orders.filter((o) => ['pending', 'confirmed', 'preparing'].includes(o.status)).length;

  res.json({
    restaurant,
    stats: {
      totalOrders: orders.length,
      pendingOrders: pendingCount,
      completedOrders: completedOrders.length,
      grossSales,
      netEarnings,
      productCount: products.length,
      rating: restaurant.rating,
    },
    orders,
    products,
  });
});

// ==========================================
// 8. DRIVERS & DELIVERIES WORKSPACE
// ==========================================
app.get('/api/drivers/me', requireRole('driver'), (req: AuthenticatedRequest, res) => {
  const driver = store.data.drivers.find((d) => d.id === req.user!.driverId);
  if (!driver) {
    res.status(404).json({ error: 'Driver profile not found.' });
    return;
  }
  const availableOrders = store.data.orders
    .filter((o) => o.status === 'ready' && !o.driverId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const myOrders = store.data.orders
    .filter((o) => o.driverId === driver.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ driver, availableOrders, myOrders });
});

app.get('/api/drivers/available', requireRole('admin', 'restaurant'), (_req, res) => {
  const drivers = store.data.drivers.filter((d) => d.isOnline && d.isVerified);
  res.json({ drivers });
});

app.post('/api/drivers/availability', requireRole('driver'), (req: AuthenticatedRequest, res) => {
  const driver = store.data.drivers.find((d) => d.id === req.user!.driverId);
  if (!driver) {
    res.status(404).json({ error: 'Driver profile not found.' });
    return;
  }
  driver.isOnline = Boolean(req.body?.isOnline);
  driver.updatedAt = new Date().toISOString();
  store.save();
  res.json({ driver });
});

app.post('/api/deliveries/:orderId/accept', requireRole('driver'), (req: AuthenticatedRequest, res) => {
  const driver = store.data.drivers.find((d) => d.id === req.user!.driverId);
  if (!driver) {
    res.status(404).json({ error: 'Driver profile not found.' });
    return;
  }
  const order = store.data.orders.find((o) => o.id === req.params.orderId);
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (order.driverId && order.driverId !== driver.id) {
    res.status(409).json({ error: 'Another driver has already accepted this order.' });
    return;
  }
  const now = new Date().toISOString();
  order.driverId = driver.id;
  order.driverName = driver.name;
  order.driverPhone = driver.phone;
  driver.activeOrderId = order.id;
  order.updatedAt = now;

  store.data.delivery_assignments.unshift({
    id: store.genId('dlv'),
    orderId: order.id,
    driverId: driver.id,
    status: 'accepted',
    payout: order.driverPayout,
    createdAt: now,
    updatedAt: now,
  });

  store.addNotification(order.customerId, `Driver assigned to ${order.orderNumber}`, `${driver.name} is heading to ${order.restaurantName}.`, order.id);
  store.save();
  broadcastOrderEvent('order:updated', order);
  res.json({ order, driver });
});

app.post('/api/deliveries/assign', requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId : '';
  const driverId = typeof req.body?.driverId === 'string' ? req.body.driverId : '';
  const order = store.data.orders.find((o) => o.id === orderId);
  const driver = store.data.drivers.find((d) => d.id === driverId);
  if (!order || !driver) {
    res.status(404).json({ error: 'Order or driver not found.' });
    return;
  }
  order.driverId = driver.id;
  order.driverName = driver.name;
  order.driverPhone = driver.phone;
  order.updatedAt = new Date().toISOString();
  driver.activeOrderId = order.id;
  store.addAudit(req.user!.id, req.user!.email, 'delivery.assigned', 'order', order.id, `Assigned ${driver.name}`);
  store.save();
  broadcastOrderEvent('order:updated', order);
  res.json({ order });
});

app.put('/api/deliveries/:orderId/status', requireRole('driver'), (req: AuthenticatedRequest, res) => {
  const driver = store.data.drivers.find((d) => d.id === req.user!.driverId);
  const order = store.data.orders.find((o) => o.id === req.params.orderId);
  if (!driver || !order || order.driverId !== driver.id) {
    res.status(403).json({ error: 'Not authorized for this delivery.' });
    return;
  }
  const nextStatus = req.body?.status as OrderStatus;
  if (!['picked_up', 'out_for_delivery', 'delivered'].includes(nextStatus)) {
    res.status(400).json({ error: 'Invalid delivery status.' });
    return;
  }
  applyOrderStatusTransition(order, nextStatus, req.user!.id, 'driver', `${driver.name}: ${statusLabel(nextStatus)}`);
  store.save();
  broadcastOrderEvent('order:updated', order);
  res.json({ order });
});

// ==========================================
// 9. REVIEWS & SUPPORT
// ==========================================
app.get('/api/reviews', (req, res) => {
  const restaurantId = typeof req.query.restaurantId === 'string' ? req.query.restaurantId : '';
  let list = store.data.reviews;
  if (restaurantId) list = list.filter((r) => r.restaurantId === restaurantId);
  res.json({ reviews: [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
});

const reviewSchema = z.object({
  orderId: z.string().trim().min(1),
  restaurantRating: z.number().int().min(1).max(5),
  driverRating: z.number().int().min(1).max(5).optional(),
  comment: z.string().trim().min(3).max(500),
});

app.post('/api/reviews', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = reviewSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid review' });
    return;
  }
  const order = store.data.orders.find(
    (o) => o.id === parsed.data.orderId && o.customerId === req.user!.id
  );
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (order.status !== 'delivered') {
    res.status(400).json({ error: 'You can review an order after it is delivered.' });
    return;
  }
  if (order.customerRated) {
    res.status(409).json({ error: 'You have already reviewed this order.' });
    return;
  }
  const review = {
    id: store.genId('rev'),
    orderId: order.id,
    customerId: req.user!.id,
    customerName: req.user!.name,
    restaurantId: order.restaurantId,
    driverId: order.driverId || null,
    restaurantRating: parsed.data.restaurantRating,
    driverRating: parsed.data.driverRating,
    comment: parsed.data.comment,
    createdAt: new Date().toISOString(),
  };
  store.data.reviews.unshift(review);
  order.customerRated = true;
  store.recomputeRestaurantRating(order.restaurantId);
  store.save();
  res.status(201).json({ review });
});

app.get('/api/support', requireAuth, (req: AuthenticatedRequest, res) => {
  const list =
    req.user!.role === 'admin'
      ? store.data.support_tickets
      : store.data.support_tickets.filter((t) => t.userId === req.user!.id);
  res.json({ tickets: [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
});

const supportSchema = z.object({
  subject: z.string().trim().min(3).max(120),
  message: z.string().trim().min(6).max(800),
  orderId: z.string().trim().optional(),
});

app.post('/api/support', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = supportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid support message' });
    return;
  }
  const now = new Date().toISOString();
  const ticket = {
    id: store.genId('tkt'),
    userId: req.user!.id,
    userName: req.user!.name,
    userRole: req.user!.role,
    orderId: parsed.data.orderId,
    subject: parsed.data.subject,
    message: parsed.data.message,
    status: 'open' as const,
    createdAt: now,
    updatedAt: now,
  };
  store.data.support_tickets.unshift(ticket);
  store.save();
  res.status(201).json({ ticket });
});

app.put('/api/support/:id', requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const ticket = store.data.support_tickets.find((t) => t.id === req.params.id);
  if (!ticket) {
    res.status(404).json({ error: 'Ticket not found' });
    return;
  }
  const status = req.body?.status;
  if (['open', 'in_progress', 'resolved'].includes(status)) ticket.status = status;
  if (typeof req.body?.adminReply === 'string') ticket.adminReply = req.body.adminReply.trim().slice(0, 800);
  ticket.updatedAt = new Date().toISOString();
  store.addAudit(req.user!.id, req.user!.email, 'support.updated', 'ticket', ticket.id, `Status → ${ticket.status}`);
  store.save();
  res.json({ ticket });
});

// ==========================================
// 10. ADMIN DASHBOARD API (STRICT RBAC)
// ==========================================
app.get('/api/admin/dashboard', requireRole('admin'), (_req, res) => {
  const orders = store.data.orders;
  const totalRevenue = roundMoney(orders.filter((o) => o.status !== 'cancelled' && o.status !== 'rejected').reduce((s, o) => s + o.total, 0));
  const commissionRevenue = roundMoney(orders.filter((o) => o.status === 'delivered').reduce((s, o) => s + o.commissionAmount, 0));

  // Build 7-day sales series
  const dailyMap = new Map<string, { label: string; revenue: number; orders: number }>();
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(Date.now() - i * 86400000);
    const key = d.toISOString().slice(0, 10);
    dailyMap.set(key, {
      label: d.toLocaleDateString('en-US', { weekday: 'short' }),
      revenue: 0,
      orders: 0,
    });
  }
  orders.forEach((o) => {
    const key = o.createdAt.slice(0, 10);
    const slot = dailyMap.get(key);
    if (slot && o.status !== 'cancelled' && o.status !== 'rejected') {
      slot.revenue = roundMoney(slot.revenue + o.total);
      slot.orders += 1;
    }
  });

  // Top restaurants by revenue
  const byRest = new Map<string, { name: string; orders: number; revenue: number }>();
  orders.forEach((o) => {
    if (o.status === 'cancelled' || o.status === 'rejected') return;
    const prev = byRest.get(o.restaurantId) || { name: o.restaurantName, orders: 0, revenue: 0 };
    prev.orders += 1;
    prev.revenue = roundMoney(prev.revenue + o.total);
    byRest.set(o.restaurantId, prev);
  });

  res.json({
    stats: {
      totalCustomers: store.data.users.filter((u) => u.role === 'customer').length,
      totalRestaurants: store.data.restaurants.length,
      pendingRestaurants: store.data.restaurants.filter((r) => r.approvalStatus === 'pending').length,
      totalDrivers: store.data.drivers.length,
      onlineDrivers: store.data.drivers.filter((d) => d.isOnline).length,
      totalOrders: orders.length,
      pendingOrders: orders.filter((o) => ['pending', 'confirmed', 'preparing', 'ready', 'picked_up', 'out_for_delivery'].includes(o.status)).length,
      completedOrders: orders.filter((o) => o.status === 'delivered').length,
      cancelledOrders: orders.filter((o) => o.status === 'cancelled' || o.status === 'rejected').length,
      totalRevenue,
      commissionRevenue,
      openTickets: store.data.support_tickets.filter((t) => t.status !== 'resolved').length,
    },
    dailySeries: Array.from(dailyMap.values()),
    topRestaurants: Array.from(byRest.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 5),
  });
});

app.get('/api/admin/users', requireRole('admin'), (_req, res) => {
  res.json({ users: store.data.users.map(sanitizeUser) });
});

app.put('/api/admin/users/:id', requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const user = store.data.users.find((u) => u.id === req.params.id);
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  if (typeof req.body?.active === 'boolean' && user.id !== req.user!.id) {
    user.active = req.body.active;
    user.updatedAt = new Date().toISOString();
    store.addAudit(req.user!.id, req.user!.email, 'user.active_changed', 'user', user.id, `active=${user.active}`);
    store.save();
  }
  res.json({ user: sanitizeUser(user) });
});

app.get('/api/admin/drivers', requireRole('admin'), (_req, res) => {
  res.json({ drivers: store.data.drivers });
});

app.put('/api/admin/drivers/:id', requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const driver = store.data.drivers.find((d) => d.id === req.params.id);
  if (!driver) {
    res.status(404).json({ error: 'Driver not found' });
    return;
  }
  if (typeof req.body?.isVerified === 'boolean') driver.isVerified = req.body.isVerified;
  driver.updatedAt = new Date().toISOString();
  store.addAudit(req.user!.id, req.user!.email, 'driver.updated', 'driver', driver.id, `verified=${driver.isVerified}`);
  store.save();
  res.json({ driver });
});

app.get('/api/admin/orders', requireRole('admin'), (_req, res) => {
  res.json({ orders: [...store.data.orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
});

app.get('/api/admin/restaurants', requireRole('admin'), (_req, res) => {
  res.json({ restaurants: store.data.restaurants });
});

app.put('/api/admin/restaurants/:id/status', requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const rest = store.data.restaurants.find((r) => r.id === req.params.id);
  if (!rest) {
    res.status(404).json({ error: 'Restaurant not found' });
    return;
  }
  const approvalStatus = req.body?.approvalStatus;
  if (['pending', 'approved', 'rejected'].includes(approvalStatus)) {
    rest.approvalStatus = approvalStatus;
  }
  if (typeof req.body?.commissionRate === 'number' && req.body.commissionRate >= 0 && req.body.commissionRate <= 0.5) {
    rest.commissionRate = roundMoney(req.body.commissionRate);
  }
  rest.updatedAt = new Date().toISOString();
  store.addAudit(req.user!.id, req.user!.email, 'restaurant.moderated', 'restaurant', rest.id, `${rest.name} → ${rest.approvalStatus}`);
  store.save();
  broadcastCatalogEvent('restaurant:updated', rest);
  res.json({ restaurant: rest });
});

app.get('/api/admin/coupons', requireRole('admin'), (_req, res) => {
  res.json({ coupons: store.data.coupons });
});

const couponSchema = z.object({
  code: z.string().trim().min(3).max(20),
  title: z.string().trim().min(3).max(100),
  discountType: z.enum(['percent', 'fixed', 'free_delivery']),
  value: z.number().min(0).max(100),
  minOrderAmount: z.number().min(0).max(500),
  usageLimit: z.number().int().min(1).max(100000).optional(),
});

app.post('/api/admin/coupons', requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const parsed = couponSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid coupon' });
    return;
  }
  const code = parsed.data.code.toUpperCase();
  if (store.data.coupons.some((c) => c.code === code)) {
    res.status(409).json({ error: 'Coupon code already exists.' });
    return;
  }
  const coupon = {
    id: store.genId('cpn'),
    code,
    title: parsed.data.title,
    discountType: parsed.data.discountType,
    value: parsed.data.value,
    minOrderAmount: parsed.data.minOrderAmount,
    usageCount: 0,
    usageLimit: parsed.data.usageLimit ?? 500,
    active: true,
    expiresAt: '2027-12-31T23:59:59.000Z',
  };
  store.data.coupons.unshift(coupon);
  store.addAudit(req.user!.id, req.user!.email, 'coupon.created', 'coupon', coupon.id, code);
  store.save();
  res.status(201).json({ coupon });
});

app.patch('/api/admin/coupons/:id', requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const coupon = store.data.coupons.find((c) => c.id === req.params.id);
  if (!coupon) {
    res.status(404).json({ error: 'Coupon not found' });
    return;
  }
  if (typeof req.body?.active === 'boolean') coupon.active = req.body.active;
  store.save();
  res.json({ coupon });
});

app.delete('/api/admin/coupons/:id', requireRole('admin'), (req: AuthenticatedRequest, res) => {
  store.data.coupons = store.data.coupons.filter((c) => c.id !== req.params.id);
  store.save();
  res.json({ success: true });
});

app.post('/api/admin/categories', requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  if (name.length < 2) {
    res.status(400).json({ error: 'Category name is required' });
    return;
  }
  const cat = {
    id: store.genId('cat'),
    name,
    slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    description: description || 'Curated menu items',
    sortOrder: store.data.categories.length + 1,
    active: true,
  };
  store.data.categories.push(cat);
  store.addAudit(req.user!.id, req.user!.email, 'category.created', 'category', cat.id, name);
  store.save();
  res.status(201).json({ category: cat });
});

app.delete('/api/admin/categories/:id', requireRole('admin'), (req: AuthenticatedRequest, res) => {
  store.data.categories = store.data.categories.filter((c) => c.id !== req.params.id);
  store.save();
  res.json({ success: true });
});

app.get('/api/admin/banners', requireRole('admin'), (_req, res) => {
  res.json({ banners: store.data.banners });
});

app.post('/api/admin/banners', requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const subtitle = typeof req.body?.subtitle === 'string' ? req.body.subtitle.trim() : '';
  const ctaText = typeof req.body?.ctaText === 'string' ? req.body.ctaText.trim() : 'Explore kitchens';
  const imageUrl = safeImageUrl(typeof req.body?.imageUrl === 'string' ? req.body.imageUrl : undefined);
  if (title.length < 3 || subtitle.length < 5) {
    res.status(400).json({ error: 'Banner title and subtitle are required.' });
    return;
  }
  const banner = {
    id: store.genId('ban'),
    title,
    subtitle,
    ctaText: ctaText || 'Explore kitchens',
    imageUrl: imageUrl || '/src/assets/images/hero_foodfuse_spread_1797967621160.jpg',
    active: true,
    sortOrder: store.data.banners.length + 1,
  };
  store.data.banners.unshift(banner);
  store.addAudit(req.user!.id, req.user!.email, 'banner.created', 'banner', banner.id, title);
  store.save();
  broadcastCatalogEvent('catalog:updated', { type: 'banner' });
  res.status(201).json({ banner });
});

app.delete('/api/admin/banners/:id', requireRole('admin'), (req: AuthenticatedRequest, res) => {
  store.data.banners = store.data.banners.filter((b) => b.id !== req.params.id);
  store.save();
  broadcastCatalogEvent('catalog:updated', { type: 'banner' });
  res.json({ success: true });
});

app.get('/api/admin/settings', requireRole('admin'), (_req, res) => {
  res.json({ settings: store.data.app_settings });
});

const settingsSchema = z.object({
  defaultDeliveryFee: z.number().min(0).max(25).optional(),
  freeDeliveryThreshold: z.number().min(0).max(300).optional(),
  defaultCommissionRate: z.number().min(0).max(0.5).optional(),
  taxRate: z.number().min(0).max(0.25).optional(),
  driverBasePayout: z.number().min(0).max(30).optional(),
  sosExchangeRate: z.number().min(500).max(100000).optional(),
  codEnabled: z.boolean().optional(),
  onlinePaymentEnabled: z.boolean().optional(),
});

app.put('/api/admin/settings', requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings values' });
    return;
  }
  Object.assign(store.data.app_settings, parsed.data, { updatedAt: new Date().toISOString() });
  store.addAudit(req.user!.id, req.user!.email, 'settings.updated', 'settings', 'platform', JSON.stringify(parsed.data));
  store.save();
  res.json({ settings: store.data.app_settings });
});

app.get('/api/admin/reviews', requireRole('admin'), (_req, res) => {
  res.json({ reviews: store.data.reviews });
});

app.delete('/api/admin/reviews/:id', requireRole('admin'), (req: AuthenticatedRequest, res) => {
  store.data.reviews = store.data.reviews.filter((r) => r.id !== req.params.id);
  store.save();
  res.json({ success: true });
});

app.get('/api/admin/support', requireRole('admin'), (_req, res) => {
  res.json({ tickets: store.data.support_tickets });
});

app.get('/api/admin/audit-logs', requireRole('admin'), (_req, res) => {
  res.json({ logs: store.data.audit_logs.slice(0, 100) });
});

app.get('/api/admin/reports', requireRole('admin'), (req, res) => {
  const format = req.query.format === 'csv' ? 'csv' : 'json';
  const orders = store.data.orders;
  if (format === 'csv') {
    const header = ['Order Number', 'Date', 'Customer', 'Restaurant', 'Status', 'Payment', 'Subtotal', 'Discount', 'Delivery Fee', 'Tax', 'Total', 'Commission'].join(',');
    const rows = orders.map((o) =>
      [
        csvSafeCell(o.orderNumber),
        csvSafeCell(o.createdAt.slice(0, 10)),
        csvSafeCell(o.customerName),
        csvSafeCell(o.restaurantName),
        csvSafeCell(o.status),
        csvSafeCell(o.paymentMethod),
        csvSafeCell(o.subtotal.toFixed(2)),
        csvSafeCell(o.discount.toFixed(2)),
        csvSafeCell(o.deliveryFee.toFixed(2)),
        csvSafeCell(o.tax.toFixed(2)),
        csvSafeCell(o.total.toFixed(2)),
        csvSafeCell(o.commissionAmount.toFixed(2)),
      ].join(',')
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="foodfuse-orders-report.csv"');
    res.send([header, ...rows].join('\n'));
    return;
  }
  res.json({ generatedAt: new Date().toISOString(), count: orders.length, orders });
});

// Unknown API routes return 404 JSON
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// ==========================================
// 11. VITE DEV MIDDLEWARE / STATIC DIST
// ==========================================
async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`FoodFuse server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start FoodFuse server:', err);
  process.exit(1);
});
