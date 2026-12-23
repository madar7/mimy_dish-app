import { useMemo, useState } from 'react';
import { Minus, Plus, ShoppingBag, Trash2, X, Loader2, Smartphone, LocateFixed, Clock, CheckCircle2, ExternalLink } from 'lucide-react';
import { apiRequest, buildMapsLink, formatMoney } from '../lib/api';
import { COPY, formatDeliveryAddress, type AppLanguage } from '../lib/i18n';
import {
  SOMALIA_CITIES,
  SOMALIA_PAYMENT_OPTIONS,
  getDistrictSuggestions,
  getPopularPlaceSuggestions,
  isMobileMoneyMethod,
} from '../lib/somalia';
import type { Address, AppSettings, CartItem, Coupon, Order, PaymentMethod, Restaurant, User } from '../types';
import { FoodImage } from './FoodImage';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  restaurants: Restaurant[];
  addresses: Address[];
  settings: AppSettings | null;
  user: User | null;
  availableCoupons?: Coupon[];
  lang?: AppLanguage;
  onClose: () => void;
  onUpdateQty: (productId: string, delta: number) => void;
  onClearRestaurant: (restaurantId: string) => void;
  onRequireAuth: () => void;
  onAddressCreated: (address: Address) => void;
  onOrderPlaced: (order: Order) => void;
}

