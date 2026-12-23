import 'dotenv/config';
import http from 'http';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';
import { z } from 'zod';
import { connectMongoDB } from './config/db.js';
import { createPartnerAdminRouter } from './routes/partnerAdminRoutes.js';
import {
  Address,
  AppSettings,
  Category,
  Coupon,
  Driver,
  Notification,
  Order,
  Payment,
  Product,
  Restaurant,
  Review,
  SupportTicket,
  User,
} from './models/index.js';

const app = express();
const server = http.createServer(app);
const PORT = Number(process.env.PORT) || 3000;
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || crypto.randomBytes(32).toString('hex');

const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:3000,http://10.0.2.2:3000')
  .split(',')
  .map((o) => o.trim());

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: allowedOrigins, credentials: false }));
app.use(express.json({ limit: '1mb' }));

const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.use('/assets/images', express.static(path.resolve(__dirname, '../../src/assets/images')));

const io = new Server(server, { cors: { origin: allowedOrigins } });

io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (typeof token === 'string' && token) {
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      socket.data.userId = payload.sub;
      socket.data.role = payload.role;
      socket.join(`user:${payload.sub}`);
      socket.join(`role:${payload.role}`);
    } catch {
      // Allow anonymous socket for catalog reads if needed
    }
  }
  next();
});

function issueTokens(user) {
  const accessToken = jwt.sign({ sub: user._id.toString(), role: user.role }, JWT_SECRET, { expiresIn: '2h' });
  const refreshToken = jwt.sign({ sub: user._id.toString(), typ: 'refresh' }, JWT_REFRESH_SECRET, { expiresIn: '7d' });
  return { accessToken, refreshToken };
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return res.status(401).json({ error: 'Authentication required' });
  try {
    const payload = jwt.verify(header.slice(7), JWT_SECRET);
    req.userId = payload.sub;
    req.userRole = payload.role;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    requireAuth(req, res, () => {
      if (!roles.includes(req.userRole)) return res.status(403).json({ error: 'Forbidden' });
      next();
    });
  };
}

// Health
app.get('/api/health', (_req, res) => res.json({ status: 'ok', database: 'mongodb' }));

// Auth
app.post('/api/auth/register', async (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().email(),
    phone: z.string().trim().min(5).max(30),
    password: z.string().min(6).max(128),
    role: z.enum(['customer', 'restaurant', 'driver']).default('customer'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const exists = await User.findOne({ email: parsed.data.email.toLowerCase() });
  if (exists) return res.status(409).json({ error: 'Email already registered' });

  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  const user = await User.create({
    name: parsed.data.name,
    email: parsed.data.email.toLowerCase(),
    phone: parsed.data.phone,
    passwordHash,
    role: parsed.data.role,
  });
  if (user.role === 'driver') {
    const driver = await Driver.create({ userId: user._id, name: user.name, phone: user.phone });
    user.driverId = driver._id;
    await user.save();
  }
  const tokens = issueTokens(user);
  res.status(201).json({
    user: { id: user._id, name: user.name, email: user.email, phone: user.phone, role: user.role },
    ...tokens,
  });
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Email and password required' });
  }
  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  const tokens = issueTokens(user);
  res.json({
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      favoriteRestaurantIds: user.favoriteRestaurantIds || [],
    },
    ...tokens,
  });
});

app.post('/api/auth/refresh-token', async (req, res) => {
  const { refreshToken } = req.body || {};
  if (typeof refreshToken !== 'string' || !refreshToken) {
    return res.status(400).json({ error: 'Refresh token required' });
  }
  try {
    const payload = jwt.verify(refreshToken, JWT_REFRESH_SECRET);
    if (payload.typ !== 'refresh') return res.status(401).json({ error: 'Invalid token type' });
    const user = await User.findById(payload.sub);
    if (!user || !user.active) return res.status(401).json({ error: 'User inactive or not found' });
    res.json(issueTokens(user));
  } catch {
    return res.status(401).json({ error: 'Invalid or expired refresh token' });
  }
});

app.get('/api/auth/me', requireAuth, async (req, res) => {
  const user = await User.findById(req.userId).select('-passwordHash');
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json({
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      favoriteRestaurantIds: user.favoriteRestaurantIds || [],
    },
  });
});

