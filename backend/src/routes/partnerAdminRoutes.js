import express from 'express';
import { z } from 'zod';
import {
  AppSettings,
  Category,
  Coupon,
  DeliveryAssignment,
  Driver,
  Notification,
  Order,
  Product,
  Restaurant,
  Review,
  SupportTicket,
  Transaction,
  User,
} from '../models/index.js';

function csvCell(value) {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function slugify(value) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function createPartnerAdminRouter({ io, requireAuth, requireRole }) {
  const router = express.Router();

  // ---------------- RESTAURANT OWNER ROUTES ----------------
  router.get('/restaurant/dashboard', requireRole('restaurant', 'admin'), async (req, res) => {
    const query = req.userRole === 'admin' ? {} : { ownerId: req.userId };
    const restaurant = await Restaurant.findOne(query);
    if (!restaurant) return res.json({ restaurant: null, products: [], orders: [], stats: { revenue: 0, orderCount: 0, pendingCount: 0 } });

    const [products, orders] = await Promise.all([
      Product.find({ restaurantId: restaurant._id }).sort({ createdAt: -1 }),
      Order.find({ restaurantId: restaurant._id }).sort({ createdAt: -1 }).limit(100),
    ]);

    const deliveredOrders = orders.filter((o) => o.status === 'delivered');
    const revenue = deliveredOrders.reduce((sum, o) => sum + (o.restaurantPayout || 0), 0);
    const pendingCount = orders.filter((o) => ['pending', 'confirmed', 'preparing'].includes(o.status)).length;

    res.json({
      restaurant,
      products,
      orders,
      stats: {
        revenue: Math.round(revenue * 100) / 100,
        orderCount: orders.length,
        pendingCount,
      },
    });
  });

  router.post('/restaurants', requireRole('restaurant', 'admin'), async (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      cuisine: z.string().trim().min(2).max(80),
      description: z.string().max(400).optional(),
      address: z.string().trim().min(3).max(160),
      city: z.string().trim().min(2).max(80),
      phone: z.string().trim().min(5).max(30),
      openingHours: z.string().max(80).optional(),
      deliveryFee: z.number().min(0).max(50).optional(),
      deliveryTimeMin: z.number().int().min(5).max(180).optional(),
      coverImage: z.string().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

    const slug = `${slugify(parsed.data.name)}-${Date.now().toString().slice(-4)}`;
    const restaurant = await Restaurant.create({
      ...parsed.data,
      slug,
      ownerId: req.userId,
      approvalStatus: req.userRole === 'admin' ? 'approved' : 'pending',
    });

    await User.findByIdAndUpdate(req.userId, { restaurantId: restaurant._id });
    io.to('role:admin').emit('restaurant:updated', restaurant);
    res.status(201).json({ restaurant });
  });

  router.put('/restaurants/:id', requireRole('restaurant', 'admin'), async (req, res) => {
    const restaurant = await Restaurant.findById(req.params.id);
    if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });
    if (req.userRole !== 'admin' && restaurant.ownerId.toString() !== req.userId) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const schema = z.object({
      name: z.string().trim().min(2).max(100).optional(),
      cuisine: z.string().trim().min(2).max(80).optional(),
      description: z.string().max(400).optional(),
      address: z.string().trim().min(3).max(160).optional(),
      city: z.string().trim().min(2).max(80).optional(),
      phone: z.string().trim().min(5).max(30).optional(),
      openingHours: z.string().max(80).optional(),
      isOpen: z.boolean().optional(),
      deliveryFee: z.number().min(0).max(50).optional(),
      deliveryTimeMin: z.number().int().min(5).max(180).optional(),
      coverImage: z.string().max(300).optional(),
      logoUrl: z.string().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

    Object.assign(restaurant, parsed.data);
    await restaurant.save();
    io.emit('restaurant:updated', restaurant);
    res.json({ restaurant });
  });

  router.post('/products', requireRole('restaurant', 'admin'), async (req, res) => {
    const schema = z.object({
      restaurantId: z.string(),
      categoryId: z.string(),
      name: z.string().trim().min(2).max(100),
      description: z.string().max(400).optional(),
      price: z.number().positive().max(1000),
      imageUrl: z.string().max(300).optional(),
      isAvailable: z.boolean().optional(),
      isPopular: z.boolean().optional(),
      prepTimeMin: z.number().int().min(1).max(120).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

    const restaurant = await Restaurant.findById(parsed.data.restaurantId);
    if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });
    if (req.userRole !== 'admin' && restaurant.ownerId.toString() !== req.userId) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const product = await Product.create(parsed.data);
    io.emit('catalog:updated', { type: 'product:created', productId: product._id });
    res.status(201).json({ product });
  });

  router.put('/products/:id', requireRole('restaurant', 'admin'), async (req, res) => {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ error: 'Product not found' });

    const restaurant = await Restaurant.findById(product.restaurantId);
    if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });
    if (req.userRole !== 'admin' && restaurant.ownerId.toString() !== req.userId) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const schema = z.object({
      name: z.string().trim().min(2).max(100).optional(),
      description: z.string().max(400).optional(),
      price: z.number().positive().max(1000).optional(),
      imageUrl: z.string().max(300).optional(),
      isAvailable: z.boolean().optional(),
      isPopular: z.boolean().optional(),
      prepTimeMin: z.number().int().min(1).max(120).optional(),
      categoryId: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

    Object.assign(product, parsed.data);
    await product.save();
    io.emit('catalog:updated', { type: 'product:updated', productId: product._id });
    res.json({ product });
  });

  router.delete('/products/:id', requireRole('restaurant', 'admin'), async (req, res) => {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ error: 'Product not found' });

    const restaurant = await Restaurant.findById(product.restaurantId);
    if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });
    if (req.userRole !== 'admin' && restaurant.ownerId.toString() !== req.userId) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    await product.deleteOne();
    io.emit('catalog:updated', { type: 'product:deleted', productId: req.params.id });
    res.json({ ok: true });
  });

  // ---------------- DELIVERY DRIVER ROUTES ----------------
  router.get('/drivers/me', requireRole('driver', 'admin'), async (req, res) => {
    let driver = await Driver.findOne({ userId: req.userId });
    if (!driver && req.userRole === 'driver') {
      const user = await User.findById(req.userId);
      if (user) {
        driver = await Driver.create({ userId: user._id, name: user.name, phone: user.phone });
        user.driverId = driver._id;
        await user.save();
      }
    }
    if (!driver) return res.json({ driver: null, activeOrder: null, history: [] });

    const [activeOrder, history] = await Promise.all([
      driver.activeOrderId ? Order.findById(driver.activeOrderId) : Promise.resolve(null),
      Order.find({ driverId: driver._id, status: 'delivered' }).sort({ updatedAt: -1 }).limit(30),
    ]);

    res.json({ driver, activeOrder, history });
  });

  router.post('/drivers/availability', requireRole('driver'), async (req, res) => {
    const schema = z.object({ isOnline: z.boolean() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

    const driver = await Driver.findOneAndUpdate(
      { userId: req.userId },
      { isOnline: parsed.data.isOnline },
      { new: true }
    );
    if (!driver) return res.status(404).json({ error: 'Driver profile not found' });
    res.json({ driver });
  });

  router.get('/drivers/available', requireRole('driver', 'admin'), async (_req, res) => {
    const orders = await Order.find({
      status: { $in: ['ready', 'confirmed', 'preparing'] },
      $or: [{ driverId: { $exists: false } }, { driverId: null }],
    })
      .sort({ createdAt: -1 })
      .limit(40);
    res.json({ orders });
  });

  router.post('/deliveries/:orderId/accept', requireRole('driver'), async (req, res) => {
    const driver = await Driver.findOne({ userId: req.userId });
    if (!driver) return res.status(404).json({ error: 'Driver profile not found' });
    if (!driver.isOnline) return res.status(400).json({ error: 'Go online to accept deliveries' });
    if (driver.activeOrderId) return res.status(400).json({ error: 'Complete your active delivery first' });

    const order = await Order.findOne({
      _id: req.params.orderId,
      $or: [{ driverId: { $exists: false } }, { driverId: null }],
    });
    if (!order) return res.status(409).json({ error: 'Order already assigned or not found' });

    order.driverId = driver._id;
    order.timeline.push({
      status: order.status,
      label: `Driver ${driver.name} assigned`,
      actorRole: 'driver',
      timestamp: new Date(),
    });
    await order.save();

    driver.activeOrderId = order._id;
    await driver.save();

    await DeliveryAssignment.create({
      orderId: order._id,
      driverId: driver._id,
      status: 'accepted',
      payout: order.driverPayout || 4.5,
    });

    io.to(`user:${order.customerId}`).to('role:admin').to('role:restaurant').to('role:driver').emit('order:updated', order);
    res.json({ order, driver });
  });

  router.put('/deliveries/:orderId/status', requireRole('driver', 'admin'), async (req, res) => {
    const schema = z.object({
      status: z.enum(['picked_up', 'out_for_delivery', 'delivered']),
      note: z.string().max(200).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

    const order = await Order.findById(req.params.orderId);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    const driver = order.driverId ? await Driver.findById(order.driverId) : null;
    if (req.userRole === 'driver' && (!driver || driver.userId.toString() !== req.userId)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    order.status = parsed.data.status;
    order.timeline.push({
      status: parsed.data.status,
      label: `Order ${parsed.data.status.replace(/_/g, ' ')}`,
      actorRole: req.userRole,
      note: parsed.data.note,
      timestamp: new Date(),
    });

    if (parsed.data.status === 'delivered') {
      order.paymentStatus = 'paid';
      if (driver) {
        const payout = order.driverPayout || 4.5;
        driver.completedDeliveries += 1;
        driver.totalEarnings = Math.round((driver.totalEarnings + payout) * 100) / 100;
        driver.activeOrderId = undefined;
        await driver.save();

        await Transaction.create([
          {
            orderId: order._id,
            type: 'driver_payout',
            amount: payout,
            recipientRole: 'driver',
            recipientId: driver._id.toString(),
            description: `Delivery payout for ${order.orderNumber}`,
          },
          {
            orderId: order._id,
            type: 'restaurant_payout',
            amount: order.restaurantPayout || 0,
            recipientRole: 'restaurant',
            recipientId: order.restaurantId.toString(),
            description: `Restaurant payout for ${order.orderNumber}`,
          },
          {
            orderId: order._id,
            type: 'platform_commission',
            amount: order.commissionAmount || 0,
            recipientRole: 'admin',
            recipientId: 'platform',
            description: `Commission for ${order.orderNumber}`,
          },
        ]);
      }
    }

    await order.save();
    await Notification.create({
      userId: order.customerId,
      title: `Order ${order.orderNumber} updated`,
      message: `Status is now ${order.status.replace(/_/g, ' ')}.`,
      orderId: order._id,
    });
    io.to(`user:${order.customerId}`).to('role:admin').to('role:restaurant').to('role:driver').emit('order:updated', order);
    res.json({ order, driver });
  });

  // ---------------- ADMIN ROUTES ----------------
  router.get('/admin/dashboard', requireRole('admin'), async (_req, res) => {
    const [
      totalCustomers,
      totalRestaurants,
      totalDrivers,
      orders,
      pendingRestaurants,
      openTickets,
    ] = await Promise.all([
      User.countDocuments({ role: 'customer' }),
      Restaurant.countDocuments(),
      Driver.countDocuments(),
      Order.find().select('status total commissionAmount'),
      Restaurant.countDocuments({ approvalStatus: 'pending' }),
      SupportTicket.countDocuments({ status: { $ne: 'resolved' } }),
    ]);

    const pendingOrders = orders.filter((o) => ['pending', 'confirmed', 'preparing', 'ready', 'picked_up', 'out_for_delivery'].includes(o.status)).length;
    const completedOrders = orders.filter((o) => o.status === 'delivered').length;
    const cancelledOrders = orders.filter((o) => ['cancelled', 'rejected'].includes(o.status)).length;
    const totalRevenue = Math.round(
      orders.filter((o) => o.status === 'delivered').reduce((sum, o) => sum + (o.total || 0), 0) * 100
    ) / 100;
    const totalCommission = Math.round(
      orders.filter((o) => o.status === 'delivered').reduce((sum, o) => sum + (o.commissionAmount || 0), 0) * 100
    ) / 100;

    res.json({
      stats: {
        totalCustomers,
        totalRestaurants,
        totalDrivers,
        totalOrders: orders.length,
        pendingOrders,
        completedOrders,
        cancelledOrders,
        totalRevenue,
        totalCommission,
        pendingRestaurants,
        openTickets,
      },
    });
  });

  router.get('/admin/users', requireRole('admin'), async (_req, res) => {
    const users = await User.find().select('-passwordHash').sort({ createdAt: -1 }).limit(100);
    res.json({ users });
  });

  router.put('/admin/users/:id', requireRole('admin'), async (req, res) => {
    const schema = z.object({ active: z.boolean() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
    const user = await User.findByIdAndUpdate(req.params.id, { active: parsed.data.active }, { new: true }).select('-passwordHash');
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ user });
  });

  router.get('/admin/restaurants', requireRole('admin'), async (_req, res) => {
    const restaurants = await Restaurant.find().sort({ createdAt: -1 }).limit(100);
    res.json({ restaurants });
  });

  router.put('/admin/restaurants/:id/status', requireRole('admin'), async (req, res) => {
    const schema = z.object({
      approvalStatus: z.enum(['pending', 'approved', 'rejected']).optional(),
      commissionRate: z.number().min(0).max(0.5).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
    const restaurant = await Restaurant.findByIdAndUpdate(req.params.id, parsed.data, { new: true });
    if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });
    io.emit('restaurant:updated', restaurant);
    res.json({ restaurant });
  });

  router.get('/admin/drivers', requireRole('admin'), async (_req, res) => {
    const drivers = await Driver.find().sort({ createdAt: -1 }).limit(100);
    res.json({ drivers });
  });

  router.put('/admin/drivers/:id', requireRole('admin'), async (req, res) => {
    const schema = z.object({ isVerified: z.boolean() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
    const driver = await Driver.findByIdAndUpdate(req.params.id, { isVerified: parsed.data.isVerified }, { new: true });
    if (!driver) return res.status(404).json({ error: 'Driver not found' });
    res.json({ driver });
  });

  router.get('/admin/orders', requireRole('admin'), async (_req, res) => {
    const orders = await Order.find().sort({ createdAt: -1 }).limit(100);
    res.json({ orders });
  });

  router.post('/deliveries/assign', requireRole('admin'), async (req, res) => {
    const schema = z.object({ orderId: z.string(), driverId: z.string() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

    const [order, driver] = await Promise.all([
      Order.findById(parsed.data.orderId),
      Driver.findById(parsed.data.driverId),
    ]);
    if (!order || !driver) return res.status(404).json({ error: 'Order or driver not found' });

    order.driverId = driver._id;
    order.timeline.push({
      status: order.status,
      label: `Admin assigned ${driver.name}`,
      actorRole: 'admin',
      timestamp: new Date(),
    });
    await order.save();

    driver.activeOrderId = order._id;
    await driver.save();
    io.to(`user:${order.customerId}`).to('role:driver').to('role:admin').emit('order:updated', order);
    res.json({ order, driver });
  });

  router.get('/admin/coupons', requireRole('admin'), async (_req, res) => {
    const coupons = await Coupon.find().sort({ createdAt: -1 });
    res.json({ coupons });
  });

  router.post('/admin/coupons', requireRole('admin'), async (req, res) => {
    const schema = z.object({
      code: z.string().trim().min(3).max(24),
      title: z.string().trim().min(3).max(100),
      discountType: z.enum(['percent', 'fixed', 'free_delivery']),
      value: z.number().min(0).max(500),
      minOrderAmount: z.number().min(0).default(0),
      expiresAt: z.string(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
    const coupon = await Coupon.create({
      ...parsed.data,
      code: parsed.data.code.toUpperCase(),
      expiresAt: new Date(parsed.data.expiresAt),
    });
    res.status(201).json({ coupon });
  });

  router.patch('/admin/coupons/:id', requireRole('admin'), async (req, res) => {
    const schema = z.object({ active: z.boolean() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
    const coupon = await Coupon.findByIdAndUpdate(req.params.id, { active: parsed.data.active }, { new: true });
    if (!coupon) return res.status(404).json({ error: 'Coupon not found' });
    res.json({ coupon });
  });

  router.delete('/admin/coupons/:id', requireRole('admin'), async (req, res) => {
    await Coupon.findByIdAndDelete(req.params.id);
    res.json({ ok: true });
  });

  router.post('/admin/categories', requireRole('admin'), async (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(40),
      description: z.string().max(160).optional(),
      imageUrl: z.string().max(300).optional(),
      sortOrder: z.number().int().min(0).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
    const category = await Category.create({
      ...parsed.data,
      slug: slugify(parsed.data.name),
    });
    io.emit('catalog:updated', { type: 'category:created', categoryId: category._id });
    res.status(201).json({ category });
  });

  router.delete('/admin/categories/:id', requireRole('admin'), async (req, res) => {
    await Category.findByIdAndDelete(req.params.id);
    io.emit('catalog:updated', { type: 'category:deleted', categoryId: req.params.id });
    res.json({ ok: true });
  });

  router.get('/admin/settings', requireRole('admin'), async (_req, res) => {
    const settings = (await AppSettings.findOne()) || (await AppSettings.create({}));
    res.json({ settings });
  });

  router.put('/admin/settings', requireRole('admin'), async (req, res) => {
    const schema = z.object({
      defaultDeliveryFee: z.number().min(0).max(50).optional(),
      freeDeliveryThreshold: z.number().min(0).max(500).optional(),
      defaultCommissionRate: z.number().min(0).max(0.5).optional(),
      taxRate: z.number().min(0).max(0.3).optional(),
      driverBasePayout: z.number().min(0).max(50).optional(),
      codEnabled: z.boolean().optional(),
      onlinePaymentEnabled: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
    const settings = await AppSettings.findOneAndUpdate({}, parsed.data, { new: true, upsert: true });
    res.json({ settings });
  });

  router.get('/admin/reviews', requireRole('admin'), async (_req, res) => {
    const reviews = await Review.find().sort({ createdAt: -1 }).limit(100);
    res.json({ reviews });
  });

  router.delete('/admin/reviews/:id', requireRole('admin'), async (req, res) => {
    await Review.findByIdAndDelete(req.params.id);
    res.json({ ok: true });
  });

  router.get('/admin/support', requireRole('admin'), async (_req, res) => {
    const tickets = await SupportTicket.find().sort({ createdAt: -1 }).limit(100);
    res.json({ tickets });
  });

  router.put('/support/:id', requireRole('admin'), async (req, res) => {
    const schema = z.object({
      status: z.enum(['open', 'in_progress', 'resolved']),
      adminReply: z.string().max(1000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
    const ticket = await SupportTicket.findByIdAndUpdate(req.params.id, parsed.data, { new: true });
    if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
    res.json({ ticket });
  });

  router.get('/admin/reports', requireRole('admin'), async (req, res) => {
    const orders = await Order.find().sort({ createdAt: -1 }).limit(500);
    if (req.query.format === 'csv') {
      const header = ['Order Number', 'Status', 'Payment', 'Subtotal', 'Discount', 'Delivery Fee', 'Tax', 'Total', 'Commission', 'Created At'].join(',');
      const rows = orders.map((o) =>
        [
          csvCell(o.orderNumber),
          csvCell(o.status),
          csvCell(o.paymentMethod),
          csvCell(o.subtotal),
          csvCell(o.discount),
          csvCell(o.deliveryFee),
          csvCell(o.tax),
          csvCell(o.total),
          csvCell(o.commissionAmount),
          csvCell(o.createdAt?.toISOString() || ''),
        ].join(',')
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="foodfuse-orders-report.csv"');
      return res.send([header, ...rows].join('\n'));
    }
    res.json({ generatedAt: new Date().toISOString(), count: orders.length, orders });
  });

  // Require auth sanity check helper for future mounted routes
  router.get('/health/partner', requireAuth, (req, res) => {
    res.json({ ok: true, role: req.userRole });
  });

  return router;
}
