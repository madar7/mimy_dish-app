import { useEffect, useState } from 'react';
import { Plus, Trash2, Edit2, Upload, Loader2 } from 'lucide-react';
import { apiRequest, formatMoney, formatOrderStatus, formatShortDate, statusColorClasses } from '../lib/api';
import { localizeCategoryName, type AppLanguage } from '../lib/i18n';
import type { Category, Order, Product, Restaurant } from '../types';
import { FoodImage } from './FoodImage';

interface RestaurantConsoleProps {
  categories: Category[];
  liveTick: number;
  lang?: AppLanguage;
  onCatalogChanged: () => void;
}

interface DashboardData {
  restaurant: Restaurant;
  stats: {
    totalOrders: number;
    pendingOrders: number;
    completedOrders: number;
    grossSales: number;
    netEarnings: number;
    productCount: number;
    rating: number;
  };
  orders: Order[];
  products: Product[];
}

export function RestaurantConsole({ categories, liveTick, lang = 'so', onCatalogChanged }: RestaurantConsoleProps) {
  const so = lang === 'so';
  const [data, setData] = useState<DashboardData | null>(null);
  const [tab, setTab] = useState<'orders' | 'menu' | 'profile'>('orders');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [uploadingTarget, setUploadingTarget] = useState<'dish' | 'cover' | 'logo' | null>(null);

  // Product editor
  const [editingId, setEditingId] = useState<string | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodPrice, setProdPrice] = useState('14.00');
  const [prodCategoryId, setProdCategoryId] = useState(categories[0]?.id || 'cat_somali');
  const [prodImageUrl, setProdImageUrl] = useState('');
  const [showProdForm, setShowProdForm] = useState(false);

  // Profile editor
  const [openingHours, setOpeningHours] = useState('');
  const [phone, setPhone] = useState('');
  const [isOpen, setIsOpen] = useState(true);
  const [description, setDescription] = useState('');
  const [coverImage, setCoverImage] = useState('');
  const [logoUrl, setLogoUrl] = useState('');

  async function loadDashboard() {
    try {
      const res = await apiRequest<DashboardData>('/api/restaurant/dashboard');
      setData(res);
      setOpeningHours(res.restaurant.openingHours);
      setPhone(res.restaurant.phone);
      setIsOpen(res.restaurant.isOpen);
      setDescription(res.restaurant.description);
      setCoverImage(res.restaurant.coverImage || '');
      setLogoUrl(res.restaurant.logoUrl || '');
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load restaurant dashboard.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, [liveTick]);

  async function updateOrderStatus(orderId: string, status: string) {
    setError('');
    setFeedback('');
    try {
      await apiRequest(`/api/orders/${orderId}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      setFeedback(so ? `Dalabka: ${formatOrderStatus(status, lang)}` : `Order marked ${formatOrderStatus(status, lang).toLowerCase()}.`);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    }
  }

  async function handleImageUpload(file: File | undefined, target: 'dish' | 'cover' | 'logo') {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError(so ? 'Kaliya sawirada PNG, JPEG, ama WebP ayaa la oggol yahay.' : 'Only PNG, JPEG, or WebP images are supported.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError(so ? 'Cabirka sawirku waa inuu ka yar yahay 4 MB.' : 'Image must be smaller than 4 MB.');
      return;
    }
    setUploadingTarget(target);
    setError('');
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(file);
      });
      const res = await apiRequest<{ url: string; provider: string }>('/api/uploads/image', {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      });
      if (target === 'dish') setProdImageUrl(res.url);
      if (target === 'cover') setCoverImage(res.url);
      if (target === 'logo') setLogoUrl(res.url);
      setFeedback(so ? 'Sawirka waa la soo geliyay.' : `Image uploaded (${res.provider}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingTarget(null);
    }
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    setError('');
    try {
      const payload = {
        restaurantId: data.restaurant.id,
        categoryId: prodCategoryId,
        name: prodName,
        description: prodDesc,
        price: Number(prodPrice),
        imageUrl: prodImageUrl || data.restaurant.coverImage,
      };
      if (editingId) {
        await apiRequest(`/api/products/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setFeedback('Dish updated.');
      } else {
        await apiRequest('/api/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setFeedback('Dish added to menu.');
      }
      setShowProdForm(false);
      setEditingId(null);
      setProdName('');
      setProdDesc('');
      setProdPrice('14.00');
      setProdImageUrl('');
      await loadDashboard();
      onCatalogChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save dish.');
    }
  }

  async function toggleAvailability(prod: Product) {
    try {
      await apiRequest(`/api/products/${prod.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isAvailable: !prod.isAvailable }),
      });
      await loadDashboard();
      onCatalogChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to toggle availability.');
    }
  }

  async function deleteProduct(id: string) {
    try {
      await apiRequest(`/api/products/${id}`, { method: 'DELETE' });
      setFeedback('Dish removed.');
      await loadDashboard();
      onCatalogChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete dish.');
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    setError('');
    try {
      await apiRequest(`/api/restaurants/${data.restaurant.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          openingHours,
          phone,
          isOpen,
          description,
          ...(coverImage ? { coverImage } : {}),
          ...(logoUrl ? { logoUrl } : {}),
        }),
      });
      setFeedback(so ? 'Xogta maqaayadda waa la cusboonaysiiyay.' : 'Kitchen profile updated.');
      await loadDashboard();
      onCatalogChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update profile.');
    }
  }

  if (loading) {
    return (
      <div className="py-16 space-y-4">
        <div className="h-8 w-64 rounded bg-[#EDE4D8] dark:bg-[#2A2622] animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-24 rounded-xl bg-[#EDE4D8] dark:bg-[#2A2622] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (!data) {
    return <p className="py-12 text-sm text-[#B91C1C] dark:text-[#FCA5A5]">{error || 'No restaurant found.'}</p>;
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E6DDD1] dark:border-[#2E2A25] pb-5">
        <div>
          <p className="text-xs text-[#635C54] dark:text-[#A8A095]">
            {so ? 'Maamulka maqaayadda' : 'Restaurant console'} · {data.restaurant.cuisine} · {data.restaurant.approvalStatus}
          </p>
          <h2 className="mt-1 font-display text-3xl font-semibold tracking-tight">{data.restaurant.name}</h2>
        </div>
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EFE7DC] dark:bg-[#2A2622] w-fit">
          {(['orders', 'menu', 'profile'] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium capitalize whitespace-nowrap transition-colors ${
                tab === key
                  ? 'bg-white dark:bg-[#1D1B18] text-[#242424] dark:text-[#F5F0E8] shadow-xs'
                  : 'text-[#635C54] dark:text-[#A8A095]'
              }`}
            >
              {key === 'orders' ? (so ? 'Dalabaadka' : 'Orders') : key === 'menu' ? (so ? 'Liiska Cuntada' : 'Menu') : (so ? 'Dejinta' : 'Settings')}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-5">
          <p className="text-xs text-[#635C54] dark:text-[#A8A095]">{so ? 'Dalabaadka socda' : 'Active queue'}</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{data.stats.pendingOrders}</p>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-5">
          <p className="text-xs text-[#635C54] dark:text-[#A8A095]">{so ? 'Wadarta iibka' : 'Gross sales'}</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{formatMoney(data.stats.grossSales)}</p>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-5">
          <p className="text-xs text-[#635C54] dark:text-[#A8A095]">{so ? 'Dakhliga saafiga ah' : 'Net earnings'}</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#174D38] dark:text-[#6EE7B7]">
            {formatMoney(data.stats.netEarnings)}
          </p>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-5">
          <p className="text-xs text-[#635C54] dark:text-[#A8A095]">{so ? 'La dhammeeyay / Qiimeyn' : 'Completed / Rating'}</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
            {data.stats.completedOrders} / {data.stats.rating.toFixed(1)}
          </p>
        </div>
      </div>

      {feedback && <p className="text-xs font-medium text-[#174D38] dark:text-[#6EE7B7]">{feedback}</p>}
      {error && <p className="text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5]">{error}</p>}

      {tab === 'orders' && (
        <div className="rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] overflow-hidden">
          {data.orders.length === 0 ? (
            <p className="p-8 text-sm text-[#635C54] dark:text-[#A8A095]">
              No orders yet. Incoming customer orders will appear here live.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E6DDD1] dark:border-[#2E2A25] text-xs text-[#635C54] dark:text-[#A8A095]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Order</th>
                    <th className="py-3 px-4 font-medium">Customer</th>
                    <th className="py-3 px-4 font-medium">Items</th>
                    <th className="py-3 px-4 font-medium text-right">Total</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE7DC] dark:divide-[#2E2A25]">
                  {data.orders.map((ord) => (
                    <tr key={ord.id} className="hover:bg-[#FFF9F2] dark:hover:bg-[#25221E]">
                      <td className="py-3 px-4 font-mono text-xs tabular-nums">
                        {ord.orderNumber}
                        <span className="block text-[11px] font-sans text-[#635C54] dark:text-[#A8A095]">
                          {formatShortDate(ord.createdAt)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs">{ord.customerName}</td>
                      <td className="py-3 px-4 text-xs text-[#635C54] dark:text-[#A8A095]">
                        {ord.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                        {formatMoney(ord.total)}
                      </td>
                      <td className={`py-3 px-4 text-xs font-medium ${statusColorClasses(ord.status)}`}>
                        {formatOrderStatus(ord.status, lang)}
                      </td>
                      <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                        {ord.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => updateOrderStatus(ord.id, 'confirmed')}
                              className="rounded-md bg-[#174D38] text-white text-xs px-3 py-1.5"
                            >
                              {so ? 'Aqbal' : 'Accept'}
                            </button>
                            <button
                              type="button"
                              onClick={() => updateOrderStatus(ord.id, 'rejected')}
                              className="rounded-md border border-[#B91C1C]/40 text-[#B91C1C] dark:text-[#FCA5A5] text-xs px-3 py-1.5"
                            >
                              {so ? 'Diid' : 'Reject'}
                            </button>
                          </>
                        )}
                        {ord.status === 'confirmed' && (
                          <button
                            type="button"
                            onClick={() => updateOrderStatus(ord.id, 'preparing')}
                            className="rounded-md bg-[#FF5722] text-white text-xs px-3 py-1.5"
                          >
                            {so ? 'Bilow diyaarin' : 'Start preparing'}
                          </button>
                        )}
                        {ord.status === 'preparing' && (
                          <button
                            type="button"
                            onClick={() => updateOrderStatus(ord.id, 'ready')}
                            className="rounded-md bg-[#174D38] text-white text-xs px-3 py-1.5"
                          >
                            {so ? 'Diyaar ka dhig' : 'Mark ready'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'menu' && (
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <p className="text-sm text-[#635C54] dark:text-[#A8A095]">
              {data.products.length} menu item(s)
            </p>
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setProdName('');
                setProdDesc('');
                setProdPrice('14.00');
                setShowProdForm(true);
              }}
              className="rounded-lg bg-[#FF5722] hover:bg-[#E64A19] text-white text-xs font-semibold px-4 py-2 inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Add dish
            </button>
          </div>

          {showProdForm && (
            <form
              onSubmit={handleSaveProduct}
              className="rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-5 space-y-3"
            >
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder={so ? 'Magaca cuntada' : 'Dish name'}
                  className="rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  step="0.01"
                  min="0.5"
                  required
                  value={prodPrice}
                  onChange={(e) => setProdPrice(e.target.value)}
                  placeholder={so ? 'Qiimaha ($)' : 'Price'}
                  className="rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs font-mono"
                />
                <select
                  value={prodCategoryId}
                  onChange={(e) => setProdCategoryId(e.target.value)}
                  className="rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {localizeCategoryName(c.slug, c.name, lang)}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                required
                rows={2}
                value={prodDesc}
                onChange={(e) => setProdDesc(e.target.value)}
                placeholder={so ? 'Faahfaahin kooban oo cuntada ah...' : 'Short appetizing description...'}
                className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs"
              />
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs font-medium cursor-pointer hover:border-[#FF5722]">
                  {uploadingTarget === 'dish' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 text-[#FF5722]" />
                  )}
                  {uploadingTarget === 'dish'
                    ? so ? 'Waa la soo gelinayaa...' : 'Uploading...'
                    : so ? 'Soo geli sawirka cuntada' : 'Upload dish photo'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={(e) => handleImageUpload(e.target.files?.[0], 'dish')}
                  />
                </label>
                {prodImageUrl && (
                  <img src={prodImageUrl} alt="Dish preview" className="w-10 h-10 rounded-lg object-cover border border-[#E6DDD1]" />
                )}
              </div>
              <div className="flex gap-2">
                <button type="submit" className="rounded-lg bg-[#174D38] text-white text-xs font-medium px-4 py-2">
                  {editingId ? (so ? 'Kaydi isbeddelka' : 'Save changes') : (so ? 'Abuur cunto' : 'Create dish')}
                </button>
                <button
                  type="button"
                  onClick={() => setShowProdForm(false)}
                  className="rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] text-xs px-4 py-2"
                >
                  {so ? 'Jooji' : 'Cancel'}
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {data.products.map((prod) => (
              <div
                key={prod.id}
                className="rounded-xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] overflow-hidden flex flex-col"
              >
                <FoodImage src={prod.imageUrl} alt={prod.name} className="w-full aspect-[4/3]" />
                <div className="p-4 flex-1 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-semibold text-sm">{prod.name}</h4>
                    <span className="font-mono text-sm tabular-nums">{formatMoney(prod.price)}</span>
                  </div>
                  <p className="mt-1 text-xs text-[#635C54] dark:text-[#A8A095] line-clamp-2 flex-1">
                    {prod.description}
                  </p>
                  <div className="mt-4 pt-3 border-t border-[#EFE7DC] dark:border-[#2E2A25] flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={() => toggleAvailability(prod)}
                      className={`font-medium ${
                        prod.isAvailable ? 'text-[#174D38] dark:text-[#6EE7B7]' : 'text-[#B91C1C] dark:text-[#FCA5A5]'
                      }`}
                    >
                      {prod.isAvailable ? 'Available' : 'Sold out'}
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(prod.id);
                          setProdName(prod.name);
                          setProdDesc(prod.description);
                          setProdPrice(String(prod.price));
                          setProdCategoryId(prod.categoryId);
                          setProdImageUrl(prod.imageUrl || '');
                          setShowProdForm(true);
                        }}
                        aria-label={`Edit ${prod.name}`}
                        className="p-1.5 rounded hover:bg-[#F5EEE4] dark:hover:bg-[#2A2622]"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteProduct(prod.id)}
                        aria-label={`Delete ${prod.name}`}
                        className="p-1.5 rounded hover:bg-[#FEE2E2]/50 text-[#B91C1C]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="max-w-xl rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">{so ? 'Aqbalida dalabaadka' : 'Accepting orders'}</span>
            <button
              type="button"
              onClick={() => setIsOpen(!isOpen)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                isOpen
                  ? 'bg-[#174D38] text-white'
                  : 'bg-[#EFE7DC] dark:bg-[#2A2622] text-[#635C54] dark:text-[#A8A095]'
              }`}
            >
              {isOpen ? (so ? 'Hadda way furan tahay' : 'Open now') : (so ? 'Xiran' : 'Closed')}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="inline-flex items-center gap-2 rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs font-medium cursor-pointer hover:border-[#FF5722]">
              {uploadingTarget === 'cover' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5 text-[#FF5722]" />}
              {so ? 'Sawirka daboolka' : 'Upload cover'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => handleImageUpload(e.target.files?.[0], 'cover')}
              />
            </label>
            <label className="inline-flex items-center gap-2 rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs font-medium cursor-pointer hover:border-[#FF5722]">
              {uploadingTarget === 'logo' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5 text-[#FF5722]" />}
              {so ? 'Astaanta (Logo)' : 'Upload logo'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => handleImageUpload(e.target.files?.[0], 'logo')}
              />
            </label>
          </div>
          {(coverImage || logoUrl) && (
            <div className="flex items-center gap-3">
              {coverImage && <img src={coverImage} alt="Cover preview" className="h-12 w-24 rounded-lg object-cover border border-[#E6DDD1]" />}
              {logoUrl && <img src={logoUrl} alt="Logo preview" className="h-12 w-12 rounded-full object-cover border border-[#E6DDD1] bg-white" />}
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-[#635C54] dark:text-[#A8A095] mb-1">
              {so ? 'Saacadaha shaqada' : 'Opening hours'}
            </label>
            <input
              type="text"
              value={openingHours}
              onChange={(e) => setOpeningHours(e.target.value)}
              className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#635C54] dark:text-[#A8A095] mb-1">
              {so ? 'Taleefanka maqaayadda' : 'Kitchen phone'}
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#635C54] dark:text-[#A8A095] mb-1">
              {so ? 'Faahfaahin' : 'Description'}
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3.5 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-[#FF5722] hover:bg-[#E64A19] text-white text-sm font-semibold px-5 py-2.5"
          >
            {so ? 'Kaydi xogta' : 'Save profile'}
          </button>
        </form>
      )}
    </div>
  );
}
