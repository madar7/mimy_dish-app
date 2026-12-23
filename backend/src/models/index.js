import mongoose from 'mongoose';

const { Schema } = mongoose;

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, index: true },
    phone: { type: String, required: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['customer', 'restaurant', 'driver', 'admin'], default: 'customer', index: true },
    restaurantId: { type: Schema.Types.ObjectId, ref: 'Restaurant' },
    driverId: { type: Schema.Types.ObjectId, ref: 'Driver' },
    favoriteRestaurantIds: [{ type: Schema.Types.ObjectId, ref: 'Restaurant' }],
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const addressSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    label: { type: String, required: true },
    city: { type: String, required: true },
    neighborhood: { type: String, required: true },
    nearbyPlace: { type: String, required: true },
    landmark: { type: String, required: true },
    instructions: String,
    lat: Number,
    lng: Number,
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const categorySchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true },
    description: String,
    imageUrl: String,
    sortOrder: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const restaurantSchema = new Schema(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true },
    description: String,
    cuisine: { type: String, required: true },
    address: { type: String, required: true },
    city: { type: String, required: true },
    phone: { type: String, required: true },
    coverImage: String,
    logoUrl: String,
    openingHours: String,
    isOpen: { type: Boolean, default: true },
    approvalStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
    rating: { type: Number, default: 5.0 },
    reviewCount: { type: Number, default: 0 },
    deliveryTimeMin: { type: Number, default: 25 },
    deliveryFee: { type: Number, default: 2.99 },
    minOrderAmount: { type: Number, default: 12 },
    commissionRate: { type: Number, default: 0.14 },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], default: [0, 0] },
    },
  },
  { timestamps: true }
);
restaurantSchema.index({ location: '2dsphere' });

const productSchema = new Schema(
  {
    restaurantId: { type: Schema.Types.ObjectId, ref: 'Restaurant', required: true, index: true },
    categoryId: { type: Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: String,
    price: { type: Number, required: true, min: 0 },
    imageUrl: String,
    isAvailable: { type: Boolean, default: true },
    isPopular: { type: Boolean, default: false, index: true },
    prepTimeMin: { type: Number, default: 12 },
    dietaryTags: [String],
  },
  { timestamps: true }
);

const driverSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    name: { type: String, required: true },
    phone: { type: String, required: true },
    vehicleType: { type: String, enum: ['bike', 'scooter', 'car'], default: 'scooter' },
    plateNumber: String,
    isOnline: { type: Boolean, default: false, index: true },
    isVerified: { type: Boolean, default: false },
    rating: { type: Number, default: 5.0 },
    completedDeliveries: { type: Number, default: 0 },
    totalEarnings: { type: Number, default: 0 },
    currentLat: Number,
    currentLng: Number,
    activeOrderId: { type: Schema.Types.ObjectId, ref: 'Order' },
  },
  { timestamps: true }
);

const cartSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    items: [
      {
        productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
        restaurantId: { type: Schema.Types.ObjectId, ref: 'Restaurant', required: true },
        quantity: { type: Number, required: true, min: 1, max: 20 },
        notes: String,
      },
    ],
  },
  { timestamps: true }
);

const orderSchema = new Schema(
  {
    orderNumber: { type: String, required: true, unique: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    restaurantId: { type: Schema.Types.ObjectId, ref: 'Restaurant', required: true, index: true },
    driverId: { type: Schema.Types.ObjectId, ref: 'Driver', index: true },
    items: [
      {
        productId: { type: Schema.Types.ObjectId, ref: 'Product' },
        name: String,
        unitPrice: Number,
        quantity: Number,
        lineTotal: Number,
      },
    ],
    subtotal: Number,
    discount: { type: Number, default: 0 },
    deliveryFee: Number,
    tax: Number,
    total: Number,
    commissionAmount: Number,
    restaurantPayout: Number,
    driverPayout: Number,
    couponCode: String,
    scheduledFor: String,
    restaurantPhone: String,
    deliveryAddress: {
      label: String,
      city: String,
      neighborhood: String,
      nearbyPlace: String,
      landmark: String,
      instructions: String,
      lat: Number,
      lng: Number,
    },
    paymentMethod: { type: String, enum: ['cod', 'evc_plus', 'zaad', 'sahal', 'edahab', 'card', 'wallet'], required: true },
    paymentPhone: String,
    paymentStatus: { type: String, enum: ['pending', 'authorized', 'paid', 'refunded', 'failed'], default: 'pending' },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'preparing', 'ready', 'picked_up', 'out_for_delivery', 'delivered', 'cancelled', 'rejected'],
      default: 'pending',
      index: true,
    },
    timeline: [{ status: String, label: String, actorRole: String, note: String, timestamp: Date }],
    customerRated: { type: Boolean, default: false },
    cancelReason: String,
  },
  { timestamps: true }
);