export function CartDrawer({
  open,
  items,
  restaurants,
  addresses,
  settings,
  user,
  availableCoupons = [],
  lang = 'so',
  onClose,
  onUpdateQty,
  onClearRestaurant,
  onRequireAuth,
  onAddressCreated,
  onOrderPlaced,
}: CartDrawerProps) {
  const t = COPY[lang];
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<string>('');
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [showNewAddress, setShowNewAddress] = useState(false);
  const [label, setLabel] = useState(lang === 'so' ? 'Guriga' : 'Home');
  const [city, setCity] = useState(lang === 'so' ? 'Muqdisho' : 'Mogadishu');
  const [neighborhood, setNeighborhood] = useState('');
  const [nearbyPlace, setNearbyPlace] = useState('');
  const [landmark, setLandmark] = useState('');
  const [instructions, setInstructions] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discount: number;
    freeDelivery: boolean;
  } | null>(null);
  const [couponMessage, setCouponMessage] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('evc_plus');
  const [paymentPhone, setPaymentPhone] = useState('');
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState('');
  const [scheduleMode, setScheduleMode] = useState<'asap' | 'lunch' | 'dinner' | 'custom'>('asap');
  const [customScheduleTime, setCustomScheduleTime] = useState('18:30');
  const [pendingSandbox, setPendingSandbox] = useState<{
    order: Order;
    paymentId: string;
    ussdHint: string;
    message: string;
  } | null>(null);
  const [confirmingSandbox, setConfirmingSandbox] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const districtOptions = useMemo(() => getDistrictSuggestions(city), [city]);
  const placeOptions = useMemo(() => getPopularPlaceSuggestions(city), [city]);
  const activePaymentMeta =
    SOMALIA_PAYMENT_OPTIONS.find((p) => p.id === paymentMethod) || SOMALIA_PAYMENT_OPTIONS[0];

  const groups = useMemo(() => {
    const map = new Map<string, { restaurantId: string; restaurantName: string; items: CartItem[] }>();
    items.forEach((item) => {
      const prev = map.get(item.restaurantId) || {
        restaurantId: item.restaurantId,
        restaurantName: item.restaurantName,
        items: [],
      };
      prev.items.push(item);
      map.set(item.restaurantId, prev);
    });
    return Array.from(map.values());
  }, [items]);

  const activeGroup = groups.find((g) => g.restaurantId === selectedRestaurantId) || groups[0] || null;
  const activeRestaurant = restaurants.find((r) => r.id === activeGroup?.restaurantId) || null;
  const subtotal = activeGroup
    ? activeGroup.items.reduce((sum, i) => sum + i.price * i.quantity, 0)
    : 0;
  const freeThreshold = settings?.freeDeliveryThreshold ?? 45;
  const deliveryFee =
    !activeRestaurant || subtotal >= freeThreshold || appliedCoupon?.freeDelivery
      ? 0
      : activeRestaurant.deliveryFee;
  const discount = appliedCoupon ? Math.min(appliedCoupon.discount, subtotal) : 0;
  const tax = Math.max(0, subtotal - discount) * (settings?.taxRate ?? 0.08);
  const total = Math.max(0, subtotal - discount) + deliveryFee + tax;

  if (!open) return null;

  async function handleApplyCoupon(overrideCode?: string) {
    const code = (overrideCode ?? couponInput).trim().toUpperCase();
    if (!code) return;
    setCouponInput(code);
    setCouponMessage('');
    setError('');
    try {
      const res = await apiRequest<{
        coupon: { code: string; discount: number; freeDelivery: boolean };
      }>('/api/coupons/validate', {
        method: 'POST',
        body: JSON.stringify({ code, subtotal }),
      });
      setAppliedCoupon(res.coupon);
      setCouponMessage(`${res.coupon.code} ✓`);
    } catch (err) {
      setAppliedCoupon(null);
      setCouponMessage(err instanceof Error ? err.message : 'Coupon invalid');
    }
  }

  function handleCaptureGps() {
    setGpsStatus('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus(t.gpsUnavailable);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({
          lat: Math.round(pos.coords.latitude * 100000) / 100000,
          lng: Math.round(pos.coords.longitude * 100000) / 100000,
        });
        setGpsStatus(t.gpsCaptured);
      },
      () => {
        setGpsStatus(t.gpsUnavailable);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  async function handleSaveAddress() {
    if (!user) {
      onRequireAuth();
      return;
    }
    try {
      const res = await apiRequest<{ address: Address }>('/api/users/addresses', {
        method: 'POST',
        body: JSON.stringify({
          label,
          city,
          neighborhood,
          nearbyPlace,
          landmark,
          instructions,
          ...(gpsCoords ? { lat: gpsCoords.lat, lng: gpsCoords.lng } : {}),
        }),
      });
      onAddressCreated(res.address);
      setSelectedAddressId(res.address.id);
      setShowNewAddress(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save address');
    }
  }

  async function handlePlaceOrder() {
    setError('');
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!activeGroup || !activeRestaurant) return;

    const chosenAddress =
      addresses.find((a) => a.id === selectedAddressId) || addresses.find((a) => a.isDefault) || addresses[0];
    const deliveryAddress =
      chosenAddress && !showNewAddress
        ? {
            label: chosenAddress.label,
            city: chosenAddress.city,
            neighborhood: chosenAddress.neighborhood || chosenAddress.street || 'Hodan',
            nearbyPlace: chosenAddress.nearbyPlace || chosenAddress.city,
            landmark: chosenAddress.landmark || 'Agagaarka wadada',
            instructions: chosenAddress.instructions,
            ...(typeof chosenAddress.lat === 'number' && typeof chosenAddress.lng === 'number'
              ? { lat: chosenAddress.lat, lng: chosenAddress.lng }
              : {}),
          }
        : city && neighborhood && nearbyPlace && landmark
        ? {
            label,
            city,
            neighborhood,
            nearbyPlace,
            landmark,
            instructions,
            ...(gpsCoords ? { lat: gpsCoords.lat, lng: gpsCoords.lng } : {}),
          }
        : null;

    if (!deliveryAddress) {
      setShowNewAddress(true);
      setError(t.addressRequired);
      return;
    }

    const effectivePhone = (paymentPhone.trim() || user.phone || '').trim();
    if (isMobileMoneyMethod(paymentMethod) && effectivePhone.replace(/\D/g, '').length < 7) {
      setError(t.mobileMoneyRequired);
      return;
    }

    const scheduledFor =
      scheduleMode === 'lunch'
        ? t.lunchLabel
        : scheduleMode === 'dinner'
        ? t.dinnerLabel
        : scheduleMode === 'custom' && customScheduleTime
        ? customScheduleTime
        : null;

    setSubmitting(true);
    try {
      const res = await apiRequest<{
        order: Order;
        payment?: { id: string; providerMode?: 'live' | 'sandbox'; ussdHint?: string | null };
        ussdHint?: string | null;
        gatewayMode?: 'live' | 'sandbox';
        paymentMessage?: string;
      }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          restaurantId: activeGroup.restaurantId,
          items: activeGroup.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
          paymentMethod,
          paymentPhone: isMobileMoneyMethod(paymentMethod) ? effectivePhone : null,
          couponCode: appliedCoupon?.code || null,
          scheduledFor,
          deliveryAddress,
        }),
      });
      setAppliedCoupon(null);
      setCouponInput('');
      setCouponMessage('');
      setGpsCoords(null);
      setGpsStatus('');
      setScheduleMode('asap');
      onOrderPlaced(res.order);

      if (res.gatewayMode === 'sandbox' && res.ussdHint && res.payment?.id) {
        setPendingSandbox({
          order: res.order,
          paymentId: res.payment.id,
          ussdHint: res.ussdHint,
          message: res.paymentMessage || '',
        });
      } else {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to place order');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmSandboxPayment() {
    if (!pendingSandbox) return;
    setConfirmingSandbox(true);
    setError('');
    try {
      const res = await apiRequest<{ order?: Order }>(`/api/payments/${pendingSandbox.paymentId}/confirm-sandbox`, {
        method: 'POST',
      });
      if (res.order) onOrderPlaced(res.order);
      setPendingSandbox(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Confirmation failed');
    } finally {
      setConfirmingSandbox(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]">
      <div className="relative flex h-full w-full max-w-md flex-col bg-white dark:bg-[#1D1B18] text-[#242424] dark:text-[#F5F0E8] border-l border-[#E6DDD1] dark:border-[#2E2A25] shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E6DDD1] dark:border-[#2E2A25]">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-[#FF5722]" />
            <h2 className="font-display text-lg font-semibold">{t.basketTitle}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart"
            className="p-2 rounded-lg text-[#635C54] dark:text-[#A8A095] hover:bg-[#F5EEE4] dark:hover:bg-[#2A2622]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {pendingSandbox ? (
            <div className="py-6 space-y-5">
              <div className="rounded-2xl border border-[#174D38]/30 bg-[#174D38]/5 p-5 space-y-3">
                <div className="flex items-center gap-2 text-[#174D38] dark:text-[#6EE7B7]">
                  <CheckCircle2 className="w-5 h-5" />
                  <h3 className="font-display font-semibold text-base">{t.sandboxPayTitle}</h3>
                </div>
                <p className="text-xs text-[#635C54] dark:text-[#A8A095]">
                  {pendingSandbox.order.orderNumber} · {formatMoney(pendingSandbox.order.total)}
                </p>
                <div className="rounded-xl bg-white dark:bg-[#141311] border border-[#E6DDD1] dark:border-[#2E2A25] p-3 text-center">
                  <p className="text-[11px] text-[#635C54] dark:text-[#A8A095] mb-1">USSD</p>
                  <p className="font-mono text-lg font-semibold text-[#FF5722] tracking-wide">
                    {pendingSandbox.ussdHint}
                  </p>
                </div>
                <p className="text-xs text-[#635C54] dark:text-[#A8A095]">{pendingSandbox.message}</p>
                {error && <p className="text-xs text-[#B91C1C] dark:text-[#FCA5A5]">{error}</p>}
                <button
                  type="button"
                  disabled={confirmingSandbox}
                  onClick={handleConfirmSandboxPayment}
                  className="w-full rounded-lg bg-[#174D38] hover:bg-[#103828] disabled:opacity-50 text-white text-xs font-semibold py-2.5 px-4 flex items-center justify-center gap-2"
                >
                  {confirmingSandbox && <Loader2 className="w-4 h-4 animate-spin" />}
                  {t.sandboxConfirmBtn}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingSandbox(null);
                    onClose();
                  }}
                  className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] text-xs font-medium py-2 text-[#635C54] dark:text-[#A8A095]"
                >
                  {t.ordersTitle}
                </button>
              </div>
            </div>
          ) : groups.length === 0 ? (
            <div className="py-16 text-center">
              <ShoppingBag className="w-10 h-10 mx-auto text-[#B5AEA4] mb-3" />
              <p className="font-medium text-sm">{t.basketEmpty}</p>
              <p className="text-xs text-[#635C54] dark:text-[#A8A095] mt-1">
                {t.basketEmptyHint}
              </p>
            </div>
          ) : (
            <>
              {groups.length > 1 && (
                <div>
                  <p className="text-xs font-medium text-[#635C54] dark:text-[#A8A095] mb-2">
                    {t.selectKitchen} ({groups.length} {t.basketsLabel})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {groups.map((g) => (
                      <button
                        key={g.restaurantId}
                        type="button"
                        onClick={() => {
                          setSelectedRestaurantId(g.restaurantId);
                          setAppliedCoupon(null);
                          setCouponMessage('');
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border whitespace-nowrap transition-colors ${
                          activeGroup?.restaurantId === g.restaurantId
                            ? 'border-[#FF5722] bg-[#FF5722]/10 text-[#E64A19] dark:text-[#FF8A65]'
                            : 'border-[#E6DDD1] dark:border-[#2E2A25] text-[#635C54] dark:text-[#A8A095]'
                        }`}
                      >
                        {g.restaurantName} ({g.items.reduce((s, i) => s + i.quantity, 0)})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeGroup && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display font-semibold text-base">{activeGroup.restaurantName}</h3>
                    <button
                      type="button"
                      onClick={() => onClearRestaurant(activeGroup.restaurantId)}
                      className="text-xs text-[#635C54] dark:text-[#A8A095] hover:text-[#B91C1C] inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {t.clear}
                    </button>
                  </div>

                  <div className="divide-y divide-[#EFE7DC] dark:divide-[#2E2A25]">
                    {activeGroup.items.map((item) => (
                      <div key={item.productId} className="flex items-center gap-3 py-3">
                        <FoodImage
                          src={item.imageUrl}
                          alt={item.name}
                          className="w-14 h-14 rounded-lg shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium truncate">{item.name}</p>
                          <p className="text-xs font-mono tabular-nums text-[#635C54] dark:text-[#A8A095]">
                            {formatMoney(item.price)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.productId, -1)}
                            aria-label={`Remove one ${item.name}`}
                            className="w-7 h-7 rounded-md border border-[#E6DDD1] dark:border-[#2E2A25] flex items-center justify-center hover:bg-[#F5EEE4] dark:hover:bg-[#2A2622]"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-xs font-mono tabular-nums w-4 text-center">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.productId, 1)}
                            aria-label={`Add one ${item.name}`}
                            className="w-7 h-7 rounded-md border border-[#E6DDD1] dark:border-[#2E2A25] flex items-center justify-center hover:bg-[#F5EEE4] dark:hover:bg-[#2A2622]"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Coupon */}
              <div className="pt-4 border-t border-[#E6DDD1] dark:border-[#2E2A25]">
                <label className="block text-xs font-medium text-[#635C54] dark:text-[#A8A095] mb-1.5">
                  {t.discountCode}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="FUSE20, FREEDEL, WELCOME10"
                    className="flex-1 rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs font-mono focus:border-[#FF5722] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleApplyCoupon()}
                    className="px-4 py-2 rounded-lg bg-[#174D38] hover:bg-[#103828] text-white text-xs font-medium whitespace-nowrap"
                  >
                    {t.apply}
                  </button>
                </div>
                {availableCoupons.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {availableCoupons.map((cpn) => (
                      <button
                        key={cpn.code}
                        type="button"
                        onClick={() => handleApplyCoupon(cpn.code)}
                        className="text-[11px] font-mono px-2 py-1 rounded border border-[#E6DDD1] dark:border-[#2E2A25] text-[#635C54] dark:text-[#A8A095] hover:border-[#FF5722] hover:text-[#FF5722] transition-colors"
                      >
                        {cpn.code}
                      </button>
                    ))}
                  </div>
                )}
                {couponMessage && (
                  <p className="mt-1.5 text-xs text-[#174D38] dark:text-[#FFC857]">{couponMessage}</p>
                )}
              </div>

              {/* Delivery Address (Somalia: Magaalada, Xaafadda, Meesha u dhaw, Calaamad) */}
              <div className="pt-4 border-t border-[#E6DDD1] dark:border-[#2E2A25] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#635C54] dark:text-[#A8A095]">
                    {t.deliveryAddress}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowNewAddress(!showNewAddress)}
                    className="text-xs font-medium text-[#FF5722] hover:underline"
                  >
                    {showNewAddress ? t.cancel : t.addNew}
                  </button>
                </div>

                {addresses.length > 0 && !showNewAddress && (
                  <div className="space-y-2">
                    {addresses.map((adr) => (
                      <label
                        key={adr.id}
                        className={`flex items-start gap-2.5 rounded-lg border p-3 cursor-pointer text-xs ${
                          (selectedAddressId || addresses[0].id) === adr.id
                            ? 'border-[#FF5722] bg-[#FF5722]/5'
                            : 'border-[#E6DDD1] dark:border-[#2E2A25]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="delivery-address"
                          checked={(selectedAddressId || addresses[0].id) === adr.id}
                          onChange={() => setSelectedAddressId(adr.id)}
                          className="mt-0.5 accent-[#FF5722]"
                        />
                        <span>
                          <strong className="block font-medium text-[#242424] dark:text-[#F5F0E8]">
                            {adr.label}
                          </strong>
                          <span className="text-[#635C54] dark:text-[#A8A095]">
                            {formatDeliveryAddress(adr)}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                )}

                {(showNewAddress || addresses.length === 0) && (
                  <div className="space-y-2.5">
                    <input
                      type="text"
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                      placeholder={t.labelField}
                      className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs focus:border-[#FF5722] focus:outline-none"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        list="somalia-cities-cart"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder={t.cityField}
                        className="rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs focus:border-[#FF5722] focus:outline-none"
                      />
                      <input
                        type="text"
                        list="somalia-districts-cart"
                        value={neighborhood}
                        onChange={(e) => setNeighborhood(e.target.value)}
                        placeholder={t.neighborhoodField}
                        className="rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs focus:border-[#FF5722] focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        list="somalia-places-cart"
                        value={nearbyPlace}
                        onChange={(e) => setNearbyPlace(e.target.value)}
                        placeholder={t.nearbyPlaceField}
                        className="rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs focus:border-[#FF5722] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={landmark}
                        onChange={(e) => setLandmark(e.target.value)}
                        placeholder={t.landmarkField}
                        className="rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs focus:border-[#FF5722] focus:outline-none"
                      />
                    </div>
                    <datalist id="somalia-cities-cart">
                      {SOMALIA_CITIES.map((c) => (
                        <option key={c.name} value={lang === 'so' ? c.labelSo : c.name} />
                      ))}
                    </datalist>
                    <datalist id="somalia-districts-cart">
                      {districtOptions.map((d) => (
                        <option key={d} value={d} />
                      ))}
                    </datalist>
                    <datalist id="somalia-places-cart">
                      {placeOptions.map((p) => (
                        <option key={p} value={p} />
                      ))}
                    </datalist>
                    <input
                      type="text"
                      value={instructions}
                      onChange={(e) => setInstructions(e.target.value)}
                      placeholder={t.instructionsField}
                      className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs focus:border-[#FF5722] focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={handleCaptureGps}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#174D38] dark:text-[#6EE7B7] hover:underline"
                      >
                        <LocateFixed className="w-3.5 h-3.5" />
                        {t.useGps}
                      </button>
                      {gpsCoords && (
                        <a
                          href={buildMapsLink(gpsCoords.lat, gpsCoords.lng)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-mono text-[#FF5722] hover:underline"
                        >
                          {gpsCoords.lat.toFixed(4)}, {gpsCoords.lng.toFixed(4)}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                    {gpsStatus && <p className="text-[11px] text-[#635C54] dark:text-[#A8A095]">{gpsStatus}</p>}
                    {user && city && neighborhood && nearbyPlace && landmark && (
                      <button
                        type="button"
                        onClick={handleSaveAddress}
                        className="text-xs font-medium text-[#174D38] dark:text-[#6EE7B7] hover:underline"
                      >
                        {t.saveAddressToProfile}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Delivery Schedule */}
              <div className="pt-4 border-t border-[#E6DDD1] dark:border-[#2E2A25] space-y-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#635C54] dark:text-[#A8A095]">
                  <Clock className="w-3.5 h-3.5 text-[#FF5722]" />
                  {t.deliveryTimeLabel}
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['asap', t.asapLabel],
                      ['lunch', t.lunchLabel],
                      ['dinner', t.dinnerLabel],
                      ['custom', t.customTimeLabel],
                    ] as const
                  ).map(([key, labelText]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setScheduleMode(key)}
                      className={`py-2 px-2.5 rounded-lg border text-xs font-medium text-left transition-colors ${
                        scheduleMode === key
                          ? 'border-[#174D38] bg-[#174D38]/10 text-[#174D38] dark:text-[#6EE7B7]'
                          : 'border-[#E6DDD1] dark:border-[#2E2A25] text-[#635C54] dark:text-[#A8A095]'
                      }`}
                    >
                      {labelText}
                    </button>
                  ))}
                </div>
                {scheduleMode === 'custom' && (
                  <input
                    type="time"
                    value={customScheduleTime}
                    onChange={(e) => setCustomScheduleTime(e.target.value)}
                    className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs font-mono"
                  />
                )}
              </div>

              {/* Payment Method (Somalia Mobile Money + COD + Card) */}
              <div className="pt-4 border-t border-[#E6DDD1] dark:border-[#2E2A25] space-y-2.5">
                <span className="block text-xs font-medium text-[#635C54] dark:text-[#A8A095]">
                  {t.paymentMethod}
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {SOMALIA_PAYMENT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPaymentMethod(opt.id)}
                      className={`py-2 px-3 rounded-lg border text-left transition-colors ${
                        paymentMethod === opt.id
                          ? 'border-[#FF5722] bg-[#FF5722]/10 text-[#E64A19] dark:text-[#FF8A65]'
                          : 'border-[#E6DDD1] dark:border-[#2E2A25] text-[#635C54] dark:text-[#A8A095]'
                      }`}
                    >
                      <span className="block text-xs font-semibold leading-tight">
                        {lang === 'so' ? opt.labelSo : opt.labelEn}
                      </span>
                      <span className="block text-[10px] opacity-80 mt-0.5 leading-tight">
                        {lang === 'so' ? opt.shortHintSo : opt.shortHintEn}
                      </span>
                    </button>
                  ))}
                </div>

                {activePaymentMeta.requiresPhone && (
                  <div className="pt-1">
                    <label className="block text-[11px] font-medium text-[#635C54] dark:text-[#A8A095] mb-1 inline-flex items-center gap-1">
                      <Smartphone className="w-3.5 h-3.5 text-[#FF5722]" />
                      {t.mobileMoneyNumber}
                    </label>
                    <input
                      type="tel"
                      value={paymentPhone}
                      onChange={(e) => setPaymentPhone(e.target.value)}
                      placeholder={user?.phone || activePaymentMeta.phonePlaceholder}
                      className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs font-mono focus:border-[#FF5722] focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {activeGroup && !pendingSandbox && (
          <div className="px-6 py-4 border-t border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#161412] space-y-2.5">
            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-[#635C54] dark:text-[#A8A095]">
                <span>{t.subtotal}</span>
                <span className="font-mono tabular-nums">{formatMoney(subtotal)}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-[#174D38] dark:text-[#6EE7B7]">
                  <span>{t.discount} ({appliedCoupon?.code})</span>
                  <span className="font-mono tabular-nums">-{formatMoney(discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#635C54] dark:text-[#A8A095]">
                <span>{t.deliveryFee}</span>
                <span className="font-mono tabular-nums">
                  {deliveryFee === 0 ? t.free : formatMoney(deliveryFee)}
                </span>
              </div>
              <div className="flex justify-between text-[#635C54] dark:text-[#A8A095]">
                <span>{t.tax}</span>
                <span className="font-mono tabular-nums">{formatMoney(tax)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#E6DDD1] dark:border-[#2E2A25] text-sm font-semibold">
                <span>{t.total}</span>
                <span className="font-mono tabular-nums">{formatMoney(total)}</span>
              </div>
            </div>

            {activeRestaurant && subtotal < activeRestaurant.minOrderAmount && (
              <p className="text-xs text-[#B45309] dark:text-[#FFC857]">
                {t.minOrderNotice} {activeRestaurant.name} {t.isText} {formatMoney(activeRestaurant.minOrderAmount)}.
              </p>
            )}

            {error && (
              <p className="text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5]">{error}</p>
            )}

            <button
              type="button"
              disabled={
                submitting ||
                Boolean(activeRestaurant && subtotal < activeRestaurant.minOrderAmount)
              }
              onClick={handlePlaceOrder}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#FF5722] hover:bg-[#E64A19] disabled:opacity-50 text-white text-sm font-semibold py-3 px-4 transition-colors"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {user ? `${t.placeOrder} · ${formatMoney(total)}` : t.signInToPlaceOrder}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
