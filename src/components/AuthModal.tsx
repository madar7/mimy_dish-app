import { useEffect, useState } from 'react';
import { X, Loader2, Smartphone } from 'lucide-react';
import { apiRequest, setAuthTokens } from '../lib/api';
import { COPY, type AppLanguage } from '../lib/i18n';
import type { Restaurant, User, UserRole } from '../types';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'register' | 'admin-claim';
  initialRole?: Exclude<UserRole, 'admin'>;
  restaurants: Restaurant[];
  lang?: AppLanguage;
  onClose: () => void;
  onAuthenticated: (user: User) => void;
}

export function AuthModal({
  open,
  initialMode = 'login',
  initialRole = 'customer',
  restaurants,
  lang = 'so',
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const t = COPY[lang];
  const [mode, setMode] = useState<'login' | 'register' | 'admin-claim' | 'forgot'>(initialMode);
  const [role, setRole] = useState<Exclude<UserRole, 'admin'>>(initialRole);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [restaurantId, setRestaurantId] = useState('');
  const [restaurantName, setRestaurantName] = useState('');
  const [cuisine, setCuisine] = useState('');
  const [vehicleType, setVehicleType] = useState<'bike' | 'scooter' | 'car'>('scooter');
  const [plateNumber, setPlateNumber] = useState('');
  const [adminConfigured, setAdminConfigured] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loginMethod, setLoginMethod] = useState<'email' | 'otp'>('email');
  const [otpPhone, setOtpPhone] = useState('+252 61 ');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpPreview, setOtpPreview] = useState('');

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setRole(initialRole);
    setError('');
    setInfo('');
    setOtpSent(false);
    setOtpCode('');
    setOtpPreview('');
    apiRequest<{ adminConfigured: boolean }>('/api/auth/setup-status')
      .then((res) => {
        setAdminConfigured(res.adminConfigured);
        if (initialMode === 'admin-claim' && res.adminConfigured) {
          setMode('login');
        }
      })
      .catch(() => setAdminConfigured(true));
  }, [open, initialMode, initialRole]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setInfo('');

    try {
      if (mode === 'forgot') {
        const res = await apiRequest<{ message: string }>('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
        setInfo(res.message);
        setLoading(false);
        return;
      }

      if (mode === 'admin-claim') {
        const res = await apiRequest<{ user: User; accessToken: string; refreshToken: string }>(
          '/api/auth/claim-admin',
          {
            method: 'POST',
            body: JSON.stringify({ name, email, phone: phone || '+252 61 500 0100', password }),
          }
        );
        setAuthTokens(res.accessToken, res.refreshToken);
        onAuthenticated(res.user);
        onClose();
        return;
      }

      if (mode === 'login' && loginMethod === 'otp') {
        if (!otpSent) {
          const res = await apiRequest<{
            sent: boolean;
            phone: string;
            devPreviewCode?: string;
            mode: 'live' | 'sandbox';
          }>('/api/auth/otp/request', {
            method: 'POST',
            body: JSON.stringify({ phone: otpPhone }),
          });
          setOtpPhone(res.phone);
          setOtpSent(true);
          if (res.devPreviewCode) {
            setOtpPreview(res.devPreviewCode);
            setOtpCode(res.devPreviewCode);
          }
          setLoading(false);
          return;
        }
        const res = await apiRequest<{ user: User; accessToken: string; refreshToken: string }>(
          '/api/auth/otp/verify',
          {
            method: 'POST',
            body: JSON.stringify({ phone: otpPhone, code: otpCode }),
          }
        );
        setAuthTokens(res.accessToken, res.refreshToken);
        onAuthenticated(res.user);
        onClose();
        return;
      }

      if (mode === 'login') {
        const res = await apiRequest<{ user: User; accessToken: string; refreshToken: string }>(
          '/api/auth/login',
          {
            method: 'POST',
            body: JSON.stringify({ email, password }),
          }
        );
        setAuthTokens(res.accessToken, res.refreshToken);
        onAuthenticated(res.user);
        onClose();
        return;
      }

      const payload: Record<string, unknown> = {
        name,
        email,
        phone,
        password,
        role,
      };
      if (role === 'restaurant') {
        if (restaurantId) {
          payload.restaurantId = restaurantId;
        } else {
          payload.restaurantName = restaurantName;
          payload.cuisine = cuisine || 'Somali Grill & Kitchen';
        }
      }
      if (role === 'driver') {
        payload.vehicleType = vehicleType;
        payload.plateNumber = plateNumber;
      }

      const res = await apiRequest<{ user: User; accessToken: string; refreshToken: string }>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      setAuthTokens(res.accessToken, res.refreshToken);
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]">
      <div className="relative w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#1D1B18] text-[#242424] dark:text-[#F5F0E8] border border-[#E6DDD1] dark:border-[#2E2A25] p-6 shadow-xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in modal"
          className="absolute right-4 top-4 p-2 rounded-lg text-[#635C54] dark:text-[#A8A095] hover:bg-[#F5EEE4] dark:hover:bg-[#2A2622] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <h2 className="font-display text-2xl font-semibold tracking-tight pr-8">
          {mode === 'login' && t.authSignInTitle}
          {mode === 'register' && t.authRegisterTitle}
          {mode === 'admin-claim' && t.authAdminTitle}
          {mode === 'forgot' && t.authForgotTitle}
        </h2>
        <p className="mt-1.5 text-sm text-[#635C54] dark:text-[#A8A095]">
          {mode === 'login' && t.authSignInSub}
          {mode === 'register' && t.authRegisterSub}
          {mode === 'admin-claim' && t.authAdminSub}
          {mode === 'forgot' && t.authForgotSub}
        </p>

        {mode !== 'forgot' && (
          <div className="mt-5 flex items-center gap-1 p-1 rounded-lg bg-[#F5EEE4] dark:bg-[#2A2622]">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`flex-1 py-1.5 px-3 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                mode === 'login'
                  ? 'bg-white dark:bg-[#1D1B18] text-[#242424] dark:text-[#F5F0E8] shadow-xs'
                  : 'text-[#635C54] dark:text-[#A8A095] hover:text-[#242424] dark:hover:text-[#F5F0E8]'
              }`}
            >
              {t.signIn}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`flex-1 py-1.5 px-3 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                mode === 'register'
                  ? 'bg-white dark:bg-[#1D1B18] text-[#242424] dark:text-[#F5F0E8] shadow-xs'
                  : 'text-[#635C54] dark:text-[#A8A095] hover:text-[#242424] dark:hover:text-[#F5F0E8]'
              }`}
            >
              {t.createAccount}
            </button>
            {adminConfigured === false && (
              <button
                type="button"
                onClick={() => {
                  setMode('admin-claim');
                  setError('');
                }}
                className={`flex-1 py-1.5 px-3 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  mode === 'admin-claim'
                    ? 'bg-white dark:bg-[#1D1B18] text-[#242424] dark:text-[#F5F0E8] shadow-xs'
                    : 'text-[#635C54] dark:text-[#A8A095] hover:text-[#242424] dark:hover:text-[#F5F0E8]'
                }`}
              >
                {t.adminSetup}
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'register' && (
            <div>
              <label className="block text-xs font-medium text-[#635C54] dark:text-[#A8A095] mb-1.5">
                {t.accountRole}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(['customer', 'restaurant', 'driver'] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setRole(item)}
                    className={`py-2 px-3 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                      role === item
                        ? 'border-[#FF5722] bg-[#FF5722]/10 text-[#E64A19] dark:text-[#FF8A65]'
                        : 'border-[#E6DDD1] dark:border-[#2E2A25] text-[#635C54] dark:text-[#A8A095] hover:border-[#C9BFAF] dark:hover:border-[#464038]'
                    }`}
                  >
                    {item === 'customer' ? t.roleCustomer : item === 'restaurant' ? t.roleRestaurant : t.roleDriver}
                  </button>
                ))}
              </div>
            </div>
          )}

          {(mode === 'register' || mode === 'admin-claim') && (
            <div>
              <label className="block text-xs font-medium text-[#635C54] dark:text-[#A8A095] mb-1">
                {t.fullName}
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={lang === 'so' ? 'Maxamed Cali' : 'Mohamed Ali'}
                className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3.5 py-2.5 text-sm focus:border-[#FF5722] focus:outline-none"
              />
            </div>
          )}

          {mode === 'login' && (
            <div className="flex items-center gap-2 border-b border-[#E6DDD1] dark:border-[#2E2A25] pb-3">
              <button
                type="button"
                onClick={() => {
                  setLoginMethod('email');
                  setError('');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  loginMethod === 'email'
                    ? 'border-[#174D38] bg-[#174D38]/10 text-[#174D38] dark:text-[#6EE7B7]'
                    : 'border-[#E6DDD1] dark:border-[#2E2A25] text-[#635C54] dark:text-[#A8A095]'
                }`}
              >
                {t.emailTab}
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginMethod('otp');
                  setError('');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  loginMethod === 'otp'
                    ? 'border-[#FF5722] bg-[#FF5722]/10 text-[#E64A19] dark:text-[#FF8A65]'
                    : 'border-[#E6DDD1] dark:border-[#2E2A25] text-[#635C54] dark:text-[#A8A095]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                {t.phoneOtpTab}
              </button>
            </div>
          )}

          {mode === 'login' && loginMethod === 'otp' ? (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#635C54] dark:text-[#A8A095] mb-1">
                  {t.phoneNumber}
                </label>
                <input
                  type="tel"
                  required
                  value={otpPhone}
                  onChange={(e) => setOtpPhone(e.target.value)}
                  placeholder="+252 61 500 1234"
                  className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3.5 py-2.5 text-sm font-mono focus:border-[#FF5722] focus:outline-none"
                />
              </div>
              {otpSent && (
                <div>
                  <label className="block text-xs font-medium text-[#635C54] dark:text-[#A8A095] mb-1">
                    {t.otpCodeLabel}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    pattern="\d{6}"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                    placeholder="123456"
                    className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3.5 py-2.5 text-sm font-mono tracking-widest focus:border-[#FF5722] focus:outline-none"
                  />
                  {otpPreview && (
                    <p className="mt-1.5 text-[11px] text-[#174D38] dark:text-[#FFC857]">
                      {t.otpPreviewNotice} <span className="font-mono font-bold">{otpPreview}</span>
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-[#635C54] dark:text-[#A8A095] mb-1">
                  {t.emailAddress}
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="magac@example.com"
                  className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3.5 py-2.5 text-sm focus:border-[#FF5722] focus:outline-none"
                />
              </div>

              {(mode === 'register' || mode === 'admin-claim') && (
                <div>
                  <label className="block text-xs font-medium text-[#635C54] dark:text-[#A8A095] mb-1">
                    {t.phoneNumber}
                  </label>
                  <input
                    type="tel"
                    required={mode === 'register'}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+252 61 500 1234"
                    className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3.5 py-2.5 text-sm focus:border-[#FF5722] focus:outline-none"
                  />
                </div>
              )}

              {mode !== 'forgot' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-[#635C54] dark:text-[#A8A095]">
                      {t.password}
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => setMode('forgot')}
                        className="text-xs text-[#FF5722] hover:underline"
                      >
                        {t.forgotPassword}
                      </button>
                    )}
                  </div>
                  <input
                    type="password"
                    required
                    minLength={mode === 'admin-claim' ? 8 : 6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'admin-claim' ? t.min8Chars : t.enterPassword}
                    className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3.5 py-2.5 text-sm focus:border-[#FF5722] focus:outline-none"
                  />
                </div>
              )}
            </>
          )}

          {mode === 'register' && role === 'restaurant' && (
            <div className="space-y-3 pt-2 border-t border-[#E6DDD1] dark:border-[#2E2A25]">
              <div>
                <label className="block text-xs font-medium text-[#635C54] dark:text-[#A8A095] mb-1">
                  {t.manageKitchenLabel}
                </label>
                <select
                  value={restaurantId}
                  onChange={(e) => setRestaurantId(e.target.value)}
                  className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3.5 py-2.5 text-sm focus:border-[#FF5722] focus:outline-none"
                >
                  <option value="">{t.registerNewKitchen}</option>
                  {restaurants.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.cuisine})
                    </option>
                  ))}
                </select>
              </div>
              {!restaurantId && (
                <>
                  <input
                    type="text"
                    required
                    value={restaurantName}
                    onChange={(e) => setRestaurantName(e.target.value)}
                    placeholder={t.restaurantNamePlaceholder}
                    className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3.5 py-2.5 text-sm focus:border-[#FF5722] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={cuisine}
                    onChange={(e) => setCuisine(e.target.value)}
                    placeholder={t.cuisinePlaceholder}
                    className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3.5 py-2.5 text-sm focus:border-[#FF5722] focus:outline-none"
                  />
                </>
              )}
            </div>
          )}

          {mode === 'register' && role === 'driver' && (
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#E6DDD1] dark:border-[#2E2A25]">
              <div>
                <label className="block text-xs font-medium text-[#635C54] dark:text-[#A8A095] mb-1">
                  {t.vehicleLabel}
                </label>
                <select
                  value={vehicleType}
                  onChange={(e) => setVehicleType(e.target.value as 'bike' | 'scooter' | 'car')}
                  className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2.5 text-sm focus:border-[#FF5722] focus:outline-none"
                >
                  <option value="scooter">{t.vehicleScooter}</option>
                  <option value="bike">{t.vehicleBike}</option>
                  <option value="car">{t.vehicleCar}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#635C54] dark:text-[#A8A095] mb-1">
                  {t.plateIdLabel}
                </label>
                <input
                  type="text"
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(e.target.value)}
                  placeholder={t.optional}
                  className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2.5 text-sm focus:border-[#FF5722] focus:outline-none"
                />
              </div>
            </div>
          )}

          {error && (
            <p className="text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5] bg-[#FEE2E2]/60 dark:bg-[#7F1D1D]/25 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
          {info && (
            <p className="text-xs font-medium text-[#174D38] dark:text-[#6EE7B7] bg-[#174D38]/10 rounded-lg px-3 py-2">
              {info}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#FF5722] hover:bg-[#E64A19] disabled:opacity-60 text-white text-sm font-semibold py-2.5 px-4 transition-colors"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            {mode === 'login' && loginMethod === 'otp' && (otpSent ? t.verifyAndSignIn : t.sendOtpCode)}
            {mode === 'login' && loginMethod === 'email' && t.signIn}
            {mode === 'register' && t.createAccount}
            {mode === 'admin-claim' && t.saveAdminAccount}
            {mode === 'forgot' && t.sendResetLink}
          </button>

          {mode === 'forgot' && (
            <button
              type="button"
              onClick={() => setMode('login')}
              className="w-full text-xs text-[#635C54] dark:text-[#A8A095] hover:underline"
            >
              {t.backToSignIn}
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
