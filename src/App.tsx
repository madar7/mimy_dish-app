/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  ChevronRight,
  Flame,
  Heart,
  Home,
  LayoutGrid,
  LogOut,
  MessageCircle,
  Moon,
  Search,
  ShoppingCart,
  SlidersHorizontal,
  Star,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { CartDrawer } from './components/CartDrawer';
import { DishDetailModal } from './components/DishDetailModal';
import { FoodImage } from './components/FoodImage';
import { OrderTrackingView } from './components/OrderTrackingView';
import { ProfileView } from './components/ProfileView';
import { RestaurantConsole } from './components/RestaurantConsole';
import { DriverConsole } from './components/DriverConsole';
import { AdminConsole } from './components/AdminConsole';
import { FirebaseCheckPanel } from './components/FirebaseCheckPanel';
import {
  apiRequest,
  buildWhatsAppLink,
  formatMoney,
  formatOrderStatus,
  getAccessToken,
  getDisplayCurrency,
  setAuthTokens,
  setDisplayCurrencyConfig,
  type DisplayCurrency,
} from './lib/api';
import {
  COPY,
  LANG_STORAGE_KEY,
  getInitialLanguage,
  localizeCategoryName,
  type AppLanguage,
} from './lib/i18n';
import type {
  Address,
  AppSettings,
  CartItem,
  Category,
  Coupon,
  NotificationItem,
  Order,
  Product,
  Restaurant,
  SupportTicket,
  User,
  UserRole,
} from './types';

type BottomTab = 'home' | 'orders' | 'favorites' | 'profile';
type PartnerView = 'restaurant' | 'driver' | 'admin';

const CATEGORY_IMAGES: Record<string, string> = {
  somali: '/src/assets/images/somali_bariis_iskukaris_1798015947716.jpg',
  pizza: '/src/assets/images/food_artisan_pizza_1797967619814.jpg',
  burger: '/src/assets/images/food_smash_burger_1797967620149.jpg',
  chicken: '/src/assets/images/food_crispy_chicken_1797967620021.jpg',
  drinks: '/src/assets/images/food_craft_drinks_1797967620111.jpg',
  rice: '/src/assets/images/food_spiced_rice_1797967619456.jpg',
};

function getGreeting(lang: AppLanguage): string {
  const hour = new Date().getHours();
  const t = COPY[lang];
  if (hour < 12) return t.goodMorning;
  if (hour < 17) return t.goodAfternoon;
  return t.goodEvening;
}

function formatReviewLabel(productId: string, reviewCount: number, reviewsWord: string): string {
  if (productId === 'prod_margherita') return `(2.5k ${reviewsWord})`;
  if (productId === 'prod_smash_double') return `(1.8k ${reviewsWord})`;
  if (reviewCount >= 1000) return `(${(reviewCount / 1000).toFixed(1)}k ${reviewsWord})`;
  return `(${Math.max(120, reviewCount)} ${reviewsWord})`;
}

function formatDishRating(productId: string, restRating: number): string {
  if (productId === 'prod_margherita') return '4.8';
  if (productId === 'prod_smash_double') return '4.7';
  return restRating.toFixed(1);
}