const paymentSchema = new Schema(
  {
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    method: { type: String, enum: ['cod', 'evc_plus', 'zaad', 'sahal', 'edahab', 'card', 'wallet'], required: true },
    paymentPhone: String,
    amount: { type: Number, required: true },
    currency: { type: String, default: 'USD' },
    status: { type: String, enum: ['pending', 'authorized', 'paid', 'refunded', 'failed'], default: 'pending' },
    providerRef: { type: String, unique: true, sparse: true },
    webhookVerified: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const reviewSchema = new Schema(
  {
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, unique: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    restaurantId: { type: Schema.Types.ObjectId, ref: 'Restaurant', required: true, index: true },
    driverId: { type: Schema.Types.ObjectId, ref: 'Driver' },
    restaurantRating: { type: Number, min: 1, max: 5, required: true },
    driverRating: { type: Number, min: 1, max: 5 },
    comment: { type: String, required: true, maxlength: 500 },
  },
  { timestamps: true }
);

const couponSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true },
    title: String,
    discountType: { type: String, enum: ['percent', 'fixed', 'free_delivery'], required: true },
    value: { type: Number, required: true },
    minOrderAmount: { type: Number, default: 0 },
    maxDiscount: Number,
    usageCount: { type: Number, default: 0 },
    usageLimit: { type: Number, default: 500 },
    active: { type: Boolean, default: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

const notificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: String,
    message: String,
    orderId: { type: Schema.Types.ObjectId, ref: 'Order' },
    read: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const deliveryAssignmentSchema = new Schema(
  {
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    driverId: { type: Schema.Types.ObjectId, ref: 'Driver', required: true, index: true },
    status: { type: String, enum: ['offered', 'accepted', 'rejected', 'picked_up', 'delivered'], default: 'offered' },
    payout: Number,
  },
  { timestamps: true }
);

const transactionSchema = new Schema(
  {
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true },
    type: { type: String, enum: ['order_payment', 'restaurant_payout', 'driver_payout', 'platform_commission', 'refund'] },
    amount: { type: Number, required: true },
    recipientRole: String,
    recipientId: String,
    description: String,
  },
  { timestamps: true }
);

const supportTicketSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order' },
    subject: { type: String, required: true },
    message: { type: String, required: true },
    status: { type: String, enum: ['open', 'in_progress', 'resolved'], default: 'open' },
    adminReply: String,
  },
  { timestamps: true }
);

const appSettingsSchema = new Schema(
  {
    platformName: { type: String, default: 'FoodFuse' },
    defaultDeliveryFee: { type: Number, default: 2.99 },
    freeDeliveryThreshold: { type: Number, default: 45 },
    defaultCommissionRate: { type: Number, default: 0.14 },
    taxRate: { type: Number, default: 0.08 },
    driverBasePayout: { type: Number, default: 4.5 },
    currency: { type: String, default: 'USD' },
    sosExchangeRate: { type: Number, default: 27000 },
    codEnabled: { type: Boolean, default: true },
    onlinePaymentEnabled: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const User = mongoose.model('User', userSchema);
export const Address = mongoose.model('Address', addressSchema);
export const Category = mongoose.model('Category', categorySchema);
export const Restaurant = mongoose.model('Restaurant', restaurantSchema);
export const Product = mongoose.model('Product', productSchema);
export const Driver = mongoose.model('Driver', driverSchema);
export const Cart = mongoose.model('Cart', cartSchema);
export const Order = mongoose.model('Order', orderSchema);
export const Payment = mongoose.model('Payment', paymentSchema);
export const Review = mongoose.model('Review', reviewSchema);
export const Coupon = mongoose.model('Coupon', couponSchema);
export const Notification = mongoose.model('Notification', notificationSchema);
export const DeliveryAssignment = mongoose.model('DeliveryAssignment', deliveryAssignmentSchema);
export const Transaction = mongoose.model('Transaction', transactionSchema);
export const SupportTicket = mongoose.model('SupportTicket', supportTicketSchema);
export const AppSettings = mongoose.model('AppSettings', appSettingsSchema);
