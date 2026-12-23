import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { PaymentMethod, PaymentStatus } from './types';

export const UPLOADS_DIR = path.resolve(process.cwd(), 'public', 'uploads');
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB

export function isMobileMoneyMethod(method: PaymentMethod): boolean {
  return method === 'evc_plus' || method === 'zaad' || method === 'sahal' || method === 'edahab';
}

export function normalizeSomaliaPhone(raw: string): string {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00252') && digits.length >= 13) {
    return `+${digits.slice(2)}`;
  }
  if (digits.startsWith('252') && digits.length >= 11) {
    return `+${digits}`;
  }
  if (digits.startsWith('0') && digits.length >= 9 && digits.length <= 10) {
    return `+252${digits.slice(1)}`;
  }
  if (digits.length >= 8 && digits.length <= 10) {
    return `+252${digits}`;
  }
  return `+${digits}`;
}

export function isValidExternalHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function buildUssdHint(method: PaymentMethod, amount: number, merchantCode = '123456'): string | null {
  const formatted = Number(amount || 0).toFixed(2);
  switch (method) {
    case 'evc_plus':
      return `*712*${merchantCode}*${formatted}#`;
    case 'zaad':
      return `*220*${merchantCode}*${formatted}#`;
    case 'sahal':
      return `*883*${merchantCode}*${formatted}#`;
    case 'edahab':
      return `*789*${merchantCode}*${formatted}#`;
    default:
      return null;
  }
}

export interface PaymentInitiationResult {
  status: PaymentStatus;
  providerRef: string;
  providerMode: 'live' | 'sandbox';
  ussdHint: string | null;
  message: string;
}

function waafiPaymentBrand(method: PaymentMethod): string {
  switch (method) {
    case 'evc_plus':
      return 'EVCPLUS';
    case 'zaad':
      return 'ZAAD';
    case 'sahal':
      return 'SAHAL';
    case 'edahab':
      return 'EDAHAB';
    default:
      return 'MWALLET_ACCOUNT';
  }
}