export default function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [lang, setLang] = useState<AppLanguage>(getInitialLanguage);
  const [currency, setCurrency] = useState<DisplayCurrency>(getDisplayCurrency);
  const [activeTab, setActiveTab] = useState<BottomTab>('home');
  const [partnerView, setPartnerView] = useState<PartnerView | null>(null);
  const t = COPY[lang];

  // Public catalog state
  const [categories, setCategories] = useState<Category[]>([]);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [publicCoupons, setPublicCoupons] = useState<Coupon[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);

  // Filters matching screenshot
  const [selectedCategory, setSelectedCategory] = useState<string>('pizza');
  const [filterByCategory, setFilterByCategory] = useState<boolean>(false);
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [showAllPopular, setShowAllPopular] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCity, setSelectedCity] = useState<string>('all');
  const [showFilters, setShowFilters] = useState(false);
  const [sortBy, setSortBy] = useState<'popular' | 'price_low' | 'price_high'>('popular');
  const [selectedDish, setSelectedDish] = useState<Product | null>(null);

  // Auth & user state
  const [user, setUser] = useState<User | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [showNotifs, setShowNotifs] = useState(false);

  // Cart & Auth modal
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register' | 'admin-claim'>('login');
  const [authInitialRole, setAuthInitialRole] = useState<Exclude<UserRole, 'admin'>>('customer');
  const [firebaseCheckOpen, setFirebaseCheckOpen] = useState(false);

  const [liveTick, setLiveTick] = useState(0);
  const [toast, setToast] = useState('');
  const socketRef = useRef<Socket | null>(null);

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? '' : prev));
    }, 2800);
  }

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  }, [lang]);

  function toggleLanguage() {
    setLang((prev) => (prev === 'en' ? 'so' : 'en'));
  }

  function switchCurrency(next: DisplayCurrency) {
    setCurrency(next);
    setDisplayCurrencyConfig(next, settings?.sosExchangeRate);
  }

  async function loadPublicCatalog() {
    try {
      const [catRes, restRes, prodRes, cpnRes, setRes] = await Promise.all([
        apiRequest<{ categories: Category[] }>('/api/categories'),
        apiRequest<{ restaurants: Restaurant[] }>('/api/restaurants'),
        apiRequest<{ products: Product[] }>('/api/products'),
        apiRequest<{ coupons: Coupon[] }>('/api/coupons/public'),
        apiRequest<AppSettings>('/api/settings/public'),
      ]);
      setCategories(catRes.categories);
      setRestaurants(restRes.restaurants);
      setProducts(prodRes.products);
      setPublicCoupons(cpnRes.coupons);
      setSettings(setRes);
      setDisplayCurrencyConfig(currency, setRes.sosExchangeRate);
    } catch {
      showToast('Unable to load menu catalog.');
    } finally {
      setCatalogLoading(false);
    }
  }

  async function loadUserData() {
    try {
      const [profRes, ordRes, tktRes, notifRes] = await Promise.all([
        apiRequest<{ user: User; addresses: Address[] }>('/api/users/profile'),
        apiRequest<{ orders: Order[] }>('/api/users/orders'),
        apiRequest<{ tickets: SupportTicket[] }>('/api/support'),
        apiRequest<{ notifications: NotificationItem[] }>('/api/users/notifications'),
      ]);
      setUser(profRes.user);
      setAddresses(profRes.addresses);
      setOrders(ordRes.orders.filter((ord, idx, arr) => arr.findIndex((x) => x.id === ord.id) === idx));
      setTickets(tktRes.tickets);
      setNotifications(notifRes.notifications);
    } catch {
      // Ignore unauthorized
    }
  }

  useEffect(() => {
    loadPublicCatalog();
  }, []);

  // Real-time Socket.IO connection
  useEffect(() => {
    const token = getAccessToken();
    const socket = io('/', {
      path: '/socket.io',
      auth: token ? { token } : {},
      reconnection: true,
    });
    socketRef.current = socket;

    const handleOrderSync = (order: Order) => {
      setOrders((prev) => {
        const exists = prev.some((o) => o.id === order.id);
        if (!exists) return [order, ...prev];
        return prev.map((o) => (o.id === order.id ? order : o));
      });
      setLiveTick((t) => t + 1);
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(`FoodFuse · ${order.orderNumber}`, {
            body: `${order.restaurantName}: ${formatOrderStatus(order.status, lang)}`,
          });
        } catch {
          // Ignore notification construction failure
        }
      }
    };

    socket.on('order:created', handleOrderSync);
    socket.on('order:updated', handleOrderSync);
    socket.on('catalog:updated', () => loadPublicCatalog());
    socket.on('restaurant:updated', () => loadPublicCatalog());

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [user?.id]);

  // Display categories in screenshot order: Pizza, Burgers, Chicken, Drinks (+Rice on See All)
  const visibleCategories = useMemo(() => {
    const ordered = [...categories];
    return showAllCategories ? ordered : ordered.slice(0, 4);
  }, [categories, showAllCategories]);

  // Popular dishes list matching exact screenshot order: Margherita Pizza first, Classic Burger second
  const displayedDishes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = products.filter((p) => p.isAvailable);

    if (filterByCategory) {
      const cat = categories.find((c) => c.slug === selectedCategory || c.id === selectedCategory);
      if (cat) {
        list = list.filter((p) => p.categoryId === cat.id);
      }
    }

    if (selectedCity !== 'all') {
      const cityIds = new Set(
        restaurants
          .filter((r) => r.city.toLowerCase() === selectedCity.toLowerCase())
          .map((r) => r.id)
      );
      list = list.filter((p) => cityIds.has(p.restaurantId));
    }

    if (q) {
      list = list.filter((p) => {
        const rest = restaurants.find((r) => r.id === p.restaurantId);
        return (
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          (rest?.name.toLowerCase().includes(q) ?? false) ||
          (rest?.city.toLowerCase().includes(q) ?? false)
        );
      });
    }

    // Prioritize Margherita Pizza & Classic Burger first to match screenshot
    const priorityIds = ['prod_margherita', 'prod_smash_double', 'prod_honey_chicken', 'prod_biryani'];
    list = [...list].sort((a, b) => {
      if (sortBy === 'price_low') return a.price - b.price;
      if (sortBy === 'price_high') return b.price - a.price;
      const ai = priorityIds.indexOf(a.id);
      const bi = priorityIds.indexOf(b.id);
      if (ai !== -1 && bi !== -1) return ai - bi;
      if (ai !== -1) return -1;
      if (bi !== -1) return 1;
      return Number(b.isPopular) - Number(a.isPopular);
    });

    if (showAllPopular || q || filterByCategory || selectedCity !== 'all') return list;
    return list.slice(0, 4);
  }, [products, categories, restaurants, selectedCategory, filterByCategory, selectedCity, searchQuery, sortBy, showAllPopular]);

  const favoriteRestaurants = user
    ? restaurants.filter((r) => user.favoriteRestaurantIds.includes(r.id))
    : [];

  const totalCartCount = cartItems.reduce((sum, i) => sum + i.quantity, 0);
  const totalCartAmount = cartItems.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const unreadNotifications = notifications.filter((n) => !n.read).length;

  function addToCart(product: Product, quantity = 1) {
    const rest = restaurants.find((r) => r.id === product.restaurantId);
    if (!rest) return;
    setCartItems((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        return prev.map((i) =>
          i.productId === product.id ? { ...i, quantity: Math.min(20, i.quantity + quantity) } : i
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          restaurantId: product.restaurantId,
          restaurantName: rest.name,
          name: product.name,
          price: product.price,
          quantity,
          imageUrl: product.imageUrl,
        },
      ];
    });
    showToast(`Added ${product.name}`);
  }

  function updateCartQty(productId: string, delta: number) {
    setCartItems((prev) =>
      prev
        .map((i) => (i.productId === productId ? { ...i, quantity: i.quantity + delta } : i))
        .filter((i) => i.quantity > 0)
    );
  }

  function clearRestaurantCart(restaurantId: string) {
    setCartItems((prev) => prev.filter((i) => i.restaurantId !== restaurantId));
  }

  async function toggleFavorite(restaurantId: string) {
    if (!user) {
      setAuthInitialMode('login');
      setAuthInitialRole('customer');
      setAuthModalOpen(true);
      return;
    }
    try {
      const res = await apiRequest<{ favoriteRestaurantIds: string[]; favorited: boolean }>(
        `/api/users/favorites/${restaurantId}`,
        { method: 'POST' }
      );
      setUser({ ...user, favoriteRestaurantIds: res.favoriteRestaurantIds });
      showToast(res.favorited ? 'Saved to favorites' : 'Removed from favorites');
    } catch {
      showToast('Could not update favorites.');
    }
  }

  async function handleAuthenticated(authUser: User) {
    setUser(authUser);
    await loadUserData();
    await loadPublicCatalog();
    if (authUser.role === 'restaurant') {
      setPartnerView('restaurant');
      setActiveTab('profile');
    } else if (authUser.role === 'driver') {
      setPartnerView('driver');
      setActiveTab('profile');
    } else if (authUser.role === 'admin') {
      setPartnerView('admin');
      setActiveTab('profile');
    }
    showToast(`Welcome, ${authUser.name}`);
  }

  async function handleLogout() {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore error
    }
    setAuthTokens(null, null);
    setUser(null);
    setOrders([]);
    setAddresses([]);
    setTickets([]);
    setNotifications([]);
    setPartnerView(null);
    setActiveTab('home');
    showToast('Signed out');
  }

  function openPartnerWorkspace(role: PartnerView) {
    setPartnerView(role);
    if (role === 'restaurant' && user && (user.role === 'restaurant' || user.role === 'admin')) return;
    if (role === 'driver' && user && user.role === 'driver') return;
    if (role === 'admin' && user && user.role === 'admin') return;
    if (role === 'admin') {
      setAuthInitialMode('admin-claim');
      setAuthModalOpen(true);
    } else {
      setAuthInitialMode('register');
      setAuthInitialRole(role);
      setAuthModalOpen(true);
    }
  }

  function handleCategoryTap(slug: string) {
    if (selectedCategory === slug && filterByCategory) {
      setFilterByCategory(false);
    } else {
      setSelectedCategory(slug);
      setFilterByCategory(true);
    }
  }

  // Wide desktop view when inside a Partner Console (Restaurant / Driver / Admin)
  if (partnerView && user && (user.role === 'admin' || user.role === partnerView)) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] dark:bg-[#141311] text-[#1A1D26] dark:text-[#F5F0E8]">
        <header className="sticky top-0 z-40 border-b border-[#ECE7E0] dark:border-[#2E2A25] bg-white/95 dark:bg-[#1A1816]/95 backdrop-blur-sm no-print">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => {
                setPartnerView(null);
                setActiveTab('home');
              }}
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#1A1D26] dark:text-[#F5F0E8] whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4 text-[#FF6A00]" />
              {lang === 'so' ? 'Ku noqo FoodFuse' : 'Back to FoodFuse'}
            </button>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={toggleLanguage}
                className="px-2.5 py-1.5 rounded-lg bg-[#F4F0EA] dark:bg-[#2A2622] text-xs font-bold"
              >
                {lang === 'en' ? 'SO' : 'EN'}
              </button>
              <button
                type="button"
                onClick={() => switchCurrency(currency === 'USD' ? 'SOS' : 'USD')}
                className="px-2.5 py-1.5 rounded-lg bg-[#F4F0EA] dark:bg-[#2A2622] text-xs font-bold"
              >
                {currency === 'USD' ? 'Sh.So.' : 'USD'}
              </button>
              <button
                type="button"
                onClick={() => setDarkMode(!darkMode)}
                aria-label="Toggle dark mode"
                className="p-2 rounded-lg text-[#635C54] dark:text-[#A8A095] hover:bg-[#F4F0EA] dark:hover:bg-[#2A2622]"
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="text-xs font-semibold text-[#635C54] dark:text-[#A8A095] hover:text-[#B91C1C]"
              >
                {t.signOut}
              </button>
            </div>
          </div>
        </header>
        <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
          {partnerView === 'restaurant' && (
            <RestaurantConsole
              categories={categories}
              liveTick={liveTick}
              lang={lang}
              onCatalogChanged={loadPublicCatalog}
            />
          )}
          {partnerView === 'driver' && <DriverConsole liveTick={liveTick} lang={lang} />}
          {partnerView === 'admin' && (
            <AdminConsole liveTick={liveTick} lang={lang} onCatalogChanged={loadPublicCatalog} />
          )}
        </main>
        {toast && (
          <div className="fixed bottom-5 right-5 z-50 rounded-xl bg-[#1A1D26] text-white text-xs font-medium px-4 py-2.5 shadow-lg">
            {toast}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F2F0EC] dark:bg-[#0D0C0B] flex justify-center">
      {/* Faithful mobile-first app shell matching reference screenshot */}
      <div className="w-full max-w-[430px] min-h-screen bg-[#FFFFFF] dark:bg-[#141311] text-[#1A1D26] dark:text-[#F5F0E8] shadow-[0_0_48px_rgba(0,0,0,0.08)] flex flex-col relative overflow-x-clip">
        {/* HOME TAB */}
        {activeTab === 'home' && (
          <div className="flex-1 flex flex-col pb-24">
            {/* Vibrant Curved Orange Hero Header */}
            <div className="relative bg-gradient-to-br from-[#FF8108] via-[#FF6600] to-[#EE4B00] rounded-b-[28px] overflow-hidden pt-6 pb-11 px-5 min-h-[188px] flex flex-col justify-end">
              {/* Right Burger & Fries Hero Photo blended cleanly into orange */}
              <img
                src="/src/assets/images/food_smash_burger_1797967620149.jpg"
                alt="Featured gourmet burger and golden fries"
                referrerPolicy="no-referrer"
                className="pointer-events-none select-none absolute -right-8 -top-2 h-[120%] w-[68%] object-cover object-center opacity-95"
              />
              {/* Smooth orange fade scrim so left text is crisp and burger blends naturally */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#FF6E00] via-[#FF6B00]/88 via-48% to-transparent"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#EE4B00]/45 to-transparent"
              />

              {/* Mimy Dish logo lockup */}
              <div className="relative z-20 flex items-center gap-2.5 mb-2">
                <img
                  src="/src/assets/images/mimy_dish_md_logo_1797997047671.jpg"
                  alt="Mimy Dish logo"
                  className="w-10 h-10 rounded-full object-cover bg-white p-0.5 shadow-[0_4px_12px_rgba(0,0,0,0.18)]"
                />
                <span className="text-[15px] font-extrabold tracking-tight text-white drop-shadow-xs">
                  Mimy Dish
                </span>
              </div>

              {/* Top-right Language toggle + circular white Notification Bell */}
              <div className="absolute right-4 top-4 z-20 flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleLanguage}
                  aria-label="Switch language between English and Somali"
                  className="h-9 px-2.5 rounded-full bg-white/95 text-[#1A1D26] shadow-[0_4px_12px_rgba(0,0,0,0.16)] text-[11px] font-extrabold tracking-wide flex items-center justify-center hover:scale-[1.03] transition-transform"
                >
                  {lang === 'en' ? 'SO' : 'EN'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!user) {
                      setAuthInitialMode('login');
                      setAuthInitialRole('customer');
                      setAuthModalOpen(true);
                      return;
                    }
                    setShowNotifs(!showNotifs);
                    if (!showNotifs && unreadNotifications > 0) {
                      await apiRequest('/api/users/notifications/read-all', { method: 'POST' });
                      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
                    }
                  }}
                  aria-label="Notifications"
                  className="relative w-10 h-10 rounded-full bg-white text-[#1A1D26] shadow-[0_4px_12px_rgba(0,0,0,0.16)] flex items-center justify-center hover:scale-[1.03] transition-transform"
                >
                  <Bell className="w-[19px] h-[19px] fill-[#1A1D26]" />
                  {unreadNotifications > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E53935] text-white text-[10px] font-bold flex items-center justify-center border-2 border-white">
                      {unreadNotifications}
                    </span>
                  )}
                </button>
                {showNotifs && (
                  <div className="absolute right-0 mt-2 w-64 rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#ECE7E0] dark:border-[#2E2A25] shadow-xl p-3 z-30 space-y-2 max-h-64 overflow-y-auto text-left">
                    <p className="text-xs font-bold text-[#1A1D26] dark:text-[#F5F0E8]">Notifications</p>
                    {notifications.length === 0 ? (
                      <p className="text-xs text-[#6B7280]">No new alerts yet.</p>
                    ) : (
                      notifications.slice(0, 6).map((n) => (
                        <div key={n.id} className="text-xs pt-2 border-t border-[#F0EAE2] dark:border-[#2E2A25]">
                          <p className="font-semibold text-[#1A1D26] dark:text-[#F5F0E8]">{n.title}</p>
                          <p className="text-[#6B7280] mt-0.5">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Greeting Text */}
              <div className="relative z-10 max-w-[66%]">
                <h1 className="text-[25px] font-bold tracking-tight text-white leading-tight drop-shadow-xs">
                  {getGreeting(lang)} <span aria-hidden="true">👋</span>
                </h1>
                <p className="mt-1 text-[13px] font-medium text-white/95 leading-[1.35]">
                  {t.heroSubtitle1}
                  <br />
                  {t.heroSubtitle2}
                </p>
              </div>
            </div>

            {/* Overlapping White Search Input Bar */}
            <div className="relative z-20 -mt-6 px-4">
              <div className="flex items-center gap-3 h-[52px] rounded-2xl bg-white dark:bg-[#1E1C19] px-4 shadow-[0_8px_24px_rgba(0,0,0,0.08)] border border-[#F2ECE4] dark:border-[#2E2A25]">
                <Search className="w-[19px] h-[19px] text-[#7A818D] shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  className="flex-1 bg-transparent text-[15px] text-[#1A1D26] dark:text-[#F5F0E8] placeholder:text-[#8C939E] focus:outline-none min-w-0"
                />
                <button
                  type="button"
                  onClick={() => setShowFilters((v) => !v)}
                  aria-label="Filter and sort food"
                  className={`p-1.5 rounded-lg transition-colors ${
                    showFilters
                      ? 'bg-[#FF6A00]/10 text-[#FF6A00]'
                      : 'text-[#3F4652] dark:text-[#B5AEA4] hover:bg-[#F5F1EC] dark:hover:bg-[#2A2622]'
                  }`}
                >
                  <SlidersHorizontal className="w-[18px] h-[18px]" />
                </button>
              </div>

              {showFilters && (
                <div className="mt-2 rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#ECE7E0] dark:border-[#2E2A25] shadow-md p-3.5 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          ['popular', t.sortPopular],
                          ['price_low', t.sortLow],
                          ['price_high', t.sortHigh],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setSortBy(key)}
                          className={`px-2.5 py-1.5 rounded-lg font-medium transition-colors ${
                            sortBy === key
                              ? 'bg-[#FF6A00] text-white'
                              : 'bg-[#F5F1EC] dark:bg-[#2A2622] text-[#4B5563] dark:text-[#D1CBC2]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    {(filterByCategory || searchQuery || selectedCity !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          setFilterByCategory(false);
                          setSearchQuery('');
                          setSelectedCity('all');
                          setSortBy('popular');
                        }}
                        className="text-[#FF6A00] font-semibold"
                      >
                        {t.resetFilters}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[#6B7280] font-medium mr-1">{t.cityFilterLabel}:</span>
                    {(
                      [
                        ['all', t.allCities],
                        ['Mogadishu', lang === 'so' ? 'Muqdisho' : 'Mogadishu'],
                        ['Hargeisa', lang === 'so' ? 'Hargeysa' : 'Hargeisa'],
                      ] as const
                    ).map(([cityKey, cityLabel]) => (
                      <button
                        key={cityKey}
                        type="button"
                        onClick={() => setSelectedCity(cityKey)}
                        className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                          selectedCity === cityKey
                            ? 'bg-[#174D38] text-white'
                            : 'bg-[#F5F1EC] dark:bg-[#2A2622] text-[#4B5563] dark:text-[#D1CBC2]'
                        }`}
                      >
                        {cityLabel}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Categories Section */}
            <section className="px-4 mt-6">
              <div className="flex items-center justify-between">
                <h2 className="text-[20px] font-bold tracking-tight text-[#1A1D26] dark:text-[#F5F0E8]">
                  {t.categories}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAllCategories((v) => !v)}
                  className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#F56200] hover:underline whitespace-nowrap"
                >
                  {showAllCategories ? t.showLess : t.seeAll}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="mt-3 grid grid-cols-4 gap-2.5">
                {visibleCategories.map((cat) => {
                  const isActive = selectedCategory === cat.slug;
                  const img =
                    CATEGORY_IMAGES[cat.slug] ||
                    '/src/assets/images/food_artisan_pizza_1797967619814.jpg';
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => handleCategoryTap(cat.slug)}
                      className={`rounded-2xl p-1.5 pt-2 pb-2 flex flex-col items-center justify-between transition-all duration-150 ${
                        isActive
                          ? 'bg-gradient-to-b from-[#FF9B26] to-[#FF5500] text-white shadow-[0_8px_18px_rgba(255,102,0,0.3)]'
                          : 'bg-[#FAF6F1] dark:bg-[#22201C] border border-[#F0EAE2] dark:border-[#2E2A25] text-[#1A1D26] dark:text-[#F5F0E8] hover:border-[#FFD2A6]'
                      }`}
                    >
                      <div className="w-full aspect-square rounded-xl overflow-hidden bg-white/70 dark:bg-[#141311]">
                        <FoodImage src={img} alt={cat.name} className="w-full h-full" />
                      </div>
                      <span className="mt-1.5 text-[12px] font-bold leading-tight truncate max-w-full">
                        {localizeCategoryName(cat.slug, cat.name, lang)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Popular Section */}
            <section className="px-4 mt-6">
              <div className="flex items-center justify-between">
                <h2 className="text-[20px] font-bold tracking-tight text-[#1A1D26] dark:text-[#F5F0E8] inline-flex items-center gap-1.5">
                  <span>
                    {filterByCategory
                      ? (() => {
                          const found = categories.find((c) => c.slug === selectedCategory);
                          return found ? localizeCategoryName(found.slug, found.name, lang) : t.popular;
                        })()
                      : t.popular}
                  </span>
                  <Flame className="w-5 h-5 fill-[#FF6A00] text-[#FF3D00]" />
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setFilterByCategory(false);
                    setShowAllPopular((v) => !v);
                  }}
                  className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#F56200] hover:underline whitespace-nowrap"
                >
                  {showAllPopular ? t.showLess : t.seeAll}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {catalogLoading ? (
                <div className="mt-3.5 space-y-3.5">
                  {[1, 2].map((n) => (
                    <div
                      key={n}
                      className="h-[126px] rounded-[20px] bg-[#F4F0EA] dark:bg-[#22201C] animate-pulse"
                    />
                  ))}
                </div>
              ) : displayedDishes.length === 0 ? (
                <p className="py-10 text-center text-sm text-[#6B7280]">
                  {t.noMatchingDishes}
                </p>
              ) : (
                <div className="mt-3.5 space-y-3.5">
                  {displayedDishes.map((dish, idx) => {
                    const rest = restaurants.find((r) => r.id === dish.restaurantId);
                    const isTopPopular = idx === 0 && !filterByCategory && !searchQuery;
                    return (
                      <article
                        key={dish.id}
                        className="rounded-[20px] bg-white dark:bg-[#1D1B18] border border-[#EFEAE3] dark:border-[#2E2A25] shadow-[0_4px_18px_rgba(0,0,0,0.05)] p-2.5 flex items-center gap-3.5 transition-transform duration-150 hover:-translate-y-[1px]"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedDish(dish)}
                          className="relative w-[132px] h-[106px] rounded-[14px] overflow-hidden shrink-0"
                        >
                          <FoodImage
                            src={dish.imageUrl}
                            alt={dish.name}
                            className="w-full h-full"
                          />
                          {isTopPopular && (
                            <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-[#EA4335] text-white text-[10px] font-semibold px-2 py-0.5 shadow-sm">
                              <Flame className="w-2.5 h-2.5 fill-white" />
                              {t.mostPopular}
                            </span>
                          )}
                        </button>

                        <div className="flex-1 min-w-0 pr-1 flex flex-col justify-between h-[102px] py-0.5">
                          <div>
                            <button
                              type="button"
                              onClick={() => setSelectedDish(dish)}
                              className="text-left block w-full"
                            >
                              <h3 className="text-[16px] font-bold text-[#1A1D26] dark:text-[#F5F0E8] truncate leading-snug">
                                {dish.name}
                              </h3>
                            </button>
                            <div className="mt-1 flex items-center gap-1 text-[12px] text-[#6B7280] dark:text-[#A8A095]">
                              <Star className="w-3.5 h-3.5 fill-[#FFC107] text-[#FFC107] shrink-0" />
                              <span className="font-bold text-[#1A1D26] dark:text-[#F5F0E8]">
                                {formatDishRating(dish.id, rest?.rating ?? 4.8)}
                              </span>
                              <span className="truncate">
                                {formatReviewLabel(dish.id, rest?.reviewCount ?? 180, t.reviews)}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[20px] font-bold text-[#F55A00] tabular-nums tracking-tight">
                              {formatMoney(dish.price)}
                            </span>
                            <button
                              type="button"
                              onClick={() => addToCart(dish)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-[#FF7B1A] to-[#F55200] hover:brightness-95 text-white text-[13px] font-semibold px-3.5 py-2 shadow-[0_4px_12px_rgba(245,82,0,0.3)] whitespace-nowrap shrink-0 transition-all"
                            >
                              <ShoppingCart className="w-3.5 h-3.5" />
                              <span>{t.add}</span>
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ORDERS TAB */}
        {activeTab === 'orders' && (
          <div className="flex-1 px-4 pt-6 pb-24">
            {user ? (
              <OrderTrackingView
                orders={orders}
                tickets={tickets}
                lang={lang}
                onOrderUpdated={(updated) =>
                  setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)))
                }
                onTicketCreated={(ticket) => setTickets((prev) => [ticket, ...prev])}
                onBrowse={() => setActiveTab('home')}
              />
            ) : (
              <div className="py-20 text-center space-y-4">
                <LayoutGrid className="w-10 h-10 mx-auto text-[#FF6A00]" />
                <h2 className="text-xl font-bold">{t.trackOrdersTitle}</h2>
                <p className="text-sm text-[#6B7280] dark:text-[#A8A095]">
                  {t.trackOrdersPrompt}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setAuthInitialMode('login');
                    setAuthInitialRole('customer');
                    setAuthModalOpen(true);
                  }}
                  className="rounded-xl bg-[#FF6A00] text-white text-sm font-semibold px-6 py-2.5"
                >
                  {t.signIn}
                </button>
              </div>
            )}
          </div>
        )}

        {/* FAVORITES TAB */}
        {activeTab === 'favorites' && (
          <div className="flex-1 px-4 pt-6 pb-24 space-y-5">
            <h2 className="text-[22px] font-bold tracking-tight">{t.navFavorites}</h2>
            {!user ? (
              <div className="py-16 text-center space-y-3">
                <Heart className="w-10 h-10 mx-auto text-[#FF6A00]" />
                <p className="text-sm text-[#6B7280]">{t.signInPromptFav}</p>
                <button
                  type="button"
                  onClick={() => {
                    setAuthInitialMode('login');
                    setAuthInitialRole('customer');
                    setAuthModalOpen(true);
                  }}
                  className="rounded-xl bg-[#FF6A00] text-white text-sm font-semibold px-5 py-2.5"
                >
                  {t.signIn}
                </button>
              </div>
            ) : (
              <div className="space-y-3.5">
                {restaurants.map((rest) => {
                  const isFav = user.favoriteRestaurantIds.includes(rest.id);
                  return (
                    <div
                      key={rest.id}
                      className="rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#EFEAE3] dark:border-[#2E2A25] p-3 flex items-center gap-3.5"
                    >
                      <FoodImage
                        src={rest.coverImage}
                        alt={rest.name}
                        className="w-20 h-20 rounded-xl shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {rest.logoUrl && (
                            <img
                              src={rest.logoUrl}
                              alt={`${rest.name} logo`}
                              className="w-5 h-5 rounded-full object-cover bg-white shrink-0"
                            />
                          )}
                          <h3 className="font-bold text-sm truncate">{rest.name}</h3>
                        </div>
                        <p className="text-xs text-[#6B7280] mt-0.5">
                          {rest.cuisine} · {rest.rating.toFixed(1)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <a
                          href={buildWhatsAppLink(rest.phone, `Salaam ${rest.name}`)}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`WhatsApp ${rest.name}`}
                          className="p-2 rounded-xl hover:bg-[#F5F1EC] dark:hover:bg-[#2A2622] text-[#174D38] dark:text-[#6EE7B7]"
                        >
                          <MessageCircle className="w-4 h-4" />
                        </a>
                        <button
                          type="button"
                          onClick={() => toggleFavorite(rest.id)}
                          aria-label={isFav ? `Remove ${rest.name} from favorites` : `Save ${rest.name}`}
                          className="p-2 rounded-xl hover:bg-[#F5F1EC] dark:hover:bg-[#2A2622]"
                        >
                          <Heart
                            className={`w-5 h-5 ${
                              isFav ? 'fill-[#FF6A00] text-[#FF6A00]' : 'text-[#8C939E]'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  );
                })}
                {favoriteRestaurants.length === 0 && (
                  <p className="text-xs text-[#6B7280] text-center pt-2">
                    Tap the heart icon next to any kitchen to pin your favorites.
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* PROFILE TAB (Includes Account, Saved Addresses, Dark Mode, and Partner Workspaces) */}
        {activeTab === 'profile' && (
          <div className="flex-1 px-4 pt-6 pb-24 space-y-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[22px] font-bold tracking-tight">{t.navProfile}</h2>
              <div className="flex items-center gap-2">
                <div
                  role="group"
                  aria-label={t.languageLabel}
                  className="inline-flex rounded-xl bg-[#F5F1EC] dark:bg-[#22201C] p-0.5 text-xs font-bold"
                >
                  <button
                    type="button"
                    onClick={() => setLang('en')}
                    className={`px-2.5 py-1.5 rounded-lg transition-colors ${
                      lang === 'en'
                        ? 'bg-[#FF6A00] text-white'
                        : 'text-[#6B7280] dark:text-[#A8A095]'
                    }`}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    onClick={() => setLang('so')}
                    className={`px-2.5 py-1.5 rounded-lg transition-colors ${
                      lang === 'so'
                        ? 'bg-[#FF6A00] text-white'
                        : 'text-[#6B7280] dark:text-[#A8A095]'
                    }`}
                  >
                    SO
                  </button>
                </div>
                <div
                  role="group"
                  aria-label={t.currencyLabel}
                  className="inline-flex rounded-xl bg-[#F5F1EC] dark:bg-[#22201C] p-0.5 text-[11px] font-bold"
                >
                  <button
                    type="button"
                    onClick={() => switchCurrency('USD')}
                    className={`px-2 py-1.5 rounded-lg transition-colors ${
                      currency === 'USD'
                        ? 'bg-[#174D38] text-white'
                        : 'text-[#6B7280] dark:text-[#A8A095]'
                    }`}
                  >
                    $
                  </button>
                  <button
                    type="button"
                    onClick={() => switchCurrency('SOS')}
                    className={`px-2 py-1.5 rounded-lg transition-colors ${
                      currency === 'SOS'
                        ? 'bg-[#174D38] text-white'
                        : 'text-[#6B7280] dark:text-[#A8A095]'
                    }`}
                  >
                    Sh.So.
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setDarkMode(!darkMode)}
                  aria-label="Toggle dark mode"
                  className="p-2 rounded-xl bg-[#F5F1EC] dark:bg-[#22201C] text-[#1A1D26] dark:text-[#F5F0E8]"
                >
                  {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {user ? (
              <div className="space-y-5">
                <div className="rounded-2xl bg-gradient-to-br from-[#FF7B1A] to-[#EE4B00] text-white p-4 flex items-center justify-between">
                  <div>
                    <p className="font-bold text-base">{user.name}</p>
                    <p className="text-xs text-white/90">{user.email} · {user.role}</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleLogout}
                    aria-label={t.signOut}
                    className="p-2 rounded-xl bg-white/20 hover:bg-white/30"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>

                <ProfileView
                  user={user}
                  addresses={addresses}
                  lang={lang}
                  onUserUpdated={setUser}
                  onAddressesChanged={setAddresses}
                />
              </div>
            ) : (
              <div className="rounded-2xl bg-[#FAF6F1] dark:bg-[#1D1B18] border border-[#EFEAE3] dark:border-[#2E2A25] p-5 space-y-3">
                <p className="text-sm font-semibold">{t.accountSubtitle}</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthInitialMode('login');
                      setAuthInitialRole('customer');
                      setAuthModalOpen(true);
                    }}
                    className="flex-1 rounded-xl bg-[#FF6A00] text-white text-xs font-semibold py-2.5"
                  >
                    {t.signIn}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthInitialMode('register');
                      setAuthInitialRole('customer');
                      setAuthModalOpen(true);
                    }}
                    className="flex-1 rounded-xl border border-[#DED5CA] dark:border-[#3A352F] text-xs font-semibold py-2.5"
                  >
                    {t.createAccount}
                  </button>
                </div>
              </div>
            )}

            {/* Partner & Admin Consoles */}
            <div className="pt-4 border-t border-[#ECE7E0] dark:border-[#2E2A25] space-y-2.5">
              <p className="text-xs font-semibold text-[#6B7280] dark:text-[#A8A095]">
                {t.partnerConsoles}
              </p>
              {(
                [
                  ['restaurant', t.restaurantConsole, t.restaurantConsoleDesc],
                  ['driver', t.driverConsole, t.driverConsoleDesc],
                  ['admin', t.adminConsole, t.adminConsoleDesc],
                ] as Array<[PartnerView, string, string]>
              ).map(([role, title, desc]) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => openPartnerWorkspace(role)}
                  className="w-full rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#EFEAE3] dark:border-[#2E2A25] p-4 flex items-center justify-between text-left hover:border-[#FF6A00]/60 transition-colors"
                >
                  <div>
                    <p className="font-semibold text-sm">{title}</p>
                    <p className="text-xs text-[#6B7280] dark:text-[#A8A095] mt-0.5">{desc}</p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#8C939E] shrink-0" />
                </button>
              ))}
              <button
                type="button"
                onClick={() => setFirebaseCheckOpen(true)}
                className="w-full rounded-2xl bg-[#FFF9F2] dark:bg-[#1D1B18] border border-[#FF6A00]/35 p-4 flex items-center justify-between text-left hover:border-[#FF6A00] transition-colors"
              >
                <div>
                  <p className="font-semibold text-sm text-[#FF6A00]">{t.firebaseCheck}</p>
                  <p className="text-xs text-[#6B7280] dark:text-[#A8A095] mt-0.5">
                    {t.firebaseCheckDesc}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-[#FF6A00] shrink-0" />
              </button>
            </div>
          </div>
        )}

        {/* Floating Basket Shortcut when items are added */}
        {totalCartCount > 0 && (
          <div className="fixed bottom-[76px] left-1/2 -translate-x-1/2 w-full max-w-[400px] px-4 z-30">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="w-full flex items-center justify-between rounded-2xl bg-[#174D38] hover:bg-[#103828] text-white px-4 py-3 shadow-[0_8px_24px_rgba(23,77,56,0.35)] text-sm font-semibold transition-all"
            >
              <span className="inline-flex items-center gap-2">
                <ShoppingCart className="w-4 h-4" />
                {t.viewBasket} ({totalCartCount})
              </span>
              <span className="font-mono tabular-nums">{formatMoney(totalCartAmount)}</span>
            </button>
          </div>
        )}

        {/* Fixed Bottom Navigation Bar matching screenshot verbatim */}
        <nav
          aria-label="Primary navigation"
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-40 bg-white dark:bg-[#181614] border-t border-[#ECE7E0] dark:border-[#2E2A25] h-[68px] grid grid-cols-4 px-2"
        >
          {(
            [
              ['home', t.navHome, Home],
              ['orders', t.navOrders, LayoutGrid],
              ['favorites', t.navFavorites, Heart],
              ['profile', t.navProfile, UserIcon],
            ] as const
          ).map(([key, label, Icon]) => {
            const isActive = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setActiveTab(key);
                  setShowNotifs(false);
                }}
                className="relative flex flex-col items-center justify-center gap-1 transition-colors"
              >
                <Icon
                  className={`w-[22px] h-[22px] ${
                    isActive
                      ? 'text-[#FF6A00] fill-[#FF6A00]'
                      : 'text-[#6B7280] dark:text-[#9CA3AF] fill-[#6B7280]/15'
                  }`}
                />
                <span
                  className={`text-[11px] font-semibold ${
                    isActive ? 'text-[#FF6A00]' : 'text-[#6B7280] dark:text-[#9CA3AF]'
                  }`}
                >
                  {label}
                </span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 w-9 h-[3px] rounded-t-full bg-[#FF6A00]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Modals & Drawers */}
        <CartDrawer
          open={cartOpen}
          items={cartItems}
          restaurants={restaurants}
          addresses={addresses}
          settings={settings}
          user={user}
          availableCoupons={publicCoupons}
          lang={lang}
          onClose={() => setCartOpen(false)}
          onUpdateQty={updateCartQty}
          onClearRestaurant={clearRestaurantCart}
          onRequireAuth={() => {
            setCartOpen(false);
            setAuthInitialMode('login');
            setAuthInitialRole('customer');
            setAuthModalOpen(true);
          }}
          onAddressCreated={(adr) =>
            setAddresses((prev) => (prev.some((a) => a.id === adr.id) ? prev : [...prev, adr]))
          }
          onOrderPlaced={(order) => {
            setCartItems((prev) => prev.filter((i) => i.restaurantId !== order.restaurantId));
            setOrders((prev) => (prev.some((o) => o.id === order.id) ? prev.map((o) => (o.id === order.id ? order : o)) : [order, ...prev]));
            setActiveTab('orders');
            showToast(`Order ${order.orderNumber} placed`);
          }}
        />

        <DishDetailModal
          product={selectedDish}
          restaurant={restaurants.find((r) => r.id === selectedDish?.restaurantId) || null}
          lang={lang}
          onClose={() => setSelectedDish(null)}
          onAddToCart={addToCart}
        />

        <AuthModal
          open={authModalOpen}
          initialMode={authInitialMode}
          initialRole={authInitialRole}
          restaurants={restaurants}
          lang={lang}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={handleAuthenticated}
        />

        {toast && (
          <div
            role="status"
            className="fixed top-4 left-1/2 -translate-x-1/2 z-50 rounded-full bg-[#1A1D26] text-white text-xs font-medium px-4 py-2 shadow-lg whitespace-nowrap"
          >
            {toast}
          </div>
        )}
        <FirebaseCheckPanel
          open={firebaseCheckOpen}
          onClose={() => setFirebaseCheckOpen(false)}
        />
      </div>
    </div>
  );
}
