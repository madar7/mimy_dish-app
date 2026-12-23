// In-memory bearer token holder (never stored in localStorage/sessionStorage)
let memoryAccessToken: string | null = null;
let memoryRefreshToken: string | null = null;

export function setAuthTokens(accessToken: string | null, refreshToken: string | null) {
  memoryAccessToken = accessToken;
  memoryRefreshToken = refreshToken;
}

export function getAccessToken(): string | null {
  return memoryAccessToken;
}

export class ApiError extends Error {
  public status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  retryOnUnauthorized = true
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryAccessToken) {
    headers.set('Authorization', `Bearer ${memoryAccessToken}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  if (res.status === 401 && retryOnUnauthorized && memoryRefreshToken) {
    const refreshRes = await fetch('/api/auth/refresh-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: memoryRefreshToken }),
    });
    if (refreshRes.ok) {
      const refreshed = await refreshRes.json();
      setAuthTokens(refreshed.accessToken, refreshed.refreshToken);
      return apiRequest<T>(path, options, false);
    } else {
      setAuthTokens(null, null);
    }
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error) message = errBody.error;
    } catch {
      // Ignore parse failure
    }
    throw new ApiError(message, res.status);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export type DisplayCurrency = 'USD' | 'SOS';

const CURRENCY_STORAGE_KEY = 'foodfuse_currency';
let activeCurrency: DisplayCurrency =
  typeof window !== 'undefined' && window.localStorage.getItem(CURRENCY_STORAGE_KEY) === 'SOS'
    ? 'SOS'
    : 'USD';
let activeSosRate = 27000;

export function setDisplayCurrencyConfig(currency: DisplayCurrency, sosRate?: number) {
  activeCurrency = currency;
  if (typeof sosRate === 'number' && sosRate >= 500) {
    activeSosRate = sosRate;
  }
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(CURRENCY_STORAGE_KEY, currency);
  }
}

export function getDisplayCurrency(): DisplayCurrency {
  return activeCurrency;
}

export function formatMoney(amount: number, currency?: DisplayCurrency, sosRate?: number): string {
  const num = Number(amount || 0);
  const mode = currency || activeCurrency;
  const rate = sosRate || activeSosRate || 27000;
  if (mode === 'SOS') {
    const sos = Math.round((num * rate) / 100) * 100;
    return `${sos.toLocaleString('en-US')} Sh.So.`;
  }
  return `$${num.toFixed(2)}`;
}

export function buildWhatsAppLink(phone: string | undefined | null, text?: string): string {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  if (!digits) return '#';
  const normalized = digits.startsWith('252') ? digits : digits.startsWith('0') ? `252${digits.slice(1)}` : digits;
  const query = text ? `?text=${encodeURIComponent(text)}` : '';
  return `https://wa.me/${normalized}${query}`;
}

export function buildMapsLink(lat?: number, lng?: number): string {
  if (typeof lat !== 'number' || typeof lng !== 'number' || Number.isNaN(lat) || Number.isNaN(lng)) {
    return '#';
  }
  return `https://www.google.com/maps?q=${encodeURIComponent(`${lat},${lng}`)}`;
}

export function formatOrderStatus(status: string, lang: 'en' | 'so' = 'en'): string {
  const enMap: Record<string, string> = {
    pending: 'Pending',
    confirmed: 'Confirmed',
    preparing: 'Preparing',
    ready: 'Ready for pickup',
    picked_up: 'Picked up',
    out_for_delivery: 'Out for delivery',
    delivered: 'Delivered',
    cancelled: 'Cancelled',
    rejected: 'Rejected',
  };
  const soMap: Record<string, string> = {
    pending: 'La sugayo',
    confirmed: 'La aqbalay',
    preparing: 'Diyaarin',
    ready: 'Diyaar u ah qaadis',
    picked_up: 'Waa la qaaday',
    out_for_delivery: 'Jidka ayuu ku jiraa',
    delivered: 'La gaarsiiyay',
    cancelled: 'La joojiyay',
    rejected: 'La diiday',
  };
  return (lang === 'so' ? soMap : enMap)[status] || status;
}

export function formatPaymentMethod(method: string, lang: 'en' | 'so' = 'en'): string {
  const enMap: Record<string, string> = {
    cod: 'Cash on Delivery',
    evc_plus: 'EVC Plus',
    zaad: 'ZAAD',
    sahal: 'SAHAL',
    edahab: 'eDahab',
    card: 'Card',
    wallet: 'Wallet',
  };
  const soMap: Record<string, string> = {
    cod: 'Lacag marka la keeno',
    evc_plus: 'EVC Plus',
    zaad: 'ZAAD',
    sahal: 'SAHAL',
    edahab: 'eDahab',
    card: 'Kaar / Bangi',
    wallet: 'Jeebka Dijitaalka',
  };
  return (lang === 'so' ? soMap : enMap)[method] || method.toUpperCase();
}

export function statusColorClasses(status: string): string {
  switch (status) {
    case 'delivered':
    case 'approved':
    case 'resolved':
    case 'paid':
      return 'text-[#174D38] dark:text-[#6EE7B7]';
    case 'pending':
    case 'confirmed':
    case 'preparing':
    case 'ready':
    case 'open':
      return 'text-[#B45309] dark:text-[#FFC857]';
    case 'picked_up':
    case 'out_for_delivery':
    case 'in_progress':
      return 'text-[#C2410C] dark:text-[#FF8A65]';
    case 'cancelled':
    case 'rejected':
    case 'failed':
      return 'text-[#B91C1C] dark:text-[#FCA5A5]';
    default:
      return 'text-[#635C54] dark:text-[#A8A095]';
  }
}

export function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}
