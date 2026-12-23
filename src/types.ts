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

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  restaurantId?: string;
  driverId?: string;
  favoriteRestaurantIds: string[];
  pushTokens?: string[];
  active: boolean;
  createdAt: string;
}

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
  lat?: number;
  lng?: number;
  isDefault: boolean;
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
}

export interface Product {
  id: string;
  restaurantId: string;
  categoryId: string;
  name: string;
  description: string;
  price: number;
  imageUrl?: string;
  isAvailable: boolean;
  isPopular: boolean;
  prepTimeMin: number;
  dietaryTags: string[];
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
  completedDeliveries: number;
  totalEarnings: number;
  activeOrderId?: string | null;
}

export interface CartItem {
  productId: string;
  restaurantId: string;
  restaurantName: string;
  name: string;
  price: number;
  quantity: number;
  imageUrl?: string;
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
  items: Array<{
    productId: string;
    name: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }>;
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
    lat?: number;
    lng?: number;
  };
  paymentMethod: PaymentMethod;
  paymentPhone?: string;
  paymentStatus: 'pending' | 'authorized' | 'paid' | 'refunded' | 'failed';
  status: OrderStatus;
  progressStep: number;
  cancelReason?: string | null;
  customerRated: boolean;
  timeline: OrderTimelineEvent[];
  createdAt: string;
  updatedAt: string;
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
  id?: string;
  code: string;
  title: string;
  discountType: 'percent' | 'fixed' | 'free_delivery';
  value: number;
  minOrderAmount: number;
  usageCount?: number;
  usageLimit?: number;
  active?: boolean;
}

export interface Banner {
  id: string;
  title: string;
  subtitle: string;
  ctaText: string;
  imageUrl: string;
  active: boolean;
}

export interface NotificationItem {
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
}

export interface AppSettings {
  platformName: string;
  defaultDeliveryFee: number;
  freeDeliveryThreshold: number;
  defaultCommissionRate?: number;
  taxRate: number;
  driverBasePayout?: number;
  currency: string;
  sosExchangeRate?: number;
  supportEmail: string;
  codEnabled: boolean;
  onlinePaymentEnabled: boolean;
}

export interface AuditLog {
  id: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}
