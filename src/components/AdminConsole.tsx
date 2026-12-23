import { useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { apiRequest, formatMoney, formatOrderStatus, formatShortDate, getAccessToken, statusColorClasses } from '../lib/api';
import type { AppLanguage } from '../lib/i18n';
import type {
  AppSettings,
  AuditLog,
  Banner,
  Category,
  Coupon,
  Driver,
  Order,
  Restaurant,
  Review,
  SupportTicket,
  User,
} from '../types';

interface AdminConsoleProps {
  liveTick: number;
  lang?: AppLanguage;
  onCatalogChanged: () => void;
}

interface AdminDashboardStats {
  stats: {
    totalCustomers: number;
    totalRestaurants: number;
    pendingRestaurants: number;
    totalDrivers: number;
    onlineDrivers: number;
    totalOrders: number;
    pendingOrders: number;
    completedOrders: number;
    cancelledOrders: number;
    totalRevenue: number;
    commissionRevenue: number;
    openTickets: number;
  };
  dailySeries: Array<{ label: string; revenue: number; orders: number }>;
  topRestaurants: Array<{ name: string; orders: number; revenue: number }>;
}

type AdminTab = 'overview' | 'restaurants' | 'orders' | 'users' | 'promotions' | 'support' | 'settings';

export function AdminConsole({ liveTick, lang = 'so', onCatalogChanged }: AdminConsoleProps) {
  const so = lang === 'so';
  const [tab, setTab] = useState<AdminTab>('overview');
  const [dashboard, setDashboard] = useState<AdminDashboardStats | null>(null);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  // New coupon form
  const [cpnCode, setCpnCode] = useState('');
  const [cpnTitle, setCpnTitle] = useState('');
  const [cpnType, setCpnType] = useState<'percent' | 'fixed' | 'free_delivery'>('percent');
  const [cpnValue, setCpnValue] = useState('15');
  const [cpnMin, setCpnMin] = useState('20');

  // New category & banner forms
  const [catName, setCatName] = useState('');
  const [banTitle, setBanTitle] = useState('');
  const [banSubtitle, setBanSubtitle] = useState('');

  async function loadAll() {
    try {
      const [d, r, o, u, drv, c, t, rv, aud, s, catRes, banRes] = await Promise.all([
        apiRequest<AdminDashboardStats>('/api/admin/dashboard'),
        apiRequest<{ restaurants: Restaurant[] }>('/api/admin/restaurants'),
        apiRequest<{ orders: Order[] }>('/api/admin/orders'),
        apiRequest<{ users: User[] }>('/api/admin/users'),
        apiRequest<{ drivers: Driver[] }>('/api/admin/drivers'),
        apiRequest<{ coupons: Coupon[] }>('/api/admin/coupons'),
        apiRequest<{ tickets: SupportTicket[] }>('/api/admin/support'),
        apiRequest<{ reviews: Review[] }>('/api/admin/reviews'),
        apiRequest<{ logs: AuditLog[] }>('/api/admin/audit-logs'),
        apiRequest<{ settings: AppSettings }>('/api/admin/settings'),
        apiRequest<{ categories: Category[] }>('/api/categories'),
        apiRequest<{ banners: Banner[] }>('/api/admin/banners'),
      ]);
      setDashboard(d);
      setRestaurants(r.restaurants);
      setOrders(o.orders);
      setUsers(u.users);
      setDrivers(drv.drivers);
      setCoupons(c.coupons);
      setTickets(t.tickets);
      setReviews(rv.reviews);
      setAuditLogs(aud.logs);
      setSettings(s.settings);
      setCategories(catRes.categories);
      setBanners(banRes.banners);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin console.');
    }
  }

  useEffect(() => {
    loadAll();
  }, [liveTick]);

  async function handleExportCsv() {
    try {
      const token = getAccessToken();
      const res = await fetch('/api/admin/reports?format=csv', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'foodfuse-orders-report.csv';
      a.click();
      URL.revokeObjectURL(url);
      setFeedback('CSV report downloaded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV export failed.');
    }
  }

  async function setRestaurantApproval(id: string, approvalStatus: 'approved' | 'rejected') {
    try {
      await apiRequest(`/api/admin/restaurants/${id}/status`, {
        method: 'PUT',
        body: JSON.stringify({ approvalStatus }),
      });
      setFeedback(`Restaurant ${approvalStatus}.`);
      await loadAll();
      onCatalogChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    }
  }

  async function createCoupon(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/coupons', {
        method: 'POST',
        body: JSON.stringify({
          code: cpnCode,
          title: cpnTitle,
          discountType: cpnType,
          value: Number(cpnValue),
          minOrderAmount: Number(cpnMin),
        }),
      });
      setCpnCode('');
      setCpnTitle('');
      setFeedback('Coupon created.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create coupon.');
    }
  }

  async function updateRestaurantCommission(id: string, commissionPct: number) {
    try {
      const rate = Math.max(0, Math.min(50, commissionPct)) / 100;
      await apiRequest(`/api/admin/restaurants/${id}/status`, {
        method: 'PUT',
        body: JSON.stringify({ commissionRate: rate }),
      });
      setFeedback('Commission rate updated.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Commission update failed.');
    }
  }

  async function assignDriverToOrder(orderId: string, driverId: string) {
    if (!driverId) return;
    try {
      await apiRequest('/api/deliveries/assign', {
        method: 'POST',
        body: JSON.stringify({ orderId, driverId }),
      });
      setFeedback('Driver assigned to order.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to assign driver.');
    }
  }

  async function toggleUserActive(u: User) {
    try {
      await apiRequest(`/api/admin/users/${u.id}`, {
        method: 'PUT',
        body: JSON.stringify({ active: !u.active }),
      });
      setFeedback(`Account ${u.active ? 'suspended' : 'reactivated'}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update user.');
    }
  }

  async function toggleDriverVerified(d: Driver) {
    try {
      await apiRequest(`/api/admin/drivers/${d.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isVerified: !d.isVerified }),
      });
      setFeedback(`Driver ${d.isVerified ? 'unverified' : 'verified'}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update driver.');
    }
  }

  async function toggleCoupon(id: string, active: boolean) {
    try {
      await apiRequest(`/api/admin/coupons/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !active }),
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update coupon.');
    }
  }

  async function deleteCoupon(id: string) {
    try {
      await apiRequest(`/api/admin/coupons/${id}`, { method: 'DELETE' });
      setFeedback('Coupon removed.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete coupon.');
    }
  }

  async function addCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!catName.trim()) return;
    try {
      await apiRequest('/api/admin/categories', {
        method: 'POST',
        body: JSON.stringify({ name: catName.trim() }),
      });
      setCatName('');
      setFeedback('Category added.');
      await loadAll();
      onCatalogChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add category.');
    }
  }

  async function deleteCategory(id: string) {
    try {
      await apiRequest(`/api/admin/categories/${id}`, { method: 'DELETE' });
      await loadAll();
      onCatalogChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete category.');
    }
  }

  async function addBanner(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/banners', {
        method: 'POST',
        body: JSON.stringify({ title: banTitle, subtitle: banSubtitle }),
      });
      setBanTitle('');
      setBanSubtitle('');
      setFeedback('Promotional banner published.');
      await loadAll();
      onCatalogChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish banner.');
    }
  }

  async function deleteBanner(id: string) {
    try {
      await apiRequest(`/api/admin/banners/${id}`, { method: 'DELETE' });
      await loadAll();
      onCatalogChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete banner.');
    }
  }

  async function deleteReview(id: string) {
    try {
      await apiRequest(`/api/admin/reviews/${id}`, { method: 'DELETE' });
      setFeedback('Review removed.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete review.');
    }
  }

  async function resolveTicket(id: string, adminReply: string) {
    try {
      await apiRequest(`/api/support/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'resolved', adminReply: adminReply || 'Resolved by support team.' }),
      });
      setFeedback('Ticket resolved.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update ticket.');
    }
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    try {
      await apiRequest('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          defaultDeliveryFee: Number(settings.defaultDeliveryFee),
          freeDeliveryThreshold: Number(settings.freeDeliveryThreshold),
          defaultCommissionRate: Number(settings.defaultCommissionRate ?? 0.14),
          taxRate: Number(settings.taxRate),
          driverBasePayout: Number(settings.driverBasePayout ?? 4.5),
          sosExchangeRate: Number(settings.sosExchangeRate ?? 27000),
          codEnabled: settings.codEnabled,
          onlinePaymentEnabled: settings.onlinePaymentEnabled,
        }),
      });
      setFeedback(so ? 'Dejinta madasha waa la kaydiyay.' : 'Platform settings saved.');
      onCatalogChanged();
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    }
  }

  const maxRev = Math.max(10, ...(dashboard?.dailySeries.map((d) => d.revenue) || [10]));

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#E6DDD1] dark:border-[#2E2A25] pb-5">
        <div>
          <p className="text-xs text-[#635C54] dark:text-[#A8A095]">
            {so ? 'Maamulka madasha' : 'Platform governance'}
          </p>
          <h2 className="mt-1 font-display text-3xl font-semibold tracking-tight">
            {so ? 'Maamulka guud (Admin)' : 'Admin dashboard'}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={handleExportCsv}
            className="rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-white dark:bg-[#1D1B18] px-3.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 hover:border-[#FF5722]"
          >
            <Download className="w-3.5 h-3.5" />
            {so ? 'Soo degso CSV' : 'Export CSV'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-lg bg-[#174D38] text-white px-3.5 py-2 text-xs font-medium inline-flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            {so ? 'Daabac PDF' : 'Print PDF'}
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EFE7DC] dark:bg-[#2A2622] overflow-x-auto no-print">
        {(
          [
            ['overview', so ? 'Guudmar' : 'Overview'],
            ['restaurants', so ? 'Maqaayadaha' : 'Restaurants'],
            ['orders', so ? 'Dalabaadka' : 'Orders'],
            ['users', so ? 'Isticmaalayaasha & Darawalada' : 'Users & Drivers'],
            ['promotions', so ? 'Qaybaha & Qiimo-dhimis' : 'Catalog & Promos'],
            ['support', so ? 'Taageerada & Faallooyinka' : 'Support & Reviews'],
            ['settings', so ? 'Dejinta & Diiwaanka' : 'Settings & Logs'],
          ] as Array<[AdminTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              tab === key
                ? 'bg-white dark:bg-[#1D1B18] text-[#242424] dark:text-[#F5F0E8] shadow-xs'
                : 'text-[#635C54] dark:text-[#A8A095]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {feedback && <p className="text-xs font-medium text-[#174D38] dark:text-[#6EE7B7]">{feedback}</p>}
      {error && <p className="text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5]">{error}</p>}

      {tab === 'overview' && dashboard && (
        <div className="space-y-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-5">
              <p className="text-xs text-[#635C54] dark:text-[#A8A095]">{so ? 'Wadarta dakhliga' : 'Total revenue'}</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                {formatMoney(dashboard.stats.totalRevenue)}
              </p>
            </div>
            <div className="rounded-xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-5">
              <p className="text-xs text-[#635C54] dark:text-[#A8A095]">{so ? 'Khidmadda madasha' : 'Platform commission'}</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#174D38] dark:text-[#6EE7B7]">
                {formatMoney(dashboard.stats.commissionRevenue)}
              </p>
            </div>
            <div className="rounded-xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-5">
              <p className="text-xs text-[#635C54] dark:text-[#A8A095]">{so ? 'Dalabaad (Socda / Dham)' : 'Orders (Active / Done)'}</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                {dashboard.stats.pendingOrders} / {dashboard.stats.completedOrders}
              </p>
            </div>
            <div className="rounded-xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-5">
              <p className="text-xs text-[#635C54] dark:text-[#A8A095]">{so ? 'Maqaayado / Darawalo' : 'Kitchens / Drivers'}</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                {dashboard.stats.totalRestaurants} / {dashboard.stats.totalDrivers}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-6">
              <h3 className="font-display text-base font-semibold">7-day revenue</h3>
              <svg viewBox="0 0 420 180" className="mt-4 w-full h-44" role="img" aria-label="7-day revenue bar chart">
                {dashboard.dailySeries.map((day, idx) => {
                  const barH = Math.max(6, (day.revenue / maxRev) * 120);
                  const x = 18 + idx * 58;
                  const y = 140 - barH;
                  return (
                    <g key={day.label + idx}>
                      <rect x={x} y={y} width="32" height={barH} rx="6" fill={day.revenue > 0 ? '#FF5722' : '#E6DDD1'} />
                      <text x={x + 16} y="160" textAnchor="middle" className="fill-current text-[11px] text-[#635C54] dark:text-[#A8A095]">
                        {day.label}
                      </text>
                      {day.revenue > 0 && (
                        <text x={x + 16} y={y - 6} textAnchor="middle" className="fill-current text-[10px] font-mono text-[#242424] dark:text-[#F5F0E8]">
                          ${Math.round(day.revenue)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-6">
              <h3 className="font-display text-base font-semibold mb-4">Top restaurants</h3>
              <div className="divide-y divide-[#EFE7DC] dark:divide-[#2E2A25]">
                {dashboard.topRestaurants.map((r) => (
                  <div key={r.name} className="py-3 flex items-center justify-between text-sm">
                    <div>
                      <p className="font-medium">{r.name}</p>
                      <p className="text-xs text-[#635C54] dark:text-[#A8A095]">{r.orders} order(s)</p>
                    </div>
                    <span className="font-mono text-sm tabular-nums">{formatMoney(r.revenue)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'restaurants' && (
        <div className="rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E6DDD1] dark:border-[#2E2A25] text-[#635C54] dark:text-[#A8A095]">
              <tr>
                <th className="py-3 px-4 font-medium">Restaurant</th>
                <th className="py-3 px-4 font-medium">Cuisine</th>
                <th className="py-3 px-4 font-medium">Commission</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE7DC] dark:divide-[#2E2A25]">
              {restaurants.map((r) => (
                <tr key={r.id}>
                  <td className="py-3 px-4 font-medium text-sm">{r.name}</td>
                  <td className="py-3 px-4 text-[#635C54] dark:text-[#A8A095]">{r.cuisine}</td>
                  <td className="py-3 px-4 font-mono tabular-nums">
                    <select
                      aria-label={`Commission rate for ${r.name}`}
                      value={Math.round(r.commissionRate * 100)}
                      onChange={(e) => updateRestaurantCommission(r.id, Number(e.target.value))}
                      className="rounded border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-2 py-1 text-xs font-mono"
                    >
                      {[10, 12, 14, 15, 18, 20, 25].map((pct) => (
                        <option key={pct} value={pct}>
                          {pct}%
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className={`py-3 px-4 font-medium capitalize ${statusColorClasses(r.approvalStatus)}`}>
                    {r.approvalStatus}
                  </td>
                  <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                    {r.approvalStatus !== 'approved' && (
                      <button
                        type="button"
                        onClick={() => setRestaurantApproval(r.id, 'approved')}
                        className="rounded-md bg-[#174D38] text-white px-3 py-1"
                      >
                        Approve
                      </button>
                    )}
                    {r.approvalStatus !== 'rejected' && (
                      <button
                        type="button"
                        onClick={() => setRestaurantApproval(r.id, 'rejected')}
                        className="rounded-md border border-[#B91C1C]/40 text-[#B91C1C] px-3 py-1"
                      >
                        Reject
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'orders' && (
        <div className="rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E6DDD1] dark:border-[#2E2A25] text-[#635C54] dark:text-[#A8A095]">
              <tr>
                <th className="py-3 px-4 font-medium">Order</th>
                <th className="py-3 px-4 font-medium">Customer</th>
                <th className="py-3 px-4 font-medium">Restaurant</th>
                <th className="py-3 px-4 font-medium text-right">Total</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium">Driver</th>
                <th className="py-3 px-4 font-medium">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE7DC] dark:divide-[#2E2A25]">
              {orders.map((o) => (
                <tr key={o.id}>
                  <td className="py-3 px-4 font-mono tabular-nums">{o.orderNumber}</td>
                  <td className="py-3 px-4">{o.customerName}</td>
                  <td className="py-3 px-4">{o.restaurantName}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{formatMoney(o.total)}</td>
                  <td className={`py-3 px-4 font-medium ${statusColorClasses(o.status)}`}>
                    {formatOrderStatus(o.status)}
                  </td>
                  <td className="py-3 px-4">
                    {o.driverName ? (
                      <span>{o.driverName}</span>
                    ) : drivers.length > 0 && !['delivered', 'cancelled', 'rejected'].includes(o.status) ? (
                      <select
                        defaultValue=""
                        onChange={(e) => assignDriverToOrder(o.id, e.target.value)}
                        className="rounded border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-2 py-1 text-xs"
                      >
                        <option value="">Assign...</option>
                        {drivers.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-[#635C54] dark:text-[#A8A095]">Unassigned</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-[#635C54] dark:text-[#A8A095]">{formatShortDate(o.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-5">
            <h3 className="font-display text-base font-semibold mb-3">Registered accounts ({users.length})</h3>
            <div className="divide-y divide-[#EFE7DC] dark:divide-[#2E2A25] text-xs">
              {users.map((u) => (
                <div key={u.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-sm">{u.name}</p>
                    <p className="text-[#635C54] dark:text-[#A8A095]">
                      {u.email} · <span className="capitalize">{u.role}</span>
                    </p>
                  </div>
                  {u.role !== 'admin' && (
                    <button
                      type="button"
                      onClick={() => toggleUserActive(u)}
                      className={`px-2.5 py-1 rounded border text-[11px] font-medium ${
                        u.active
                          ? 'border-[#174D38]/30 text-[#174D38] dark:text-[#6EE7B7]'
                          : 'border-[#B91C1C]/40 text-[#B91C1C]'
                      }`}
                    >
                      {u.active ? 'Active' : 'Suspended'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-5">
            <h3 className="font-display text-base font-semibold mb-3">Drivers ({drivers.length})</h3>
            {drivers.length === 0 ? (
              <p className="text-xs text-[#635C54] dark:text-[#A8A095]">No drivers registered yet.</p>
            ) : (
              <div className="divide-y divide-[#EFE7DC] dark:divide-[#2E2A25] text-xs">
                {drivers.map((d) => (
                  <div key={d.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-sm">{d.name}</p>
                      <p className="text-[#635C54] dark:text-[#A8A095]">
                        {d.vehicleType} · {d.completedDeliveries} deliveries · {d.isOnline ? 'Online' : 'Offline'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleDriverVerified(d)}
                      className={`px-2.5 py-1 rounded border text-[11px] font-medium ${
                        d.isVerified
                          ? 'border-[#174D38]/30 text-[#174D38] dark:text-[#6EE7B7]'
                          : 'border-[#B45309]/40 text-[#B45309]'
                      }`}
                    >
                      {d.isVerified ? 'Verified' : 'Verify'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'promotions' && (
        <div className="space-y-6">
          <form
            onSubmit={createCoupon}
            className="rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-5 grid grid-cols-1 md:grid-cols-6 gap-3"
          >
            <input
              type="text"
              required
              value={cpnCode}
              onChange={(e) => setCpnCode(e.target.value.toUpperCase())}
              placeholder="Code"
              className="rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs font-mono"
            />
            <input
              type="text"
              required
              value={cpnTitle}
              onChange={(e) => setCpnTitle(e.target.value)}
              placeholder="Description"
              className="md:col-span-2 rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs"
            />
            <select
              value={cpnType}
              onChange={(e) => setCpnType(e.target.value as 'percent' | 'fixed' | 'free_delivery')}
              className="rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs"
            >
              <option value="percent">% off</option>
              <option value="fixed">$ off</option>
              <option value="free_delivery">Free delivery</option>
            </select>
            <input
              type="number"
              min="0"
              value={cpnValue}
              onChange={(e) => setCpnValue(e.target.value)}
              placeholder="Value"
              className="rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs font-mono"
            />
            <button type="submit" className="rounded-lg bg-[#FF5722] text-white text-xs font-semibold px-4 py-2">
              Add coupon
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {coupons.map((c) => (
              <div
                key={c.code}
                className="rounded-xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <p className="font-mono text-sm font-semibold text-[#FF5722]">{c.code}</p>
                  <p className="text-xs">{c.title}</p>
                  <p className="text-xs text-[#635C54] dark:text-[#A8A095]">
                    Min {formatMoney(c.minOrderAmount)} · Used {c.usageCount ?? 0} times
                  </p>
                </div>
                {c.id && (
                  <div className="flex items-center justify-between text-xs pt-2 border-t border-[#EFE7DC] dark:border-[#2E2A25]">
                    <button
                      type="button"
                      onClick={() => toggleCoupon(c.id!, Boolean(c.active))}
                      className="font-medium text-[#174D38] dark:text-[#6EE7B7]"
                    >
                      {c.active ? 'Disable' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteCoupon(c.id!)}
                      className="text-[#B91C1C]"
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4 border-t border-[#E6DDD1] dark:border-[#2E2A25]">
            <div className="rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-5 space-y-4">
              <h3 className="font-display text-base font-semibold">Food categories</h3>
              <form onSubmit={addCategory} className="flex gap-2">
                <input
                  type="text"
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="New category (e.g. Desserts)"
                  className="flex-1 rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs"
                />
                <button type="submit" className="rounded-lg bg-[#174D38] text-white text-xs font-medium px-4 py-2">
                  Add
                </button>
              </form>
              <div className="divide-y divide-[#EFE7DC] dark:divide-[#2E2A25] text-xs">
                {categories.map((cat) => (
                  <div key={cat.id} className="py-2 flex items-center justify-between">
                    <span className="font-medium">{cat.name}</span>
                    <button
                      type="button"
                      onClick={() => deleteCategory(cat.id)}
                      className="text-[#B91C1C]"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-5 space-y-4">
              <h3 className="font-display text-base font-semibold">Promotional banners</h3>
              <form onSubmit={addBanner} className="space-y-2.5">
                <input
                  type="text"
                  required
                  value={banTitle}
                  onChange={(e) => setBanTitle(e.target.value)}
                  placeholder="Headline"
                  className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  required
                  value={banSubtitle}
                  onChange={(e) => setBanSubtitle(e.target.value)}
                  placeholder="Short campaign subtitle"
                  className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs"
                />
                <button type="submit" className="rounded-lg bg-[#FF5722] text-white text-xs font-medium px-4 py-2">
                  Publish banner
                </button>
              </form>
              <div className="divide-y divide-[#EFE7DC] dark:divide-[#2E2A25] text-xs">
                {banners.map((b) => (
                  <div key={b.id} className="py-2 flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">{b.title}</p>
                      <p className="text-[#635C54] dark:text-[#A8A095] line-clamp-1">{b.subtitle}</p>
                    </div>
                    <button type="button" onClick={() => deleteBanner(b.id)} className="text-[#B91C1C] shrink-0">
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-5 space-y-4">
            <h3 className="font-display text-base font-semibold">Support tickets</h3>
            {tickets.map((t) => (
              <div key={t.id} className="pb-4 border-b border-[#EFE7DC] dark:border-[#2E2A25] last:border-b-0 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-sm">{t.subject}</span>
                  <span className={`font-medium ${statusColorClasses(t.status)}`}>{t.status}</span>
                </div>
                <p className="text-[#635C54] dark:text-[#A8A095]">{t.message}</p>
                {t.status !== 'resolved' && (
                  <button
                    type="button"
                    onClick={() => resolveTicket(t.id, 'Thank you for reaching out — our team has addressed this.')}
                    className="mt-1 rounded-md bg-[#174D38] text-white px-3 py-1"
                  >
                    Mark resolved
                  </button>
                )}
              </div>
            ))}
          </div>
          <div className="rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-5 space-y-4">
            <h3 className="font-display text-base font-semibold">Customer reviews</h3>
            {reviews.map((rv) => (
              <div key={rv.id} className="pb-3 border-b border-[#EFE7DC] dark:border-[#2E2A25] last:border-b-0 text-xs flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium">
                    {rv.customerName} · {rv.restaurantRating}/5 stars
                  </p>
                  <p className="mt-1 text-[#635C54] dark:text-[#A8A095]">{rv.comment}</p>
                </div>
                <button
                  type="button"
                  onClick={() => deleteReview(rv.id)}
                  className="text-[#B91C1C] shrink-0"
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'settings' && settings && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={saveSettings}
            className="rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-6 space-y-4"
          >
            <h3 className="font-display text-base font-semibold">
              {so ? 'Khidmadaha & habka lacag bixinta' : 'Platform fees & payments'}
            </h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-[#635C54] dark:text-[#A8A095]">
                  {so ? 'Khidmadda gaarsiinta ($)' : 'Default delivery fee ($)'}
                </span>
                <input
                  type="number"
                  step="0.01"
                  value={settings.defaultDeliveryFee}
                  onChange={(e) => setSettings({ ...settings, defaultDeliveryFee: Number(e.target.value) })}
                  className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#635C54] dark:text-[#A8A095]">
                  {so ? 'Xadka gaarsiinta bilaashka ($)' : 'Free delivery threshold ($)'}
                </span>
                <input
                  type="number"
                  step="1"
                  value={settings.freeDeliveryThreshold}
                  onChange={(e) => setSettings({ ...settings, freeDeliveryThreshold: Number(e.target.value) })}
                  className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#635C54] dark:text-[#A8A095]">
                  {so ? 'Qiimaha komishanka (0–0.5)' : 'Commission rate (0–0.5)'}
                </span>
                <input
                  type="number"
                  step="0.01"
                  value={settings.defaultCommissionRate ?? 0.14}
                  onChange={(e) => setSettings({ ...settings, defaultCommissionRate: Number(e.target.value) })}
                  className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#635C54] dark:text-[#A8A095]">
                  {so ? 'Mushaharka darawalka ($)' : 'Driver base payout ($)'}
                </span>
                <input
                  type="number"
                  step="0.25"
                  value={settings.driverBasePayout ?? 4.5}
                  onChange={(e) => setSettings({ ...settings, driverBasePayout: Number(e.target.value) })}
                  className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 font-mono"
                />
              </label>
              <label className="space-y-1 col-span-2">
                <span className="text-[#635C54] dark:text-[#A8A095]">
                  {so ? 'Sarifka Shilin Soomaali (1 USD = Sh.So.)' : 'Somali Shilling rate (1 USD = Sh.So.)'}
                </span>
                <input
                  type="number"
                  step="100"
                  min="500"
                  max="100000"
                  value={settings.sosExchangeRate ?? 27000}
                  onChange={(e) => setSettings({ ...settings, sosExchangeRate: Number(e.target.value) })}
                  className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 font-mono"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-4 text-xs">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={settings.codEnabled}
                  onChange={(e) => setSettings({ ...settings, codEnabled: e.target.checked })}
                  className="accent-[#FF5722]"
                />
                {so ? 'Lacag marka la keeno waa furan' : 'Cash on delivery enabled'}
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={settings.onlinePaymentEnabled}
                  onChange={(e) => setSettings({ ...settings, onlinePaymentEnabled: e.target.checked })}
                  className="accent-[#FF5722]"
                />
                {so ? 'Lacag bixinta mobile/kaar waa furan' : 'Mobile & card payments enabled'}
              </label>
            </div>
            <button type="submit" className="rounded-lg bg-[#FF5722] text-white text-xs font-semibold px-4 py-2.5">
              {so ? 'Kaydi dejinta' : 'Save settings'}
            </button>
          </form>

          <div className="rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-6">
            <h3 className="font-display text-base font-semibold mb-3">Audit trail</h3>
            <div className="space-y-2.5 max-h-72 overflow-y-auto text-xs">
              {auditLogs.length === 0 ? (
                <p className="text-[#635C54] dark:text-[#A8A095]">Administrative changes are logged here.</p>
              ) : (
                auditLogs.map((log) => (
                  <div key={log.id} className="pb-2 border-b border-[#EFE7DC] dark:border-[#2E2A25]">
                    <p className="font-medium">{log.action}</p>
                    <p className="text-[#635C54] dark:text-[#A8A095]">
                      {log.actorEmail} · {log.details}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
