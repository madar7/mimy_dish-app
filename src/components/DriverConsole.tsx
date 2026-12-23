import { useEffect, useState } from 'react';
import { ExternalLink, MapPin, MessageCircle, Phone } from 'lucide-react';
import {
  apiRequest,
  buildMapsLink,
  buildWhatsAppLink,
  formatMoney,
  formatOrderStatus,
  formatShortDate,
  statusColorClasses,
} from '../lib/api';
import { formatDeliveryAddress, type AppLanguage } from '../lib/i18n';
import type { Driver, Order } from '../types';

interface DriverConsoleProps {
  liveTick: number;
  lang?: AppLanguage;
}

interface DriverPayload {
  driver: Driver;
  availableOrders: Order[];
  myOrders: Order[];
}

export function DriverConsole({ liveTick, lang = 'so' }: DriverConsoleProps) {
  const so = lang === 'so';
  const [data, setData] = useState<DriverPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  async function loadDriver() {
    try {
      const res = await apiRequest<DriverPayload>('/api/drivers/me');
      setData(res);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load driver dashboard.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDriver();
  }, [liveTick]);

  async function toggleOnline() {
    if (!data) return;
    try {
      await apiRequest('/api/drivers/availability', {
        method: 'POST',
        body: JSON.stringify({ isOnline: !data.driver.isOnline }),
      });
      await loadDriver();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update availability.');
    }
  }

  async function acceptDelivery(orderId: string) {
    setError('');
    setFeedback('');
    try {
      await apiRequest(`/api/deliveries/${orderId}/accept`, { method: 'POST' });
      setFeedback('Delivery accepted.');
      await loadDriver();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not accept delivery.');
    }
  }

  async function updateDeliveryStatus(orderId: string, status: 'picked_up' | 'out_for_delivery' | 'delivered') {
    setError('');
    setFeedback('');
    try {
      await apiRequest(`/api/deliveries/${orderId}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      setFeedback(`Delivery marked ${formatOrderStatus(status).toLowerCase()}.`);
      await loadDriver();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update delivery status.');
    }
  }

  if (loading) {
    return (
      <div className="py-12 grid grid-cols-1 md:grid-cols-3 gap-4">
        {[1, 2, 3].map((n) => (
          <div key={n} className="h-24 rounded-xl bg-[#EDE4D8] dark:bg-[#2A2622] animate-pulse" />
        ))}
      </div>
    );
  }

  if (!data) {
    return <p className="py-12 text-sm text-[#B91C1C] dark:text-[#FCA5A5]">{error || 'Driver profile missing.'}</p>;
  }

  const activeDeliveries = data.myOrders.filter((o) => !['delivered', 'cancelled', 'rejected'].includes(o.status));
  const completedDeliveries = data.myOrders.filter((o) => o.status === 'delivered');

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E6DDD1] dark:border-[#2E2A25] pb-5">
        <div>
          <p className="text-xs text-[#635C54] dark:text-[#A8A095]">
            {so ? 'Darawalka gaarsiinta' : 'Delivery driver'} · {data.driver.vehicleType} · {data.driver.plateNumber}
          </p>
          <h2 className="mt-1 font-display text-3xl font-semibold tracking-tight">{data.driver.name}</h2>
        </div>
        <button
          type="button"
          onClick={toggleOnline}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            data.driver.isOnline
              ? 'bg-[#174D38] text-white'
              : 'bg-[#EFE7DC] dark:bg-[#2A2622] text-[#635C54] dark:text-[#A8A095]'
          }`}
        >
          {data.driver.isOnline
            ? so ? 'Online · Diyaar u ah safar' : 'Online · Accepting trips'
            : so ? 'Offline · Taabo si aad online u noqoto' : 'Offline · Tap to go online'}
        </button>
      </div>

      {/* Earnings KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-5">
          <p className="text-xs text-[#635C54] dark:text-[#A8A095]">{so ? 'Wadarta dakhliga' : 'Total earnings'}</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#174D38] dark:text-[#6EE7B7]">
            {formatMoney(data.driver.totalEarnings)}
          </p>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-5">
          <p className="text-xs text-[#635C54] dark:text-[#A8A095]">{so ? 'Safarada la dhammeeyay' : 'Completed runs'}</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
            {data.driver.completedDeliveries}
          </p>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-5">
          <p className="text-xs text-[#635C54] dark:text-[#A8A095]">{so ? 'Dalabaadka furan' : 'Open pickups'}</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
            {data.availableOrders.length}
          </p>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-5">
          <p className="text-xs text-[#635C54] dark:text-[#A8A095]">{so ? 'Qiimeyn' : 'Rating'}</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{data.driver.rating.toFixed(1)}</p>
        </div>
      </div>

      {feedback && <p className="text-xs font-medium text-[#174D38] dark:text-[#6EE7B7]">{feedback}</p>}
      {error && <p className="text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5]">{error}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
        {/* Available Requests */}
        <div className="space-y-4">
          <h3 className="font-display text-lg font-semibold">
            {so ? 'Codsiyada gaarsiinta ee furan' : 'Available delivery requests'}
          </h3>
          {data.availableOrders.length === 0 ? (
            <div className="rounded-xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-6 text-sm text-[#635C54] dark:text-[#A8A095]">
              {so
                ? 'Hadda dalab sugaya qaadis ma jiro. Dalabaadka diyaarka ah halkan ayay toos uga soo muuqanayaan.'
                : 'No orders are waiting for pickup right now. Ready orders from kitchens appear here instantly.'}
            </div>
          ) : (
            data.availableOrders.map((ord) => (
              <div
                key={ord.id}
                className="rounded-xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-5 space-y-3"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="font-mono text-xs text-[#635C54] dark:text-[#A8A095]">{ord.orderNumber}</p>
                    <h4 className="font-semibold text-base">{ord.restaurantName}</h4>
                  </div>
                  <span className="font-mono text-sm font-semibold text-[#174D38] dark:text-[#6EE7B7]">
                    +{formatMoney(ord.driverPayout)}
                  </span>
                </div>
                <p className="text-xs text-[#635C54] dark:text-[#A8A095] flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#FF5722] shrink-0" />
                  {formatDeliveryAddress(ord.deliveryAddress)}
                </p>
                <button
                  type="button"
                  disabled={!data.driver.isOnline}
                  onClick={() => acceptDelivery(ord.id)}
                  className="w-full rounded-lg bg-[#FF5722] hover:bg-[#E64A19] disabled:opacity-50 text-white text-xs font-semibold py-2.5"
                >
                  {so ? 'Aqbal gaarsiinta' : 'Accept delivery'}
                </button>
              </div>
            ))
          )}
        </div>

        {/* Active Runs */}
        <div className="space-y-4">
          <h3 className="font-display text-lg font-semibold">
            {so ? 'Gaarsiinta socota' : 'Active deliveries'}
          </h3>
          {activeDeliveries.length === 0 ? (
            <div className="rounded-xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-6 text-sm text-[#635C54] dark:text-[#A8A095]">
              {so
                ? 'Aqbal codsi furan si aad u bilowdo qaadista iyo la socodka tooska ah.'
                : 'Accept an open request to begin pickup and live delivery tracking.'}
            </div>
          ) : (
            activeDeliveries.map((ord) => (
              <div
                key={ord.id}
                className="rounded-xl bg-white dark:bg-[#1D1B18] border border-[#FF5722]/60 p-5 space-y-4"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="font-mono text-xs text-[#635C54] dark:text-[#A8A095]">{ord.orderNumber}</p>
                    <h4 className="font-semibold text-base">{ord.customerName}</h4>
                  </div>
                  <span className={`text-xs font-semibold ${statusColorClasses(ord.status)}`}>
                    {formatOrderStatus(ord.status, lang)}
                  </span>
                </div>
                <div className="text-xs text-[#635C54] dark:text-[#A8A095] space-y-1.5">
                  <p>{so ? 'Qaadista' : 'Pickup'}: {ord.restaurantName}</p>
                  <p className="flex flex-wrap items-center gap-2">
                    <span>{so ? 'Geynta' : 'Drop-off'}: {formatDeliveryAddress(ord.deliveryAddress)}</span>
                    {typeof ord.deliveryAddress.lat === 'number' && typeof ord.deliveryAddress.lng === 'number' && (
                      <a
                        href={buildMapsLink(ord.deliveryAddress.lat, ord.deliveryAddress.lng)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#FF5722] font-medium hover:underline"
                      >
                        {so ? 'Khariidad' : 'Map'}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <a
                      href={`tel:${ord.customerPhone.replace(/\s+/g, '')}`}
                      className="inline-flex items-center gap-1 font-mono font-medium text-[#242424] dark:text-[#F5F0E8] hover:underline"
                    >
                      <Phone className="w-3 h-3" />
                      {ord.customerPhone}
                    </a>
                    <a
                      href={buildWhatsAppLink(
                        ord.customerPhone,
                        `Salaam ${ord.customerName}, waxaan ahay darawalka dalabkaaga ${ord.orderNumber}.`
                      )}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#174D38] dark:text-[#6EE7B7] hover:underline"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp
                    </a>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {ord.status === 'ready' && (
                    <button
                      type="button"
                      onClick={() => updateDeliveryStatus(ord.id, 'picked_up')}
                      className="rounded-lg bg-[#174D38] text-white text-xs font-semibold px-4 py-2"
                    >
                      {so ? 'Xaqiiji qaadista' : 'Confirm pickup'}
                    </button>
                  )}
                  {ord.status === 'picked_up' && (
                    <button
                      type="button"
                      onClick={() => updateDeliveryStatus(ord.id, 'out_for_delivery')}
                      className="rounded-lg bg-[#FF5722] text-white text-xs font-semibold px-4 py-2"
                    >
                      {so ? 'Bilow jidka' : 'Start route'}
                    </button>
                  )}
                  {['picked_up', 'out_for_delivery'].includes(ord.status) && (
                    <button
                      type="button"
                      onClick={() => updateDeliveryStatus(ord.id, 'delivered')}
                      className="rounded-lg bg-[#174D38] text-white text-xs font-semibold px-4 py-2"
                    >
                      {so ? 'Xaqiiji gaarsiinta' : 'Confirm delivered'}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* History */}
      {completedDeliveries.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6DDD1] dark:border-[#2E2A25]">
            <h3 className="font-display text-base font-semibold">{so ? 'Taariikhda gaarsiinta' : 'Delivery history'}</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <tbody className="divide-y divide-[#EFE7DC] dark:divide-[#2E2A25]">
                {completedDeliveries.map((ord) => (
                  <tr key={ord.id}>
                    <td className="py-3 px-5 font-mono">{ord.orderNumber}</td>
                    <td className="py-3 px-5">{ord.restaurantName}</td>
                    <td className="py-3 px-5 text-[#635C54] dark:text-[#A8A095]">
                      {formatShortDate(ord.updatedAt)}
                    </td>
                    <td className="py-3 px-5 text-right font-mono text-[#174D38] dark:text-[#6EE7B7]">
                      {formatMoney(ord.driverPayout)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