app.post('/api/auth/logout', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/coupons/public', async (_req, res) => {
  const coupons = await Coupon.find({ active: true, expiresAt: { $gt: new Date() } })
    .select('code title discountType value minOrderAmount expiresAt')
    .limit(20);
  res.json({ coupons });
});

app.post('/api/coupons/validate', requireAuth, async (req, res) => {
  const schema = z.object({ code: z.string().trim().min(1), subtotal: z.number().min(0) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const coupon = await Coupon.findOne({ code: parsed.data.code.toUpperCase(), active: true });
  if (!coupon || coupon.expiresAt <= new Date()) return res.status(404).json({ error: 'Coupon expired or invalid' });
  if (parsed.data.subtotal < coupon.minOrderAmount) {
    return res.status(400).json({ error: `Minimum order $${coupon.minOrderAmount.toFixed(2)} required` });
  }
  res.json({ coupon });
});


// Catalog
app.get('/api/categories', async (_req, res) => {
  const categories = await Category.find({ active: true }).sort({ sortOrder: 1 });
  res.json({ categories });
});

app.get('/api/restaurants', async (req, res) => {
  const filter = { approvalStatus: 'approved' };
  if (typeof req.query.search === 'string' && req.query.search.trim()) {
    filter.name = new RegExp(req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  }
  const restaurants = await Restaurant.find(filter).limit(50);
  res.json({ restaurants });
});

app.get('/api/products', async (req, res) => {
  const filter = { isAvailable: true };
  if (typeof req.query.categoryId === 'string' && req.query.categoryId) {
    filter.categoryId = req.query.categoryId;
  }
  if (typeof req.query.restaurantId === 'string' && req.query.restaurantId) {
    filter.restaurantId = req.query.restaurantId;
  }
  if (typeof req.query.search === 'string' && req.query.search.trim()) {
    filter.name = new RegExp(req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  }
  const products = await Product.find(filter).sort({ isPopular: -1 }).limit(100);
  res.json({ products });
});

// Orders
app.post('/api/orders', requireAuth, async (req, res) => {
  const schema = z.object({
    restaurantId: z.string(),
    items: z.array(z.object({ productId: z.string(), quantity: z.number().int().min(1).max(20) })).min(1),
    paymentMethod: z.enum(['cod', 'evc_plus', 'zaad', 'sahal', 'edahab', 'card', 'wallet']),
    paymentPhone: z.string().trim().max(24).optional().nullable(),
    couponCode: z.string().optional().nullable(),
    deliveryAddress: z.object({
      label: z.string(),
      city: z.string().trim().min(2).max(80),
      neighborhood: z.string().trim().min(2).max(120),
      nearbyPlace: z.string().trim().min(2).max(120),
      landmark: z.string().trim().min(2).max(160),
      instructions: z.string().optional(),
    }),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  const restaurant = await Restaurant.findById(parsed.data.restaurantId);
  if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });
  const settings = (await AppSettings.findOne()) || { taxRate: 0.08, freeDeliveryThreshold: 45, driverBasePayout: 4.5 };

  let subtotal = 0;
  const resolvedItems = [];
  for (const item of parsed.data.items) {
    const product = await Product.findOne({ _id: item.productId, restaurantId: restaurant._id, isAvailable: true });
    if (!product) return res.status(400).json({ error: 'Unavailable item in cart' });
    const lineTotal = Math.round(product.price * item.quantity * 100) / 100;
    subtotal += lineTotal;
    resolvedItems.push({ productId: product._id, name: product.name, unitPrice: product.price, quantity: item.quantity, lineTotal });
  }

  let deliveryFee = subtotal >= settings.freeDeliveryThreshold ? 0 : restaurant.deliveryFee;
  let discount = 0;
  if (parsed.data.couponCode) {
    const coupon = await Coupon.findOne({ code: parsed.data.couponCode.toUpperCase(), active: true });
    if (coupon && coupon.expiresAt > new Date() && subtotal >= coupon.minOrderAmount) {
      if (coupon.discountType === 'free_delivery') deliveryFee = 0;
      else if (coupon.discountType === 'percent') discount = Math.round(((subtotal * coupon.value) / 100) * 100) / 100;
      else discount = Math.min(coupon.value, subtotal);
      coupon.usageCount += 1;
      await coupon.save();
    }
  }

  const tax = Math.round(Math.max(0, subtotal - discount) * settings.taxRate * 100) / 100;
  const total = Math.round((Math.max(0, subtotal - discount) + deliveryFee + tax) * 100) / 100;
  const orderNumber = `FF-${Date.now().toString().slice(-6)}`;

  const order = await Order.create({
    orderNumber,
    customerId: req.userId,
    restaurantId: restaurant._id,
    items: resolvedItems,
    subtotal,
    discount,
    deliveryFee,
    tax,
    total,
    commissionAmount: Math.round(subtotal * restaurant.commissionRate * 100) / 100,
    restaurantPayout: Math.round(subtotal * (1 - restaurant.commissionRate) * 100) / 100,
    driverPayout: settings.driverBasePayout,
    couponCode: parsed.data.couponCode || undefined,
    deliveryAddress: parsed.data.deliveryAddress,
    paymentMethod: parsed.data.paymentMethod,
    paymentPhone: parsed.data.paymentPhone || undefined,
    paymentStatus: parsed.data.paymentMethod === 'cod' ? 'pending' : 'paid',
    timeline: [{ status: 'pending', label: 'Order placed', actorRole: req.userRole, timestamp: new Date() }],
  });

  await Payment.create({
    orderId: order._id,
    customerId: req.userId,
    method: parsed.data.paymentMethod,
    paymentPhone: parsed.data.paymentPhone || undefined,
    amount: total,
    status: order.paymentStatus,
    providerRef: `FFPAY-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
  });

  await Notification.create({
    userId: req.userId,
    title: `Order ${orderNumber} placed`,
    message: `Sent to ${restaurant.name}`,
    orderId: order._id,
  });

  io.to(`user:${req.userId}`).to('role:admin').to('role:restaurant').emit('order:created', order);
  res.status(201).json({ order });
});

app.get('/api/users/orders', requireAuth, async (req, res) => {
  const orders = await Order.find({ customerId: req.userId }).sort({ createdAt: -1 }).limit(50);
  res.json({ orders });
});

app.post('/api/orders/:id/cancel', requireAuth, async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (order.customerId.toString() !== req.userId && req.userRole !== 'admin') {
    return res.status(403).json({ error: 'Forbidden' });
  }
  if (!['pending', 'confirmed'].includes(order.status)) {
    return res.status(400).json({ error: 'Order can no longer be cancelled' });
  }
  order.status = 'cancelled';
  order.cancelReason = typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 200) : 'Cancelled by customer';
  order.timeline.push({ status: 'cancelled', label: 'Order cancelled', actorRole: req.userRole, timestamp: new Date() });
  await order.save();
  io.to(`user:${order.customerId}`).to('role:admin').to('role:restaurant').emit('order:updated', order);
  res.json({ order });
});

app.put('/api/orders/:id/status', requireRole('restaurant', 'driver', 'admin'), async (req, res) => {
  const schema = z.object({
    status: z.enum(['confirmed', 'preparing', 'ready', 'picked_up', 'out_for_delivery', 'delivered', 'rejected']),
    note: z.string().max(200).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  order.status = parsed.data.status;
  order.timeline.push({
    status: parsed.data.status,
    label: `Order ${parsed.data.status.replace(/_/g, ' ')}`,
    actorRole: req.userRole,
    note: parsed.data.note,
    timestamp: new Date(),
  });
  if (parsed.data.status === 'delivered') order.paymentStatus = 'paid';
  await order.save();
  io.to(`user:${order.customerId}`).to('role:admin').to('role:restaurant').to('role:driver').emit('order:updated', order);
  res.json({ order });
});

app.get('/api/users/addresses', requireAuth, async (req, res) => {
  const addresses = await Address.find({ userId: req.userId }).sort({ isDefault: -1, createdAt: -1 });
  res.json({ addresses });
});

app.post('/api/users/addresses', requireAuth, async (req, res) => {
  const schema = z.object({
    label: z.string().trim().min(1).max(40),
    city: z.string().trim().min(2).max(80),
    neighborhood: z.string().trim().min(2).max(120),
    nearbyPlace: z.string().trim().min(2).max(120),
    landmark: z.string().trim().min(2).max(160),
    instructions: z.string().max(200).optional(),
    isDefault: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  if (parsed.data.isDefault) {
    await Address.updateMany({ userId: req.userId }, { isDefault: false });
  }
  const address = await Address.create({ userId: req.userId, ...parsed.data });
  res.status(201).json({ address });
});

app.delete('/api/users/addresses/:id', requireAuth, async (req, res) => {
  const deleted = await Address.findOneAndDelete({ _id: req.params.id, userId: req.userId });
  if (!deleted) return res.status(404).json({ error: 'Address not found' });
  res.json({ ok: true });
});

app.post('/api/users/favorites/:restaurantId', requireAuth, async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) return res.status(404).json({ error: 'User not found' });
  const targetId = req.params.restaurantId;
  const idx = user.favoriteRestaurantIds.findIndex((id) => id.toString() === targetId);
  if (idx >= 0) user.favoriteRestaurantIds.splice(idx, 1);
  else user.favoriteRestaurantIds.push(targetId);
  await user.save();
  res.json({ favoriteRestaurantIds: user.favoriteRestaurantIds });
});

app.get('/api/users/notifications', requireAuth, async (req, res) => {
  const notifications = await Notification.find({ userId: req.userId }).sort({ createdAt: -1 }).limit(30);
  res.json({ notifications });
});

app.post('/api/users/notifications/read-all', requireAuth, async (req, res) => {
  await Notification.updateMany({ userId: req.userId, read: false }, { read: true });
  res.json({ ok: true });
});

app.get('/api/reviews', async (req, res) => {
  const filter = req.query.restaurantId ? { restaurantId: req.query.restaurantId } : {};
  const reviews = await Review.find(filter).sort({ createdAt: -1 }).limit(50);
  res.json({ reviews });
});

app.post('/api/reviews', requireAuth, async (req, res) => {
  const schema = z.object({
    orderId: z.string(),
    restaurantRating: z.number().int().min(1).max(5),
    driverRating: z.number().int().min(1).max(5).optional(),
    comment: z.string().trim().min(2).max(500),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const order = await Order.findById(parsed.data.orderId);
  if (!order || order.customerId.toString() !== req.userId) return res.status(404).json({ error: 'Order not found' });
  if (order.status !== 'delivered') return res.status(400).json({ error: 'Only delivered orders can be reviewed' });
  const review = await Review.create({
    orderId: order._id,
    customerId: req.userId,
    restaurantId: order.restaurantId,
    driverId: order.driverId,
    restaurantRating: parsed.data.restaurantRating,
    driverRating: parsed.data.driverRating,
    comment: parsed.data.comment,
  });
  order.customerRated = true;
  await order.save();
  res.status(201).json({ review });
});

app.get('/api/support', requireAuth, async (req, res) => {
  const filter = req.userRole === 'admin' ? {} : { userId: req.userId };
  const tickets = await SupportTicket.find(filter).sort({ createdAt: -1 });
  res.json({ tickets });
});

app.post('/api/support', requireAuth, async (req, res) => {
  const schema = z.object({
    subject: z.string().trim().min(3).max(120),
    message: z.string().trim().min(5).max(1000),
    orderId: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const ticket = await SupportTicket.create({ userId: req.userId, ...parsed.data });
  res.status(201).json({ ticket });
});

app.use('/api', createPartnerAdminRouter({ io, requireAuth, requireRole }));

app.use((err, _req, res, _next) => {
  console.error('Unhandled API error:', err.message);
  res.status(500).json({ error: 'Internal server error' });
});

connectMongoDB()
  .then(() => server.listen(PORT, '0.0.0.0', () => console.log(`FoodFuse MongoDB API listening on :${PORT}`)))
  .catch((err) => {
    console.error('MongoDB startup error:', err.message);
    process.exit(1);
  });
