import { useMemo, useState } from 'react';
import { Bell, ExternalLink, LocateFixed, MapPin, Trash2 } from 'lucide-react';
import { apiRequest, buildMapsLink } from '../lib/api';
import { COPY, formatDeliveryAddress, type AppLanguage } from '../lib/i18n';
import {
  SOMALIA_CITIES,
  getDistrictSuggestions,
  getPopularPlaceSuggestions,
} from '../lib/somalia';
import type { Address, User } from '../types';

interface ProfileViewProps {
  user: User;
  addresses: Address[];
  lang?: AppLanguage;
  onUserUpdated: (user: User) => void;
  onAddressesChanged: (addresses: Address[]) => void;
}

export function ProfileView({
  user,
  addresses,
  lang = 'so',
  onUserUpdated,
  onAddressesChanged,
}: ProfileViewProps) {
  const t = COPY[lang];
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  // New address state (Somalia format: Magaalada, Xaafadda, Meesha u dhaw, Calaamad)
  const [label, setLabel] = useState(lang === 'so' ? 'Guriga' : 'Home');
  const [city, setCity] = useState(lang === 'so' ? 'Muqdisho' : 'Mogadishu');
  const [neighborhood, setNeighborhood] = useState('');
  const [nearbyPlace, setNearbyPlace] = useState('');
  const [landmark, setLandmark] = useState('');
  const [instructions, setInstructions] = useState('');
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState('');
  const [pushState, setPushState] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'default'
  );

  const districtOptions = useMemo(() => getDistrictSuggestions(city), [city]);
  const placeOptions = useMemo(() => getPopularPlaceSuggestions(city), [city]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setFeedback('');
    try {
      const res = await apiRequest<{ user: User }>('/api/users/profile', {
        method: 'PUT',
        body: JSON.stringify({ name, phone }),
      });
      onUserUpdated(res.user);
      setFeedback(t.profileUpdated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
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
      () => setGpsStatus(t.gpsUnavailable),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  async function handleEnableNotifications() {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const permission = await Notification.requestPermission();
      setPushState(permission);
      if (permission === 'granted') {
        const browserToken = `web_${user.id}_${Date.now()}`;
        await apiRequest('/api/users/push-token', {
          method: 'POST',
          body: JSON.stringify({ token: browserToken }),
        });
        setFeedback(t.pushEnabled);
      }
    } catch {
      // Ignore permission rejection
    }
  }

  async function handleAddAddress(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setFeedback('');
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
      onAddressesChanged([...addresses, res.address]);
      setNeighborhood('');
      setNearbyPlace('');
      setLandmark('');
      setInstructions('');
      setGpsCoords(null);
      setGpsStatus('');
      setFeedback(t.addressSaved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add address.');
    }
  }

  async function handleDeleteAddress(id: string) {
    try {
      await apiRequest(`/api/users/addresses/${id}`, { method: 'DELETE' });
      onAddressesChanged(addresses.filter((a) => a.id !== id));
      setFeedback(t.addressRemoved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove address.');
    }
  }

  return (
    <div className="space-y-6 pt-8 border-t border-[#E6DDD1] dark:border-[#2E2A25]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-xl font-semibold">{t.profileTitle}</h3>
        {feedback && <p className="text-xs font-medium text-[#174D38] dark:text-[#6EE7B7]">{feedback}</p>}
        {error && <p className="text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5]">{error}</p>}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-6 space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-[#635C54] dark:text-[#A8A095] mb-1">
              {t.fullName}
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#635C54] dark:text-[#A8A095] mb-1">
              {t.emailAddress}
            </label>
            <input
              type="email"
              disabled
              value={user.email}
              className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#F5EEE4]/70 dark:bg-[#24211D] px-3.5 py-2 text-sm text-[#635C54] dark:text-[#A8A095]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#635C54] dark:text-[#A8A095] mb-1">
              {t.phoneNumber}
            </label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+252 61 500 1234"
              className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3.5 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#174D38] hover:bg-[#103828] disabled:opacity-50 text-white text-xs font-semibold px-4 py-2.5"
          >
            {t.saveProfile}
          </button>

          <div className="pt-4 border-t border-[#E6DDD1] dark:border-[#2E2A25] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <Bell className="w-4 h-4 text-[#FF5722] shrink-0" />
              <div>
                <p className="font-semibold">{t.pushTitle}</p>
                <p className="text-[11px] text-[#635C54] dark:text-[#A8A095]">
                  {pushState === 'granted'
                    ? t.pushEnabled
                    : pushState === 'denied'
                    ? t.pushDenied
                    : t.pushEnable}
                </p>
              </div>
            </div>
            {pushState !== 'granted' && pushState !== 'denied' && (
              <button
                type="button"
                onClick={handleEnableNotifications}
                className="rounded-lg border border-[#FF5722] text-[#FF5722] hover:bg-[#FF5722]/10 text-xs font-semibold px-3 py-1.5 whitespace-nowrap"
              >
                {t.pushEnable}
              </button>
            )}
          </div>
        </form>

        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#1D1B18] border border-[#E6DDD1] dark:border-[#2E2A25] p-6 space-y-5">
          <div className="space-y-3">
            {addresses.length === 0 ? (
              <p className="text-xs text-[#635C54] dark:text-[#A8A095]">
                {t.noSavedAddresses}
              </p>
            ) : (
              addresses.map((adr) => (
                <div
                  key={adr.id}
                  className="flex items-start justify-between gap-3 pb-3 border-b border-[#EFE7DC] dark:border-[#2E2A25] last:border-b-0"
                >
                  <div className="flex items-start gap-2.5 text-xs">
                    <MapPin className="w-4 h-4 text-[#FF5722] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-sm">
                        {adr.label}
                        {adr.isDefault && (
                          <span className="ml-2 font-normal text-xs text-[#174D38] dark:text-[#6EE7B7]">
                            {t.defaultBadge}
                          </span>
                        )}
                      </p>
                      <p className="text-[#635C54] dark:text-[#A8A095]">
                        {formatDeliveryAddress(adr)}
                      </p>
                      {adr.instructions && (
                        <p className="text-[#635C54] dark:text-[#A8A095] mt-0.5">{adr.instructions}</p>
                      )}
                      {typeof adr.lat === 'number' && typeof adr.lng === 'number' && (
                        <a
                          href={buildMapsLink(adr.lat, adr.lng)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-[#174D38] dark:text-[#6EE7B7] hover:underline mt-0.5"
                        >
                          {t.viewOnMap}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteAddress(adr.id)}
                    aria-label={`Remove ${adr.label} address`}
                    className="p-1.5 rounded hover:bg-[#FEE2E2]/50 text-[#B91C1C]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleAddAddress} className="pt-4 border-t border-[#E6DDD1] dark:border-[#2E2A25] space-y-3">
            <p className="text-xs font-semibold">{t.addAddress}</p>
            <input
              type="text"
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={t.labelField}
              className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                list="somalia-cities-profile"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder={t.cityField}
                className="rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs"
              />
              <input
                type="text"
                list="somalia-districts-profile"
                required
                value={neighborhood}
                onChange={(e) => setNeighborhood(e.target.value)}
                placeholder={t.neighborhoodField}
                className="rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                list="somalia-places-profile"
                required
                value={nearbyPlace}
                onChange={(e) => setNearbyPlace(e.target.value)}
                placeholder={t.nearbyPlaceField}
                className="rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs"
              />
              <input
                type="text"
                required
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                placeholder={t.landmarkField}
                className="rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs"
              />
            </div>
            <datalist id="somalia-cities-profile">
              {SOMALIA_CITIES.map((c) => (
                <option key={c.name} value={lang === 'so' ? c.labelSo : c.name} />
              ))}
            </datalist>
            <datalist id="somalia-districts-profile">
              {districtOptions.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
            <datalist id="somalia-places-profile">
              {placeOptions.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
            <input
              type="text"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder={t.instructionsField}
              className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#2E2A25] bg-[#FFF9F2] dark:bg-[#141311] px-3 py-2 text-xs"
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
            <button
              type="submit"
              className="rounded-lg bg-[#FF5722] hover:bg-[#E64A19] text-white text-xs font-semibold px-4 py-2"
            >
              {t.saveAddress}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
