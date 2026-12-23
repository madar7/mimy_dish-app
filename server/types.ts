export type UserRole = 'customer' | 'restaurant' | 'driver' | 'admin';

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'ready'
  | 'picked_up'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'rejected';

export type PaymentMethod =
  | 'cod'
  | 'evc_plus'
  | 'zaad'
  | 'sahal'
  | 'edahab'
  | 'card'
  | 'wallet';
export type PaymentStatus = 'pending' | 'authorized' | 'paid' | 'refunded' | 'failed';

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  role: UserRole;
  avatarUrl?: string;
  restaurantId?: string;
  driverId?: string;
  favoriteRestaurantIds: string[];
  pushTokens?: string[];
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export type PublicUser = Omit<User, 'passwordHash'>;

export interface Address {
  id: string;
  userId: string;
  label: string;
  city: string;
  neighborhood: string;
  nearbyPlace: string;
  landmark: string;
  street?: string;
  instructions?: string;
  lat: number;
  lng: number;
  isDefault: boolean;
  createdAt: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  sortOrder: number;
  active: boolean;
}

export interface Restaurant {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  description: string;
  cuisine: string;
  address: string;
  city: string;
  phone: string;
  coverImage: string;
  logoText: string;
  logoUrl?: string;
  openingHours: string;
  isOpen: boolean;
  approvalStatus: 'pending' | 'approved' | 'rejected';
  rating: number;
  reviewCount: number;
  deliveryTimeMin: number;
  deliveryFee: number;
  minOrderAmount: number;
  commissionRate: number;
  lat: number;
  lng: number;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  restaurantId: string;
  categoryId: string;
  name: string;
  description: string;
  price: number;
  compareAtPrice?: number;
  imageUrl?: string;
  isAvailable: boolean;
  isPopular: boolean;
  prepTimeMin: number;
  dietaryTags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Driver {
  id: string;
  userId: string;
  name: string;
  phone: string;
  vehicleType: 'bike' | 'scooter' | 'car';
  plateNumber: string;
  isOnline: boolean;
  isVerified: boolean;
  rating: number;
  reviewCount: number;
  completedDeliveries: number;
  totalEarnings: number;
  currentLat: number;
  currentLng: number;
  activeOrderId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CartItem {
  productId: string;
  restaurantId: string;
  name: string;
  price: number;
  quantity: number;
  imageUrl?: string;
  notes?: string;
}

export interface Cart {
  userId: string;
  items: CartItem[];
  updatedAt: string;
}

export interface OrderItem {
  productId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  notes?: string;
}

export interface OrderTimelineEvent {
  status: OrderStatus;
  label: string;
  timestamp: string;
  actorRole: UserRole | 'system';
  note?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  restaurantId: string;
  restaurantName: string;
  restaurantPhone?: string;
  driverId?: string | null;
  driverName?: string | null;
  driverPhone?: string | null;
  items: OrderItem[];
  subtotal: number;
  discount: number;
  deliveryFee: number;
  tax: number;
  total: number;
  commissionAmount: number;
  restaurantPayout: number;
  driverPayout: number;
  couponCode?: string | null;
  scheduledFor?: string | null;
  deliveryAddress: {
    label: string;
    city: string;
    neighborhood: string;
    nearbyPlace: string;
    landmark: string;
    street?: string;
    instructions?: string;
    lat: number;
    lng: number;
  };
  paymentMethod: PaymentMethod;
  paymentPhone?: string;
  paymentStatus: PaymentStatus;
  status: OrderStatus;
  progressStep: number;
  cancelReason?: string | null;
  customerRated: boolean;
  timeline: OrderTimelineEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface Payment {
  id: string;
  orderId: string;
  customerId: string;
  method: PaymentMethod;
  paymentPhone?: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  providerRef: string;
  providerMode?: 'live' | 'sandbox';
  ussdHint?: string | null;
  webhookVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DeliveryAssignment {
  id: string;
  orderId: string;
  driverId: string;
  status: 'offered' | 'accepted' | 'rejected' | 'picked_up' | 'delivered';
  payout: number;
  createdAt: string;
  updatedAt: string;
}

export interface Transaction {
  id: string;
  orderId: string;
  type: 'order_payment' | 'restaurant_payout' | 'driver_payout' | 'platform_commission' | 'refund';
  amount: number;
  recipientRole: UserRole | 'platform';
  recipientId: string;
  description: string;
  createdAt: string;
}

export interface Review {
  id: string;
  orderId: string;
  customerId: string;
  customerName: string;
  restaurantId: string;
  driverId?: string | null;
  restaurantRating: number;
  driverRating?: number;
  comment: string;
  createdAt: string;
}

export interface Coupon {
  id: string;
  code: string;
  title: string;
  discountType: 'percent' | 'fixed' | 'free_delivery';
  value: number;
  minOrderAmount: number;
  maxDiscount?: number;
  usageCount: number;
  usageLimit: number;
  active: boolean;
  expiresAt: string;
}

export interface Banner {
  id: string;
  title: string;
  subtitle: string;
  ctaText: string;
  targetCategory?: string;
  imageUrl: string;
  active: boolean;
  sortOrder: number;
}

export interface Notification {
  id: string;
  userId: string;
  title: string;
  message: string;
  orderId?: string;
  read: boolean;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  orderId?: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved';
  adminReply?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  platformName: string;
  defaultDeliveryFee: number;
  freeDeliveryThreshold: number;
  defaultCommissionRate: number;
  taxRate: number;
  driverBasePayout: number;
  currency: string;
  sosExchangeRate?: number;
  supportEmail: string;
  codEnabled: boolean;
  onlinePaymentEnabled: boolean;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

export interface OtpCodeRecord {
  id: string;
  phone: string;
  codeHash: string;
  expiresAt: string;
  attempts: number;
  createdAt: string;
}

export interface DatabaseSchema {
  users: User[];
  addresses: Address[];
  categories: Category[];
  restaurants: Restaurant[];
  products: Product[];
  drivers: Driver[];
  carts: Cart[];
  orders: Order[];
  payments: Payment[];
  delivery_assignments: DeliveryAssignment[];
  transactions: Transaction[];
  reviews: Review[];
  coupons: Coupon[];
  banners: Banner[];
  notifications: Notification[];
  support_tickets: SupportTicket[];
  app_settings: AppSettings;
  audit_logs: AuditLog[];
  otp_codes?: OtpCodeRecord[];
  meta: {
    adminClaimed: boolean;
    revokedTokens: string[];
    nextOrderSeq: number;
  };
}