export async function initiateSomaliaPayment(params: {
  orderId: string;
  orderNumber: string;
  amount: number;
  currency: string;
  method: PaymentMethod;
  phone?: string;
}): Promise<PaymentInitiationResult> {
  const providerRef = `FFPAY-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

  if (params.method === 'cod') {
    return {
      status: 'pending',
      providerRef,
      providerMode: 'live',
      ussdHint: null,
      message: 'Pay cash to the rider upon delivery.',
    };
  }

  const ussdHint = buildUssdHint(params.method, params.amount);

  if (!isMobileMoneyMethod(params.method)) {
    return {
      status: 'pending',
      providerRef,
      providerMode: 'sandbox',
      ussdHint: null,
      message: 'Card/bank payment recorded in sandbox mode awaiting confirmation.',
    };
  }

  const normalizedPhone = normalizeSomaliaPhone(params.phone || '');
  const apiUrl = process.env.WAAFIPAY_API_URL?.trim() || '';
  const merchantUid = process.env.WAAFIPAY_MERCHANT_UID?.trim() || '';
  const apiUserId = process.env.WAAFIPAY_API_USER_ID?.trim() || '';
  const apiKey = process.env.WAAFIPAY_API_KEY?.trim() || '';

  if (apiUrl && merchantUid && apiUserId && apiKey && isValidExternalHttpsUrl(apiUrl) && normalizedPhone) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12_000);
      const payload = {
        schemaVersion: '1.0',
        requestId: providerRef,
        timestamp: new Date().toISOString(),
        channelName: 'WEB',
        serviceName: 'API_PURCHASE',
        serviceParams: {
          merchantUid,
          apiUserId,
          apiKey,
          paymentMethod: 'MWALLET_ACCOUNT',
          payerInfo: {
            accountNo: normalizedPhone.replace(/^\+/, ''),
          },
          transactionInfo: {
            referenceId: params.orderNumber,
            invoiceId: params.orderId,
            amount: params.amount.toFixed(2),
            currency: params.currency || 'USD',
            description: `FoodFuse ${params.orderNumber} (${waafiPaymentBrand(params.method)})`,
          },
        },
      };

      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timer);
      const data = (await res.json().catch(() => ({}))) as {
        responseCode?: string;
        responseMsg?: string;
        params?: { transactionId?: string };
      };
      if (res.ok && data.responseCode === '2001') {
        return {
          status: 'paid',
          providerRef: data.params?.transactionId || providerRef,
          providerMode: 'live',
          ussdHint,
          message: 'Mobile money payment confirmed.',
        };
      }
      return {
        status: 'pending',
        providerRef,
        providerMode: 'live',
        ussdHint,
        message: data.responseMsg || 'Payment prompt sent. Complete confirmation on your phone.',
      };
    } catch {
      return {
        status: 'pending',
        providerRef,
        providerMode: 'live',
        ussdHint,
        message: 'Could not reach gateway right now. Payment left pending for manual confirmation.',
      };
    }
  }

  return {
    status: 'pending',
    providerRef,
    providerMode: 'sandbox',
    ussdHint,
    message: 'Sandbox mode: dial the USSD prompt or confirm payment below to simulate mobile money settlement.',
  };
}

export async function sendSmsOtp(phone: string, code: string): Promise<{ delivered: boolean; mode: 'live' | 'sandbox' }> {
  const providerUrl = process.env.SMS_PROVIDER_URL?.trim() || '';
  const apiKey = process.env.SMS_API_KEY?.trim() || '';
  const senderId = process.env.SMS_SENDER_ID?.trim() || 'FoodFuse';

  if (providerUrl && apiKey && isValidExternalHttpsUrl(providerUrl)) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8_000);
      const res = await fetch(providerUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          to: normalizeSomaliaPhone(phone),
          from: senderId,
          message: `Your FoodFuse verification code is ${code}. It expires in 5 minutes.`,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        return { delivered: true, mode: 'live' };
      }
    } catch {
      // Fall through to sandbox indicator
    }
  }

  return { delivered: false, mode: 'sandbox' };
}

function detectImageExtension(buffer: Buffer, mime: string): string | null {
  // Verify magic bytes match allowed raster image formats
  if (mime === 'image/png' && buffer.length > 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'png';
  }
  if (mime === 'image/jpeg' && buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpg';
  }
  if (
    mime === 'image/webp' &&
    buffer.length > 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

export async function uploadImageAsset(dataUrl: string): Promise<{ url: string; provider: 'cloudinary' | 'local' }> {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) {
    throw new Error('Only PNG, JPEG, or WebP images are supported.');
  }
  const mime = match[1];
  const base64Data = match[2];
  const buffer = Buffer.from(base64Data, 'base64');

  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('Image must be smaller than 4 MB.');
  }
  const ext = detectImageExtension(buffer, mime);
  if (!ext) {
    throw new Error('Invalid or corrupted image file.');
  }

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim() || '';
  const cloudKey = process.env.CLOUDINARY_API_KEY?.trim() || '';
  const cloudSecret = process.env.CLOUDINARY_API_SECRET?.trim() || '';

  if (cloudName && cloudKey && cloudSecret && /^[a-zA-Z0-9_-]+$/.test(cloudName)) {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const folder = 'foodfuse';
    const sigBase = `folder=${folder}&timestamp=${timestamp}${cloudSecret}`;
    const signature = crypto.createHash('sha1').update(sigBase).digest('hex');

    const body = new URLSearchParams({
      file: dataUrl.trim(),
      api_key: cloudKey,
      timestamp,
      folder,
      signature,
    });

    const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!res.ok) {
      throw new Error('Cloudinary upload failed.');
    }
    const json = (await res.json()) as { secure_url?: string };
    if (!json.secure_url) {
      throw new Error('Cloudinary did not return an image URL.');
    }
    return { url: json.secure_url, provider: 'cloudinary' };
  }

  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  const filename = `ff-${crypto.randomBytes(10).toString('hex')}.${ext}`;
  const target = path.resolve(UPLOADS_DIR, filename);
  if (!target.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Unsafe upload path.');
  }
  fs.writeFileSync(target, buffer);
  return { url: `/uploads/${filename}`, provider: 'local' };
}
