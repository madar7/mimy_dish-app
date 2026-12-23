import type { PaymentMethod } from '../types';

export interface SomaliaCityInfo {
  name: string;
  labelSo: string;
  districts: string[];
  popularPlaces: string[];
  defaultPrefix: string;
  lat: number;
  lng: number;
}

export const SOMALIA_CITIES: SomaliaCityInfo[] = [
  {
    name: 'Mogadishu',
    labelSo: 'Muqdisho',
    districts: [
      'Hodan',
      'Waberi',
      'Hamar Weyne',
      'Hamar Jajab',
      'Wadajir',
      'Yaqshid',
      'Karaan',
      'Heliwa',
      'Shangani',
      'Bondhere',
      'Shibis',
      'Abdulaziz',
      'Daynile',
      'Kahda',
      'Dharkenley',
      'Howlwadag',
    ],
    popularPlaces: [
      'Isgoyska Banaadir',
      'Suuqa Bakaaraha',
      'Lido Beach',
      'KM4 Junction',
      'Taleex',
      'Soobe',
      'Maka Al-Mukarama',
      'Sey Biyaano',
    ],
    defaultPrefix: '+252 61',
    lat: 2.0469,
    lng: 45.3182,
  },
  {
    name: 'Hargeisa',
    labelSo: 'Hargeysa',
    districts: [
      '26 June',
      'Ibrahim Koodbuur',
      'Gacan Libaax',
      'Axmed Dhagax',
      'Maxamuud Haybe',
      'Mohamoud Haibe',
      '31 May',
    ],
    popularPlaces: ['Suuqa Waaheen', 'Jigjiga Yar', 'Mansoor Hotel', 'Sha\'ab', 'Idaacadda'],
    defaultPrefix: '+252 63',
    lat: 9.56,
    lng: 44.065,
  },
  {
    name: 'Garowe',
    labelSo: 'Garoowe',
    districts: ['1da August', 'Waaberi', 'Hantiwadaag', 'Hodan', 'Israac', 'Horseed'],
    popularPlaces: ['Jalam Road', 'Suuqa Inji', 'PDR Plaza', 'Bilaal'],
    defaultPrefix: '+252 90',
    lat: 8.4021,
    lng: 48.4845,
  },
  {
    name: 'Bosaso',
    labelSo: 'Boosaaso',
    districts: ['New Bosaso', 'Biya Kulule', 'Raf iyo Raaxo', 'Laanta Hawada', 'Gacayte'],
    popularPlaces: ['Dekedda Boosaaso', 'Netco', 'Suuqa Weyn', 'Badda'],
    defaultPrefix: '+252 90',
    lat: 11.2842,
    lng: 49.1816,
  },
  {
    name: 'Kismayo',
    labelSo: 'Kismaayo',
    districts: ['Calanley', 'Farjano', 'Fanole', 'Shaqaalaha', 'Guulwade'],
    popularPlaces: ['Dekedda Kismaayo', 'Kibis Square', 'Aargada', 'Kibori'],
    defaultPrefix: '+252 61',
    lat: -0.3582,
    lng: 42.5454,
  },
  {
    name: 'Baidoa',
    labelSo: 'Baydhabo',
    districts: ['Isha', 'Berdaale', 'Horseed', 'Howlwadag', 'Wadajir'],
    popularPlaces: ['Suuqa Weyn', 'Afyare', 'Boonkay', 'Isha Baydhabo'],
    defaultPrefix: '+252 61',
    lat: 3.1138,
    lng: 43.6498,
  },
  {
    name: 'Galkayo',
    labelSo: 'Gaalkacyo',
    districts: ['Israac', 'Garsoor', 'Horseed', 'Wadajir', 'Baraxley'],
    popularPlaces: ['Suuqa Dhexe', 'Global Hotel', 'Siinaay'],
    defaultPrefix: '+252 90',
    lat: 6.7697,
    lng: 47.4308,
  },
  {
    name: 'Beledweyne',
    labelSo: 'Beledweyne',
    districts: ['Howlwadaag', 'Buundaweyn', 'Kooshin', 'Xaawa Taako'],
    popularPlaces: ['Buundada Liiqliiqato', 'Suuqa Xoolaha', 'Jaamacadda Hiiraan'],
    defaultPrefix: '+252 61',
    lat: 4.7358,
    lng: 45.2036,
  },
];

export interface PaymentOptionMeta {
  id: PaymentMethod;
  labelEn: string;
  labelSo: string;
  shortHintEn: string;
  shortHintSo: string;
  requiresPhone: boolean;
  phonePlaceholder: string;
}

export const SOMALIA_PAYMENT_OPTIONS: PaymentOptionMeta[] = [
  {
    id: 'evc_plus',
    labelEn: 'EVC Plus (Hormuud)',
    labelSo: 'EVC Plus (Hormuud)',
    shortHintEn: 'Instant mobile money (*712#)',
    shortHintSo: 'Lacag diris degdeg ah (*712#)',
    requiresPhone: true,
    phonePlaceholder: '+252 61 500 1234',
  },
  {
    id: 'zaad',
    labelEn: 'ZAAD (Telesom)',
    labelSo: 'ZAAD (Telesom)',
    shortHintEn: 'Fast mobile payment (*220#)',
    shortHintSo: 'Lacag bixin degdeg ah (*220#)',
    requiresPhone: true,
    phonePlaceholder: '+252 63 400 1234',
  },
  {
    id: 'sahal',
    labelEn: 'SAHAL (Golis)',
    labelSo: 'SAHAL (Golis)',
    shortHintEn: 'Puntland mobile wallet (*883#)',
    shortHintSo: 'Jeebka mobile-ka (*883#)',
    requiresPhone: true,
    phonePlaceholder: '+252 90 700 1234',
  },
  {
    id: 'edahab',
    labelEn: 'eDahab (Somtel)',
    labelSo: 'eDahab (Somtel)',
    shortHintEn: 'Mobile money across Somalia',
    shortHintSo: 'Lacag diris Soomaaliya oo dhan',
    requiresPhone: true,
    phonePlaceholder: '+252 65 900 1234',
  },
  {
    id: 'cod',
    labelEn: 'Cash on Delivery',
    labelSo: 'Lacag marka la keeno',
    shortHintEn: 'Pay the rider upon arrival',
    shortHintSo: 'Si toos ah u sii darawalka',
    requiresPhone: false,
    phonePlaceholder: '',
  },
  {
    id: 'card',
    labelEn: 'Card / Bank',
    labelSo: 'Kaar / Bangi',
    shortHintEn: 'Visa, Mastercard, or local bank',
    shortHintSo: 'Visa, Mastercard, ama bangi',
    requiresPhone: false,
    phonePlaceholder: '',
  },
];

export function isMobileMoneyMethod(method: PaymentMethod): boolean {
  return method === 'evc_plus' || method === 'zaad' || method === 'sahal' || method === 'edahab';
}

export function getCityInfo(cityName: string): SomaliaCityInfo | undefined {
  const norm = cityName.trim().toLowerCase();
  return SOMALIA_CITIES.find(
    (c) => c.name.toLowerCase() === norm || c.labelSo.toLowerCase() === norm
  );
}

export function getDistrictSuggestions(cityName: string): string[] {
  return getCityInfo(cityName)?.districts || SOMALIA_CITIES[0].districts;
}

export function getPopularPlaceSuggestions(cityName: string): string[] {
  return getCityInfo(cityName)?.popularPlaces || SOMALIA_CITIES[0].popularPlaces;
}
