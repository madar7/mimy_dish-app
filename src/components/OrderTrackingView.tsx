import { useState } from 'react';
import { Check, Clock, ExternalLink, MapPin, MessageCircle, MessageSquare, Phone, Star } from 'lucide-react';
import {
  apiRequest,
  buildMapsLink,
  buildWhatsAppLink,
  formatMoney,
  formatOrderStatus,
  formatPaymentMethod,
  formatShortDate,
  statusColorClasses,
} from '../lib/api';
import { COPY, formatDeliveryAddress, type AppLanguage } from '../lib/i18n';
import type { Order, SupportTicket } from '../types';

interface OrderTrackingViewProps {
  orders: Order[];
  tickets: SupportTicket[];
  lang?: AppLanguage;
  onOrderUpdated: (order: Order) => void;
  onTicketCreated: (ticket: SupportTicket) => void;
  onBrowse: () => void;
}

export function OrderTrackingView({
  orders,
  tickets,
  lang = 'so',
  onOrderUpdated,
  onTicketCreated,
  onBrowse,
}: OrderTrackingViewProps) {
  const t = COPY[lang];
  const steps = [
    t.stepPlaced,
    t.stepConfirmed,
    t.stepPreparing,
    t.stepReady,
    t.stepPickedUp,
    t.stepOnTheWay,
    t.stepDelivered,
  ];
  const [selectedId, setSelectedId] = useState<string>(orders[0]?.id || '');
  const [ratingOrderId, setRatingOrderId] = useState<string | null>(null);
  const [restaurantRating, setRestaurantRating] = useState(5);
  const [driverRating, setDriverRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketMessage, setTicketMessage] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const activeOrder = orders.find((o) => o.id === selectedId) || orders[0] || null;

  async function handleCancel(order: Order) {
    setError('');
    setFeedback('');
    try {
      const res = await apiRequest<{ order: Order }>(`/api/orders/${order.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by customer' }),
      });
      onOrderUpdated(res.order);
      setFeedback(`${order.orderNumber} ${t.orderCancelledMsg}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel order.');
    }
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!ratingOrderId) return;
    setError('');
    try {
      await apiRequest('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({
          orderId: ratingOrderId,
          restaurantRating,
          driverRating,
          comment: reviewComment,
        }),
      });
      const updated = await apiRequest<{ order: Order }>(`/api/orders/${ratingOrderId}`);
      onOrderUpdated(updated.order);
      setRatingOrderId(null);
      setReviewComment('');
      setFeedback(t.reviewSavedMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit review.');
    }
  }

  async function handleCreateTicket(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const res = await apiRequest<{ ticket: SupportTicket }>('/api/support', {
        method: 'POST',
        body: JSON.stringify({
          subject: ticketSubject,
          message: ticketMessage,
          orderId: activeOrder?.id,
        }),
      });
      onTicketCreated(res.ticket);
      setTicketSubject('');
      setTicketMessage('');
      setFeedback(t.ticketSubmittedMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit ticket.');
    }
  }

  if (orders.length === 0) {
    return (
      <div className="max-w-3xl mx-auto py-16 text-center">
        <h2 className="font-display text-2xl font-semibold">{t.noOrdersYet}</h2>
        <p className="mt-2 text-sm text-[#635C54] dark:text-[#A8A095]">
          {t.noOrdersPrompt}
        </p>
        <button
          type="button"
          onClick={onBrowse}
          className="mt-6 rounded-lg bg-[#FF5722] hover:bg-[#E64A19] text-white text-sm font-semibold px-5 py-2.5"
        >
          {t.browseRestaurants}
        </button>
      </div>
    );
  }

  const progressRatio = activeOrder && activeOrder.progressStep >= 0
    ? Math.min(1, activeOrder.progressStep / 6)
    : 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E6DDD1] dark:border-[#2E2A25] pb-5">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight">{t.ordersTitle}</h2>
          <p className="mt-1 text-sm text-[#635C54] dark:text-[#A8A095]">
            {t.ordersSubtitle}
          </p>
        </div>
        {feedback && <p className="text-xs font-medium text-[#174D38] dark:text-[#6EE7B7]">{feedback}</p>}
        {error && <p className="text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5]">{error}</p>}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Orders list */}
        <div className="lg:col-span-4 space-y-2">
          {orders.map((ord) => (
            <button
              key={ord.id}
              type="button"
              onClick={() => setSelectedId(ord.id)}
              className={`w-full text-left rounded-xl p-4 border transition-colors ${
                activeOrder?.id === ord.id
                  ? 'bg-white dark:bg-[#1D1B18] border-[#FF5722]'
                  : 'bg-white/60 dark:bg-[#1D1B18]/60 border-[#E6DDD1] dark:border-[#2E2A25] hover:bg-white dark:hover:bg-[#1D1B18]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold tabular-nums">{ord.orderNumber}</span>
                <span className={`text-xs font-medium ${statusColorClasses(ord.status)}`}>
                  {formatOrderStatus(ord.status, lang)}
                </span>
              </div>
              <p className="mt-1 font-medium text-sm truncate">{ord.restaurantName}</p>
              <div className="mt-1 flex items-center gap-2 text-xs text-[#635C54] dark:text-[#A8A095]">
                <span className="font-mono tabular-nums">{formatMoney(ord.total)}</span>
                <span aria-hidden="true">·</span>
                <span>{ord.items.reduce((s, i) => s + i.quantity, 0)} {t.itemsLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{formatShortDate(ord.createdAt)}</span>
              </div>
            </button>
          ))}
        </div>

        {/* Selected Order Tracker */}
        {activeOrder && (
          <div className="lg:col-span-8 space-y-6">
            <div className="rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-6 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-[#635C54] dark:text-[#A8A095] font-mono tabular-nums">
                    {activeOrder.orderNumber} · {formatShortDate(activeOrder.createdAt)}
                  </p>
                  <h3 className="mt-1 font-display text-2xl font-semibold">{activeOrder.restaurantName}</h3>
                  {activeOrder.scheduledFor && (
                    <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[#174D38] dark:text-[#FFC857]">
                      <Clock className="w-3.5 h-3.5" />
                      {t.scheduledForLabel}: {activeOrder.scheduledFor}
                    </p>
                  )}
                </div>
                <div className="text-right">
                  <p className={`text-sm font-semibold ${statusColorClasses(activeOrder.status)}`}>
                    {formatOrderStatus(activeOrder.status, lang)}
                  </p>
                  <p className="text-xs text-[#635C54] dark:text-[#A8A095]">
                    {formatPaymentMethod(activeOrder.paymentMethod, lang)}
                    {activeOrder.paymentPhone ? ` (${activeOrder.paymentPhone})` : ''} · {activeOrder.paymentStatus}
                  </p>
                </div>
              </div>

              {/* Clean Stepper */}
              {activeOrder.progressStep >= 0 ? (
                <div className="space-y-3">
                  <div className="relative h-2 rounded-full bg-[#EFE7DC] dark:bg-[#2E2A25] overflow-hidden">
                    <div
                      className="h-full bg-[#FF5722] transition-all duration-300"
                      style={{ width: `${Math.max(8, progressRatio * 100)}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-7 gap-1 text-center">
                    {steps.map((label, idx) => {
                      const done = activeOrder.progressStep >= idx;
                      return (
                        <div key={label} className="space-y-1">
                          <div
                            className={`mx-auto w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-semibold ${
                              done
                                ? 'bg-[#174D38] text-white'
                                : 'bg-[#EFE7DC] dark:bg-[#2E2A25] text-[#635C54] dark:text-[#A8A095]'
                            }`}
                          >
                            {done ? <Check className="w-3 h-3" /> : idx + 1}
                          </div>
                          <p className="text-[10px] leading-tight text-[#635C54] dark:text-[#A8A095]">
                            {label}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-[#B91C1C] dark:text-[#FCA5A5]">
                  {activeOrder.cancelReason || t.orderInactiveMsg}
                </p>
              )}

              {/* Route Visualization SVG */}
              <div className="rounded-xl bg-[#FFF9F2] dark:bg-[#141311] border border-[#E6DDD1] dark:border-[#2E2A25] p-4">
                <div className="flex items-center justify-between text-xs text-[#635C54] dark:text-[#A8A095] mb-3">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#242424] dark:text-[#F5F0E8]">
                    <MapPin className="w-3.5 h-3.5 text-[#FF5722]" />
                    {t.deliveryRoute}
                  </span>
                  <span>
                    {activeOrder.driverName ? `${t.driverLabel}: ${activeOrder.driverName}` : t.awaitingDriver}
                  </span>
                </div>
                <svg viewBox="0 0 600 90" className="w-full h-20" aria-label="Order route progress map">
                  <path
                    d="M 40 55 Q 180 15, 300 48 T 560 45"
                    fill="none"
                    stroke="currentColor"
                    className="text-[#DED3C4] dark:text-[#3A352F]"
                    strokeWidth="4"
                    strokeDasharray="8 8"
                  />
                  <path
                    d="M 40 55 Q 180 15, 300 48 T 560 45"
                    fill="none"
                    stroke="#174D38"
                    strokeWidth="4"
                    pathLength="100"
                    strokeDasharray="100"
                    strokeDashoffset={100 - Math.round(progressRatio * 100)}
                  />
                  <circle cx="40" cy="55" r="9" fill="#174D38" />
                  <text x="40" y="80" textAnchor="middle" className="fill-current text-[11px] text-[#635C54] dark:text-[#A8A095]">
                    {t.kitchen}
                  </text>
                  <circle cx="560" cy="45" r="9" fill="#FF5722" />
                  <text x="560" y="75" textAnchor="middle" className="fill-current text-[11px] text-[#635C54] dark:text-[#A8A095]">
                    {activeOrder.deliveryAddress.label}
                  </text>
                  {activeOrder.progressStep >= 0 && (
                    <circle
                      cx={40 + progressRatio * 520}
                      cy={progressRatio < 0.5 ? 55 - progressRatio * 22 : 44 + (progressRatio - 0.5) * 4}
                      r="7"
                      fill="#FFC857"
                      stroke="#242424"
                      strokeWidth="2"
                    />
                  )}
                </svg>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#635C54] dark:text-[#A8A095]">
                  <span className="inline-flex items-center gap-2 flex-wrap">
                    <span>{formatDeliveryAddress(activeOrder.deliveryAddress)}</span>
                    {typeof activeOrder.deliveryAddress.lat === 'number' &&
                      typeof activeOrder.deliveryAddress.lng === 'number' && (
                        <a
                          href={buildMapsLink(activeOrder.deliveryAddress.lat, activeOrder.deliveryAddress.lng)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#FF5722] font-medium hover:underline"
                        >
                          {t.viewOnMap}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    {activeOrder.restaurantPhone && (
                      <>
                        <a
                          href={`tel:${activeOrder.restaurantPhone.replace(/\s+/g, '')}`}
                          className="inline-flex items-center gap-1 font-medium text-[#242424] dark:text-[#F5F0E8] hover:underline"
                        >
                          <Phone className="w-3 h-3" />
                          {t.callRestaurant}
                        </a>
                        <a
                          href={buildWhatsAppLink(
                            activeOrder.restaurantPhone,
                            `Salaam ${activeOrder.restaurantName}, dalabkeyga ${activeOrder.orderNumber}`
                          )}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-[#174D38] dark:text-[#6EE7B7] hover:underline"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          {t.whatsappLabel}
                        </a>
                      </>
                    )}
                    {activeOrder.driverPhone && (
                      <>
                        <a
                          href={`tel:${activeOrder.driverPhone.replace(/\s+/g, '')}`}
                          className="inline-flex items-center gap-1 font-mono font-semibold text-[#174D38] dark:text-[#6EE7B7] hover:underline"
                        >
                          <Phone className="w-3 h-3" />
                          {t.callDriver}
                        </a>
                        <a
                          href={buildWhatsAppLink(
                            activeOrder.driverPhone,
                            `Salaam, dalabkeyga ${activeOrder.orderNumber} (${formatDeliveryAddress(activeOrder.deliveryAddress)})`
                          )}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-[#174D38] dark:text-[#6EE7B7] hover:underline"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          {t.whatsappLabel}
                        </a>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Itemized Summary */}
              <div className="divide-y divide-[#EFE7DC] dark:divide-[#2E2A25] text-sm">
                {activeOrder.items.map((it) => (
                  <div key={it.productId} className="flex justify-between py-2.5">
                    <span>
                      <span className="font-mono text-xs text-[#635C54] dark:text-[#A8A095] mr-2">
                        {it.quantity}×
                      </span>
                      {it.name}
                    </span>
                    <span className="font-mono tabular-nums">{formatMoney(it.lineTotal)}</span>
                  </div>
                ))}
                <div className="flex justify-between py-2.5 font-semibold">
                  <span>{t.total}</span>
                  <span className="font-mono tabular-nums">{formatMoney(activeOrder.total)}</span>
                </div>
              </div>

              {/* Order Actions */}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                {['pending', 'confirmed'].includes(activeOrder.status) && (
                  <button
                    type="button"
                    onClick={() => handleCancel(activeOrder)}
                    className="rounded-lg border border-[#B91C1C]/40 text-[#B91C1C] dark:text-[#FCA5A5] text-xs font-medium px-4 py-2 hover:bg-[#FEE2E2]/40 dark:hover:bg-[#7F1D1D]/20"
                  >
                    {t.cancelOrder}
                  </button>
                )}
                {activeOrder.status === 'delivered' && !activeOrder.customerRated && (
                  <button
                    type="button"
                    onClick={() => setRatingOrderId(activeOrder.id)}
                    className="rounded-lg bg-[#174D38] hover:bg-[#103828] text-white text-xs font-medium px-4 py-2 inline-flex items-center gap-1.5"
                  >
                    <Star className="w-3.5 h-3.5" />
                    {t.rateOrder}
                  </button>
                )}
              </div>

              {ratingOrderId === activeOrder.id && (
                <form
                  onSubmit={handleSubmitReview}
                  className="pt-4 border-t border-[#E6DDD1] dark:border-[#2E2A25] space-y-3"
                >
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium mb-1">{t.restaurantRating}</label>
                      <select
                        value={restaurantRating}
                        onChange={(e) => setRestaurantRating(Number(e.target.value))}
                        className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs"
                      >
                        {[5, 4, 3, 2, 1].map((n) => (
                          <option key={n} value={n}>
                            {n} {t.stars}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">{t.driverRating}</label>
                      <select
                        value={driverRating}
                        onChange={(e) => setDriverRating(Number(e.target.value))}
                        className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs"
                      >
                        {[5, 4, 3, 2, 1].map((n) => (
                          <option key={n} value={n}>
                            {n} {t.stars}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <textarea
                    required
                    rows={2}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder={t.reviewPlaceholder}
                    className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="rounded-lg bg-[#FF5722] text-white text-xs font-medium px-4 py-2"
                    >
                      {t.submitReview}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRatingOrderId(null)}
                      className="rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] text-xs px-4 py-2"
                    >
                      {t.cancel}
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Customer Support */}
            <div className="rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-6">
              <h4 className="font-display text-base font-semibold inline-flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#174D38] dark:text-[#6EE7B7]" />
                {t.orderSupport}
              </h4>
              <form onSubmit={handleCreateTicket} className="mt-4 space-y-3">
                <input
                  type="text"
                  required
                  value={ticketSubject}
                  onChange={(e) => setTicketSubject(e.target.value)}
                  placeholder={t.supportSubjectPlaceholder}
                  className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs"
                />
                <textarea
                  required
                  rows={2}
                  value={ticketMessage}
                  onChange={(e) => setTicketMessage(e.target.value)}
                  placeholder={t.supportMessagePlaceholder}
                  className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#174D38] hover:bg-[#103828] text-white text-xs font-medium px-4 py-2"
                >
                  {t.sendMessage}
                </button>
              </form>
              {tickets.length > 0 && (
                <div className="mt-5 pt-4 border-t border-[#E6DDD1] dark:border-[#2E2A25] space-y-2.5">
                  {tickets.slice(0, 3).map((tkt) => (
                    <div key={tkt.id} className="text-xs flex items-start justify-between gap-4">
                      <div>
                        <p className="font-medium">{tkt.subject}</p>
                        {tkt.adminReply && (
                          <p className="text-[#174D38] dark:text-[#6EE7B7] mt-0.5">
                            {t.replyLabel}: {tkt.adminReply}
                          </p>
                        )}
                      </div>
                      <span className={`shrink-0 font-medium ${statusColorClasses(tkt.status)}`}>
                        {tkt.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
