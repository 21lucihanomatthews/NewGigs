/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  User as FirebaseUser
} from 'firebase/auth';
import firebaseConfig from '@/firebase-applet-config.json';
import {
  Crosshair,
  Search,
  Plus,
  Minus,
  MapPin,
  Loader2,
  Globe,
  Users,
  Gift,
  Zap,
  Bell,
  User as UserIcon,
  Store,
  X,
  Volume2,
  VolumeX,
  CheckCircle,
  Star,
  PlusCircle,
  ArrowLeft,
  MessageCircle,
  Compass,
  Wrench,
  Hammer,
  Navigation,
  Ruler,
  Layers,
  Shield,
  Tag,
  LogIn,
  LogOut,
  Mail,
  Lock,
  Camera,
  Upload,
  Eye,
  Check,
  AlertTriangle,
  Briefcase,
  Phone,
  Flag,
  Trophy,
  Sparkles,
  Clock,
  Minimize2,
  Maximize2,
  ChevronLeft,
  ChevronRight,
  Coins,
  Pencil,
  Trash2,
  Settings,
  Download,
  WifiOff,
  SlidersHorizontal,
  Crown,
  CreditCard,
  Copy,
  Share2,
  Wallet
} from 'lucide-react';

// Initialize Firebase Authentication only (user & app data is stored in our server SQLite database)
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account'
});

const API_BASE_URL = ((import.meta as any).env?.VITE_API_BASE_URL || (typeof window !== 'undefined' ? window.location.origin : '')).trim().replace(/\/+$/, '');

async function apiRequest<T = any>(url: string, options: RequestInit = {}, retries = 2): Promise<T> {
  const resolvedUrl = url.startsWith('/') ? `${API_BASE_URL}${url}` : url;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {})
  };
  if (auth.currentUser) {
    try {
      const token = await auth.currentUser.getIdToken();
      headers['Authorization'] = `Bearer ${token}`;
    } catch {
      // Proceed without token if refresh is temporarily pending
    }
  }

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(resolvedUrl, { ...options, headers });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        const textBody = await res.text().catch(() => '');
        if (textBody.trim().startsWith('<')) {
          throw new Error(`API endpoint unreachable (${res.status}). Configure VITE_API_BASE_URL if hosted separately.`);
        }
        if (!res.ok) {
          throw new Error(`Request failed (${res.status})`);
        }
        return {} as T;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Request failed (${res.status})`);
      }
      return data as T;
    } catch (err: any) {
      const isNetworkError = err?.name === 'TypeError' || err?.message?.includes('fetch') || err?.message?.includes('Failed');
      if (attempt < retries && isNetworkError) {
        await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw new Error('Request failed after retries');
}

function formatZarAmount(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `R${safe.toFixed(2).replace('.', ',')}`;
}

function formatCountdownShort(expiresAtIso?: string, nowMs: number = Date.now()): string {
  if (!expiresAtIso) return '30d 00h 00m 00s';
  const targetMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(targetMs)) return '30d 00h 00m 00s';
  const diff = Math.max(0, targetMs - nowMs);
  if (diff <= 0) return 'Expired';
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${days}d ${pad(hours)}h ${pad(mins)}m ${pad(secs)}s`;
}

interface SearchResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

const WORK_TRADES = [
  'Dog Walking & Pet Care',
  'House & Office Cleaning',
  'Nanny & Babysitting',
  'Construction & Masonry',
  'Security Guard & Patrol',
  'General Laborer & Moving',
  'Gardening & Lawn Care',
  'Handyman & Home Repairs',
  'Plumbing & Pipe Fitting',
  'Electrical & Wiring',
  'Painting & Decorating',
  'Delivery & Errand Runner',
  'Cooking & Catering Helper',
  'Car Wash & Detailing',
  'Elderly & Home Care',
  'Tutoring & Homework Help',
  'Event Setup & Staffing',
  'Carpentry & Woodwork'
];

interface SeekerItem {
  id: string;
  name: string;
  role: string;
  trade?: string;
  experience?: string;
  reference?: string;
  location: string;
  avatar: string;
  rate: number;
  rating: number;
  ratingCount?: number;
  lat?: number;
  lng?: number;
  isOnline?: boolean;
  uid?: string;
}

interface HireRequest {
  id: string;
  seekerId: string;
  seekerUid: string;
  seekerName: string;
  seekerAvatar: string;
  seekerTrade: string;
  seekerLat: number;
  seekerLng: number;
  rate: number;
  ownerUid: string;
  ownerName: string;
  ownerEmail: string;
  ownerAvatar?: string;
  ownerVerified?: boolean;
  ownerNotes?: string;
  destLat: number;
  destLng: number;
  destLabel: string;
  status: 'waiting' | 'accepted' | 'completed' | 'declined' | 'cancelled';
  rating?: number;
  seekerAcknowledged?: boolean;
  cancelReason?: string;
  cancelledByUid?: string;
  cancelledByName?: string;
  cancelledByRole?: 'owner' | 'seeker';
  cancelAcknowledged?: boolean;
  createdAt: string;
  acceptedAt?: string;
  completedAt?: string;
  cancelledAt?: string;
}

interface ReferralItem {
  id: string;
  title: string;
  reward: number;
  code: string;
  uid?: string;
}

interface GigItem {
  id: string;
  title: string;
  company: string;
  pay: number;
  location: string;
  experienceNeeded?: string;
  experienceYears?: string;
  scheduleType?: 'immediately' | 'scheduled';
  gigDate?: string;
  gigTime?: string;
  lat?: number;
  lng?: number;
  ownerName?: string;
  ownerAvatar?: string;
  status?: 'open' | 'in_progress' | 'completed';
  uid?: string;
  createdAt?: string;
}

interface GigApplication {
  id: string;
  gigId: string;
  gigTitle: string;
  gigCompany: string;
  gigPay: number;
  gigLocation: string;
  gigExperienceNeeded?: string;
  gigExperienceYears?: string;
  gigScheduleType?: 'immediately' | 'scheduled';
  gigDate?: string;
  gigTime?: string;
  ownerUid: string;
  ownerName: string;
  ownerAvatar?: string;
  applicantUid: string;
  applicantName: string;
  applicantEmail: string;
  applicantAvatar?: string;
  applicantVerified?: boolean;
  applicantMessage?: string;
  applicantExperience?: string;
  applicantLat: number;
  applicantLng: number;
  destLat: number;
  destLng: number;
  destLabel: string;
  status: 'waiting' | 'accepted' | 'completed' | 'declined' | 'cancelled';
  rating?: number;
  applicantAcknowledged?: boolean;
  cancelReason?: string;
  cancelledByUid?: string;
  cancelledByName?: string;
  cancelledByRole?: 'owner' | 'applicant';
  cancelAcknowledged?: boolean;
  createdAt: string;
  acceptedAt?: string;
  completedAt?: string;
  cancelledAt?: string;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatGigSchedule(gig: {
  scheduleType?: string;
  gigDate?: string;
  gigTime?: string;
}): string {
  if (gig.scheduleType === 'scheduled' && (gig.gigDate || gig.gigTime)) {
    return [gig.gigDate, gig.gigTime].filter(Boolean).join(' • ');
  }
  return 'Immediately';
}

interface MarketplaceItem {
  id: string;
  title: string;
  price: number;
  location: string;
  image: string;
  images?: string[];
  category: string;
  description?: string;
  lat?: number;
  lng?: number;
  ownerName?: string;
  ownerAvatar?: string;
  status?: 'available' | 'reserved' | 'sold';
  uid?: string;
  createdAt?: string;
}

interface MarketplaceOrder {
  id: string;
  itemId: string;
  itemTitle: string;
  itemPrice: number;
  itemCategory: string;
  itemLocation: string;
  itemImage: string;
  intent: 'view' | 'buy';
  sellerUid: string;
  sellerName: string;
  sellerAvatar?: string;
  sellerLat: number;
  sellerLng: number;
  buyerUid: string;
  buyerName: string;
  buyerEmail: string;
  buyerAvatar?: string;
  buyerVerified?: boolean;
  buyerNotes?: string;
  buyerLat: number;
  buyerLng: number;
  destLat: number;
  destLng: number;
  destLabel: string;
  status: 'waiting' | 'accepted' | 'completed' | 'declined' | 'cancelled';
  rating?: number;
  buyerAcknowledged?: boolean;
  cancelReason?: string;
  cancelledByUid?: string;
  cancelledByName?: string;
  cancelledByRole?: 'seller' | 'buyer';
  cancelAcknowledged?: boolean;
  createdAt: string;
  acceptedAt?: string;
  completedAt?: string;
  cancelledAt?: string;
}

interface VerificationSubmission {
  id: string;
  uid: string;
  email: string;
  idType: string;
  selfieUrl: string;
  frontIdUrl: string;
  backIdUrl: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

const COUNTRY_TO_CURRENCY: Record<string, string> = {
  US: 'USD', CA: 'CAD', GB: 'GBP', UK: 'GBP', AU: 'AUD', NZ: 'NZD',
  NG: 'NGN', GH: 'GHS', KE: 'KES', ZA: 'ZAR', EG: 'EGP', MA: 'MAD',
  TZ: 'TZS', UG: 'UGX', RW: 'RWF', ET: 'ETB', ZM: 'ZMW', BW: 'BWP',
  CM: 'XAF', SN: 'XOF', CI: 'XOF', IN: 'INR', PK: 'PKR', BD: 'BDT',
  LK: 'LKR', NP: 'NPR', PH: 'PHP', ID: 'IDR', MY: 'MYR', SG: 'SGD',
  TH: 'THB', VN: 'VND', JP: 'JPY', KR: 'KRW', CN: 'CNY', HK: 'HKD',
  TW: 'TWD', AE: 'AED', SA: 'SAR', QA: 'QAR', KW: 'KWD', BH: 'BHD',
  OM: 'OMR', JO: 'JOD', IL: 'ILS', TR: 'TRY', CH: 'CHF', SE: 'SEK',
  NO: 'NOK', DK: 'DKK', IS: 'ISK', PL: 'PLN', CZ: 'CZK', HU: 'HUF',
  RO: 'RON', BG: 'BGN', UA: 'UAH', RU: 'RUB', BR: 'BRL', MX: 'MXN',
  AR: 'ARS', CO: 'COP', CL: 'CLP', PE: 'PEN', UY: 'UYU', CR: 'CRC',
  PA: 'PAB', DO: 'DOP', JM: 'JMD', TT: 'TTD', BB: 'BBD', BS: 'BSD',
  DE: 'EUR', FR: 'EUR', IT: 'EUR', ES: 'EUR', NL: 'EUR', BE: 'EUR',
  AT: 'EUR', PT: 'EUR', IE: 'EUR', FI: 'EUR', GR: 'EUR', SK: 'EUR',
  SI: 'EUR', EE: 'EUR', LV: 'EUR', LT: 'EUR', LU: 'EUR', MT: 'EUR',
  CY: 'EUR', HR: 'EUR',
};

const COUNTRY_NAMES: Record<string, string> = {
  US: 'United States', CA: 'Canada', GB: 'United Kingdom', AU: 'Australia', NZ: 'New Zealand',
  NG: 'Nigeria', GH: 'Ghana', KE: 'Kenya', ZA: 'South Africa', EG: 'Egypt', MA: 'Morocco',
  TZ: 'Tanzania', UG: 'Uganda', RW: 'Rwanda', IN: 'India', PK: 'Pakistan', BD: 'Bangladesh',
  PH: 'Philippines', ID: 'Indonesia', MY: 'Malaysia', SG: 'Singapore', TH: 'Thailand',
  VN: 'Vietnam', JP: 'Japan', KR: 'South Korea', CN: 'China', HK: 'Hong Kong', TW: 'Taiwan',
  AE: 'United Arab Emirates', SA: 'Saudi Arabia', QA: 'Qatar', IL: 'Israel', TR: 'Turkey',
  CH: 'Switzerland', SE: 'Sweden', NO: 'Norway', DK: 'Denmark', PL: 'Poland', CZ: 'Czechia',
  HU: 'Hungary', RO: 'Romania', UA: 'Ukraine', BR: 'Brazil', MX: 'Mexico', AR: 'Argentina',
  CO: 'Colombia', CL: 'Chile', PE: 'Peru', JM: 'Jamaica', TT: 'Trinidad & Tobago',
  DE: 'Germany', FR: 'France', IT: 'Italy', ES: 'Spain', NL: 'Netherlands', BE: 'Belgium',
  AT: 'Austria', PT: 'Portugal', IE: 'Ireland', FI: 'Finland', GR: 'Greece',
};

const CURRENCY_FALLBACK_SYMBOLS: Record<string, string> = {
  USD: '$', CAD: 'CA$', GBP: '£', EUR: '€', AUD: 'A$', NZD: 'NZ$',
  NGN: '₦', GHS: 'GH₵', KES: 'KSh', ZAR: 'R', EGP: 'E£', MAD: 'MAD',
  TZS: 'TSh', UGX: 'USh', RWF: 'RF', INR: '₹', PKR: '₨', BDT: '৳',
  PHP: '₱', IDR: 'Rp', MYR: 'RM', SGD: 'S$', THB: '฿', VND: '₫',
  JPY: '¥', KRW: '₩', CNY: '¥', HKD: 'HK$', TWD: 'NT$', AED: 'AED ',
  SAR: 'SAR ', QAR: 'QAR ', ILS: '₪', TRY: '₺', CHF: 'CHF ', SEK: 'kr',
  NOK: 'kr', DKK: 'kr', PLN: 'zł', CZK: 'Kč', HUF: 'Ft', RON: 'lei',
  UAH: '₴', BRL: 'R$', MXN: 'MX$', ARS: 'AR$', COP: 'CO$', CLP: 'CLP$',
  PEN: 'S/', JMD: 'J$', TTD: 'TT$',
};

const TIMEZONE_TO_COUNTRY: Record<string, string> = {
  'Africa/Lagos': 'NG', 'Africa/Accra': 'GH', 'Africa/Nairobi': 'KE', 'Africa/Johannesburg': 'ZA',
  'Africa/Cairo': 'EG', 'Africa/Casablanca': 'MA', 'Africa/Dar_es_Salaam': 'TZ', 'Africa/Kampala': 'UG',
  'Africa/Kigali': 'RW', 'Africa/Addis_Ababa': 'ET', 'Africa/Lusaka': 'ZM', 'Africa/Gaborone': 'BW',
  'Africa/Douala': 'CM', 'Africa/Dakar': 'SN', 'Africa/Abidjan': 'CI',
  'Europe/London': 'GB', 'Europe/Dublin': 'IE', 'Europe/Paris': 'FR', 'Europe/Berlin': 'DE',
  'Europe/Madrid': 'ES', 'Europe/Rome': 'IT', 'Europe/Amsterdam': 'NL', 'Europe/Brussels': 'BE',
  'Europe/Vienna': 'AT', 'Europe/Lisbon': 'PT', 'Europe/Helsinki': 'FI', 'Europe/Athens': 'GR',
  'Europe/Zurich': 'CH', 'Europe/Stockholm': 'SE', 'Europe/Oslo': 'NO', 'Europe/Copenhagen': 'DK',
  'Europe/Warsaw': 'PL', 'Europe/Prague': 'CZ', 'Europe/Budapest': 'HU', 'Europe/Bucharest': 'RO',
  'Europe/Istanbul': 'TR', 'Europe/Kiev': 'UA', 'Europe/Kyiv': 'UA', 'Europe/Moscow': 'RU',
  'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Asia/Karachi': 'PK', 'Asia/Dhaka': 'BD',
  'Asia/Colombo': 'LK', 'Asia/Kathmandu': 'NP', 'Asia/Manila': 'PH', 'Asia/Jakarta': 'ID',
  'Asia/Kuala_Lumpur': 'MY', 'Asia/Singapore': 'SG', 'Asia/Bangkok': 'TH', 'Asia/Ho_Chi_Minh': 'VN',
  'Asia/Saigon': 'VN', 'Asia/Tokyo': 'JP', 'Asia/Seoul': 'KR', 'Asia/Shanghai': 'CN',
  'Asia/Hong_Kong': 'HK', 'Asia/Taipei': 'TW', 'Asia/Dubai': 'AE', 'Asia/Riyadh': 'SA',
  'Asia/Qatar': 'QA', 'Asia/Kuwait': 'KW', 'Asia/Jerusalem': 'IL',
  'Australia/Sydney': 'AU', 'Australia/Melbourne': 'AU', 'Australia/Brisbane': 'AU',
  'Australia/Perth': 'AU', 'Australia/Adelaide': 'AU', 'Pacific/Auckland': 'NZ',
  'America/Toronto': 'CA', 'America/Vancouver': 'CA', 'America/Montreal': 'CA',
  'America/Edmonton': 'CA', 'America/Winnipeg': 'CA', 'America/Halifax': 'CA',
  'America/Mexico_City': 'MX', 'America/Cancun': 'MX', 'America/Monterrey': 'MX',
  'America/Sao_Paulo': 'BR', 'America/Rio_Branco': 'BR', 'America/Manaus': 'BR',
  'America/Argentina/Buenos_Aires': 'AR', 'America/Buenos_Aires': 'AR',
  'America/Bogota': 'CO', 'America/Santiago': 'CL', 'America/Lima': 'PE',
  'America/Montevideo': 'UY', 'America/Costa_Rica': 'CR', 'America/Panama': 'PA',
  'America/Santo_Domingo': 'DO', 'America/Jamaica': 'JM', 'America/Port_of_Spain': 'TT',
  'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US',
  'America/Los_Angeles': 'US', 'America/Phoenix': 'US', 'America/Anchorage': 'US',
  'Pacific/Honolulu': 'US',
};

function detectBrowserCountryCode(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && TIMEZONE_TO_COUNTRY[tz]) {
      return TIMEZONE_TO_COUNTRY[tz];
    }
    const locales = [...(navigator.languages || []), navigator.language].filter(Boolean);
    for (const loc of locales) {
      const match = loc.match(/[-_]([A-Za-z]{2})\b/);
      if (match) {
        const region = match[1].toUpperCase();
        if (COUNTRY_TO_CURRENCY[region]) return region;
      }
    }
  } catch {
    // Fallback below
  }
  return 'US';
}

function getCurrencyInfoForCountry(countryCode: string) {
  const normalized = (countryCode || 'US').toUpperCase();
  const code = COUNTRY_TO_CURRENCY[normalized] || 'USD';
  let symbol = CURRENCY_FALLBACK_SYMBOLS[code] || '$';
  try {
    const parts = new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: code,
      currencyDisplay: 'narrowSymbol',
    }).formatToParts(1);
    const part = parts.find((p) => p.type === 'currency');
    if (part?.value) symbol = part.value;
  } catch {
    // Keep fallback symbol
  }
  const countryName = COUNTRY_NAMES[normalized] || normalized;
  return { countryCode: normalized, countryName, code, symbol };
}

function formatCurrencyAmount(amount: number, currencyCode: string): string {
  const safeAmount = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currencyCode,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: Number.isInteger(safeAmount) ? 0 : 2,
      maximumFractionDigits: Number.isInteger(safeAmount) ? 0 : 2,
    }).format(safeAmount);
  } catch {
    const sym = CURRENCY_FALLBACK_SYMBOLS[currencyCode] || '$';
    return `${sym}${safeAmount.toLocaleString()}`;
  }
}

interface NotificationAlert {
  id: string;
  type: 'gig' | 'marketplace' | 'seeker' | 'hire' | 'gig_app' | 'market_order' | 'verification' | 'payment';
  category?: NotificationCategoryKey;
  title: string;
  subtitle: string;
  avatar?: string;
  url?: string;
  entityId?: string;
  createdAt: string;
  read: boolean;
}

type NotificationCategoryKey =
  | 'new_gigs'
  | 'hiring_requests'
  | 'application_updates'
  | 'seeker_applications'
  | 'account_verification'
  | 'subscription_payments';

interface NotificationPreferencesState {
  new_gigs: boolean;
  hiring_requests: boolean;
  application_updates: boolean;
  seeker_applications: boolean;
  account_verification: boolean;
  subscription_payments: boolean;
  interestKeywords: string;
  radiusKm: number;
}

const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferencesState = {
  new_gigs: true,
  hiring_requests: true,
  application_updates: true,
  seeker_applications: true,
  account_verification: true,
  subscription_payments: true,
  interestKeywords: '',
  radiusKm: 50,
};

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function mapCategoryToAlertType(category?: string): NotificationAlert['type'] {
  switch (category) {
    case 'new_gigs':
      return 'gig';
    case 'hiring_requests':
      return 'hire';
    case 'application_updates':
      return 'gig_app';
    case 'seeker_applications':
      return 'seeker';
    case 'account_verification':
      return 'verification';
    case 'subscription_payments':
      return 'payment';
    default:
      return 'gig';
  }
}

// Permanent Holiday Wallpaper Backdrop Component
function FloatingWallpaper() {
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-0 opacity-15">
      <Gift className="absolute top-10 left-10 w-16 h-16 text-red-600 animate-pulse" />
      <Sparkles className="absolute top-20 right-14 w-16 h-16 text-amber-500 animate-pulse" />
      <svg viewBox="0 0 24 24" className="absolute bottom-20 left-16 w-16 h-16 text-emerald-700" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M12 2L5 11h4l-3 6h12l-3-6h4L12 2z" />
        <path d="M12 17v5" />
      </svg>
      <svg viewBox="0 0 24 24" className="absolute top-1/2 left-8 w-12 h-12 text-sky-600 animate-spin" style={{ animationDuration: '24s' }} fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9L4.9 19.1" strokeLinecap="round" />
      </svg>
      <svg viewBox="0 0 24 24" className="absolute top-1/3 right-10 w-14 h-14 text-red-600 animate-spin" style={{ animationDuration: '28s' }} fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9L4.9 19.1" strokeLinecap="round" />
      </svg>
      <Star className="absolute bottom-24 right-24 w-16 h-16 text-amber-500 animate-pulse" />
      <Gift className="absolute bottom-8 left-1/3 w-14 h-14 text-emerald-700 animate-pulse" />
      <Sparkles className="absolute top-16 left-1/2 w-12 h-12 text-red-500 animate-pulse" />
      <MapPin className="absolute bottom-1/2 right-12 w-14 h-14 text-emerald-700 animate-bounce" style={{ animationDuration: '6s' }} />
    </div>
  );
}

const HOLIDAY_SNOWFLAKES = [
  { left: '4%', size: 12, duration: '13s', delay: '0s', opacity: 0.5 },
  { left: '13%', size: 10, duration: '16s', delay: '-4s', opacity: 0.42 },
  { left: '24%', size: 14, duration: '14s', delay: '-8s', opacity: 0.52 },
  { left: '36%', size: 11, duration: '18s', delay: '-2s', opacity: 0.38 },
  { left: '49%', size: 13, duration: '15s', delay: '-6s', opacity: 0.48 },
  { left: '61%', size: 10, duration: '17s', delay: '-11s', opacity: 0.4 },
  { left: '74%', size: 14, duration: '13.5s', delay: '-3s', opacity: 0.5 },
  { left: '86%', size: 11, duration: '15.5s', delay: '-9s', opacity: 0.45 },
  { left: '94%', size: 13, duration: '14.5s', delay: '-5s', opacity: 0.48 },
];

function HolidaySnowOverlay() {
  return (
    <div className="fixed inset-0 pointer-events-none z-10 overflow-hidden" aria-hidden="true">
      {HOLIDAY_SNOWFLAKES.map((flake, idx) => (
        <svg
          key={idx}
          viewBox="0 0 24 24"
          className="holiday-snowflake absolute top-0 text-white drop-shadow-[0_1px_2px_rgba(15,23,42,0.35)]"
          style={{
            left: flake.left,
            width: flake.size,
            height: flake.size,
            animationDuration: flake.duration,
            animationDelay: flake.delay,
            opacity: flake.opacity,
          }}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9L4.9 19.1" strokeLinecap="round" />
        </svg>
      ))}
    </div>
  );
}

interface NominatimAddressPlace {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  address?: {
    neighbourhood?: string;
    suburb?: string;
    quarter?: string;
    city_district?: string;
    town?: string;
    city?: string;
    village?: string;
    hamlet?: string;
    county?: string;
    state?: string;
    country?: string;
  };
}

function formatPlaceSuggestion(item: NominatimAddressPlace) {
  const addr = item.address || {};
  const parts = (item.display_name || '').split(',').map((s) => s.trim()).filter(Boolean);
  const primary =
    addr.neighbourhood ||
    addr.suburb ||
    addr.quarter ||
    addr.city_district ||
    addr.village ||
    addr.town ||
    addr.city ||
    addr.hamlet ||
    parts[0] ||
    'Unknown area';

  const locality =
    (addr.city && addr.city !== primary ? addr.city : null) ||
    (addr.town && addr.town !== primary ? addr.town : null) ||
    (addr.county && addr.county !== primary ? addr.county : null);

  const region = addr.state || addr.country || parts[2] || parts[1] || '';
  const secondaryParts = [locality, addr.state && addr.state !== locality ? addr.state : null, addr.country].filter(Boolean);
  const secondary = secondaryParts.length > 0 ? secondaryParts.join(', ') : parts.slice(1, 4).join(', ');
  const selectedText = locality
    ? `${primary}, ${locality}`
    : region && region !== primary
      ? `${primary}, ${region}`
      : primary;

  return { primary, secondary, selectedText };
}

function LocationAutocompleteInput({
  value,
  onChange,
  onSelectCoords,
  placeholder = 'e.g., Downtown, Brooklyn',
  inputClassName = '',
  dropdownClassName = 'left-0 right-0',
}: {
  value: string;
  onChange: (val: string) => void;
  onSelectCoords?: (coords: { lat: number; lng: number } | null) => void;
  placeholder?: string;
  inputClassName?: string;
  dropdownClassName?: string;
}) {
  const [items, setItems] = useState<NominatimAddressPlace[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const skipFetchRef = useRef(false);

  useEffect(() => {
    const trimmed = value.trim();
    if (skipFetchRef.current) {
      skipFetchRef.current = false;
      return;
    }
    if (trimmed.length < 2) {
      setItems([]);
      setIsOpen(false);
      setHasSearched(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsLoading(true);
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&q=${encodeURIComponent(trimmed)}&limit=6`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error('Location lookup failed');
        const data: NominatimAddressPlace[] = await res.json();
        setItems(Array.isArray(data) ? data : []);
        setHasSearched(true);
        setIsOpen(true);
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          setItems([]);
        }
      } finally {
        setIsLoading(false);
      }
    }, 280);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [value]);

  return (
    <div className="relative">
      <div className="relative">
        <input
          type="text"
          value={value}
          onChange={(e) => {
            onSelectCoords?.(null);
            onChange(e.target.value);
          }}
          onFocus={() => {
            if (items.length > 0 && value.trim().length >= 2) {
              setIsOpen(true);
            }
          }}
          onBlur={() => {
            setTimeout(() => setIsOpen(false), 150);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setIsOpen(false);
            }
          }}
          placeholder={placeholder}
          autoComplete="off"
          className={`${inputClassName} pr-7`}
        />
        {isLoading && (
          <Loader2 className="w-3.5 h-3.5 text-slate-400 animate-spin absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        )}
      </div>

      {isOpen && (items.length > 0 || hasSearched) && (
        <div className={`absolute top-full mt-1 ${dropdownClassName} bg-white border border-slate-200 rounded-xl shadow-xl z-50 max-h-48 overflow-y-auto divide-y divide-slate-100`}>
          {items.length > 0 ? (
            items.map((place) => {
              const { primary, secondary, selectedText } = formatPlaceSuggestion(place);
              return (
                <button
                  key={place.place_id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    skipFetchRef.current = true;
                    onChange(selectedText);
                    onSelectCoords?.({ lat: Number(place.lat), lng: Number(place.lon) });
                    setIsOpen(false);
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-emerald-50/70 transition-colors flex items-start gap-2"
                >
                  <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-slate-900 truncate">{primary}</p>
                    {secondary && <p className="text-[10px] text-slate-500 truncate">{secondary}</p>}
                  </div>
                </button>
              );
            })
          ) : (
            <div className="px-3 py-2 text-[11px] text-slate-400 text-center">
              No matching neighborhoods or cities
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Facebook-Style Native Vector Navigation Icons (Friends, Notifications, Video/Feed, Marketplace, Menu)
function FacebookNavIcon({ name, active }: { name: string; active: boolean }) {
  const activeColor = '#B91C1C';
  const inactiveColor = '#064E3B';

  return (
    <div className="relative w-7 h-7 flex items-center justify-center transition-transform">
      {/* Seekers: Facebook Friends / People */}
      {name === 'Seekers' && (
        <svg viewBox="0 0 28 28" className="w-[26px] h-[26px]" fill="none">
          {active ? (
            <>
              {/* Back person */}
              <circle cx="18" cy="9.5" r="3.5" fill={activeColor} />
              <path d="M12.5 21.5c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5z" fill={activeColor} />
              {/* Front person */}
              <circle cx="10" cy="9" r="4" fill={activeColor} />
              <path d="M3.5 21.5c0-3.6 3-6.5 6.5-6.5 1.4 0 2.7.4 3.8 1.2-1.3 1.5-2.1 3.5-2.1 5.8 0 .5.1 1 .2 1.5H3.5z" fill={activeColor} />
            </>
          ) : (
            <>
              {/* Back person outline */}
              <circle cx="18" cy="9.5" r="3.2" stroke={inactiveColor} strokeWidth="1.7" />
              <path d="M13 21c0-2.8 2.3-5 5-5s5 2.2 5 5" stroke={inactiveColor} strokeWidth="1.7" strokeLinecap="round" />
              {/* Front person outline */}
              <circle cx="10" cy="9" r="3.6" stroke={inactiveColor} strokeWidth="1.7" />
              <path d="M4 21c0-3.2 2.7-5.8 6-5.8 1.2 0 2.3.4 3.2 1" stroke={inactiveColor} strokeWidth="1.7" strokeLinecap="round" />
            </>
          )}
        </svg>
      )}

      {/* Referrals: Facebook Notifications / Bell */}
      {name === 'Referrals' && (
        <svg viewBox="0 0 28 28" className="w-[26px] h-[26px]" fill="none">
          {active ? (
            <>
              <path
                d="M14 4c-3.9 0-7 3.1-7 7v4.5l-1.8 3c-.5.8.1 1.8 1 1.8h15.6c.9 0 1.5-1 1-1.8L21 15.5V11c0-3.9-3.1-7-7-7z"
                fill={activeColor}
              />
              <path
                d="M11.5 22.5c0 1.4 1.1 2.5 2.5 2.5s2.5-1.1 2.5-2.5h-5z"
                fill={activeColor}
              />
            </>
          ) : (
            <>
              <path
                d="M14 4.5c-3.6 0-6.5 2.9-6.5 6.5v4.3l-1.7 2.8c-.5.8.1 1.7 1 1.7h14.4c.9 0 1.5-.9 1-1.7l-1.7-2.8V11c0-3.6-2.9-6.5-6.5-6.5z"
                stroke={inactiveColor}
                strokeWidth="1.7"
                strokeLinejoin="round"
              />
              <path
                d="M11 22.5c0 1.7 1.3 3 3 3s3-1.3 3-3H11z"
                stroke={inactiveColor}
                strokeWidth="1.7"
              />
            </>
          )}
        </svg>
      )}

      {/* GiGs: Facebook Briefcase / Jobs Icon */}
      {name === 'GiGs' && (
        <svg viewBox="0 0 28 28" className="w-[26px] h-[26px]" fill="none">
          {active ? (
            <>
              {/* Briefcase Body */}
              <rect x="3.5" y="9" width="21" height="15" rx="2.5" fill={activeColor} />
              {/* Handle */}
              <path d="M9 9V7.5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2V9" stroke={activeColor} strokeWidth="2" strokeLinecap="round" />
              {/* Center Lock Clasp */}
              <rect x="12" y="14" width="4" height="3" rx="1" fill="#ffffff" />
            </>
          ) : (
            <>
              {/* Briefcase Body Outline */}
              <rect x="3.5" y="9" width="21" height="15" rx="2.5" stroke={inactiveColor} strokeWidth="1.7" />
              {/* Handle */}
              <path d="M9 9V7.5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2V9" stroke={inactiveColor} strokeWidth="1.7" strokeLinecap="round" />
              {/* Center Lock Clasp */}
              <rect x="12" y="14" width="4" height="3" rx="1" stroke={inactiveColor} strokeWidth="1.5" />
            </>
          )}
        </svg>
      )}

      {/* Marketplace: Facebook Marketplace Storefront */}
      {name === 'Marketplace' && (
        <svg viewBox="0 0 28 28" className="w-[26px] h-[26px]" fill="none">
          {active ? (
            <>
              <path d="M3.5 11.5L14 4l10.5 7.5v12.5a1.5 1.5 0 0 1-1.5 1.5h-18a1.5 1.5 0 0 1-1.5-1.5V11.5z" fill={activeColor} />
              <rect x="10.5" y="15" width="7" height="10.5" rx="1" fill="#ffffff" />
            </>
          ) : (
            <>
              <path d="M4 12l10-7.5L24 12v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V12z" stroke={inactiveColor} strokeWidth="1.7" strokeLinejoin="round" />
              <rect x="10.5" y="15.5" width="7" height="9.5" rx="1" stroke={inactiveColor} strokeWidth="1.5" />
            </>
          )}
        </svg>
      )}

      {/* Profile / Tenant dash: Classic User Profile Bust Icon */}
      {(name === 'Profile' || name === 'Tenant dash') && (
        <svg viewBox="0 0 28 28" className="w-[26px] h-[26px]" fill="none">
          {active ? (
            <>
              <circle cx="14" cy="9" r="4.5" fill={activeColor} />
              <path d="M5.5 22.5c0-4.1 3.8-7 8.5-7s8.5 2.9 8.5 7v1H5.5v-1z" fill={activeColor} />
            </>
          ) : (
            <>
              <circle cx="14" cy="9" r="4.2" stroke={inactiveColor} strokeWidth="1.7" />
              <path d="M5.5 22.5c0-4.1 3.8-7 8.5-7s8.5 2.9 8.5 7" stroke={inactiveColor} strokeWidth="1.7" strokeLinecap="round" />
            </>
          )}
        </svg>
      )}
    </div>
  );
}

// Keep BottomNavIcon3D as alias for backward compatibility
const BottomNavIcon3D = FacebookNavIcon;

export default function App() {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const accuracyCircleRef = useRef<L.Circle | null>(null);
  const searchMarkerRef = useRef<L.Marker | null>(null);
  const userCoordsRef = useRef<{ lat: number; lng: number } | null>(null);

  const [locationStatus, setLocationStatus] = useState<'idle' | 'locating' | 'live' | 'error'>('idle');
  const [isSatellite, setIsSatellite] = useState(true);
  const [showStartupSplash, setShowStartupSplash] = useState<boolean>(true);
  const [isSplashFading, setIsSplashFading] = useState<boolean>(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => {
      setIsSplashFading(true);
    }, 4600);
    const hideTimer = window.setTimeout(() => {
      setShowStartupSplash(false);
    }, 5000);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
  }, []);

  // Sound effect state
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem('mapsphere_sound');
    return saved !== null ? JSON.parse(saved) : true;
  });

  useEffect(() => {
    localStorage.setItem('mapsphere_sound', JSON.stringify(soundEnabled));
  }, [soundEnabled]);

  // Notification Bell Sound setting (user can turn it off in Settings)
  const [notificationSoundEnabled, setNotificationSoundEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem('mapsphere_notif_sound');
    return saved !== null ? JSON.parse(saved) : true;
  });
  const notificationSoundEnabledRef = useRef<boolean>(notificationSoundEnabled);

  useEffect(() => {
    notificationSoundEnabledRef.current = notificationSoundEnabled;
    localStorage.setItem('mapsphere_notif_sound', JSON.stringify(notificationSoundEnabled));
  }, [notificationSoundEnabled]);

  const [offlineAlertsEnabled, setOfflineAlertsEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem('mapsphere_offline_alerts');
    return saved !== null ? JSON.parse(saved) : true;
  });
  const offlineAlertsEnabledRef = useRef<boolean>(offlineAlertsEnabled);
  useEffect(() => {
    offlineAlertsEnabledRef.current = offlineAlertsEnabled;
    localStorage.setItem('mapsphere_offline_alerts', JSON.stringify(offlineAlertsEnabled));
  }, [offlineAlertsEnabled]);

  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    return typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported';
  });
  const [pushSubscribed, setPushSubscribed] = useState<boolean>(false);
  const [isUpdatingPush, setIsUpdatingPush] = useState<boolean>(false);
  const [showNotifConsentModal, setShowNotifConsentModal] = useState<boolean>(false);
  const [notifViewMode, setNotifViewMode] = useState<'feed' | 'preferences'>('feed');
  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPreferencesState>(DEFAULT_NOTIFICATION_PREFERENCES);
  const [isSavingPrefs, setIsSavingPrefs] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<any>(null);
  const [isAppInstalled, setIsAppInstalled] = useState<boolean>(false);
  const [showIOSInstallGuide, setShowIOSInstallGuide] = useState<boolean>(false);

  const isIOSDevice =
    typeof navigator !== 'undefined' &&
    /iphone|ipad|ipod/i.test(navigator.userAgent) &&
    !(window as any).MSStream;

  useEffect(() => {
    const handleOnlineStatus = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', handleOnlineStatus);
    window.addEventListener('offline', handleOnlineStatus);

    const isStandalone =
      typeof window !== 'undefined' &&
      (window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as any).standalone));
    if (isStandalone) setIsAppInstalled(true);

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    const handleAppInstalled = () => {
      setIsAppInstalled(true);
      setDeferredInstallPrompt(null);
      showToast('TimeGiG installed! Background push notifications are ready.');
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('online', handleOnlineStatus);
      window.removeEventListener('offline', handleOnlineStatus);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const triggerPWAInstall = async () => {
    playClickSound();
    if (deferredInstallPrompt) {
      try {
        await deferredInstallPrompt.prompt();
        const result = await deferredInstallPrompt.userChoice;
        if (result?.outcome === 'accepted') {
          setIsAppInstalled(true);
        }
        setDeferredInstallPrompt(null);
      } catch {
        // Ignore user dismiss
      }
      return;
    }
    if (isIOSDevice && !isAppInstalled) {
      setShowIOSInstallGuide(true);
      return;
    }
    showToast('To install on Android Chrome: tap browser menu (⋮) → Install app.');
  };

  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Ignore if SW registration is blocked in restricted preview contexts
      });
    }
  }, []);

  const [notificationsFeed, setNotificationsFeed] = useState<NotificationAlert[]>(() => {
    try {
      const saved = localStorage.getItem('mapsphere_notif_feed_guest');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [isBellRinging, setIsBellRinging] = useState(false);

  // User Country & Local Currency Detection (GPS Nominatim -> Browser Timezone / Locale, with Settings override)
  const [detectedCountryCode, setDetectedCountryCode] = useState<string>(() => detectBrowserCountryCode());
  const [manualCountryCode, setManualCountryCode] = useState<string>(() => {
    return localStorage.getItem('mapsphere_country_override') || 'AUTO';
  });
  useEffect(() => {
    localStorage.setItem('mapsphere_country_override', manualCountryCode);
  }, [manualCountryCode]);

  const activeCountryCode = manualCountryCode !== 'AUTO' ? manualCountryCode : detectedCountryCode;
  const activeCurrency = getCurrencyInfoForCountry(activeCountryCode);
  const formatPrice = (amount: number) => formatCurrencyAmount(amount, activeCurrency.code);
  const formatPriceRef = useRef(formatPrice);
  formatPriceRef.current = formatPrice;

  const playClickSound = () => {
    if (!soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(600, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(900, ctx.currentTime + 0.06);
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.06);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.06);
    } catch (e) {
      // Ignored
    }
  };

  const playNotificationBellSound = () => {
    if (!notificationSoundEnabledRef.current) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      const strikeBell = (freq: number, startTime: number, duration: number, peakGain: number) => {
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();
        osc1.type = 'sine';
        osc2.type = 'triangle';
        osc1.frequency.setValueAtTime(freq, startTime);
        osc2.frequency.setValueAtTime(freq * 2, startTime);
        gain.gain.setValueAtTime(0.001, startTime);
        gain.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);
        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(ctx.destination);
        osc1.start(startTime);
        osc2.start(startTime);
        osc1.stop(startTime + duration);
        osc2.stop(startTime + duration);
      };

      // Pleasant two-tone notification bell chime
      strikeBell(880, now, 0.28, 0.16);
      strikeBell(1174.66, now + 0.12, 0.42, 0.18);
    } catch (e) {
      // Ignored if browser blocks autoplay before first user gesture
    }
  };

  const hasSeenAcceptedNotification = (uid: string, key: string): boolean => {
    try {
      const raw = localStorage.getItem(`mapsphere_seen_accepted_${uid}`);
      if (!raw) return false;
      const arr = JSON.parse(raw) as string[];
      return Array.isArray(arr) && arr.includes(key);
    } catch {
      return false;
    }
  };

  const markAcceptedNotificationSeen = (uid: string, key: string) => {
    try {
      const raw = localStorage.getItem(`mapsphere_seen_accepted_${uid}`);
      const arr = raw ? (JSON.parse(raw) as string[]) : [];
      if (!arr.includes(key)) {
        const updated = [key, ...arr].slice(0, 200);
        localStorage.setItem(`mapsphere_seen_accepted_${uid}`, JSON.stringify(updated));
      }
    } catch {
      // Ignore storage quota issues
    }
  };

  const navigateFromNotificationPayload = (data: {
    url?: string;
    actionType?: string;
    entityId?: string;
    category?: string;
    type?: string;
    id?: string;
  }) => {
    if (data?.id && auth.currentUser) {
      void apiRequest(`/api/notifications/${encodeURIComponent(data.id)}/read`, { method: 'PATCH' }).catch(() => undefined);
    }

    let openTarget = '';
    if (data?.url) {
      try {
        const parsed = new URL(data.url, window.location.origin);
        openTarget = parsed.searchParams.get('open') || '';
      } catch {
        // Fallback below
      }
    }

    if (openTarget === 'marketplace' || data.type === 'marketplace' || data.type === 'market_order') {
      setActiveMenuModal(null);
      setIsMarketplaceOpen(true);
      return;
    }
    if (openTarget === 'gigs' || data.type === 'gig' || data.type === 'gig_app' || data.category === 'new_gigs' || data.category === 'application_updates' || data.category === 'seeker_applications') {
      setIsMarketplaceOpen(false);
      setActiveMenuModal('GiGs');
      return;
    }
    if (openTarget === 'seekers' || data.type === 'seeker' || data.type === 'hire' || data.category === 'hiring_requests') {
      setIsMarketplaceOpen(false);
      setActiveMenuModal('Seekers');
      return;
    }
    if (openTarget === 'admin') {
      setIsMarketplaceOpen(false);
      setActiveMenuModal('Referrals');
      return;
    }
    if (openTarget === 'profile' || data.type === 'verification' || data.category === 'account_verification') {
      setIsMarketplaceOpen(false);
      setActiveMenuModal('Profile');
      return;
    }
    if (openTarget === 'notifications' || data.category === 'subscription_payments' || data.type === 'payment') {
      setIsMarketplaceOpen(false);
      setNotifViewMode('feed');
      setActiveMenuModal('Notifications');
      return;
    }
    setIsMarketplaceOpen(false);
    setActiveMenuModal('Notifications');
  };

  const syncPushSubscriptionWithServer = async (notifyOnEnable = false): Promise<boolean> => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      return false;
    }
    if (!auth.currentUser || Notification.permission !== 'granted') {
      setPushSubscribed(false);
      return false;
    }
    try {
      const reg = await navigator.serviceWorker.ready;
      let subscription = await reg.pushManager.getSubscription();
      if (!subscription) {
        let publicKey = ((import.meta as any).env?.VITE_VAPID_PUBLIC_KEY || '').trim();
        if (!publicKey) {
          const vapidRes = await apiRequest<{ publicKey: string }>('/api/push/vapid-public-key');
          publicKey = (vapidRes?.publicKey || '').trim();
        }
        if (!publicKey) return false;
        subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey) as unknown as BufferSource,
        });
      }
      const subJson = subscription.toJSON();
      const loc = userCoordsRef.current;
      const res = await apiRequest<{ ok: boolean; preferences?: NotificationPreferencesState }>('/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify({
          subscription: subJson,
          lat: loc?.lat ?? null,
          lng: loc?.lng ?? null,
          notifyOnEnable,
        }),
      });
      if (res?.preferences) {
        setNotificationPrefs({
          new_gigs: Boolean(res.preferences.new_gigs),
          hiring_requests: Boolean(res.preferences.hiring_requests),
          application_updates: Boolean(res.preferences.application_updates),
          seeker_applications: Boolean(res.preferences.seeker_applications),
          account_verification: Boolean(res.preferences.account_verification),
          subscription_payments: Boolean(res.preferences.subscription_payments),
          interestKeywords: String(res.preferences.interestKeywords || ''),
          radiusKm: Number(res.preferences.radiusKm || 50),
        });
      }
      setPushSubscribed(true);
      return true;
    } catch (err) {
      console.warn('Web Push subscription sync warning:', err);
      return false;
    }
  };

  const unsubscribeDevicePush = async (uidTokenAlreadyPresent = true) => {
    try {
      if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration('/sw.js');
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        if (sub) {
          if (uidTokenAlreadyPresent && auth.currentUser) {
            await apiRequest('/api/push/unsubscribe', {
              method: 'POST',
              body: JSON.stringify({ endpoint: sub.endpoint }),
            }).catch(() => undefined);
          }
          await sub.unsubscribe().catch(() => undefined);
        }
      }
    } finally {
      setPushSubscribed(false);
    }
  };

  const loadNotificationPreferencesAndInbox = async () => {
    if (!auth.currentUser) return;
    try {
      const [prefsRes, inboxRes] = await Promise.all([
        apiRequest<{ preferences: NotificationPreferencesState }>('/api/push/preferences'),
        apiRequest<{
          items: Array<{
            id: string;
            category: NotificationCategoryKey;
            title: string;
            body: string;
            url: string;
            entityId?: string;
            avatar?: string;
            isRead: boolean;
            createdAt: string;
          }>;
        }>('/api/notifications'),
      ]);
      if (prefsRes?.preferences) {
        setNotificationPrefs({
          new_gigs: Boolean(prefsRes.preferences.new_gigs),
          hiring_requests: Boolean(prefsRes.preferences.hiring_requests),
          application_updates: Boolean(prefsRes.preferences.application_updates),
          seeker_applications: Boolean(prefsRes.preferences.seeker_applications),
          account_verification: Boolean(prefsRes.preferences.account_verification),
          subscription_payments: Boolean(prefsRes.preferences.subscription_payments),
          interestKeywords: String(prefsRes.preferences.interestKeywords || ''),
          radiusKm: Number(prefsRes.preferences.radiusKm || 50),
        });
      }
      if (Array.isArray(inboxRes?.items)) {
        const mappedServerAlerts: NotificationAlert[] = inboxRes.items.map((item) => ({
          id: item.id,
          type: mapCategoryToAlertType(item.category),
          category: item.category,
          title: item.title,
          subtitle: item.body,
          avatar: item.avatar || '',
          url: item.url,
          entityId: item.entityId,
          createdAt: item.createdAt
            ? new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : '',
          read: Boolean(item.isRead),
        }));
        setNotificationsFeed((prev) => {
          const seen = new Set(mappedServerAlerts.map((a) => a.id));
          const merged = [...mappedServerAlerts, ...prev.filter((p) => !seen.has(p.id))];
          return merged.slice(0, 50);
        });
      }
    } catch (err) {
      console.warn('Notification inbox sync notice:', err);
    }
  };

  const saveNotificationPreferences = async (patch: Partial<NotificationPreferencesState>) => {
    const nextPrefs = { ...notificationPrefs, ...patch };
    setNotificationPrefs(nextPrefs);
    if (!auth.currentUser) return;
    setIsSavingPrefs(true);
    try {
      const res = await apiRequest<{ preferences: NotificationPreferencesState }>('/api/push/preferences', {
        method: 'PUT',
        body: JSON.stringify(nextPrefs),
      });
      if (res?.preferences) {
        setNotificationPrefs({
          new_gigs: Boolean(res.preferences.new_gigs),
          hiring_requests: Boolean(res.preferences.hiring_requests),
          application_updates: Boolean(res.preferences.application_updates),
          seeker_applications: Boolean(res.preferences.seeker_applications),
          account_verification: Boolean(res.preferences.account_verification),
          subscription_payments: Boolean(res.preferences.subscription_payments),
          interestKeywords: String(res.preferences.interestKeywords || ''),
          radiusKm: Number(res.preferences.radiusKm || 50),
        });
      }
      showToast('Notification preferences saved.');
    } catch (err: any) {
      showToast(err?.message || 'Could not save preferences.');
    } finally {
      setIsSavingPrefs(false);
    }
  };

  const openPushConsentPrompt = () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission === 'default') {
      setShowNotifConsentModal(true);
    }
  };

  const showOfflineSystemNotification = async (title: string, body: string, icon?: string, tag?: string) => {
    if (!offlineAlertsEnabledRef.current) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const options: NotificationOptions = {
      body,
      tag: tag || `mapsphere-${Date.now()}`,
      icon: icon || '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
    };

    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready.catch(() => null);
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(title, options);
          return;
        }
      }
      new Notification(title, options);
    } catch {
      // Fallback safely ignored if blocked by iframe/browser policy
    }
  };

  const requestOfflineNotificationPermission = async (silent = false) => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifPermission('unsupported');
      return;
    }
    setIsUpdatingPush(true);
    try {
      if (Notification.permission === 'granted') {
        setNotifPermission('granted');
        setOfflineAlertsEnabled(true);
        const ok = await syncPushSubscriptionWithServer(!pushSubscribed);
        if (!silent) showToast(ok ? 'Offline push notifications are active!' : 'Device notifications enabled.');
        return;
      }
      if (Notification.permission === 'denied') {
        setNotifPermission('denied');
        if (!silent) showToast('Browser notifications are blocked. Enable them in browser site settings.');
        return;
      }
      const perm = await Notification.requestPermission();
      setNotifPermission(perm);
      setShowNotifConsentModal(false);
      if (perm === 'granted') {
        setOfflineAlertsEnabled(true);
        const ok = await syncPushSubscriptionWithServer(true);
        if (!silent) showToast(ok ? 'Offline push notifications enabled!' : 'Browser notifications enabled!');
      } else if (!silent) {
        showToast('Alerts will still appear in your Notifications bell when you open TimeGiG.');
      }
    } catch {
      // Ignore permission request errors
    } finally {
      setIsUpdatingPush(false);
    }
  };

  const triggerBellNotification = (
    alertItem: Omit<NotificationAlert, 'read'>,
    options?: { systemAlert?: boolean }
  ) => {
    setNotificationsFeed(prev => {
      if (prev.some((existing) => existing.id === alertItem.id)) {
        return prev;
      }
      return [{ ...alertItem, read: false }, ...prev].slice(0, 50);
    });
    setIsBellRinging(true);
    playNotificationBellSound();
    setTimeout(() => setIsBellRinging(false), 1600);
    if (options?.systemAlert || (typeof document !== 'undefined' && document.hidden)) {
      void showOfflineSystemNotification(alertItem.title, alertItem.subtitle, alertItem.avatar, alertItem.id);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'TIMEGIG_NOTIFICATION_CLICK' && msg.data) {
        navigateFromNotificationPayload(msg.data);
      } else if (msg.type === 'TIMEGIG_PUSH_RECEIVED' && msg.payload) {
        const p = msg.payload;
        triggerBellNotification({
          id: p.id || `push-${Date.now()}`,
          type: mapCategoryToAlertType(p.category),
          category: p.category,
          title: p.title || 'TimeGiG Update',
          subtitle: p.body || '',
          url: p.url || '/',
          entityId: p.entityId || '',
          createdAt: p.createdAt
            ? new Date(p.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        });
      } else if (msg.type === 'TIMEGIG_PUSH_SUB_CHANGED') {
        void syncPushSubscriptionWithServer(false);
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const openParam = params.get('open');
    const entityIdParam = params.get('entityId') || '';
    if (openParam) {
      navigateFromNotificationPayload({ url: window.location.pathname + window.location.search, entityId: entityIdParam });
      params.delete('open');
      params.delete('entityId');
      const cleaned = params.toString();
      window.history.replaceState({}, '', window.location.pathname + (cleaned ? `?${cleaned}` : ''));
    }
  }, []);

  // Firebase Auth State
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');

  // User Face Selfie Profile Logo state
  const [userSelfie, setUserSelfie] = useState<string>(() => {
    return localStorage.getItem('mapsphere_user_selfie') || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=120&h=120&fit=crop&crop=faces';
  });

  useEffect(() => {
    localStorage.setItem('mapsphere_user_selfie', userSelfie);
  }, [userSelfie]);

  const DEFAULT_USER_AVATAR = 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=120&h=120&fit=crop&crop=faces';

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (user) {
        setUserSelfie(user.photoURL || DEFAULT_USER_AVATAR);
      } else {
        setUserSelfie(DEFAULT_USER_AVATAR);
        setShowProfileSettingsModal(false);
      }
      setSelfieDataUrl('');
      setFrontIdDataUrl('');
      setBackIdDataUrl('');
      setIsEditingVerification(false);
      setVerificationStep(1);
    });
    return () => unsubscribe();
  }, []);

  const handleGoogleSignIn = async () => {
    playClickSound();
    setAuthError('');
    try {
      googleProvider.setCustomParameters({
        prompt: 'select_account'
      });
      const res = await signInWithPopup(auth, googleProvider);
      if (res.user?.photoURL) {
        setUserSelfie(res.user.photoURL);
      }
      if (res.user?.email) {
        showToast(`Signed in as ${res.user.email}`);
      }
    } catch (err: any) {
      if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
        return;
      }
      setAuthError(err?.message || 'Unable to sign in with Google.');
      showToast(err?.message || 'Unable to sign in with Google.');
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    playClickSound();
    setAuthError('');
    try {
      if (authMode === 'signup') {
        await createUserWithEmailAndPassword(auth, authEmail, authPassword);
      } else {
        await signInWithEmailAndPassword(auth, authEmail, authPassword);
      }
      setAuthEmail('');
      setAuthPassword('');
    } catch (err: any) {
      setAuthError(err.message);
    }
  };

  const handleSignOut = async () => {
    playClickSound();
    try {
      await unsubscribeDevicePush(true);
      await signOut(auth);
      setShowProfileSettingsModal(false);
    } catch (err: any) {
      console.warn('Sign out warning:', err);
    }
  };

  // Firestore Data Sync
  const [seekersList, setSeekersList] = useState<SeekerItem[]>([]);
  const [referralsList, setReferralsList] = useState<ReferralItem[]>([]);
  const [gigsList, setGigsList] = useState<GigItem[]>([]);
  const [marketplaceItems, setMarketplaceItems] = useState<MarketplaceItem[]>([]);
  const [verificationsList, setVerificationsList] = useState<VerificationSubmission[]>([]);
  const verificationsListRef = useRef<VerificationSubmission[]>([]);
  useEffect(() => {
    verificationsListRef.current = verificationsList;
  }, [verificationsList]);

  // Verification Form states
  const [idType, setIdType] = useState('Passport');
  const [selfieDataUrl, setSelfieDataUrl] = useState<string>('');
  const [frontIdDataUrl, setFrontIdDataUrl] = useState<string>('');
  const [backIdDataUrl, setBackIdDataUrl] = useState<string>('');
  const [verificationStep, setVerificationStep] = useState<number>(1);
  const [showProfileSettingsModal, setShowProfileSettingsModal] = useState(false);
  const [showSubscriptionsModal, setShowSubscriptionsModal] = useState(false);
  const [activeSubscription, setActiveSubscription] = useState<{
    plan: 'tenant' | 'user';
    monthlyFeeZar: number;
    status: string;
    referralCode?: string;
    startedAt?: string;
    expiresAt?: string;
    updatedAt: string;
  } | null>(null);
  const [isUpdatingSubscription, setIsUpdatingSubscription] = useState(false);
  const [userProfileDetails, setUserProfileDetails] = useState<{
    firstName: string;
    surname: string;
    contactInfo: string;
    email: string;
  } | null>(null);
  const [isEditingTenantProfile, setIsEditingTenantProfile] = useState(false);
  const [tenantFirstName, setTenantFirstName] = useState('');
  const [tenantSurname, setTenantSurname] = useState('');
  const [tenantContactInfo, setTenantContactInfo] = useState('');
  const [isSavingTenantProfile, setIsSavingTenantProfile] = useState(false);
  const [tenantDashboardData, setTenantDashboardData] = useState<{
    balances: {
      totalProfitZar: number;
      tenantSubProfitZar: number;
      userSubProfitZar: number;
    };
    network: {
      totalMembers: number;
      activeTenants: number;
      activeUsers: number;
      members: Array<{ uid: string; name: string; plan: string; joinedAt: string }>;
    };
  } | null>(null);
  const [countdownNowMs, setCountdownNowMs] = useState(() => Date.now());
  const [copiedReferralLink, setCopiedReferralLink] = useState(false);
  const [isEditingVerification, setIsEditingVerification] = useState(false);
  const [isSubmittingVerification, setIsSubmittingVerification] = useState(false);
  const [fullScreenImage, setFullScreenImage] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 4000);
  };

  useEffect(() => {
    if (isCameraActive && cameraStream && videoRef.current) {
      videoRef.current.srcObject = cameraStream;
      videoRef.current.play().catch(() => {});
    }
  }, [isCameraActive, cameraStream]);

  useEffect(() => {
    return () => {
      if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
      }
    };
  }, [cameraStream]);

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Live camera is not supported in this browser. Please use the photo upload option below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      setCameraStream(stream);
      setIsCameraActive(true);
    } catch (err: any) {
      const msg = err?.message || String(err);
      console.warn('Camera permission or device unavailable:', msg);
      setCameraError('Camera access was denied or is unavailable in this window. Allow camera permission in your browser settings or upload a selfie photo below.');
    }
  };

  const stopCamera = () => {
    if (cameraStream) {
      cameraStream.getTracks().forEach(track => track.stop());
      setCameraStream(null);
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
  };

  const captureLivePhoto = () => {
    if (videoRef.current) {
      const video = videoRef.current;
      const maxDim = 800;
      const vw = video.videoWidth || 640;
      const vh = video.videoHeight || 480;
      const scale = Math.min(1, maxDim / Math.max(vw, vh));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(vw * scale);
      canvas.height = Math.round(vh * scale);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.75);
        setSelfieDataUrl(dataUrl);
        setUserSelfie(dataUrl);
        setCameraError(null);
        stopCamera();
      }
    }
  };

  const knownSeekerIdsRef = useRef<Set<string>>(new Set());
  const knownGigIdsRef = useRef<Set<string>>(new Set());
  const knownMarketIdsRef = useRef<Set<string>>(new Set());
  const seekersInitRef = useRef(false);
  const gigsInitRef = useRef(false);
  const marketInitRef = useRef(false);

  // Sync functions backed by Express + SQLite REST API + WebSocket updates
  const firebaseUserRef = useRef<FirebaseUser | null>(firebaseUser);
  useEffect(() => {
    firebaseUserRef.current = firebaseUser;
  }, [firebaseUser]);

  const [hireRequests, setHireRequests] = useState<HireRequest[]>([]);
  const knownWaitingHireIdsRef = useRef<Set<string>>(new Set());
  const knownCancelledHireIdsRef = useRef<Set<string>>(new Set());

  const [gigApplications, setGigApplications] = useState<GigApplication[]>([]);
  const knownWaitingGigAppIdsRef = useRef<Set<string>>(new Set());
  const knownCancelledGigAppIdsRef = useRef<Set<string>>(new Set());

  const [marketplaceOrders, setMarketplaceOrders] = useState<MarketplaceOrder[]>([]);
  const knownWaitingMarketOrderIdsRef = useRef<Set<string>>(new Set());
  const knownCancelledMarketOrderIdsRef = useRef<Set<string>>(new Set());

  const syncPublicData = async () => {
    try {
      const data = await apiRequest<{
        seekers: SeekerItem[];
        referrals: ReferralItem[];
        gigs: GigItem[];
        marketplace: MarketplaceItem[];
      }>('/api/bootstrap');

      const nextSeekers = data.seekers || [];
      if (!seekersInitRef.current) {
        nextSeekers.forEach((s) => knownSeekerIdsRef.current.add(s.id));
        seekersInitRef.current = true;
      } else {
        const newlyAdded = nextSeekers.filter((s) => !knownSeekerIdsRef.current.has(s.id));
        nextSeekers.forEach((s) => knownSeekerIdsRef.current.add(s.id));
        newlyAdded.forEach((s) => {
          const selfie = s.avatar || verificationsListRef.current.find(v => v.uid === s.uid)?.selfieUrl || '';
          triggerBellNotification({
            id: `seeker-${s.id}-${Date.now()}`,
            type: 'seeker',
            title: `New Seeker: ${s.name}`,
            subtitle: `${s.role} • ${s.location}`,
            avatar: selfie,
            createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          });
        });
      }
      setSeekersList(nextSeekers);

      setReferralsList(data.referrals || []);

      const nextGigs = data.gigs || [];
      if (!gigsInitRef.current) {
        nextGigs.forEach((g) => knownGigIdsRef.current.add(g.id));
        gigsInitRef.current = true;
      } else {
        const newlyAdded = nextGigs.filter((g) => !knownGigIdsRef.current.has(g.id));
        nextGigs.forEach((g) => knownGigIdsRef.current.add(g.id));
        newlyAdded.forEach((g) => {
          const selfie = g.ownerAvatar || verificationsListRef.current.find(v => v.uid === g.uid)?.selfieUrl || '';
          triggerBellNotification({
            id: `gig-${g.id}-${Date.now()}`,
            type: 'gig',
            title: `New Gig Post: ${g.title}`,
            subtitle: `${g.company} • ${g.location}`,
            avatar: selfie,
            createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          });
        });
      }
      setGigsList(nextGigs);

      const nextMarket = data.marketplace || [];
      if (!marketInitRef.current) {
        nextMarket.forEach((m) => knownMarketIdsRef.current.add(m.id));
        marketInitRef.current = true;
      } else {
        const newlyAdded = nextMarket.filter((m) => !knownMarketIdsRef.current.has(m.id));
        nextMarket.forEach((m) => knownMarketIdsRef.current.add(m.id));
        newlyAdded.forEach((m) => {
          const selfie = m.ownerAvatar || verificationsListRef.current.find(v => v.uid === m.uid)?.selfieUrl || '';
          triggerBellNotification({
            id: `market-${m.id}-${Date.now()}`,
            type: 'marketplace',
            title: `New Marketplace Item: ${m.title}`,
            subtitle: `${formatPriceRef.current(m.price)} • ${m.location}`,
            avatar: selfie,
            createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          });
        });
      }
      setMarketplaceItems(nextMarket);
    } catch (err) {
      console.warn('Public data sync notice:', err);
    }
  };

  const syncVerifications = async () => {
    const activeUser = firebaseUserRef.current || auth.currentUser;
    if (!activeUser) {
      setVerificationsList([]);
      return;
    }
    try {
      const data = await apiRequest<{ items: VerificationSubmission[] }>('/api/verifications');
      const items = data.items || [];
      const myVerif = items.find(v => v.uid === activeUser.uid);
      if (myVerif && myVerif.status === 'approved') {
        const acceptedKey = `verif-approved-${myVerif.id}`;
        if (!hasSeenAcceptedNotification(activeUser.uid, acceptedKey)) {
          markAcceptedNotificationSeen(activeUser.uid, acceptedKey);
          triggerBellNotification(
            {
              id: `verif-accepted-${myVerif.id}-${Date.now()}`,
              type: 'verification',
              title: 'ID Verification Accepted!',
              subtitle: 'Your identity verification was approved.',
              avatar: myVerif.selfieUrl || '',
              createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            },
            { systemAlert: true }
          );
          showToast('ID Verification Accepted!');
        }
      }
      setVerificationsList(items);
    } catch (err) {
      console.warn('Verifications sync notice:', err);
    }
  };

  const syncHireRequests = async () => {
    const activeUser = firebaseUserRef.current || auth.currentUser;
    if (!activeUser) {
      setHireRequests([]);
      return;
    }
    try {
      const data = await apiRequest<{ items: HireRequest[] }>('/api/hire-requests');
      const items = data.items || [];
      items.forEach((req) => {
        if (req.seekerUid === activeUser.uid && req.status === 'waiting' && !knownWaitingHireIdsRef.current.has(req.id)) {
          knownWaitingHireIdsRef.current.add(req.id);
          const ownerPhoto = req.ownerAvatar || verificationsListRef.current.find(v => v.uid === req.ownerUid)?.selfieUrl || '';
          triggerBellNotification({
            id: `hire-wait-${req.id}-${Date.now()}`,
            type: 'hire',
            title: `Hire Request from ${req.ownerName}`,
            subtitle: `${req.seekerTrade} • ${req.destLabel}`,
            avatar: ownerPhoto,
            createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          });
        }
        if (req.ownerUid === activeUser.uid && req.status === 'accepted') {
          const acceptedKey = `hire-accepted-${req.id}-${req.acceptedAt || '1'}`;
          if (!hasSeenAcceptedNotification(activeUser.uid, acceptedKey)) {
            markAcceptedNotificationSeen(activeUser.uid, acceptedKey);
            const seekerPhoto = req.seekerAvatar || verificationsListRef.current.find(v => v.uid === req.seekerUid)?.selfieUrl || '';
            triggerBellNotification(
              {
                id: `hire-accepted-${req.id}-${Date.now()}`,
                type: 'hire',
                title: `${req.seekerName} Accepted Your Hire Request!`,
                subtitle: `${req.seekerTrade} • ${req.destLabel}`,
                avatar: seekerPhoto,
                createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              },
              { systemAlert: true }
            );
            showToast(`${req.seekerName} accepted your hire request!`);
          }
        }
        if (
          req.status === 'cancelled' &&
          req.cancelReason &&
          !req.cancelAcknowledged &&
          req.cancelledByUid !== activeUser.uid &&
          (req.ownerUid === activeUser.uid || req.seekerUid === activeUser.uid) &&
          !knownCancelledHireIdsRef.current.has(req.id)
        ) {
          knownCancelledHireIdsRef.current.add(req.id);
          const cancelPhoto =
            req.cancelledByUid === req.ownerUid
              ? req.ownerAvatar || verificationsListRef.current.find(v => v.uid === req.ownerUid)?.selfieUrl || ''
              : req.seekerAvatar || verificationsListRef.current.find(v => v.uid === req.seekerUid)?.selfieUrl || '';
          triggerBellNotification({
            id: `hire-cancel-${req.id}-${Date.now()}`,
            type: 'hire',
            title: `Navigation Cancelled by ${req.cancelledByName || 'User'}`,
            subtitle: req.cancelReason,
            avatar: cancelPhoto,
            createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          });
        }
      });
      setHireRequests(items);
    } catch (err) {
      console.warn('Hire requests sync notice:', err);
    }
  };

  const syncGigApplications = async () => {
    const activeUser = firebaseUserRef.current || auth.currentUser;
    if (!activeUser) {
      setGigApplications([]);
      return;
    }
    try {
      const data = await apiRequest<{ items: GigApplication[] }>('/api/gig-applications');
      const items = data.items || [];
      items.forEach((appItem) => {
        if (appItem.ownerUid === activeUser.uid && appItem.status === 'waiting' && !knownWaitingGigAppIdsRef.current.has(appItem.id)) {
          knownWaitingGigAppIdsRef.current.add(appItem.id);
          const applicantPhoto = appItem.applicantAvatar || verificationsListRef.current.find(v => v.uid === appItem.applicantUid)?.selfieUrl || '';
          triggerBellNotification({
            id: `gigapp-wait-${appItem.id}-${Date.now()}`,
            type: 'gig_app',
            title: `New Gig Applicant: ${appItem.applicantName}`,
            subtitle: `${appItem.gigTitle} • ${appItem.applicantExperience || appItem.gigLocation}`,
            avatar: applicantPhoto,
            createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          });
        }
        if (appItem.applicantUid === activeUser.uid && appItem.status === 'accepted') {
          const acceptedKey = `gig-accepted-${appItem.id}-${appItem.acceptedAt || '1'}`;
          if (!hasSeenAcceptedNotification(activeUser.uid, acceptedKey)) {
            markAcceptedNotificationSeen(activeUser.uid, acceptedKey);
            const ownerPhoto = appItem.ownerAvatar || verificationsListRef.current.find(v => v.uid === appItem.ownerUid)?.selfieUrl || '';
            triggerBellNotification(
              {
                id: `gigapp-accepted-${appItem.id}-${Date.now()}`,
                type: 'gig_app',
                title: 'Your GiG Application Was Accepted!',
                subtitle: `${appItem.gigTitle} • Accepted by ${appItem.ownerName}`,
                avatar: ownerPhoto,
                createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              },
              { systemAlert: true }
            );
            showToast(`Accepted for GiG: ${appItem.gigTitle}!`);
          }
        }
        if (
          appItem.status === 'cancelled' &&
          appItem.cancelReason &&
          !appItem.cancelAcknowledged &&
          appItem.cancelledByUid !== activeUser.uid &&
          (appItem.ownerUid === activeUser.uid || appItem.applicantUid === activeUser.uid) &&
          !knownCancelledGigAppIdsRef.current.has(appItem.id)
        ) {
          knownCancelledGigAppIdsRef.current.add(appItem.id);
          const cancelPhoto =
            appItem.cancelledByUid === appItem.ownerUid
              ? appItem.ownerAvatar || verificationsListRef.current.find(v => v.uid === appItem.ownerUid)?.selfieUrl || ''
              : appItem.applicantAvatar || verificationsListRef.current.find(v => v.uid === appItem.applicantUid)?.selfieUrl || '';
          triggerBellNotification({
            id: `gigapp-cancel-${appItem.id}-${Date.now()}`,
            type: 'gig_app',
            title: `Gig Cancelled by ${appItem.cancelledByName || 'User'}`,
            subtitle: appItem.cancelReason,
            avatar: cancelPhoto,
            createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          });
        }
      });
      setGigApplications(items);
    } catch (err) {
      console.warn('Gig applications sync notice:', err);
    }
  };

  const syncMarketplaceOrders = async () => {
    const activeUser = firebaseUserRef.current || auth.currentUser;
    if (!activeUser) {
      setMarketplaceOrders([]);
      return;
    }
    try {
      const data = await apiRequest<{ items: MarketplaceOrder[] }>('/api/marketplace-orders');
      const items = data.items || [];
      items.forEach((order) => {
        if (order.sellerUid === activeUser.uid && order.status === 'waiting' && !knownWaitingMarketOrderIdsRef.current.has(order.id)) {
          knownWaitingMarketOrderIdsRef.current.add(order.id);
          const buyerPhoto = order.buyerAvatar || verificationsListRef.current.find(v => v.uid === order.buyerUid)?.selfieUrl || '';
          triggerBellNotification({
            id: `marketorder-wait-${order.id}-${Date.now()}`,
            type: 'market_order',
            title: `New ${order.intent === 'buy' ? 'Buy' : 'Viewing'} Request: ${order.buyerName}`,
            subtitle: `${order.itemTitle} • ${formatPriceRef.current(order.itemPrice)}`,
            avatar: buyerPhoto,
            createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          });
        }
        if (order.buyerUid === activeUser.uid && order.status === 'accepted') {
          const acceptedKey = `market-accepted-${order.id}-${order.acceptedAt || '1'}`;
          if (!hasSeenAcceptedNotification(activeUser.uid, acceptedKey)) {
            markAcceptedNotificationSeen(activeUser.uid, acceptedKey);
            const sellerPhoto = order.sellerAvatar || verificationsListRef.current.find(v => v.uid === order.sellerUid)?.selfieUrl || '';
            triggerBellNotification(
              {
                id: `marketorder-accepted-${order.id}-${Date.now()}`,
                type: 'market_order',
                title: `${order.sellerName} Accepted Your ${order.intent === 'buy' ? 'Buy' : 'Viewing'} Request!`,
                subtitle: `${order.itemTitle} • ${formatPriceRef.current(order.itemPrice)}`,
                avatar: sellerPhoto,
                createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              },
              { systemAlert: true }
            );
            showToast(`${order.sellerName} accepted your ${order.intent === 'buy' ? 'buy' : 'viewing'} meetup!`);
          }
        }
        if (
          order.status === 'cancelled' &&
          order.cancelReason &&
          !order.cancelAcknowledged &&
          order.cancelledByUid !== activeUser.uid &&
          (order.sellerUid === activeUser.uid || order.buyerUid === activeUser.uid) &&
          !knownCancelledMarketOrderIdsRef.current.has(order.id)
        ) {
          knownCancelledMarketOrderIdsRef.current.add(order.id);
          const cancelPhoto =
            order.cancelledByUid === order.sellerUid
              ? order.sellerAvatar || verificationsListRef.current.find(v => v.uid === order.sellerUid)?.selfieUrl || ''
              : order.buyerAvatar || verificationsListRef.current.find(v => v.uid === order.buyerUid)?.selfieUrl || '';
          triggerBellNotification({
            id: `marketorder-cancel-${order.id}-${Date.now()}`,
            type: 'market_order',
            title: `Meetup Cancelled by ${order.cancelledByName || 'User'}`,
            subtitle: order.cancelReason,
            avatar: cancelPhoto,
            createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          });
        }
      });
      setMarketplaceOrders(items);
    } catch (err) {
      console.warn('Marketplace orders sync notice:', err);
    }
  };

  // Real-time WebSocket subscription backed by SQLite server + safe fallback
  useEffect(() => {
    syncPublicData();

    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pollInterval: ReturnType<typeof setInterval> | null = null;
    let disposed = false;
    let reconnectDelay = 3000;

    const connectWs = () => {
      if (disposed) return;
      try {
        const wsTarget = API_BASE_URL
          ? (() => {
              const parsed = new URL(API_BASE_URL);
              return `${parsed.protocol === 'https:' ? 'wss:' : 'ws:'}//${parsed.host}/ws`;
            })()
          : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws`;
        ws = new WebSocket(wsTarget);
        ws.onerror = () => {
          // Gracefully handled; triggers onclose
        };
        ws.onopen = () => {
          reconnectDelay = 3000;
          syncPublicData();
          if (auth.currentUser) {
            syncVerifications();
            syncHireRequests();
            syncGigApplications();
            syncMarketplaceOrders();
          }
        };
        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg?.type === 'sync') {
              if (msg.collection === 'seekers' || msg.collection === 'referrals' || msg.collection === 'gigs' || msg.collection === 'marketplace') {
                syncPublicData();
              } else if (msg.collection === 'verifications') {
                syncVerifications();
              } else if (msg.collection === 'hire_requests') {
                syncHireRequests();
              } else if (msg.collection === 'gig_applications') {
                syncGigApplications();
              } else if (msg.collection === 'marketplace_orders') {
                syncMarketplaceOrders();
              }
            }
          } catch {
            // Ignore malformed WS frame
          }
        };
        ws.onclose = () => {
          if (!disposed) {
            reconnectTimer = setTimeout(() => {
              reconnectDelay = Math.min(reconnectDelay * 1.5, 30000);
              connectWs();
            }, reconnectDelay);
          }
        };
      } catch {
        if (!disposed) {
          reconnectTimer = setTimeout(connectWs, 5000);
        }
      }
    };

    connectWs();

    // Gentle 30s background sync ensuring map and user acceptance state stays fresh
    pollInterval = setInterval(() => {
      syncPublicData();
      if (auth.currentUser) {
        syncVerifications();
        syncHireRequests();
        syncGigApplications();
        syncMarketplaceOrders();
      }
    }, 30000);

    const handleReconnectOrVisibilitySync = () => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        syncPublicData();
        if (auth.currentUser) {
          syncVerifications();
          syncHireRequests();
          syncGigApplications();
          syncMarketplaceOrders();
        }
      }
    };
    const handleOnlineSync = () => {
      syncPublicData();
      if (auth.currentUser) {
        syncVerifications();
        syncHireRequests();
        syncGigApplications();
        syncMarketplaceOrders();
      }
    };
    window.addEventListener('online', handleOnlineSync);
    document.addEventListener('visibilitychange', handleReconnectOrVisibilitySync);

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pollInterval) clearInterval(pollInterval);
      window.removeEventListener('online', handleOnlineSync);
      document.removeEventListener('visibilitychange', handleReconnectOrVisibilitySync);
      if (ws) {
        try {
          ws.close();
        } catch {
          // Ignore close error on unmount
        }
      }
    };
  }, []);

  const loadTenantDashboard = async () => {
    const uid = auth.currentUser?.uid || firebaseUser?.uid || localStorage.getItem('timegig_active_uid') || 'guest_user';
    // Load local cache immediately so UI is instantaneous
    try {
      const savedSubRaw = localStorage.getItem(`timegig_sub_${uid}`) || localStorage.getItem('timegig_sub_current');
      if (savedSubRaw) {
        const parsedSub = JSON.parse(savedSubRaw);
        if (parsedSub && typeof parsedSub === 'object') {
          setActiveSubscription(parsedSub);
        }
      }
      const savedProfileRaw = localStorage.getItem(`timegig_profile_${uid}`) || localStorage.getItem('timegig_profile_current');
      if (savedProfileRaw) {
        const parsedP = JSON.parse(savedProfileRaw);
        if (parsedP && typeof parsedP === 'object') {
          setUserProfileDetails(parsedP);
          setTenantFirstName(parsedP.firstName || '');
          setTenantSurname(parsedP.surname || '');
          setTenantContactInfo(parsedP.contactInfo || '');
        }
      }
      const savedDashRaw = localStorage.getItem(`timegig_dash_${uid}`) || localStorage.getItem('timegig_dash_current');
      if (savedDashRaw) {
        const parsedD = JSON.parse(savedDashRaw);
        if (parsedD && typeof parsedD === 'object') {
          setTenantDashboardData(parsedD);
        }
      }
    } catch {
      // Ignore cache parse errors
    }

    try {
      const data = await apiRequest<{
        profile?: { firstName: string; surname: string; contactInfo: string; email: string };
        subscription?: {
          plan: 'tenant' | 'user';
          monthlyFeeZar: number;
          status: string;
          referralCode?: string;
          startedAt?: string;
          expiresAt?: string;
          updatedAt: string;
        } | null;
        balances?: {
          totalProfitZar: number;
          tenantSubProfitZar: number;
          userSubProfitZar: number;
        };
        network?: {
          totalMembers: number;
          activeTenants: number;
          activeUsers: number;
          members: Array<{ uid: string; name: string; plan: string; joinedAt: string }>;
        };
      }>('/api/tenant/dashboard');
      if (data?.subscription !== undefined) {
        setActiveSubscription(data.subscription || null);
        if (data.subscription) {
          localStorage.setItem('timegig_sub_current', JSON.stringify(data.subscription));
          localStorage.setItem(`timegig_sub_${uid}`, JSON.stringify(data.subscription));
        }
      }
      if (data?.profile) {
        setUserProfileDetails(data.profile);
        setTenantFirstName(data.profile.firstName || '');
        setTenantSurname(data.profile.surname || '');
        setTenantContactInfo(data.profile.contactInfo || '');
        localStorage.setItem('timegig_profile_current', JSON.stringify(data.profile));
        localStorage.setItem(`timegig_profile_${uid}`, JSON.stringify(data.profile));
      }
      if (data?.balances && data?.network) {
        setTenantDashboardData({ balances: data.balances, network: data.network });
        localStorage.setItem('timegig_dash_current', JSON.stringify({ balances: data.balances, network: data.network }));
        localStorage.setItem(`timegig_dash_${uid}`, JSON.stringify({ balances: data.balances, network: data.network }));
      }
    } catch {
      // If backend is unavailable, ensure default dashboard structure for active tenant
      setTenantDashboardData((prev) => {
        if (prev) return prev;
        const defaultDash = {
          balances: { totalProfitZar: 0, tenantSubProfitZar: 0, userSubProfitZar: 0 },
          network: { totalMembers: 0, activeTenants: 0, activeUsers: 0, members: [] }
        };
        localStorage.setItem('timegig_dash_current', JSON.stringify(defaultDash));
        localStorage.setItem(`timegig_dash_${uid}`, JSON.stringify(defaultDash));
        return defaultDash;
      });
    }
  };

  const handleSelectSubscription = async (plan: 'tenant' | 'user') => {
    playClickSound();

    const effectiveUid =
      firebaseUser?.uid ||
      localStorage.getItem('timegig_active_uid') ||
      `tg_${Math.random().toString(36).substring(2, 9)}`;
    localStorage.setItem('timegig_active_uid', effectiveUid);

    const nowMs = Date.now();
    const hasActiveLock = Boolean(
      activeSubscription?.expiresAt &&
      Number.isFinite(Date.parse(activeSubscription.expiresAt)) &&
      Date.parse(activeSubscription.expiresAt) > nowMs
    );

    if (hasActiveLock) {
      const activeLabel = activeSubscription?.plan === 'tenant' ? 'Tenant Sub' : 'User Sub';
      const endDate = activeSubscription?.expiresAt ? new Date(activeSubscription.expiresAt).toLocaleDateString() : 'soon';
      showToast(`Subscription locked: your ${activeLabel} cannot be changed until it ends on ${endDate}.`);
      return;
    }

    setIsUpdatingSubscription(true);

    try {
      const nowIso = new Date(nowMs).toISOString();
      const expiresAtIso = new Date(nowMs + 30 * 24 * 60 * 60 * 1000).toISOString();
      const monthlyFeeZar = plan === 'tenant' ? 299.99 : 29.99;

      let referralCode = activeSubscription?.referralCode || '';
      if (plan === 'tenant' && !referralCode) {
        const randHex = Math.random().toString(36).substring(2, 8).toUpperCase();
        referralCode = `TG-${randHex}`;
      } else if (plan === 'user') {
        referralCode = '';
      }

      const pendingRefCode = localStorage.getItem('timegig_tenant_ref') || '';

      const newSub = {
        uid: effectiveUid,
        plan,
        monthlyFeeZar,
        status: 'active',
        referralCode,
        startedAt: nowIso,
        expiresAt: expiresAtIso,
        updatedAt: nowIso,
      };

      try {
        const res = await apiRequest<{
          subscription: typeof newSub;
        }>('/api/subscriptions/select', {
          method: 'POST',
          body: JSON.stringify({
            plan,
            referralCode: pendingRefCode,
          }),
        });
        if (res?.subscription) {
          Object.assign(newSub, res.subscription);
        }
      } catch {
        // Fall back seamlessly to client-side persistence
      }

      localStorage.setItem('timegig_sub_current', JSON.stringify(newSub));
      localStorage.setItem(`timegig_sub_${effectiveUid}`, JSON.stringify(newSub));
      setActiveSubscription(newSub);

      if (pendingRefCode) {
        try {
          const refStoreKey = `timegig_tenant_members_${pendingRefCode}`;
          const currentMembersRaw = localStorage.getItem(refStoreKey);
          const currentMembers: Array<{ uid: string; name: string; plan: string; joinedAt: string }> = currentMembersRaw ? JSON.parse(currentMembersRaw) : [];
          if (!currentMembers.some((m) => m.uid === effectiveUid)) {
            currentMembers.unshift({
              uid: effectiveUid,
              name: firebaseUser?.displayName || firebaseUser?.email?.split('@')[0] || (plan === 'tenant' ? 'TimeGiG Tenant' : 'Active User'),
              plan,
              joinedAt: nowIso,
            });
            localStorage.setItem(refStoreKey, JSON.stringify(currentMembers));
          }

          const earnStoreKey = `timegig_tenant_earnings_${pendingRefCode}`;
          const currentEarnRaw = localStorage.getItem(earnStoreKey);
          const currentEarn = currentEarnRaw ? JSON.parse(currentEarnRaw) : { totalProfitZar: 0, tenantSubProfitZar: 0, userSubProfitZar: 0 };
          const comm = plan === 'tenant' ? 150 : 15;
          currentEarn.totalProfitZar += comm;
          if (plan === 'tenant') {
            currentEarn.tenantSubProfitZar += comm;
          } else {
            currentEarn.userSubProfitZar += comm;
          }
          localStorage.setItem(earnStoreKey, JSON.stringify(currentEarn));
        } catch {
          // Ignore attribution storage errors
        }
        localStorage.removeItem('timegig_tenant_ref');
      }

      if (plan === 'tenant') {
        const myEarnKey = `timegig_tenant_earnings_${referralCode}`;
        const myMembersKey = `timegig_tenant_members_${referralCode}`;
        let balances = { totalProfitZar: 0, tenantSubProfitZar: 0, userSubProfitZar: 0 };
        let members: Array<{ uid: string; name: string; plan: string; joinedAt: string }> = [];
        try {
          const bRaw = localStorage.getItem(myEarnKey);
          if (bRaw) balances = JSON.parse(bRaw);
          const mRaw = localStorage.getItem(myMembersKey);
          if (mRaw) members = JSON.parse(mRaw);
        } catch {}

        const dashData = {
          balances,
          network: {
            totalMembers: members.length,
            activeTenants: members.filter((m) => m.plan === 'tenant').length,
            activeUsers: members.filter((m) => m.plan === 'user').length,
            members,
          },
        };
        setTenantDashboardData(dashData);
        localStorage.setItem('timegig_dash_current', JSON.stringify(dashData));
        localStorage.setItem(`timegig_dash_${effectiveUid}`, JSON.stringify(dashData));
      }

      // Ensure profile details exist
      const defaultProfile = {
        firstName: userProfileDetails?.firstName || firebaseUser?.displayName?.split(/\s+/)[0] || (plan === 'tenant' ? 'TimeGiG' : 'Member'),
        surname: userProfileDetails?.surname || firebaseUser?.displayName?.split(/\s+/).slice(1).join(' ') || (plan === 'tenant' ? 'Tenant' : 'User'),
        email: userProfileDetails?.email || firebaseUser?.email || (plan === 'tenant' ? 'tenant@timegig.app' : 'user@timegig.app'),
        contactInfo: userProfileDetails?.contactInfo || '081 234 5678',
      };
      setUserProfileDetails(defaultProfile);
      setTenantFirstName(defaultProfile.firstName);
      setTenantSurname(defaultProfile.surname);
      setTenantContactInfo(defaultProfile.contactInfo);
      localStorage.setItem('timegig_profile_current', JSON.stringify(defaultProfile));
      localStorage.setItem(`timegig_profile_${effectiveUid}`, JSON.stringify(defaultProfile));

      const alertId = `sub_alert_${nowMs}`;
      const newAlert: NotificationAlert = {
        id: alertId,
        type: 'payment',
        category: 'subscription_payments',
        title: `${plan === 'tenant' ? 'Tenant Sub (R299,99/month)' : 'User Sub (R29,99/month)'} Activated`,
        subtitle: plan === 'tenant'
          ? 'Your Tenant Dash is active! Share your referral link to build your network and earn passive income.'
          : 'Your User account is active for full app access.',
        avatar: userSelfie || '',
        url: '/?open=profile',
        createdAt: 'Just now',
        read: false,
      };
      setNotificationsFeed((prev) => [newAlert, ...prev]);

      setShowSubscriptionsModal(false);
      setActiveMenuModal('Profile');
      showToast(
        plan === 'tenant'
          ? 'Tenant Sub (R299,99/month) activated! Welcome to Tenant Dash.'
          : 'User Sub (R29,99/month) activated!'
      );
    } catch (err: any) {
      showToast(err?.message || 'Could not update subscription.');
    } finally {
      setIsUpdatingSubscription(false);
    }
  };

  // Capture ?tenantRef= invite link param when opening the app
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const refCode = params.get('tenantRef')?.trim();
      if (refCode) {
        localStorage.setItem('timegig_tenant_ref', refCode.toUpperCase());
        params.delete('tenantRef');
        const cleanQuery = params.toString();
        const nextUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {
      // Ignore query parse failures
    }
  }, []);

  // Tick small subscription countdown timer every second while a subscription exists
  useEffect(() => {
    if (!activeSubscription?.expiresAt) return;
    setCountdownNowMs(Date.now());
    const timer = window.setInterval(() => {
      setCountdownNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeSubscription?.expiresAt]);

  // Re-sync protected user data & load persisted offline notifications whenever Firebase Auth user changes
  useEffect(() => {
    const key = `mapsphere_notif_feed_${firebaseUser?.uid || 'guest'}`;
    try {
      const saved = localStorage.getItem(key);
      setNotificationsFeed(saved ? JSON.parse(saved) : []);
    } catch {
      setNotificationsFeed([]);
    }

    if (firebaseUser) {
      syncVerifications();
      syncHireRequests();
      syncGigApplications();
      syncMarketplaceOrders();
      void loadNotificationPreferencesAndInbox();
      const pendingTenantRef = localStorage.getItem('timegig_tenant_ref');
      if (pendingTenantRef) {
        void apiRequest('/api/tenant/attach-referral', {
          method: 'POST',
          body: JSON.stringify({ referralCode: pendingTenantRef }),
        })
          .then(() => {
            localStorage.removeItem('timegig_tenant_ref');
          })
          .catch(() => undefined);
      }
      void loadTenantDashboard();
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted' && offlineAlertsEnabled) {
        void syncPushSubscriptionWithServer(false);
      } else if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'default' &&
        !localStorage.getItem(`timegig_push_consent_dismissed_${firebaseUser.uid}`)
      ) {
        setShowNotifConsentModal(true);
      }
    } else {
      setVerificationsList([]);
      setHireRequests([]);
      setGigApplications([]);
      setMarketplaceOrders([]);
      setPushSubscribed(false);
      setNotificationPrefs(DEFAULT_NOTIFICATION_PREFERENCES);
      const currentSubRaw = localStorage.getItem('timegig_sub_current');
      if (currentSubRaw) {
        try {
          const parsed = JSON.parse(currentSubRaw);
          if (parsed?.expiresAt && Date.parse(parsed.expiresAt) > Date.now()) {
            setActiveSubscription(parsed);
            const currentDashRaw = localStorage.getItem('timegig_dash_current');
            if (currentDashRaw) {
              setTenantDashboardData(JSON.parse(currentDashRaw));
            }
            const currentProfRaw = localStorage.getItem('timegig_profile_current');
            if (currentProfRaw) {
              const p = JSON.parse(currentProfRaw);
              setUserProfileDetails(p);
              setTenantFirstName(p.firstName || '');
              setTenantSurname(p.surname || '');
              setTenantContactInfo(p.contactInfo || '');
            }
            return;
          }
        } catch {}
      }
      setActiveSubscription(null);
      setUserProfileDetails(null);
      setTenantDashboardData(null);
      setIsEditingTenantProfile(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    const key = `mapsphere_notif_feed_${firebaseUser?.uid || 'guest'}`;
    try {
      localStorage.setItem(key, JSON.stringify(notificationsFeed.slice(0, 40)));
    } catch {
      // Ignore storage quota errors
    }
  }, [notificationsFeed, firebaseUser]);

  // Check if current user is timegig2026@gmail.com or already verified
  const userVerification = verificationsList.find(v => v.uid === firebaseUser?.uid);
  const isAdmin = firebaseUser?.email === 'timegig2026@gmail.com';
  const isVerified = isAdmin || userVerification?.status === 'approved';
  const isVerificationPending = Boolean(userVerification && userVerification.status === 'pending');
  // User can use the app if verification is approved OR pending (pending review takes up to 24 hours)
  const canUseApp = isVerified || isVerificationPending;

  useEffect(() => {
    if (userVerification?.selfieUrl) {
      setUserSelfie(userVerification.selfieUrl);
    }
  }, [userVerification?.selfieUrl]);

  // Search states
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);

  // Bottom menu active modal state
  const [activeMenuModal, setActiveMenuModal] = useState<string | null>(null);

  // Full screen Marketplace view state
  const [isMarketplaceOpen, setIsMarketplaceOpen] = useState(false);
  const [marketplaceSearch, setMarketplaceSearch] = useState('');
  const [showSellItemForm, setShowSellItemForm] = useState(false);
  const [newItemTitle, setNewItemTitle] = useState('');
  const [newItemPrice, setNewItemPrice] = useState('');
  const [newItemCategory, setNewItemCategory] = useState('');
  const [newItemLocation, setNewItemLocation] = useState('');
  const [newItemLocationCoords, setNewItemLocationCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [newItemDescription, setNewItemDescription] = useState('');
  const [newItemImages, setNewItemImages] = useState<string[]>([]);
  const [fullScreenMarketItem, setFullScreenMarketItem] = useState<MarketplaceItem | null>(null);
  const [fullScreenMarketPhotoIndex, setFullScreenMarketPhotoIndex] = useState(0);
  const [selectedMarketItemToOrganize, setSelectedMarketItemToOrganize] = useState<MarketplaceItem | null>(null);
  const [organizeIntent, setOrganizeIntent] = useState<'view' | 'buy'>('buy');
  const [organizeMarketNotes, setOrganizeMarketNotes] = useState('');
  const [isSubmittingMarketOrder, setIsSubmittingMarketOrder] = useState(false);

  useEffect(() => {
    setFullScreenMarketPhotoIndex(0);
  }, [fullScreenMarketItem?.id]);

  // Modal feature search inputs
  const [seekerSearch, setSeekerSearch] = useState('');
  const [referralSearch, setReferralSearch] = useState('');

  // Hire seeker state & Become Seeker state
  const [hiredSeeker, setHiredSeeker] = useState<SeekerItem | null>(null);
  const [hireSuccess, setHireSuccess] = useState(false);
  const [showBecomeSeekerForm, setShowBecomeSeekerForm] = useState(false);
  const [newSeekerName, setNewSeekerName] = useState('');
  const [newSeekerTrade, setNewSeekerTrade] = useState(WORK_TRADES[0]);
  const [newSeekerRole, setNewSeekerRole] = useState('');
  const [newSeekerRate, setNewSeekerRate] = useState('');
  const [newSeekerLocation, setNewSeekerLocation] = useState('');
  const [newSeekerLocationCoords, setNewSeekerLocationCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [newSeekerExperiences, setNewSeekerExperiences] = useState<{ task: string; years: string }[]>([{ task: '', years: '' }]);
  const [newSeekerReferences, setNewSeekerReferences] = useState<{ name: string; contact: string }[]>([{ name: '', contact: '' }]);
  const [seekerFormError, setSeekerFormError] = useState('');
  const [hireJobNotes, setHireJobNotes] = useState('');
  const [isSubmittingHire, setIsSubmittingHire] = useState(false);

  // Rating & Congratulations modals (shared by Seekers, Gigs & Marketplace)
  const [ratingModalTarget, setRatingModalTarget] = useState<{
    kind: 'hire' | 'gig' | 'market';
    id: string;
    workerName: string;
    workerAvatar: string;
    ownerUid: string;
    intent?: 'view' | 'buy';
  } | null>(null);
  const [selectedStarRating, setSelectedStarRating] = useState<number>(5);
  const [ratingMarkSold, setRatingMarkSold] = useState<boolean>(true);
  const [isSubmittingRating, setIsSubmittingRating] = useState(false);
  const [ownerCongratsData, setOwnerCongratsData] = useState<{
    kind?: 'hire' | 'gig' | 'market';
    seekerName: string;
    rating: number;
  } | null>(null);

  // Map location & navigation route state
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number }>({ lat: 40.7128, lng: -74.0060 });
  useEffect(() => {
    userCoordsRef.current = userCoords;
  }, [userCoords]);
  const seekerMarkersLayerRef = useRef<L.LayerGroup | null>(null);
  const gigMarkersLayerRef = useRef<L.LayerGroup | null>(null);
  const gigMarkersMapRef = useRef<Map<string, L.Marker>>(new Map());
  const marketMarkersLayerRef = useRef<L.LayerGroup | null>(null);
  const marketMarkersMapRef = useRef<Map<string, L.Marker>>(new Map());
  const navLayerRef = useRef<L.LayerGroup | null>(null);
  const [navSummary, setNavSummary] = useState<{ distanceKm: string; etaMin: number } | null>(null);

  const isRegisteredSeeker = Boolean(firebaseUser && seekersList.some(s => s.uid === firebaseUser.uid));
  const userSeekerProfile = seekersList.find(s => firebaseUser && s.uid === firebaseUser.uid);

  // Owner Edit & Delete state
  const [editingSeeker, setEditingSeeker] = useState<SeekerItem | null>(null);
  const [editSeekerName, setEditSeekerName] = useState('');
  const [editSeekerTrade, setEditSeekerTrade] = useState('');
  const [editSeekerRole, setEditSeekerRole] = useState('');
  const [editSeekerRate, setEditSeekerRate] = useState('');
  const [editSeekerLocation, setEditSeekerLocation] = useState('');
  const [editSeekerExperience, setEditSeekerExperience] = useState('');
  const [editSeekerReference, setEditSeekerReference] = useState('');
  const [isSubmittingSeekerEdit, setIsSubmittingSeekerEdit] = useState(false);
  const [seekerEditError, setSeekerEditError] = useState('');

  const [editingGig, setEditingGig] = useState<GigItem | null>(null);
  const [editGigTitle, setEditGigTitle] = useState('');
  const [editGigCompany, setEditGigCompany] = useState('');
  const [editGigPay, setEditGigPay] = useState('');
  const [editGigLocation, setEditGigLocation] = useState('');
  const [editGigExpNeeded, setEditGigExpNeeded] = useState('');
  const [editGigExpYears, setEditGigExpYears] = useState('');
  const [editGigScheduleType, setEditGigScheduleType] = useState<'immediately' | 'scheduled'>('immediately');
  const [editGigDate, setEditGigDate] = useState('');
  const [editGigTime, setEditGigTime] = useState('');
  const [isSubmittingGigEdit, setIsSubmittingGigEdit] = useState(false);
  const [gigEditError, setGigEditError] = useState('');

  const [editingMarketItem, setEditingMarketItem] = useState<MarketplaceItem | null>(null);
  const [editMarketTitle, setEditMarketTitle] = useState('');
  const [editMarketPrice, setEditMarketPrice] = useState('');
  const [editMarketCategory, setEditMarketCategory] = useState('General');
  const [editMarketLocation, setEditMarketLocation] = useState('');
  const [editMarketDescription, setEditMarketDescription] = useState('');
  const [editMarketImages, setEditMarketImages] = useState<string[]>([]);
  const [isSubmittingMarketEdit, setIsSubmittingMarketEdit] = useState(false);
  const [marketEditError, setMarketEditError] = useState('');

  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<{
    type: 'seeker' | 'gig' | 'market';
    id: string;
    title: string;
  } | null>(null);
  const [isDeletingEntity, setIsDeletingEntity] = useState(false);

  const openEditSeekerModal = (seeker: SeekerItem) => {
    playClickSound();
    setEditingSeeker(seeker);
    setEditSeekerName(seeker.name || '');
    setEditSeekerTrade(seeker.trade || seeker.role || '');
    setEditSeekerRole(seeker.role || seeker.trade || '');
    setEditSeekerRate(String(seeker.rate || ''));
    setEditSeekerLocation(seeker.location || '');
    setEditSeekerExperience(seeker.experience || '');
    setEditSeekerReference(seeker.reference || '');
    setSeekerEditError('');
  };

  const openEditGigModal = (gig: GigItem) => {
    playClickSound();
    setEditingGig(gig);
    setEditGigTitle(gig.title || '');
    setEditGigCompany(gig.company || '');
    setEditGigPay(String(gig.pay || ''));
    setEditGigLocation(gig.location || '');
    setEditGigExpNeeded(gig.experienceNeeded || '');
    setEditGigExpYears(gig.experienceYears || '');
    setEditGigScheduleType(gig.scheduleType === 'scheduled' ? 'scheduled' : 'immediately');
    setEditGigDate(gig.gigDate || '');
    setEditGigTime(gig.gigTime || '');
    setGigEditError('');
  };

  const openEditMarketModal = (item: MarketplaceItem) => {
    playClickSound();
    setEditingMarketItem(item);
    setEditMarketTitle(item.title || '');
    setEditMarketPrice(String(item.price || ''));
    setEditMarketCategory(item.category || 'General');
    setEditMarketLocation(item.location || '');
    setEditMarketDescription(item.description || '');
    const imgs = item.images && item.images.length > 0 ? [...item.images] : [item.image];
    setEditMarketImages(imgs.filter(Boolean));
    setMarketEditError('');
  };

  const handleEditMarketPhotosChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const remainingSlots = Math.max(0, 4 - editMarketImages.length);
    if (remainingSlots === 0) {
      showToast('Maximum 4 photos allowed per item.');
      return;
    }
    const picked = files.slice(0, remainingSlots);
    const compressedList = await Promise.all(picked.map(compressImageFile));
    setEditMarketImages(prev => [...prev, ...compressedList].slice(0, 4));
  };

  const handleSaveSeekerEdit = async () => {
    if (!editingSeeker) return;
    if (!editSeekerName.trim() || !editSeekerTrade.trim()) {
      setSeekerEditError('Please enter your name and choose a trade.');
      return;
    }
    const rateNum = Number(editSeekerRate);
    if (!Number.isFinite(rateNum) || rateNum <= 0) {
      setSeekerEditError('Please enter a valid hourly rate.');
      return;
    }
    setSeekerEditError('');
    setIsSubmittingSeekerEdit(true);
    playClickSound();
    try {
      await apiRequest(`/api/seekers/${editingSeeker.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editSeekerName.trim(),
          trade: editSeekerTrade.trim(),
          role: editSeekerRole.trim() || editSeekerTrade.trim(),
          rate: rateNum,
          location: editSeekerLocation.trim() || 'Local Area',
          experience: editSeekerExperience.trim(),
          reference: editSeekerReference.trim(),
        })
      });
      setEditingSeeker(null);
      await syncPublicData();
      showToast('Seeker profile updated successfully!');
    } catch (err: any) {
      setSeekerEditError(err?.message || 'Error updating seeker profile.');
    } finally {
      setIsSubmittingSeekerEdit(false);
    }
  };

  const handleSaveGigEdit = async () => {
    if (!editingGig) return;
    if (!editGigTitle.trim() || !editGigCompany.trim()) {
      setGigEditError('Please enter gig title and company.');
      return;
    }
    const payNum = Number(editGigPay);
    if (!Number.isFinite(payNum) || payNum <= 0) {
      setGigEditError('Please enter a valid hourly pay rate.');
      return;
    }
    if (editGigScheduleType === 'scheduled' && (!editGigDate || !editGigTime)) {
      setGigEditError('Please provide both date and time for scheduled gig.');
      return;
    }
    setGigEditError('');
    setIsSubmittingGigEdit(true);
    playClickSound();
    try {
      await apiRequest(`/api/gigs/${editingGig.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editGigTitle.trim(),
          company: editGigCompany.trim(),
          pay: payNum,
          location: editGigLocation.trim() || 'Local Area',
          experienceNeeded: editGigExpNeeded.trim(),
          experienceYears: editGigExpYears.trim(),
          scheduleType: editGigScheduleType,
          gigDate: editGigScheduleType === 'scheduled' ? editGigDate : '',
          gigTime: editGigScheduleType === 'scheduled' ? editGigTime : '',
        })
      });
      setEditingGig(null);
      await syncPublicData();
      showToast('Gig updated successfully!');
    } catch (err: any) {
      setGigEditError(err?.message || 'Error updating gig.');
    } finally {
      setIsSubmittingGigEdit(false);
    }
  };

  const handleSaveMarketEdit = async () => {
    if (!editingMarketItem) return;
    if (!editMarketTitle.trim()) {
      setMarketEditError('Please enter an item title.');
      return;
    }
    const priceNum = Number(editMarketPrice);
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      setMarketEditError('Please enter a valid price.');
      return;
    }
    if (editMarketImages.length === 0) {
      setMarketEditError('Please keep at least 1 photo for your listing.');
      return;
    }
    setMarketEditError('');
    setIsSubmittingMarketEdit(true);
    playClickSound();
    try {
      await apiRequest(`/api/marketplace/${editingMarketItem.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editMarketTitle.trim(),
          price: priceNum,
          category: editMarketCategory.trim() || 'General',
          location: editMarketLocation.trim() || 'Local Area',
          description: editMarketDescription.trim(),
          images: editMarketImages,
          image: editMarketImages[0],
        })
      });
      setEditingMarketItem(null);
      await syncPublicData();
      showToast('Marketplace listing updated successfully!');
    } catch (err: any) {
      setMarketEditError(err?.message || 'Error updating item.');
    } finally {
      setIsSubmittingMarketEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirmTarget) return;
    setIsDeletingEntity(true);
    playClickSound();
    try {
      if (deleteConfirmTarget.type === 'seeker') {
        await apiRequest(`/api/seekers/${deleteConfirmTarget.id}`, { method: 'DELETE' });
        showToast('Seeker profile deleted and removed from the map.');
      } else if (deleteConfirmTarget.type === 'gig') {
        await apiRequest(`/api/gigs/${deleteConfirmTarget.id}`, { method: 'DELETE' });
        showToast('Gig deleted and removed from the map.');
      } else if (deleteConfirmTarget.type === 'market') {
        await apiRequest(`/api/marketplace/${deleteConfirmTarget.id}`, { method: 'DELETE' });
        showToast('Marketplace listing deleted and removed from the map.');
      }
      setDeleteConfirmTarget(null);
      await syncPublicData();
    } catch (err: any) {
      showToast(err?.message || 'Error deleting item.');
    } finally {
      setIsDeletingEntity(false);
    }
  };
  const ownerActiveHire = hireRequests.find(r => firebaseUser && r.ownerUid === firebaseUser.uid && (r.status === 'waiting' || r.status === 'accepted'));
  const seekerIncomingHire = hireRequests.find(r => firebaseUser && r.seekerUid === firebaseUser.uid && r.status === 'waiting');
  const seekerActiveHire = hireRequests.find(r => firebaseUser && r.seekerUid === firebaseUser.uid && r.status === 'accepted');
  const seekerCompletedCelebration = hireRequests.find(r => firebaseUser && r.seekerUid === firebaseUser.uid && r.status === 'completed' && !r.seekerAcknowledged && typeof r.rating === 'number');
  const activeNavigationHire = ownerActiveHire?.status === 'accepted' ? ownerActiveHire : seekerActiveHire;
  const cancelledNavNotice = hireRequests.find(
    r =>
      firebaseUser &&
      r.status === 'cancelled' &&
      Boolean(r.cancelReason) &&
      !r.cancelAcknowledged &&
      r.cancelledByUid !== firebaseUser.uid &&
      (r.ownerUid === firebaseUser.uid || r.seekerUid === firebaseUser.uid)
  );
  const [isWaitingBoardMinimized, setIsWaitingBoardMinimized] = useState(false);

  // Gig Apply & Navigation derived state (mirrors Seekers)
  const applicantActiveGigApp = gigApplications.find(a => firebaseUser && a.applicantUid === firebaseUser.uid && (a.status === 'waiting' || a.status === 'accepted'));
  const ownerIncomingGigApp = gigApplications.find(a => firebaseUser && a.ownerUid === firebaseUser.uid && a.status === 'waiting');
  const ownerActiveGigApp = gigApplications.find(a => firebaseUser && a.ownerUid === firebaseUser.uid && a.status === 'accepted');
  const applicantCompletedGigCelebration = gigApplications.find(a => firebaseUser && a.applicantUid === firebaseUser.uid && a.status === 'completed' && !a.applicantAcknowledged && typeof a.rating === 'number');
  const activeNavigationGigApp = ownerActiveGigApp || (applicantActiveGigApp?.status === 'accepted' ? applicantActiveGigApp : undefined);
  const cancelledGigAppNotice = gigApplications.find(
    a =>
      firebaseUser &&
      a.status === 'cancelled' &&
      Boolean(a.cancelReason) &&
      !a.cancelAcknowledged &&
      a.cancelledByUid !== firebaseUser.uid &&
      (a.ownerUid === firebaseUser.uid || a.applicantUid === firebaseUser.uid)
  );
  const [isWaitingGigBoardMinimized, setIsWaitingGigBoardMinimized] = useState(false);

  // Marketplace View/Buy Meetup derived state (mirrors Seekers)
  const buyerActiveMarketOrder = marketplaceOrders.find(o => firebaseUser && o.buyerUid === firebaseUser.uid && (o.status === 'waiting' || o.status === 'accepted'));
  const sellerIncomingMarketOrder = marketplaceOrders.find(o => firebaseUser && o.sellerUid === firebaseUser.uid && o.status === 'waiting');
  const sellerActiveMarketOrder = marketplaceOrders.find(o => firebaseUser && o.sellerUid === firebaseUser.uid && o.status === 'accepted');
  const buyerCompletedMarketCelebration = marketplaceOrders.find(o => firebaseUser && o.buyerUid === firebaseUser.uid && o.status === 'completed' && !o.buyerAcknowledged && typeof o.rating === 'number');
  const activeNavigationMarketOrder = sellerActiveMarketOrder || (buyerActiveMarketOrder?.status === 'accepted' ? buyerActiveMarketOrder : undefined);
  const cancelledMarketOrderNotice = marketplaceOrders.find(
    o =>
      firebaseUser &&
      o.status === 'cancelled' &&
      Boolean(o.cancelReason) &&
      !o.cancelAcknowledged &&
      o.cancelledByUid !== firebaseUser.uid &&
      (o.sellerUid === firebaseUser.uid || o.buyerUid === firebaseUser.uid)
  );
  const [isWaitingMarketBoardMinimized, setIsWaitingMarketBoardMinimized] = useState(false);

  const activeNavTrip = activeNavigationHire
    ? {
        kind: 'hire' as const,
        id: activeNavigationHire.id,
        ownerUid: activeNavigationHire.ownerUid,
        ownerName: activeNavigationHire.ownerName,
        workerUid: activeNavigationHire.seekerUid,
        workerName: activeNavigationHire.seekerName,
        workerAvatar: activeNavigationHire.seekerAvatar,
        subtitle: activeNavigationHire.seekerTrade,
        workerLat: activeNavigationHire.seekerLat,
        workerLng: activeNavigationHire.seekerLng,
        destLat: activeNavigationHire.destLat,
        destLng: activeNavigationHire.destLng,
        destLabel: activeNavigationHire.destLabel || activeNavigationHire.ownerName,
        intent: undefined as 'view' | 'buy' | undefined,
      }
    : activeNavigationGigApp
      ? {
          kind: 'gig' as const,
          id: activeNavigationGigApp.id,
          ownerUid: activeNavigationGigApp.ownerUid,
          ownerName: activeNavigationGigApp.ownerName,
          workerUid: activeNavigationGigApp.applicantUid,
          workerName: activeNavigationGigApp.applicantName,
          workerAvatar: activeNavigationGigApp.applicantAvatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=120&h=120&fit=crop&crop=faces',
          subtitle: `${activeNavigationGigApp.gigTitle} • ${formatPrice(activeNavigationGigApp.gigPay)}/hr`,
          workerLat: activeNavigationGigApp.applicantLat,
          workerLng: activeNavigationGigApp.applicantLng,
          destLat: activeNavigationGigApp.destLat,
          destLng: activeNavigationGigApp.destLng,
          destLabel: activeNavigationGigApp.destLabel || activeNavigationGigApp.gigLocation,
          intent: undefined as 'view' | 'buy' | undefined,
        }
      : activeNavigationMarketOrder
        ? {
            kind: 'market' as const,
            id: activeNavigationMarketOrder.id,
            ownerUid: activeNavigationMarketOrder.sellerUid,
            ownerName: activeNavigationMarketOrder.sellerName,
            workerUid: activeNavigationMarketOrder.buyerUid,
            workerName: activeNavigationMarketOrder.buyerName,
            workerAvatar: activeNavigationMarketOrder.buyerAvatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=120&h=120&fit=crop&crop=faces',
            subtitle: `${activeNavigationMarketOrder.intent === 'buy' ? 'Buying' : 'Viewing'}: ${activeNavigationMarketOrder.itemTitle} • ${formatPrice(activeNavigationMarketOrder.itemPrice)}`,
            workerLat: activeNavigationMarketOrder.buyerLat,
            workerLng: activeNavigationMarketOrder.buyerLng,
            destLat: activeNavigationMarketOrder.destLat,
            destLng: activeNavigationMarketOrder.destLng,
            destLabel: activeNavigationMarketOrder.destLabel || activeNavigationMarketOrder.itemLocation,
            intent: activeNavigationMarketOrder.intent,
          }
        : null;

  // Navigation cancel with required reason (shared by Seekers, Gigs & Marketplace)
  const [cancelNavTarget, setCancelNavTarget] = useState<{
    kind: 'hire' | 'gig' | 'market';
    id: string;
    ownerUid: string;
    ownerName: string;
    workerName: string;
  } | null>(null);
  const [cancelReasonText, setCancelReasonText] = useState('');
  const [cancelReasonError, setCancelReasonError] = useState('');
  const [isCancellingNav, setIsCancellingNav] = useState(false);

  // Live GPS write throttle ref
  const lastGpsSyncRef = useRef<{ lat: number; lng: number; at: number } | null>(null);

  // Quiet female voice guidance during navigation
  const [navVoiceEnabled, setNavVoiceEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem('mapsphere_nav_voice');
    return saved !== null ? JSON.parse(saved) : true;
  });
  const navVoiceEnabledRef = useRef(navVoiceEnabled);
  const spokenNavMilestonesRef = useRef<Set<string>>(new Set());
  const lastNavSpokenAtRef = useRef<number>(0);

  useEffect(() => {
    navVoiceEnabledRef.current = navVoiceEnabled;
    localStorage.setItem('mapsphere_nav_voice', JSON.stringify(navVoiceEnabled));
    if (!navVoiceEnabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, [navVoiceEnabled]);

  // Pre-warm speech voices list when supported
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loadVoices = () => window.speechSynthesis.getVoices();
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  const speakLadyNav = (milestoneKey: string, text: string, bypassCooldown = false) => {
    if (!navVoiceEnabledRef.current) return;
    if (spokenNavMilestonesRef.current.has(milestoneKey)) return;
    const now = Date.now();
    if (!bypassCooldown && now - lastNavSpokenAtRef.current < 25000) return;

    spokenNavMilestonesRef.current.add(milestoneKey);
    lastNavSpokenAtRef.current = now;

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const voices = synth.getVoices();
      const femalePatterns = [
        /samantha/i,
        /victoria/i,
        /karen/i,
        /moira/i,
        /tessa/i,
        /fiona/i,
        /zira/i,
        /hazel/i,
        /susan/i,
        /jenny/i,
        /aria/i,
        /ava/i,
        /emma/i,
        /sonia/i,
        /libby/i,
        /female/i,
        /woman/i,
        /google us english/i,
        /google uk english female/i,
      ];
      const englishVoices = voices.filter(v => /^en/i.test(v.lang));
      const pickedVoice =
        femalePatterns.reduce<SpeechSynthesisVoice | undefined>(
          (found, rx) => found || englishVoices.find(v => rx.test(v.name)),
          undefined
        ) ||
        femalePatterns.reduce<SpeechSynthesisVoice | undefined>(
          (found, rx) => found || voices.find(v => rx.test(v.name)),
          undefined
        ) ||
        englishVoices[0] ||
        voices[0];

      if (pickedVoice) utterance.voice = pickedVoice;
      utterance.pitch = 1.1;
      utterance.rate = 0.96;
      utterance.volume = 0.85;
      synth.speak(utterance);
    } catch {
      // Speech synthesis unsupported or blocked
    }
  };

  useEffect(() => {
    if (ownerActiveHire?.status !== 'waiting') {
      setIsWaitingBoardMinimized(false);
    }
  }, [ownerActiveHire?.id, ownerActiveHire?.status]);

  useEffect(() => {
    if (applicantActiveGigApp?.status !== 'waiting') {
      setIsWaitingGigBoardMinimized(false);
    }
  }, [applicantActiveGigApp?.id, applicantActiveGigApp?.status]);

  useEffect(() => {
    if (buyerActiveMarketOrder?.status !== 'waiting') {
      setIsWaitingMarketBoardMinimized(false);
    }
  }, [buyerActiveMarketOrder?.id, buyerActiveMarketOrder?.status]);

  // Create Gig & Apply Gig state
  const [showCreateGigForm, setShowCreateGigForm] = useState(false);
  const [newGigTitle, setNewGigTitle] = useState('');
  const [newGigCompany, setNewGigCompany] = useState('');
  const [newGigPay, setNewGigPay] = useState('');
  const [newGigLocation, setNewGigLocation] = useState('');
  const [newGigLocationCoords, setNewGigLocationCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [newGigExperienceNeeded, setNewGigExperienceNeeded] = useState('');
  const [newGigExperienceYears, setNewGigExperienceYears] = useState('');
  const [newGigScheduleType, setNewGigScheduleType] = useState<'immediately' | 'scheduled'>('immediately');
  const [newGigDate, setNewGigDate] = useState('');
  const [newGigTime, setNewGigTime] = useState('');
  const [gigFormError, setGigFormError] = useState('');

  const [selectedGigToApply, setSelectedGigToApply] = useState<GigItem | null>(null);
  const [applyGigMessage, setApplyGigMessage] = useState('');
  const [applyGigExperience, setApplyGigExperience] = useState('');
  const [isSubmittingGigApply, setIsSubmittingGigApply] = useState(false);

  // Initialize Leaflet map
  useEffect(() => {
    if (!mapRef.current || mapInstanceRef.current) return;

    const defaultLat = 40.7128;
    const defaultLng = -74.0060;

    const map = L.map(mapRef.current, {
      center: [defaultLat, defaultLng],
      zoom: 13,
      zoomControl: false
    });

    const tileLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19,
      attribution: 'Tiles &copy; Esri'
    }).addTo(map);

    tileLayerRef.current = tileLayer;
    mapInstanceRef.current = map;
    seekerMarkersLayerRef.current = L.layerGroup().addTo(map);
    gigMarkersLayerRef.current = L.layerGroup().addTo(map);
    marketMarkersLayerRef.current = L.layerGroup().addTo(map);
    navLayerRef.current = L.layerGroup().addTo(map);

    handleGetLocation(map);

    const handleViewportChange = () => {
      window.scrollTo(0, 0);
      map.invalidateSize({ animate: false });
    };
    const settleTimer = window.setTimeout(handleViewportChange, 250);
    window.addEventListener('resize', handleViewportChange);
    window.visualViewport?.addEventListener('resize', handleViewportChange);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' && mapRef.current
        ? new ResizeObserver(() => map.invalidateSize({ animate: false }))
        : null;
    if (resizeObserver && mapRef.current) {
      resizeObserver.observe(mapRef.current);
    }

    return () => {
      window.clearTimeout(settleTimer);
      window.removeEventListener('resize', handleViewportChange);
      window.visualViewport?.removeEventListener('resize', handleViewportChange);
      resizeObserver?.disconnect();
      map.remove();
      mapInstanceRef.current = null;
      seekerMarkersLayerRef.current = null;
      gigMarkersLayerRef.current = null;
      gigMarkersMapRef.current.clear();
      marketMarkersLayerRef.current = null;
      marketMarkersMapRef.current.clear();
      navLayerRef.current = null;
    };
  }, []);

  // Update user marker whenever userSelfie or seeker registration changes
  useEffect(() => {
    if (!mapInstanceRef.current) return;
    if (userMarkerRef.current) {
      const latLng = userMarkerRef.current.getLatLng();
      updateUserMarker(latLng.lat, latLng.lng, 15, mapInstanceRef.current);
    } else {
      updateUserMarker(userCoords.lat, userCoords.lng, 30, mapInstanceRef.current);
    }
  }, [userSelfie, isRegisteredSeeker, userSeekerProfile, activeCurrency.code]);

  // Render all registered Seekers on the map with slowly glowing green profile logos for all users to see
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layerGroup = seekerMarkersLayerRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();
    seekersList.forEach((seeker, idx) => {
      // Avoid duplicating current user's own marker if coordinates match closely
      if (firebaseUser && seeker.uid === firebaseUser.uid) return;
      const lat = typeof seeker.lat === 'number' ? seeker.lat : 40.7128 + ((idx % 5) - 2) * 0.004;
      const lng = typeof seeker.lng === 'number' ? seeker.lng : -74.0060 + ((idx % 4) - 1.5) * 0.005;

      const seekerIcon = L.divIcon({
        className: 'seeker-glow-map-marker',
        html: `
          <div class="relative flex items-center justify-center w-12 h-12 group cursor-pointer">
            <div class="absolute w-12 h-12 bg-emerald-400/50 rounded-full seeker-green-halo"></div>
            <div class="w-11 h-11 rounded-full border-2 border-emerald-400 seeker-green-glow overflow-hidden bg-white">
              <img src="${seeker.avatar}" alt="${seeker.name}" class="w-full h-full object-cover" />
            </div>
            <span class="absolute -bottom-1 px-1.5 py-0.2 bg-emerald-600 text-white text-[8px] font-bold rounded-full border border-white shadow">SEEKER</span>
          </div>
        `,
        iconSize: [48, 48],
        iconAnchor: [24, 24]
      });

      const marker = L.marker([lat, lng], { icon: seekerIcon }).addTo(layerGroup);
      marker.bindPopup(`
        <div class="p-1.5 font-sans min-w-[160px] space-y-1">
          <div class="flex items-center gap-2">
            <img src="${escapeHtml(seeker.avatar)}" class="w-8 h-8 rounded-full object-cover border border-emerald-500" />
            <div>
              <p class="font-bold text-xs text-gray-900">${escapeHtml(seeker.name)}</p>
              <p class="text-[10px] font-semibold text-emerald-700">${escapeHtml(seeker.trade || seeker.role)}</p>
            </div>
          </div>
          <p class="text-[10px] text-gray-600">${escapeHtml(formatPrice(seeker.rate))}/hr • ★ ${Number(seeker.rating || 5).toFixed(1)}</p>
          <div class="flex gap-1.5 pt-1">
            <button onclick="window.dispatchEvent(new CustomEvent('hire-seeker-from-map', { detail: '${escapeHtml(seeker.id)}' }))" class="flex-1 px-2 py-1 bg-blue-600 text-white text-[10px] font-semibold rounded-lg cursor-pointer">Hire Seeker</button>
            <button onclick="window.dispatchEvent(new CustomEvent('view-image-from-map', { detail: '${escapeHtml(seeker.id)}' }))" class="px-2 py-1 bg-gray-100 text-gray-700 text-[10px] font-semibold rounded-lg cursor-pointer">Photo</button>
          </div>
        </div>
      `);
    });
  }, [seekersList, firebaseUser, activeCurrency.code]);

  // Render all active GiGs on the map for all users to view and apply
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layerGroup = gigMarkersLayerRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();
    gigMarkersMapRef.current.clear();

    gigsList.forEach((gig, idx) => {
      if (gig.status === 'completed') return;
      const lat = typeof gig.lat === 'number' ? gig.lat : 40.7128 + ((idx % 5) - 2) * 0.0045;
      const lng = typeof gig.lng === 'number' ? gig.lng : -74.0060 + ((idx % 4) - 1.5) * 0.0055;
      const isOwnGig = Boolean(firebaseUser && gig.uid === firebaseUser.uid);
      const isInProgress = gig.status === 'in_progress';
      const scheduleLabel = formatGigSchedule(gig);
      const expSummary = [gig.experienceNeeded, gig.experienceYears ? `(${gig.experienceYears})` : ''].filter(Boolean).join(' ');

      const gigIcon = L.divIcon({
        className: 'gig-glow-map-marker',
        html: `
          <div class="relative flex items-center justify-center w-12 h-12 group cursor-pointer">
            <div class="absolute w-12 h-12 bg-amber-400/50 rounded-full gig-amber-halo"></div>
            <div class="w-11 h-11 rounded-full border-2 border-amber-400 gig-amber-glow overflow-hidden bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center text-white">
              ${
                gig.ownerAvatar
                  ? `<img src="${escapeHtml(gig.ownerAvatar)}" alt="${escapeHtml(gig.title)}" class="w-full h-full object-cover" />`
                  : `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`
              }
            </div>
            <span class="absolute -bottom-1 px-1.5 py-0.2 bg-amber-600 text-white text-[8px] font-bold rounded-full border border-white shadow whitespace-nowrap">${escapeHtml(formatPrice(gig.pay))}/hr</span>
          </div>
        `,
        iconSize: [48, 48],
        iconAnchor: [24, 24]
      });

      const marker = L.marker([lat, lng], { icon: gigIcon }).addTo(layerGroup);
      gigMarkersMapRef.current.set(gig.id, marker);

      marker.bindPopup(`
        <div class="p-1.5 font-sans min-w-[195px] max-w-[235px] space-y-1.5">
          <div class="flex items-center gap-2">
            ${
              gig.ownerAvatar
                ? `<img src="${escapeHtml(gig.ownerAvatar)}" class="w-8 h-8 rounded-full object-cover border border-amber-500 shrink-0" />`
                : `<div class="w-8 h-8 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center shrink-0 font-bold text-xs">⚡</div>`
            }
            <div class="min-w-0">
              <p class="font-bold text-xs text-gray-900 truncate">${escapeHtml(gig.title)}</p>
              <p class="text-[10px] font-semibold text-amber-700 truncate">${escapeHtml(gig.company)} • ${escapeHtml(formatPrice(gig.pay))}/hr</p>
            </div>
          </div>
          <p class="text-[10px] text-gray-600"><strong>Area:</strong> ${escapeHtml(gig.location)}</p>
          ${expSummary ? `<p class="text-[10px] text-gray-700"><strong>Exp:</strong> ${escapeHtml(expSummary)}</p>` : ''}
          <p class="text-[10px] font-semibold ${gig.scheduleType === 'scheduled' ? 'text-blue-700' : 'text-emerald-700'}"><strong>When:</strong> ${escapeHtml(scheduleLabel)}</p>
          <div class="flex gap-1.5 pt-1">
            ${
              isOwnGig
                ? `<div class="flex gap-1.5 w-full">
                     <button onclick="window.dispatchEvent(new CustomEvent('edit-gig-from-map', { detail: '${escapeHtml(gig.id)}' }))" class="flex-1 px-2 py-1 bg-amber-500 hover:bg-amber-600 text-white text-[10px] font-bold rounded-lg cursor-pointer">Edit Gig</button>
                     <button onclick="window.dispatchEvent(new CustomEvent('delete-gig-from-map', { detail: '${escapeHtml(gig.id)}' }))" class="flex-1 px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[10px] font-bold rounded-lg cursor-pointer">Delete</button>
                   </div>`
                : isInProgress
                  ? `<span class="flex-1 text-center px-2 py-1 bg-slate-100 text-slate-600 text-[10px] font-bold rounded-lg">In Progress</span>`
                  : `<button onclick="window.dispatchEvent(new CustomEvent('apply-gig-from-map', { detail: '${escapeHtml(gig.id)}' }))" class="flex-1 px-2 py-1 bg-amber-500 text-white text-[10px] font-semibold rounded-lg cursor-pointer">View &amp; Apply</button>`
            }
            ${
              gig.ownerAvatar
                ? `<button onclick="window.dispatchEvent(new CustomEvent('view-gig-photo-from-map', { detail: '${escapeHtml(gig.id)}' }))" class="px-2 py-1 bg-gray-100 text-gray-700 text-[10px] font-semibold rounded-lg cursor-pointer">Photo</button>`
                : ''
            }
          </div>
        </div>
      `);
    });
  }, [gigsList, firebaseUser, activeCurrency.code]);

  // Render all Marketplace listings on the map; clicking opens Full Screen Item Viewer to inspect & organize view/buy
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layerGroup = marketMarkersLayerRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();
    marketMarkersMapRef.current.clear();

    marketplaceItems.forEach((item, idx) => {
      if (item.status === 'sold') return;
      const lat = typeof item.lat === 'number' ? item.lat : 40.7128 + ((idx % 5) - 2) * 0.0042;
      const lng = typeof item.lng === 'number' ? item.lng : -74.0060 + ((idx % 4) - 1.5) * 0.0052;

      const marketIcon = L.divIcon({
        className: 'market-glow-map-marker',
        html: `
          <div class="relative flex items-center justify-center w-12 h-12 group cursor-pointer">
            <div class="absolute w-12 h-12 bg-indigo-400/50 rounded-full market-indigo-halo"></div>
            <div class="w-11 h-11 rounded-full border-2 border-indigo-400 market-indigo-glow overflow-hidden bg-white">
              <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" class="w-full h-full object-cover" />
            </div>
            <span class="absolute -bottom-1 px-1.5 py-0.2 bg-indigo-600 text-white text-[8px] font-bold rounded-full border border-white shadow whitespace-nowrap">${escapeHtml(formatPrice(item.price))}</span>
          </div>
        `,
        iconSize: [48, 48],
        iconAnchor: [24, 24]
      });

      const marker = L.marker([lat, lng], { icon: marketIcon }).addTo(layerGroup);
      marketMarkersMapRef.current.set(item.id, marker);
      marker.bindTooltip(
        `<div class="text-xs font-semibold">${escapeHtml(item.title)} • ${escapeHtml(formatPrice(item.price))}</div>`,
        { direction: 'top', offset: [0, -22] }
      );
      marker.on('click', () => {
        playClickSound();
        setFullScreenMarketItem(item);
      });
    });
  }, [marketplaceItems, firebaseUser, activeCurrency.code]);

  // Listen for map popup Hire, Apply Gig & Photo clicks
  useEffect(() => {
    const handleHireFromMap = (e: Event) => {
      const seekerId = (e as CustomEvent<string>).detail;
      const found = seekersList.find(s => s.id === seekerId);
      if (found) {
        if (firebaseUser && found.uid === firebaseUser.uid) {
          showToast('You cannot hire yourself.');
          return;
        }
        if (!canUseApp) {
          showToast('Please submit your ID verification in Profile. (Review takes 24 hours, but you can use the app immediately once submitted!)');
          setActiveMenuModal('Profile');
          return;
        }
        playClickSound();
        setActiveMenuModal('Seekers');
        setHiredSeeker(found);
        setHireSuccess(false);
        setShowBecomeSeekerForm(false);
      }
    };
    const handlePhotoFromMap = (e: Event) => {
      const seekerId = (e as CustomEvent<string>).detail;
      const found = seekersList.find(s => s.id === seekerId);
      if (found?.avatar) setFullScreenImage(found.avatar);
    };
    const handleApplyGigFromMap = (e: Event) => {
      const gigId = (e as CustomEvent<string>).detail;
      const found = gigsList.find(g => g.id === gigId);
      if (found) {
        if (!firebaseUser) {
          showToast('Please sign in via Profile before applying to a Gig.');
          setActiveMenuModal('Profile');
          return;
        }
        if (found.uid === firebaseUser.uid) {
          showToast('You cannot apply to your own gig.');
          return;
        }
        if (!canUseApp) {
          showToast('Please submit your ID verification in Profile. (Review takes 24 hours, but you can use the app immediately once submitted!)');
          setActiveMenuModal('Profile');
          return;
        }
        playClickSound();
        setActiveMenuModal('GiGs');
        setApplyGigMessage('');
        setApplyGigExperience('');
        setSelectedGigToApply(found);
        setShowCreateGigForm(false);
      }
    };
    const handleGigPhotoFromMap = (e: Event) => {
      const gigId = (e as CustomEvent<string>).detail;
      const found = gigsList.find(g => g.id === gigId);
      if (found?.ownerAvatar) setFullScreenImage(found.ownerAvatar);
    };
    const handleEditSeekerFromMap = () => {
      if (userSeekerProfile) {
        openEditSeekerModal(userSeekerProfile);
      }
    };
    const handleDeleteSeekerFromMap = () => {
      if (userSeekerProfile) {
        setDeleteConfirmTarget({
          type: 'seeker',
          id: userSeekerProfile.id,
          title: userSeekerProfile.name
        });
      }
    };
    const handleEditGigFromMap = (e: Event) => {
      const gigId = (e as CustomEvent<string>).detail;
      const found = gigsList.find(g => g.id === gigId);
      if (found) {
        openEditGigModal(found);
      }
    };
    const handleDeleteGigFromMap = (e: Event) => {
      const gigId = (e as CustomEvent<string>).detail;
      const found = gigsList.find(g => g.id === gigId);
      if (found) {
        setDeleteConfirmTarget({
          type: 'gig',
          id: found.id,
          title: found.title
        });
      }
    };
    window.addEventListener('hire-seeker-from-map', handleHireFromMap);
    window.addEventListener('view-image-from-map', handlePhotoFromMap);
    window.addEventListener('apply-gig-from-map', handleApplyGigFromMap);
    window.addEventListener('view-gig-photo-from-map', handleGigPhotoFromMap);
    window.addEventListener('edit-seeker-from-map', handleEditSeekerFromMap);
    window.addEventListener('delete-seeker-from-map', handleDeleteSeekerFromMap);
    window.addEventListener('edit-gig-from-map', handleEditGigFromMap);
    window.addEventListener('delete-gig-from-map', handleDeleteGigFromMap);
    return () => {
      window.removeEventListener('hire-seeker-from-map', handleHireFromMap);
      window.removeEventListener('view-image-from-map', handlePhotoFromMap);
      window.removeEventListener('apply-gig-from-map', handleApplyGigFromMap);
      window.removeEventListener('view-gig-photo-from-map', handleGigPhotoFromMap);
      window.removeEventListener('edit-seeker-from-map', handleEditSeekerFromMap);
      window.removeEventListener('delete-seeker-from-map', handleDeleteSeekerFromMap);
      window.removeEventListener('edit-gig-from-map', handleEditGigFromMap);
      window.removeEventListener('delete-gig-from-map', handleDeleteGigFromMap);
    };
  }, [seekersList, gigsList, canUseApp, firebaseUser, userSeekerProfile]);

  // Live Navigation Route on Leaflet Map (shared by Seekers & Gigs)
  useEffect(() => {
    const map = mapInstanceRef.current;
    const navLayer = navLayerRef.current;
    if (!map || !navLayer) return;

    navLayer.clearLayers();
    if (!activeNavTrip) {
      setNavSummary(null);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      return;
    }

    const sLat = activeNavTrip.workerLat;
    const sLng = activeNavTrip.workerLng;
    const dLat = activeNavTrip.destLat;
    const dLng = activeNavTrip.destLng;

    // Worker animated marker
    const seekerNavIcon = L.divIcon({
      className: 'seeker-nav-marker',
      html: `
        <div class="relative flex items-center justify-center w-12 h-12">
          <div class="absolute w-12 h-12 bg-emerald-400/60 rounded-full seeker-green-halo"></div>
          <div class="w-11 h-11 rounded-full border-2 border-emerald-400 seeker-green-glow overflow-hidden bg-white">
            <img src="${escapeHtml(activeNavTrip.workerAvatar)}" alt="${escapeHtml(activeNavTrip.workerName)}" class="w-full h-full object-cover" />
          </div>
        </div>
      `,
      iconSize: [48, 48],
      iconAnchor: [24, 24]
    });
    L.marker([sLat, sLng], { icon: seekerNavIcon })
      .addTo(navLayer)
      .bindPopup(`<div class="p-1 text-xs font-bold text-emerald-700">${escapeHtml(activeNavTrip.workerName)} (En Route)</div>`);

    // Destination flag marker
    const destIcon = L.divIcon({
      className: 'dest-nav-marker',
      html: `
        <div class="relative flex items-center justify-center w-10 h-10">
          <div class="w-10 h-10 rounded-full bg-rose-600 text-white border-2 border-white shadow-2xl flex items-center justify-center animate-bounce">
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/></svg>
          </div>
        </div>
      `,
      iconSize: [40, 40],
      iconAnchor: [20, 36]
    });
    L.marker([dLat, dLng], { icon: destIcon })
      .addTo(navLayer)
      .bindPopup(`<div class="p-1 text-xs font-bold text-rose-700">Destination: ${escapeHtml(activeNavTrip.destLabel)}</div>`);

    const announceMinimalMilestone = (meters: number, distKm: string) => {
      const tripKey = `${activeNavTrip.kind}:${activeNavTrip.id}`;
      const isWorkerViewer = firebaseUser?.uid === activeNavTrip.workerUid;
      const startKey = `start:${tripKey}`;
      const nearKey = `near:${tripKey}`;
      const arrivedKey = `arrived:${tripKey}`;

      if (!spokenNavMilestonesRef.current.has(startKey)) {
        const destText = activeNavTrip.destLabel || 'destination';
        const msg = isWorkerViewer
          ? `Navigation started. ${distKm} kilometers to ${destText}.`
          : `${activeNavTrip.workerName} is on the way.`;
        speakLadyNav(startKey, msg, true);
      } else if (meters <= 45) {
        const msg = isWorkerViewer
          ? 'You have arrived.'
          : `${activeNavTrip.workerName} has arrived.`;
        speakLadyNav(arrivedKey, msg, false);
      } else if (meters <= 200) {
        const msg = isWorkerViewer
          ? 'Almost there.'
          : `${activeNavTrip.workerName} is almost there.`;
        speakLadyNav(nearKey, msg, false);
      }
    };

    // Fetch real road route via free OSRM API (with direct line fallback)
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${sLng},${sLat};${dLng},${dLat}?overview=full&geometries=geojson`);
        const json = await res.json();
        if (!cancelled && json?.routes?.[0]?.geometry?.coordinates) {
          const latLngs: [number, number][] = json.routes[0].geometry.coordinates.map(
            (c: [number, number]) => [c[1], c[0]]
          );
          L.polyline(latLngs, { color: '#10b981', weight: 6, opacity: 0.9 }).addTo(navLayer);
          const meters = Number(json.routes[0].distance) || 0;
          const distKm = (meters / 1000).toFixed(2);
          const etaMin = Math.max(1, Math.round(json.routes[0].duration / 60));
          setNavSummary({ distanceKm: distKm, etaMin });
          map.fitBounds(L.latLngBounds(latLngs), { paddingTopLeft: [40, 210], paddingBottomRight: [40, 100] });
          announceMinimalMilestone(meters, distKm);
          return;
        }
      } catch {
        // Fallback to direct line below
      }
      if (!cancelled) {
        const directLine: [number, number][] = [[sLat, sLng], [dLat, dLng]];
        L.polyline(directLine, { color: '#10b981', weight: 5, dashArray: '8, 8', opacity: 0.9 }).addTo(navLayer);
        const meters = map.distance([sLat, sLng], [dLat, dLng]);
        const distKm = (meters / 1000).toFixed(2);
        const etaMin = Math.max(1, Math.round((meters / 1000) * 3));
        setNavSummary({ distanceKm: distKm, etaMin });
        map.fitBounds(L.latLngBounds(directLine), { paddingTopLeft: [40, 210], paddingBottomRight: [40, 100] });
        announceMinimalMilestone(meters, distKm);
      }
    })();

    // Always show nearest police stations in color red when Navigating
    fetch(`https://overpass-api.de/api/interpreter?data=[out:json];node["amenity"="police"](around:15000,${sLat},${sLng});out;`)
      .then(res => res.json())
      .then(data => {
        if (!cancelled && data?.elements) {
          data.elements.slice(0, 5).forEach((node: any) => {
            if (node.lat && node.lon) {
              const policeIcon = L.divIcon({
                className: 'police-station-marker',
                html: `
                  <div class="relative flex items-center justify-center w-9 h-9">
                    <div class="absolute w-10 h-10 bg-red-500/50 rounded-full animate-ping"></div>
                    <div class="w-9 h-9 rounded-full bg-red-600 text-white border-2 border-white shadow-xl flex items-center justify-center font-bold text-xs">
                      🚔
                    </div>
                  </div>
                `,
                iconSize: [36, 36],
                iconAnchor: [18, 18]
              });
              L.marker([node.lat, node.lon], { icon: policeIcon })
                .addTo(navLayer)
                .bindPopup(`<div class="p-1 font-sans text-xs font-bold text-red-700">Police Station: ${escapeHtml(node.tags?.name || 'Local Police Station')}</div>`);
            }
          });
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [activeNavTrip?.kind, activeNavTrip?.id, activeNavTrip?.workerLat, activeNavTrip?.workerLng, activeNavTrip?.destLat, activeNavTrip?.destLng]);

  // Stream live GPS position to backend SQLite while worker (Seeker or Gig Applicant) is navigating
  useEffect(() => {
    if (!activeNavTrip || !firebaseUser || activeNavTrip.workerUid !== firebaseUser.uid) return;
    if (!navigator.geolocation) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const now = Date.now();
        const prev = lastGpsSyncRef.current;
        const movedMeters = prev
          ? L.latLng(prev.lat, prev.lng).distanceTo(L.latLng(latitude, longitude))
          : L.latLng(activeNavTrip.workerLat, activeNavTrip.workerLng).distanceTo(
              L.latLng(latitude, longitude)
            );

        if (!prev || movedMeters >= 15) {
          setUserCoords({ lat: latitude, lng: longitude });
        }

        const timeElapsed = prev ? now - prev.at : Infinity;
        if (timeElapsed >= 15000 && movedMeters >= 25) {
          lastGpsSyncRef.current = { lat: latitude, lng: longitude, at: now };
          const endpoint =
            activeNavTrip.kind === 'hire'
              ? `/api/hire-requests/${activeNavTrip.id}`
              : activeNavTrip.kind === 'gig'
                ? `/api/gig-applications/${activeNavTrip.id}`
                : `/api/marketplace-orders/${activeNavTrip.id}`;
          const payload =
            activeNavTrip.kind === 'hire'
              ? { seekerLat: latitude, seekerLng: longitude }
              : activeNavTrip.kind === 'gig'
                ? { applicantLat: latitude, applicantLng: longitude }
                : { buyerLat: latitude, buyerLng: longitude };
          apiRequest(endpoint, {
            method: 'PATCH',
            body: JSON.stringify(payload)
          }).catch(() => {});
        }
      },
      () => {},
      { enableHighAccuracy: false, maximumAge: 10000, timeout: 15000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [activeNavTrip?.kind, activeNavTrip?.id, activeNavTrip?.workerUid, firebaseUser]);

  // Handle satellite toggle
  useEffect(() => {
    if (!mapInstanceRef.current) return;
    const map = mapInstanceRef.current;

    if (tileLayerRef.current) {
      tileLayerRef.current.remove();
    }

    const url = isSatellite
      ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
      : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

    const attribution = isSatellite
      ? 'Tiles &copy; Esri'
      : '';

    const newLayer = L.tileLayer(url, {
      maxZoom: 19,
      attribution
    }).addTo(map);

    tileLayerRef.current = newLayer;
  }, [isSatellite]);

  // Fetch autocomplete suggestions
  useEffect(() => {
    if (!searchQuery.trim() || searchQuery.length < 3) {
      setSuggestions([]);
      setShowDropdown(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(searchQuery)}&limit=5`);
        const data = await res.json();
        setSuggestions(data);
        setShowDropdown(true);
      } catch (err) {
        console.warn('Search suggestion notice:', err);
      } finally {
        setIsSearching(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleSelectSuggestion = (place: SearchResult) => {
    playClickSound();
    const lat = Number(place.lat);
    const lon = Number(place.lon);
    setSearchQuery(place.display_name);
    setShowDropdown(false);

    if (mapInstanceRef.current) {
      mapInstanceRef.current.setView([lat, lon], 16, { animate: true });

      if (searchMarkerRef.current) searchMarkerRef.current.remove();

      const pinIcon = L.divIcon({
        className: 'custom-search-marker',
        html: `
          <div class="w-9 h-9 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-2xl border-2 border-white transform hover:scale-110 transition-transform">
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
          </div>
        `,
        iconSize: [36, 36],
        iconAnchor: [18, 36],
        popupAnchor: [0, -36]
      });

      const marker = L.marker([lat, lon], { icon: pinIcon }).addTo(mapInstanceRef.current);
      marker.bindPopup(`<div class="p-1 font-sans"><p class="font-bold text-xs text-gray-900">${place.display_name}</p></div>`).openPopup();
      searchMarkerRef.current = marker;
    }
  };

  const handleGetLocation = (targetMap?: L.Map) => {
    playClickSound();
    const map = targetMap || mapInstanceRef.current;
    if (!navigator.geolocation) return;

    setLocationStatus('locating');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        setLocationStatus('live');
        setUserCoords({ lat: latitude, lng: longitude });

        if (map) {
          map.setView([latitude, longitude], 16, { animate: true });
          updateUserMarker(latitude, longitude, accuracy, map);
        }

        // Detect user's country for local currency formatting from GPS coordinates
        fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}`)
          .then((res) => (res.ok ? res.json() : null))
          .then((geo) => {
            const cc = geo?.address?.country_code?.toUpperCase();
            if (cc && COUNTRY_TO_CURRENCY[cc]) {
              setDetectedCountryCode(cc);
            }
          })
          .catch(() => {});
      },
      (error) => {
        console.warn('Geolocation error:', error.message);
        setLocationStatus('error');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const updateUserMarker = (lat: number, lng: number, accuracy: number, map: L.Map) => {
    if (userMarkerRef.current) userMarkerRef.current.remove();
    if (accuracyCircleRef.current) accuracyCircleRef.current.remove();

    // Create custom profile logo marker showing user's face selfie (slowly glows green when registered as Seeker)
    const userIcon = L.divIcon({
      className: 'user-profile-logo-marker',
      html: isRegisteredSeeker
        ? `
          <div class="relative flex items-center justify-center w-12 h-12 group cursor-pointer">
            <div class="absolute w-12 h-12 bg-emerald-400/60 rounded-full seeker-green-halo"></div>
            <div class="w-11 h-11 rounded-full border-2 border-emerald-400 seeker-green-glow overflow-hidden bg-white">
              <img src="${userSelfie}" alt="Seeker Profile Logo" class="w-full h-full object-cover" />
            </div>
            <span class="absolute -bottom-1 px-1.5 py-0.2 bg-emerald-600 text-white text-[8px] font-bold rounded-full border border-white shadow">SEEKER</span>
          </div>
        `
        : `
          <div class="relative flex items-center justify-center w-10 h-10 group cursor-pointer">
            <div class="absolute w-12 h-12 bg-purple-500 rounded-full opacity-40 animate-ping"></div>
            <div class="w-10 h-10 rounded-full border-2 border-white shadow-xl overflow-hidden bg-white transform hover:scale-110 transition-transform">
              <img src="${userSelfie}" alt="Profile Logo" class="w-full h-full object-cover" />
            </div>
          </div>
        `,
      iconSize: isRegisteredSeeker ? [48, 48] : [40, 40],
      iconAnchor: isRegisteredSeeker ? [24, 24] : [20, 20]
    });

    const marker = L.marker([lat, lng], { icon: userIcon }).addTo(map);
    if (isRegisteredSeeker && userSeekerProfile) {
      marker.bindPopup(`
        <div class="p-2 font-sans min-w-[205px] max-w-[245px] space-y-1.5 text-center">
          <div class="flex items-center gap-2 text-left">
            <img src="${escapeHtml(userSelfie)}" class="w-8 h-8 rounded-full object-cover border-2 border-emerald-400 shrink-0" />
            <div class="min-w-0">
              <p class="font-bold text-xs text-gray-900 truncate">${escapeHtml(userSeekerProfile.name)}</p>
              <p class="text-[10px] font-semibold text-emerald-700 truncate">${escapeHtml(userSeekerProfile.trade || userSeekerProfile.role)}</p>
              <p class="text-[10px] text-gray-500">${escapeHtml(formatPrice(userSeekerProfile.rate))}/hr • ★ 5.0</p>
            </div>
          </div>
          <div class="flex gap-1 pt-1">
            <button onclick="window.dispatchEvent(new CustomEvent('edit-seeker-from-map'))" class="flex-1 px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold rounded-lg cursor-pointer">Edit Profile</button>
            <button onclick="window.dispatchEvent(new CustomEvent('delete-seeker-from-map'))" class="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[10px] font-bold rounded-lg cursor-pointer">Delete</button>
          </div>
          <p class="text-[10px] text-blue-600 cursor-pointer underline pt-0.5" onclick="window.dispatchEvent(new CustomEvent('view-selfie'))">View Full Photo</p>
        </div>
      `);
    } else {
      marker.on('click', () => {
        setFullScreenImage(userSelfie);
      });
      marker.bindPopup(`<div class="p-1 font-sans text-center"><p class="font-bold text-xs text-gray-900">Your Location & Profile Logo</p><p class="text-[10px] text-blue-600 cursor-pointer underline mt-0.5" onclick="window.dispatchEvent(new CustomEvent('view-selfie'))">Click to view full screen</p></div>`);
    }
    userMarkerRef.current = marker;

    const circle = L.circle([lat, lng], {
      radius: accuracy,
      color: isRegisteredSeeker ? '#10b981' : '#3b82f6',
      fillColor: isRegisteredSeeker ? '#10b981' : '#3b82f6',
      fillOpacity: 0.15,
      weight: 1
    }).addTo(map);
    accuracyCircleRef.current = circle;
  };

  // Listen for popup full screen event
  useEffect(() => {
    const handleViewSelfie = () => setFullScreenImage(userSelfie);
    window.addEventListener('view-selfie', handleViewSelfie);
    return () => window.removeEventListener('view-selfie', handleViewSelfie);
  }, [userSelfie]);

  const handleZoomIn = () => {
    playClickSound();
    if (mapInstanceRef.current) mapInstanceRef.current.zoomIn();
  };

  const handleZoomOut = () => {
    playClickSound();
    if (mapInstanceRef.current) mapInstanceRef.current.zoomOut();
  };

  const handleSatelliteToggle = () => {
    playClickSound();
    setIsSatellite(!isSatellite);
  };

  // Filtered lists
  const filteredSeekers = seekersList.filter(s => 
    s.name.toLowerCase().includes(seekerSearch.toLowerCase()) || 
    s.role.toLowerCase().includes(seekerSearch.toLowerCase()) ||
    (s.trade || '').toLowerCase().includes(seekerSearch.toLowerCase()) ||
    s.location.toLowerCase().includes(seekerSearch.toLowerCase())
  );

  const filteredReferrals = referralsList.filter(r => 
    r.title.toLowerCase().includes(referralSearch.toLowerCase()) ||
    r.code.toLowerCase().includes(referralSearch.toLowerCase())
  );

  const filteredMarketplace = marketplaceItems.filter(m =>
    m.title.toLowerCase().includes(marketplaceSearch.toLowerCase()) ||
    m.category.toLowerCase().includes(marketplaceSearch.toLowerCase()) ||
    m.location.toLowerCase().includes(marketplaceSearch.toLowerCase())
  );

  const compressImageFile = (file: File): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const rawDataUrl = reader.result as string;
        const img = new Image();
        img.onload = () => {
          const maxDim = 900;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/jpeg', 0.72));
          } else {
            resolve(rawDataUrl);
          }
        };
        img.onerror = () => resolve(rawDataUrl);
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    });
  };

  // File to compressed Base64 helper for verification uploads
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>, setter: (val: string) => void) => {
    const file = e.target.files?.[0];
    if (file) {
      compressImageFile(file).then((compressed) => {
        setter(compressed);
        if (setter === setSelfieDataUrl) {
          setUserSelfie(compressed);
          setCameraError(null);
        }
      });
    }
  };

  const handleMarketplacePhotosChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const remainingSlots = Math.max(0, 4 - newItemImages.length);
    if (remainingSlots === 0) {
      showToast('Maximum 4 photos allowed per item.');
      return;
    }
    if (files.length > remainingSlots) {
      showToast('You can upload up to 4 item photos.');
    }

    const picked = files.slice(0, remainingSlots);
    const compressedList = await Promise.all(picked.map(compressImageFile));
    setNewItemImages((prev) => [...prev, ...compressedList].slice(0, 4));
  };

  const handleVerificationSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!selfieDataUrl || !frontIdDataUrl) {
      showToast('Please provide your face selfie and front ID document.');
      return;
    }

    playClickSound();
    setIsSubmittingVerification(true);
    try {
      await apiRequest('/api/verifications', {
        method: 'POST',
        body: JSON.stringify({
          email: firebaseUser.email,
          idType,
          selfieUrl: selfieDataUrl,
          frontIdUrl: frontIdDataUrl,
          backIdUrl: backIdDataUrl || ''
        })
      });
      setUserSelfie(selfieDataUrl);
      setVerificationStep(1);
      setIsEditingVerification(false);
      await syncVerifications();
      showToast('Verification documents submitted! Review takes ~24 hours, but full app access is active immediately.');
    } catch (err: any) {
      showToast(err?.message || 'Error submitting documents.');
    } finally {
      setIsSubmittingVerification(false);
    }
  };

  return (
    <div className="fixed inset-0 w-full h-[100dvh] overflow-hidden bg-emerald-950 font-sans">
      
      {/* 5-Second Holiday Startup Splash Screen */}
      {showStartupSplash && (
        <div
          className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-gradient-to-br from-red-950 via-emerald-950 to-slate-950 px-6 transition-opacity duration-400 ${
            isSplashFading ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <div className="holiday-garland-strip fixed top-0 inset-x-0 h-1.5" />
          <div className="flex flex-col items-center gap-5 text-center">
            <div className="w-24 h-24 rounded-3xl bg-gradient-to-br from-red-600 via-rose-600 to-emerald-700 shadow-2xl shadow-red-600/30 border border-amber-300/40 flex items-center justify-center animate-pulse">
              <MapPin className="w-12 h-12 text-amber-100" />
            </div>
            <h1 className="text-5xl sm:text-6xl font-black tracking-tight text-white">
              New<span className="text-amber-300">Gigs</span>
            </h1>
            <p className="text-xs font-medium tracking-wide text-emerald-200/90">
              Holiday Season Edition
            </p>
            <div className="w-40 h-1.5 rounded-full bg-white/15 overflow-hidden mt-1">
              <div className="holiday-garland-strip w-full h-full rounded-full animate-pulse" />
            </div>
          </div>
        </div>
      )}

      {/* Map Container */}
      <div ref={mapRef} className="absolute inset-x-0 top-0 bottom-[54px] z-0" />

      {/* Permanent Holiday Snow Overlay */}
      <HolidaySnowOverlay />

      {/* Top Search Bar + Navigating Board Stack */}
      <div className="fixed top-[max(0.75rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-30 w-full max-w-2xl px-3 sm:px-4 flex flex-col gap-2.5 pointer-events-none">
        <div className="relative pointer-events-auto">
          <div className="relative overflow-hidden flex items-center bg-white/95 backdrop-blur-md border border-red-200/90 rounded-3xl shadow-2xl px-5 py-3.5 ring-1 ring-amber-400/25">
            <div className="holiday-garland-strip absolute top-0 inset-x-0 h-[2.5px]" />
            <Search className="w-5 h-5 text-red-600 mr-3 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search address, street, location, province..."
              className="w-full bg-transparent text-sm text-slate-900 placeholder-slate-400 focus:outline-none font-medium"
            />
            {isSearching && <Loader2 className="w-4 h-4 text-emerald-600 animate-spin shrink-0 ml-2" />}
            {searchQuery && !isSearching && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSuggestions([]);
                  setShowDropdown(false);
                }}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 shrink-0 ml-1"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Autocomplete Suggestions Dropdown */}
          {showDropdown && suggestions.length > 0 && (
            <div className="absolute top-full left-0 right-0 mt-2 bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl shadow-2xl overflow-hidden z-40">
              {suggestions.map((item) => (
                <button
                  key={item.place_id}
                  onClick={() => handleSelectSuggestion(item)}
                  className="w-full text-left px-4 py-3 hover:bg-slate-100/80 border-b border-slate-100 last:border-none flex items-start gap-2.5 transition-colors"
                >
                  <MapPin className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                  <span className="text-xs text-slate-700 line-clamp-2">{item.display_name}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* LIVE MAP NAVIGATION BOARD UNDER SEARCH BAR */}
        {activeNavTrip && !ratingModalTarget && (
          <div className="pointer-events-auto bg-white/95 backdrop-blur-md border border-emerald-200 rounded-3xl shadow-2xl p-3.5 sm:p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img src={activeNavTrip.workerAvatar} alt={activeNavTrip.workerName} className="w-11 h-11 rounded-full object-cover border-2 border-emerald-400 seeker-green-glow shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping shrink-0" />
                    <h4 className="font-bold text-xs sm:text-sm text-slate-900 truncate">
                      {firebaseUser?.uid === activeNavTrip.ownerUid
                        ? `${activeNavTrip.workerName} is on the way`
                        : `Navigating to ${activeNavTrip.destLabel}`}
                    </h4>
                  </div>
                  <p className="text-[11px] text-emerald-700 font-semibold truncate">{activeNavTrip.subtitle}</p>
                  {navSummary && (
                    <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                      <Clock className="w-3 h-3 text-blue-600" />
                      <span>{navSummary.distanceKm} km away • ~{navSummary.etaMin} min</span>
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  setNavVoiceEnabled(!navVoiceEnabled);
                }}
                title={navVoiceEnabled ? 'Mute voice guidance' : 'Unmute voice guidance'}
                aria-label={navVoiceEnabled ? 'Mute navigation voice' : 'Unmute navigation voice'}
                className={`p-2 rounded-xl border text-[10px] font-semibold shrink-0 flex items-center gap-1 transition-colors ${
                  navVoiceEnabled
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                    : 'bg-slate-100 border-slate-200 text-slate-500 hover:bg-slate-200'
                }`}
              >
                {navVoiceEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{navVoiceEnabled ? 'Voice On' : 'Muted'}</span>
              </button>
            </div>

            <div className="flex items-center gap-2 pt-0.5">
              {/* ONLY OWNER / SELLER CAN CLICK COMPLETED AND GIVE STAR RATING */}
              {firebaseUser?.uid === activeNavTrip.ownerUid ? (
                <button
                  onClick={() => {
                    playClickSound();
                    setSelectedStarRating(5);
                    setRatingMarkSold(activeNavTrip.intent !== 'view');
                    setRatingModalTarget({
                      kind: activeNavTrip.kind,
                      id: activeNavTrip.id,
                      workerName: activeNavTrip.workerName,
                      workerAvatar: activeNavTrip.workerAvatar,
                      ownerUid: activeNavTrip.ownerUid,
                      intent: activeNavTrip.intent
                    });
                  }}
                  className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-600/25 flex items-center justify-center gap-1.5"
                >
                  <CheckCircle className="w-4 h-4" />
                  <span>{activeNavTrip.kind === 'market' ? 'Meetup Completed' : 'Gig Completed'}</span>
                </button>
              ) : (
                <span className="flex-1 py-2 px-3 bg-emerald-50 text-emerald-700 rounded-xl text-xs font-bold border border-emerald-200 text-center">
                  En Route to {activeNavTrip.kind === 'gig' ? 'Gig Location' : activeNavTrip.kind === 'market' ? 'Item Pickup' : 'Client'}
                </span>
              )}

              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  setCancelReasonText('');
                  setCancelReasonError('');
                  setCancelNavTarget({
                    kind: activeNavTrip.kind,
                    id: activeNavTrip.id,
                    ownerUid: activeNavTrip.ownerUid,
                    ownerName: activeNavTrip.ownerName,
                    workerName: activeNavTrip.workerName
                  });
                }}
                className="py-2 px-3.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-semibold flex items-center justify-center gap-1 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Side Bubble Controls */}
      <div className="fixed bottom-[70px] right-3 sm:right-6 z-20 flex flex-col gap-2.5">
        
        {/* Offline Connectivity Indicator */}
        {!isOnline && (
          <div
            className="w-11 h-11 bg-amber-500 text-white rounded-full shadow-xl border-2 border-white flex items-center justify-center"
            title="Offline Mode - Saved notifications remain available"
          >
            <WifiOff className="w-4 h-4" />
          </div>
        )}

        {/* Notification Bell Bubble Button */}
        {(() => {
          const unreadCount = notificationsFeed.filter(n => !n.read).length;
          return (
            <button
              onClick={() => {
                playClickSound();
                setNotificationsFeed(prev => prev.map(n => ({ ...n, read: true })));
                if (firebaseUser) {
                  void apiRequest('/api/notifications/read-all', { method: 'POST' }).catch(() => undefined);
                }
                setNotifViewMode('feed');
                setActiveMenuModal('Notifications');
              }}
              className={`w-11 h-11 bg-white/95 backdrop-blur-md hover:bg-white rounded-full shadow-xl border border-red-200/90 flex items-center justify-center transition-all transform hover:scale-105 active:scale-95 relative ${
                isBellRinging ? 'text-red-600 ring-4 ring-red-400/40 animate-bounce' : 'text-emerald-800 hover:text-red-600'
              }`}
              title="Notifications"
            >
              <Bell className={`w-4 h-4 ${isBellRinging ? 'animate-pulse' : ''}`} />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-red-600 text-white text-[9px] font-bold rounded-full border-2 border-white flex items-center justify-center shadow-sm">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>
          );
        })()}

        {/* My Location Bubble Button */}
        <button
          onClick={() => handleGetLocation()}
          className="w-11 h-11 bg-white/95 backdrop-blur-md hover:bg-white text-emerald-800 hover:text-red-600 rounded-full shadow-xl border border-red-200/90 flex items-center justify-center transition-all transform hover:scale-105 active:scale-95 group"
          title="My Location"
        >
          <Crosshair className={`w-4 h-4 ${locationStatus === 'locating' ? 'animate-spin text-red-600' : 'group-hover:rotate-45 transition-transform'}`} />
        </button>

        {/* Zoom In Bubble Button */}
        <button
          onClick={handleZoomIn}
          className="w-11 h-11 bg-white/95 backdrop-blur-md hover:bg-white text-emerald-800 hover:text-red-600 rounded-full shadow-xl border border-red-200/90 flex items-center justify-center transition-all transform hover:scale-105 active:scale-95"
          title="Zoom In"
        >
          <Plus className="w-4 h-4" />
        </button>

        {/* Zoom Out Bubble Button */}
        <button
          onClick={handleZoomOut}
          className="w-11 h-11 bg-white/95 backdrop-blur-md hover:bg-white text-emerald-800 hover:text-red-600 rounded-full shadow-xl border border-red-200/90 flex items-center justify-center transition-all transform hover:scale-105 active:scale-95"
          title="Zoom Out"
        >
          <Minus className="w-4 h-4" />
        </button>

        {/* Satellite Toggle Bubble Button */}
        <button
          onClick={handleSatelliteToggle}
          className={`w-11 h-11 backdrop-blur-md rounded-full shadow-xl border flex items-center justify-center transition-all transform hover:scale-105 active:scale-95 ${
            isSatellite ? 'bg-emerald-700 text-white border-emerald-600 shadow-emerald-700/30' : 'bg-white/95 hover:bg-white text-emerald-800 border-red-200/90'
          }`}
          title="Toggle Satellite View"
        >
          <Globe className="w-4 h-4" />
        </button>

      </div>

      {/* BOTTOM MENU BAR (ALWAYS VISIBLE, Z-40, HOLIDAY FROSTED THEME) */}
      <div className="fixed bottom-0 left-0 right-0 z-40 bg-gradient-to-r from-red-50/95 via-white/95 to-emerald-50/95 backdrop-blur-md border-t border-red-200/80 h-[54px] px-1.5 flex items-center justify-around select-none shadow-[0_-2px_10px_rgba(185,28,28,0.08)]">
        <div className="holiday-garland-strip absolute top-0 inset-x-0 h-[2px]" />
        {[
          { id: 'seekers', name: 'Seekers', targetModal: 'Seekers' },
          { id: 'referrals', name: 'Referrals', targetModal: 'Referrals' },
          { id: 'gigs', name: 'GiGs', targetModal: 'GiGs' },
          { id: 'marketplace', name: 'Marketplace', targetModal: 'Marketplace' },
          { id: 'profile', name: activeSubscription?.plan === 'tenant' ? 'Tenant dash' : 'Profile', targetModal: 'Profile' },
        ].map((item) => {
          const isActive =
            (item.targetModal === 'Marketplace' && isMarketplaceOpen) ||
            (item.targetModal !== 'Marketplace' && activeMenuModal === item.targetModal);
          return (
            <button
              key={item.id}
              onClick={() => {
                playClickSound();
                if (item.targetModal === 'Marketplace') {
                  stopCamera();
                  setIsMarketplaceOpen(true);
                  setActiveMenuModal(null);
                } else {
                  if (item.targetModal !== 'Profile') {
                    stopCamera();
                  } else if (auth.currentUser) {
                    void loadTenantDashboard();
                  }
                  setActiveMenuModal(item.targetModal);
                  setIsMarketplaceOpen(false);
                  setHiredSeeker(null);
                  setHireSuccess(false);
                  setShowBecomeSeekerForm(false);
                  setShowCreateGigForm(false);
                  setSelectedGigToApply(null);
                  setGigFormError('');
                }
              }}
              className="flex-1 flex flex-col items-center justify-center h-full py-0.5 group transition-transform active:scale-95 focus:outline-none"
            >
              <div className="relative flex items-center justify-center">
                <FacebookNavIcon name={item.name} active={isActive} />
              </div>
              <span
                className={`text-[10px] leading-tight mt-0.5 tracking-tight transition-colors whitespace-nowrap ${
                  isActive ? 'font-semibold text-[#B91C1C]' : 'font-normal text-[#064E3B]'
                }`}
              >
                {item.name}
              </span>
            </button>
          );
        })}
      </div>

      {/* FULL SCREEN MARKETPLACE VIEW */}
      {isMarketplaceOpen && (
        <div className="fixed inset-0 z-30 bg-gradient-to-b from-red-50/70 via-slate-50 to-emerald-50/70 flex flex-col animate-in slide-in-from-bottom duration-200 pb-16">
          <FloatingWallpaper />
          
          {/* Marketplace Header with Search, Sell Item Icon & Back Button */}
          <div className="relative z-10 bg-white/95 border-b border-red-200/80 px-4 py-3 flex items-center gap-3 shrink-0 shadow-sm">
            <div className="holiday-garland-strip absolute top-0 inset-x-0 h-[2.5px]" />
            <button
              onClick={() => {
                playClickSound();
                setIsMarketplaceOpen(false);
              }}
              className="p-2 rounded-full hover:bg-gray-100 text-gray-700 transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="flex-1 max-w-xl relative">
              <Search className="absolute left-3.5 top-2.5 w-4 h-4 text-gray-400" />
              <input
                type="text"
                value={marketplaceSearch}
                onChange={(e) => setMarketplaceSearch(e.target.value)}
                placeholder="Search Marketplace for hardware, maps, data..."
                className="w-full pl-10 pr-4 py-2 bg-gray-100 border-none rounded-2xl text-xs text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
              />
            </div>
            <button
              onClick={() => {
                if (!firebaseUser) {
                  showToast('Please sign in via Profile to sell items.');
                  setIsMarketplaceOpen(false);
                  setActiveMenuModal('Profile');
                  return;
                }
                playClickSound();
                setShowSellItemForm(true);
              }}
              className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-indigo-600/20 shrink-0"
            >
              <Tag className="w-4 h-4" />
              <span>Sell Item</span>
            </button>
          </div>

          {/* Sell Item Form Modal Overlay inside Marketplace */}
          {showSellItemForm && (
            <div className="absolute inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl shadow-2xl p-6 w-full max-w-sm max-h-[85vh] overflow-y-auto space-y-4 animate-in fade-in zoom-in duration-200">
                <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                  <h3 className="font-bold text-sm text-gray-900">List an Item for Sale</h3>
                  <button onClick={() => setShowSellItemForm(false)} className="text-gray-400 hover:text-gray-600">
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="space-y-3">
                  {/* Item Photos Upload & Preview (Up to 4 photos) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="block text-[11px] font-medium text-gray-700">Item Photos (up to 4)</label>
                      <span className="text-[10px] font-semibold text-indigo-600">{newItemImages.length} / 4</span>
                    </div>

                    {newItemImages.length > 0 && (
                      <div className="grid grid-cols-4 gap-2">
                        {newItemImages.map((imgSrc, idx) => (
                          <div key={idx} className="relative aspect-square rounded-xl overflow-hidden border border-gray-200 bg-gray-100 group">
                            <img src={imgSrc} alt={`Item photo ${idx + 1}`} className="w-full h-full object-cover" />
                            {idx === 0 && (
                              <span className="absolute bottom-1 left-1 px-1.5 py-0.5 bg-indigo-600/90 text-white text-[8px] font-bold rounded-md">
                                Cover
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                playClickSound();
                                setNewItemImages((prev) => prev.filter((_, i) => i !== idx));
                              }}
                              aria-label={`Remove photo ${idx + 1}`}
                              className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 hover:bg-rose-600 text-white flex items-center justify-center shadow"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {newItemImages.length < 4 && (
                      <label className="flex items-center gap-3 p-2.5 bg-gray-50 hover:bg-gray-100 border border-dashed border-gray-300 rounded-2xl cursor-pointer transition-colors">
                        <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                          <Camera className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-gray-800">
                            {newItemImages.length === 0 ? 'Upload up to 4 Item Photos' : `Add ${4 - newItemImages.length} more photo${4 - newItemImages.length > 1 ? 's' : ''}`}
                          </p>
                          <p className="text-[10px] text-gray-500">Shown on map pin &amp; full-screen gallery</p>
                        </div>
                        <Upload className="w-4 h-4 text-gray-400 shrink-0" />
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          onChange={handleMarketplacePhotosChange}
                        />
                      </label>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-gray-700 mb-1">Item Title *</label>
                    <input
                      type="text"
                      value={newItemTitle}
                      onChange={(e) => setNewItemTitle(e.target.value)}
                      placeholder="e.g., GPS Sensor Kit"
                      className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-gray-700 mb-1">Price ({activeCurrency.code} {activeCurrency.symbol}) *</label>
                      <input
                        type="number"
                        value={newItemPrice}
                        onChange={(e) => setNewItemPrice(e.target.value)}
                        placeholder="e.g., 55"
                        className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-gray-700 mb-1">Category</label>
                      <input
                        type="text"
                        value={newItemCategory}
                        onChange={(e) => setNewItemCategory(e.target.value)}
                        placeholder="e.g., Devices"
                        className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-gray-700 mb-1">Pickup Neighborhood / City</label>
                    <LocationAutocompleteInput
                      value={newItemLocation}
                      onChange={setNewItemLocation}
                      onSelectCoords={setNewItemLocationCoords}
                      placeholder="e.g., New York, NY"
                      inputClassName="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-gray-700 mb-1">Description / Condition (Optional)</label>
                    <textarea
                      rows={2}
                      maxLength={400}
                      value={newItemDescription}
                      onChange={(e) => setNewItemDescription(e.target.value)}
                      placeholder="e.g., Like new, includes charger and mount..."
                      className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                    />
                  </div>
                </div>
                <div className="flex gap-2 pt-2">
                  <button
                    onClick={() => setShowSellItemForm(false)}
                    className="flex-1 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={async () => {
                      if (!firebaseUser) {
                        showToast('Please sign in via Profile to list an item.');
                        setIsMarketplaceOpen(false);
                        setActiveMenuModal('Profile');
                        return;
                      }
                      if (!newItemTitle.trim() || !newItemPrice) {
                        showToast('Please enter an item title and price.');
                        return;
                      }
                      playClickSound();
                      const center = mapInstanceRef.current?.getCenter();
                      const lat = newItemLocationCoords?.lat ?? (locationStatus === 'live' ? userCoords.lat : center?.lat ?? userCoords.lat ?? 40.7128);
                      const lng = newItemLocationCoords?.lng ?? (locationStatus === 'live' ? userCoords.lng : center?.lng ?? userCoords.lng ?? -74.0060);
                      const sellerSelfie = userVerification?.selfieUrl || userSelfie;
                      try {
                        await apiRequest('/api/marketplace', {
                          method: 'POST',
                          body: JSON.stringify({
                            title: newItemTitle.trim(),
                            price: Number(newItemPrice),
                            category: newItemCategory.trim() || 'General',
                            location: newItemLocation.trim() || 'Local',
                            description: newItemDescription.trim(),
                            lat,
                            lng,
                            image: newItemImages[0] || 'https://images.unsplash.com/photo-1526738549149-8e07eca6c147?w=600&h=600&fit=crop',
                            images: newItemImages,
                            ownerName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Seller',
                            ownerAvatar: sellerSelfie
                          })
                        });
                        setShowSellItemForm(false);
                        setNewItemTitle('');
                        setNewItemPrice('');
                        setNewItemCategory('');
                        setNewItemLocation('');
                        setNewItemLocationCoords(null);
                        setNewItemDescription('');
                        setNewItemImages([]);
                        setIsMarketplaceOpen(false);
                        await syncPublicData();
                        if (mapInstanceRef.current) {
                          mapInstanceRef.current.setView([lat, lng], 15, { animate: true });
                        }
                        showToast('Listing posted and live on the map for everyone!');
                      } catch (err: any) {
                        showToast(err?.message || 'Error saving listing.');
                      }
                    }}
                    className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold shadow-md shadow-indigo-600/20"
                  >
                    Post Listing
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Marketplace Grid Feed */}
          <div className="relative z-10 flex-1 overflow-y-auto p-4 sm:p-6 bg-gray-100">
            <div className="max-w-6xl mx-auto">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-bold text-base text-gray-900">Today's Picks</h2>
                <span className="text-xs text-gray-500">{filteredMarketplace.length} items listed</span>
              </div>

              {filteredMarketplace.length === 0 ? (
                <div className="text-center py-16 space-y-3">
                  <Store className="w-12 h-12 text-gray-300 mx-auto" />
                  <p className="text-xs text-gray-500">No items listed in marketplace yet. Click "Sell Item" to list your first item!</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {filteredMarketplace.map(item => {
                    const isOwnItem = Boolean(firebaseUser && item.uid === firebaseUser.uid);
                    const isSold = item.status === 'sold';
                    const isReserved = item.status === 'reserved';

                    return (
                      <div key={item.id} className="bg-white border border-gray-200 rounded-2xl overflow-hidden flex flex-col shadow-sm group hover:shadow-md transition-all">
                        <button
                          type="button"
                          onClick={() => {
                            playClickSound();
                            setFullScreenMarketItem(item);
                          }}
                          className="relative h-36 sm:h-44 overflow-hidden bg-gray-200 w-full text-left focus:outline-none"
                          title="View item in full screen"
                        >
                          <img src={item.image} alt={item.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                          <span className="absolute top-2.5 left-2.5 px-2.5 py-1 bg-black/80 backdrop-blur-md text-white font-bold text-xs rounded-xl">
                            {formatPrice(item.price)}
                          </span>
                          {(isSold || isReserved) && (
                            <span className={`absolute top-2.5 right-2.5 px-2 py-0.5 text-[10px] font-bold rounded-full ${isSold ? 'bg-slate-900/90 text-white' : 'bg-amber-500 text-white'}`}>
                              {isSold ? 'Sold' : 'In Meetup'}
                            </span>
                          )}
                          {(item.images?.length || 0) > 1 && (
                            <span className="absolute bottom-2 left-2 px-2 py-0.5 bg-black/75 text-white text-[10px] font-semibold rounded-full flex items-center gap-1">
                              <Camera className="w-3 h-3" />
                              {item.images!.length} photos
                            </span>
                          )}
                          <span className="absolute bottom-2 right-2 px-2 py-0.5 bg-white/90 text-slate-800 text-[10px] font-semibold rounded-full flex items-center gap-1 shadow">
                            <Eye className="w-3 h-3" />
                            Full View
                          </span>
                        </button>
                        <div className="p-3.5 flex-1 flex flex-col justify-between space-y-2">
                          <div>
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[9px] font-bold text-indigo-600 uppercase tracking-wider">{item.category}</span>
                              {item.ownerName && (
                                <span className="text-[9px] text-gray-400 truncate max-w-[90px]">{item.ownerName}</span>
                              )}
                            </div>
                            <h4 className="font-bold text-xs text-gray-900 line-clamp-1 mt-0.5">{item.title}</h4>
                            <p className="text-[10px] text-gray-500 line-clamp-1">{item.location}</p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {!isSold && (
                              <button
                                type="button"
                                onClick={() => {
                                  playClickSound();
                                  setIsMarketplaceOpen(false);
                                  const lat = typeof item.lat === 'number' ? item.lat : userCoords.lat;
                                  const lng = typeof item.lng === 'number' ? item.lng : userCoords.lng;
                                  if (mapInstanceRef.current) {
                                    mapInstanceRef.current.setView([lat, lng], 16, { animate: true });
                                  }
                                }}
                                title="View on Map"
                                className="p-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-semibold shrink-0"
                              >
                                <MapPin className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isOwnItem ? (
                              <div className="flex-1 flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditMarketModal(item)}
                                  className="flex-1 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 shadow-sm"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmTarget({ type: 'market', id: item.id, title: item.title })}
                                  className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1"
                                  title="Delete Listing"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            ) : isSold ? (
                              <span className="flex-1 py-2 bg-slate-100 text-slate-500 rounded-xl text-[11px] font-bold text-center">
                                Sold
                              </span>
                            ) : isReserved ? (
                              <span className="flex-1 py-2 bg-amber-50 text-amber-700 border border-amber-200 rounded-xl text-[11px] font-bold text-center">
                                In Meetup
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  if (!firebaseUser) {
                                    showToast('Please sign in via Profile to organize viewing or buying.');
                                    setIsMarketplaceOpen(false);
                                    setActiveMenuModal('Profile');
                                    return;
                                  }
                                  if (item.uid === firebaseUser.uid) {
                                    showToast('You cannot organize to view or buy your own listing.');
                                    return;
                                  }
                                  if (!canUseApp) {
                                    showToast('Please submit your ID verification in Profile. (Review takes 24 hours, but you can use the app immediately once submitted!)');
                                    setIsMarketplaceOpen(false);
                                    setActiveMenuModal('Profile');
                                    return;
                                  }
                                  playClickSound();
                                  setOrganizeIntent('buy');
                                  setOrganizeMarketNotes('');
                                  setSelectedMarketItemToOrganize(item);
                                }}
                                className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition-all"
                              >
                                <Navigation className="w-3.5 h-3.5" />
                                <span>View / Buy</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

        </div>
      )}

      {/* FULL SCREEN PROFILE / TENANT DASH VIEW */}
      {activeMenuModal === 'Profile' && (() => {
        const isTenantDash = Boolean(activeSubscription?.plan === 'tenant' && activeSubscription?.status === 'active');
        const displayFirstName =
          userProfileDetails?.firstName ||
          (firebaseUser?.displayName ? firebaseUser.displayName.split(/\s+/)[0] : firebaseUser?.email?.split('@')[0] || (activeSubscription?.plan === 'tenant' ? 'TimeGiG' : 'Member'));
        const displaySurname =
          userProfileDetails?.surname ||
          (firebaseUser?.displayName ? firebaseUser.displayName.split(/\s+/).slice(1).join(' ') : (activeSubscription?.plan === 'tenant' ? 'Tenant' : 'User'));
        const displayFullName = [displayFirstName, displaySurname].filter(Boolean).join(' ') || (activeSubscription?.plan === 'tenant' ? 'TimeGiG Tenant' : 'Active Member');
        const displayEmail = userProfileDetails?.email || firebaseUser?.email || (activeSubscription?.plan === 'tenant' ? 'tenant@timegig.app' : 'member@timegig.app');
        const tenantReferralUrl =
          typeof window !== 'undefined' && activeSubscription?.referralCode
            ? `${window.location.origin}/?tenantRef=${encodeURIComponent(activeSubscription.referralCode)}`
            : '';
        const totalProfitZar = tenantDashboardData?.balances.totalProfitZar ?? 0;
        const tenantSubProfitZar = tenantDashboardData?.balances.tenantSubProfitZar ?? 0;
        const userSubProfitZar = tenantDashboardData?.balances.userSubProfitZar ?? 0;
        const activeTenantRefs = tenantDashboardData?.network.activeTenants ?? 0;
        const activeUserRefs = tenantDashboardData?.network.activeUsers ?? 0;
        const totalNetworkMembers = tenantDashboardData?.network.totalMembers ?? 0;

        return (
        <div className="fixed inset-0 z-30 bg-gradient-to-b from-red-50/70 via-slate-50 to-emerald-50/70 flex flex-col animate-in slide-in-from-bottom duration-200 pb-16">
          <FloatingWallpaper />

          {/* Profile / Tenant Dash Top Bar */}
          <div className="relative z-10 bg-white/95 border-b border-red-200/80 px-4 py-3 flex items-center justify-between gap-3 shrink-0 shadow-sm">
            <div className="holiday-garland-strip absolute top-0 inset-x-0 h-[2.5px]" />
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={() => {
                  playClickSound();
                  stopCamera();
                  setActiveMenuModal(null);
                }}
                className="p-2 rounded-full hover:bg-slate-100 text-slate-700 transition-colors shrink-0"
                title="Back to Map"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2 min-w-0">
                {isTenantDash ? (
                  <Crown className="w-5 h-5 text-amber-600 shrink-0" />
                ) : (
                  <UserIcon className="w-5 h-5 text-purple-600 shrink-0" />
                )}
                <h3 className="font-bold text-base text-slate-900 truncate whitespace-nowrap">
                  {isTenantDash ? 'Tenant Dash' : 'Profile'}
                </h3>
              </div>
            </div>
            {/* Top Corner Profile Tools Group - Features Clearly Shown (Not Hidden) */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <div className="flex items-center gap-1 sm:gap-1.5 p-1 bg-slate-100/90 border border-slate-200/90 rounded-2xl shadow-xs">
                {/* Tool Icon & Label */}
                <div className="flex items-center gap-1 px-1.5 sm:px-2 py-1 text-slate-700 font-bold text-xs" title="Profile Tools">
                  <Wrench className="w-4 h-4 text-purple-600 shrink-0" />
                  <span className="hidden md:inline font-semibold text-[11px] text-slate-600">Tools</span>
                </div>

                {/* Subscriptions Feature Button (Directly Visible) */}
                <button
                  type="button"
                  onClick={() => {
                    playClickSound();
                    setShowSubscriptionsModal(true);
                  }}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-xs border border-amber-200/90 shadow-xs transition-all"
                  title="Subscriptions"
                  aria-label="Subscriptions"
                >
                  <Crown className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span className="whitespace-nowrap">Subscriptions</span>
                  {activeSubscription && (
                    <span className="hidden sm:inline-block px-1.5 py-0.5 bg-amber-500 text-white text-[9px] rounded-full uppercase leading-none font-extrabold">
                      {activeSubscription.plan === 'tenant' ? 'Tenant' : 'User'}
                    </span>
                  )}
                </button>

                {/* Settings Feature Button (Directly Visible) */}
                {(firebaseUser || activeSubscription) && (
                  <button
                    type="button"
                    onClick={() => {
                      playClickSound();
                      setShowProfileSettingsModal(true);
                    }}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs border border-slate-200/80 shadow-xs transition-all"
                    title="App Settings"
                    aria-label="App Settings"
                  >
                    <Settings className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                    <span className="hidden xs:inline whitespace-nowrap">Settings</span>
                  </button>
                )}
              </div>

              <span className="text-[11px] font-medium text-slate-600 whitespace-nowrap hidden lg:inline">
                {isVerified ? 'Verified' : isVerificationPending ? 'Pending Review' : 'Unverified'}
              </span>
            </div>
          </div>

          {/* Small Subscription Countdown Timer at the Top */}
          {activeSubscription && (
            <div className="relative z-10 bg-slate-900 text-white px-4 py-1.5 flex items-center justify-between text-[11px] shrink-0">
              <span className="font-medium text-slate-300 truncate">
                {activeSubscription.plan === 'tenant' ? 'Tenant Sub (R299,99/mo)' : 'User Sub (R29,99/mo)'}
              </span>
              <div className="flex items-center gap-1.5 font-mono tabular-nums shrink-0">
                <Clock className="w-3 h-3 text-amber-400" />
                <span className="font-semibold text-white">
                  {formatCountdownShort(activeSubscription.expiresAt, countdownNowMs)}
                </span>
              </div>
            </div>
          )}

          {/* Profile / Tenant Dash Full-Screen Content */}
          <div className="relative z-10 flex-1 overflow-y-auto p-4 sm:p-6">
            <div className={`${isTenantDash ? 'max-w-2xl' : 'max-w-lg'} mx-auto space-y-4`}>
              {(firebaseUser || activeSubscription) ? (
                isTenantDash ? (
                <div className="space-y-4">
                  {/* 1. Tenant Identity Card: Face Selfie Logo, Name & Surname, Email, Contact Information */}
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <img
                          src={userSelfie}
                          alt="Tenant Face Selfie Logo"
                          onClick={() => setFullScreenImage(userSelfie)}
                          className="w-16 h-16 rounded-full object-cover border-2 border-amber-500 shadow-sm cursor-pointer hover:scale-105 transition-transform shrink-0"
                          title="Click to view selfie full screen"
                        />
                        <div className="min-w-0 space-y-0.5">
                          <h4 className="font-bold text-base text-slate-900 truncate">{displayFullName}</h4>
                          <p className="text-xs text-slate-600 truncate flex items-center gap-1.5">
                            <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">{displayEmail}</span>
                          </p>
                          <p className="text-xs text-slate-600 truncate flex items-center gap-1.5">
                            <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">
                              {userProfileDetails?.contactInfo ? userProfileDetails.contactInfo : 'Add contact number'}
                            </span>
                          </p>
                          <div className="pt-1 flex items-center gap-2 text-[11px] text-slate-500">
                            <span>Name: {displayFirstName || '—'}</span>
                            <span aria-hidden="true">·</span>
                            <span>Surname: {displaySurname || '—'}</span>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          playClickSound();
                          setTenantFirstName(displayFirstName);
                          setTenantSurname(displaySurname);
                          setTenantContactInfo(userProfileDetails?.contactInfo || '');
                          setIsEditingTenantProfile((prev) => !prev);
                        }}
                        className="px-3 py-1.5 min-h-[36px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-1.5 shrink-0 transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>{isEditingTenantProfile ? 'Close' : 'Edit'}</span>
                      </button>
                    </div>

                    {isEditingTenantProfile && (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          playClickSound();
                          setIsSavingTenantProfile(true);
                          try {
                            const updatedProfile = {
                              firstName: tenantFirstName.trim(),
                              surname: tenantSurname.trim(),
                              contactInfo: tenantContactInfo.trim(),
                              email: displayEmail,
                            };
                            try {
                              const res = await apiRequest<{
                                profile: { firstName: string; surname: string; contactInfo: string; email: string };
                              }>('/api/profile/me', {
                                method: 'PATCH',
                                body: JSON.stringify({
                                  firstName: tenantFirstName.trim(),
                                  surname: tenantSurname.trim(),
                                  contactInfo: tenantContactInfo.trim(),
                                }),
                              });
                              if (res?.profile) {
                                Object.assign(updatedProfile, res.profile);
                              }
                            } catch {
                              // Fall back smoothly to client storage
                            }
                            setUserProfileDetails(updatedProfile);
                            const effectiveUid = firebaseUser?.uid || localStorage.getItem('timegig_active_uid') || 'guest_user';
                            localStorage.setItem('timegig_profile_current', JSON.stringify(updatedProfile));
                            localStorage.setItem(`timegig_profile_${effectiveUid}`, JSON.stringify(updatedProfile));
                            setIsEditingTenantProfile(false);
                            showToast('Tenant details saved.');
                          } catch (err: any) {
                            showToast(err?.message || 'Could not save profile details.');
                          } finally {
                            setIsSavingTenantProfile(false);
                          }
                        }}
                        className="pt-3 border-t border-slate-100 space-y-3"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">Name</label>
                            <input
                              type="text"
                              required
                              value={tenantFirstName}
                              onChange={(e) => setTenantFirstName(e.target.value)}
                              placeholder="First name"
                              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">Surname</label>
                            <input
                              type="text"
                              required
                              value={tenantSurname}
                              onChange={(e) => setTenantSurname(e.target.value)}
                              placeholder="Surname"
                              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">Contact Information</label>
                          <input
                            type="text"
                            value={tenantContactInfo}
                            onChange={(e) => setTenantContactInfo(e.target.value)}
                            placeholder="Phone or WhatsApp number"
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setIsEditingTenantProfile(false)}
                            className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={isSavingTenantProfile}
                            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5"
                          >
                            {isSavingTenantProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            <span>Save Details</span>
                          </button>
                        </div>
                      </form>
                    )}
                  </div>

                  {/* 2. Profit Balances Section: Total Profit Balance, Tenant Sub Profit & User Sub Profit */}
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-medium text-slate-500">Total Profit Balance</p>
                        <p className="mt-1 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900">
                          {formatZarAmount(totalProfitZar)}
                        </p>
                      </div>
                      <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                        <Wallet className="w-5 h-5" />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100">
                      <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 space-y-1">
                        <p className="text-[11px] font-medium text-slate-600">Tenant Sub Profit</p>
                        <p className="text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900">
                          {formatZarAmount(tenantSubProfitZar)}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {activeTenantRefs} active Tenant {activeTenantRefs === 1 ? 'sub' : 'subs'}
                        </p>
                      </div>

                      <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80 space-y-1">
                        <p className="text-[11px] font-medium text-slate-600">User Sub Profit</p>
                        <p className="text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900">
                          {formatZarAmount(userSubProfitZar)}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {activeUserRefs} active User {activeUserRefs === 1 ? 'sub' : 'subs'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* 3. Tenant Referral Link & Network Builder */}
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h4 className="font-bold text-sm text-slate-900">Tenant Referral Link</h4>
                        <p className="text-xs text-slate-500">Share this link to build your network and earn passive monthly income.</p>
                      </div>
                      <span className="text-xs font-mono tabular-nums font-semibold text-slate-700 shrink-0">
                        {totalNetworkMembers} members
                      </span>
                    </div>

                    <div className="px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs text-slate-700 truncate select-all">
                      {tenantReferralUrl || 'Generating referral link...'}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        disabled={!tenantReferralUrl}
                        onClick={async () => {
                          playClickSound();
                          if (!tenantReferralUrl) return;
                          try {
                            await navigator.clipboard.writeText(tenantReferralUrl);
                            setCopiedReferralLink(true);
                            showToast('Tenant referral link copied!');
                            setTimeout(() => setCopiedReferralLink(false), 2500);
                          } catch {
                            showToast('Copy failed — select and copy link manually.');
                          }
                        }}
                        className="min-h-[44px] py-2 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                      >
                        {copiedReferralLink ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                        <span>{copiedReferralLink ? 'Copied' : 'Copy Link'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={!tenantReferralUrl}
                        onClick={async () => {
                          playClickSound();
                          if (!tenantReferralUrl) return;
                          if (navigator.share) {
                            try {
                              await navigator.share({
                                title: 'Join NewGigs via my Tenant Referral Link',
                                text: 'Join NewGigs and subscribe to activate your account.',
                                url: tenantReferralUrl,
                              });
                              return;
                            } catch {
                              // User cancelled or share unsupported, fall back to clipboard
                            }
                          }
                          try {
                            await navigator.clipboard.writeText(tenantReferralUrl);
                            setCopiedReferralLink(true);
                            showToast('Referral link copied for sharing!');
                            setTimeout(() => setCopiedReferralLink(false), 2500);
                          } catch {
                            showToast('Share unavailable — use Copy Link.');
                          }
                        }}
                        className="min-h-[44px] py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Share2 className="w-4 h-4" />
                        <span>Share Link</span>
                      </button>
                    </div>

                    {tenantDashboardData && tenantDashboardData.network.members.length > 0 ? (
                      <div className="pt-2 border-t border-slate-100 space-y-1.5">
                        <p className="text-[11px] font-semibold text-slate-600">Recent Network Signups</p>
                        <div className="divide-y divide-slate-100">
                          {tenantDashboardData.network.members.slice(0, 6).map((member) => (
                            <div key={member.uid} className="py-2 flex items-center justify-between text-xs">
                              <span className="font-medium text-slate-800 truncate">{member.name}</span>
                              <span className="text-[11px] text-slate-500 shrink-0">
                                {member.plan === 'tenant'
                                  ? 'Tenant Sub'
                                  : member.plan === 'user'
                                    ? 'User Sub'
                                    : 'Joined'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="pt-1 text-[11px] text-slate-500">
                        No referrals yet. Share your Tenant referral link to start growing your network.
                      </p>
                    )}
                  </div>
                </div>
                ) : null
              ) : null}

              <div className={`bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4 ${isTenantDash ? '' : 'rounded-3xl shadow-sm'}`}>
              {(firebaseUser || activeSubscription) ? (
                <div className="space-y-4">
                  {!isTenantDash && (
                  <div className="flex items-center gap-3.5 pb-4 border-b border-slate-100">
                    <img 
                      src={userSelfie} 
                      alt="User Profile Logo" 
                      onClick={() => setFullScreenImage(userSelfie)}
                      className="w-16 h-16 rounded-full object-cover shadow-md border-2 border-purple-500 cursor-pointer hover:scale-105 transition-transform"
                      title="Click to view selfie full screen"
                    />
                    <div>
                      <h4 className="font-bold text-base text-slate-900">{displayFullName}</h4>
                      <p className="text-xs text-slate-500">{displayEmail}</p>
                      <div className="flex items-center gap-1.5 mt-1.5">
                        <span className="text-[11px] font-medium text-purple-700">{activeCurrency.code} ({activeCurrency.symbol})</span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className={`text-[11px] font-semibold ${isVerified ? 'text-emerald-700' : isVerificationPending ? 'text-amber-700' : 'text-slate-600'}`}>
                          {isVerified ? 'Verified Account' : isVerificationPending ? 'Pending (24h Review)' : 'Verification Required'}
                        </span>
                      </div>
                    </div>
                  </div>
                  )}

                  {/* Verified Account Card */}
                  {isVerified && (
                    <div className="p-4 bg-emerald-50/80 border border-emerald-200 rounded-2xl flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                          <CheckCircle className="w-5 h-5" />
                        </div>
                        <div>
                          <h5 className="font-bold text-xs text-emerald-900">Identity Verified</h5>
                          <p className="text-[11px] text-emerald-700">Full access to Seekers, GiGs, and Marketplace</p>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-emerald-600 text-white shadow-sm">
                        Verified
                      </span>
                    </div>
                  )}

                  {/* Verification Pending Review Card */}
                  {!isVerified && isVerificationPending && !isEditingVerification && (
                    <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-2xl space-y-3">
                      <div className="flex items-center justify-between pb-2 border-b border-amber-200/80">
                        <div className="flex items-center gap-2">
                          <Shield className="w-4 h-4 text-amber-600" />
                          <h5 className="font-bold text-xs text-amber-900">Verification Under Review</h5>
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-200/80 text-amber-900 border border-amber-400">
                          Takes ~24 Hours
                        </span>
                      </div>

                      <div className="p-3 bg-white/95 border border-emerald-300 rounded-xl space-y-1">
                        <div className="flex items-center gap-1.5 text-emerald-700 font-bold text-xs">
                          <CheckCircle className="w-4 h-4 shrink-0" />
                          <span>Full App Access Enabled</span>
                        </div>
                        <p className="text-[11px] text-slate-600">
                          Your verification documents are currently in review (pending takes up to 24 hours). You can freely explore the map, hire Seekers, apply to GiGs, and organize Marketplace meetups right now while review is underway!
                        </p>
                      </div>

                      <p className="text-[11px] text-amber-800">
                        Submitted: <strong>{userVerification?.idType || 'Official ID Document'}</strong> and live face selfie.
                      </p>
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        {userVerification?.selfieUrl && (
                          <div className="p-2 bg-white rounded-xl border border-amber-200">
                            <p className="text-[10px] font-semibold text-slate-500 mb-1">Face Selfie</p>
                            <img
                              src={userVerification.selfieUrl}
                              alt="Selfie"
                              onClick={() => setFullScreenImage(userVerification.selfieUrl)}
                              className="w-full h-24 rounded-lg object-cover cursor-pointer hover:opacity-90"
                            />
                          </div>
                        )}
                        {userVerification?.frontIdUrl && (
                          <div className="p-2 bg-white rounded-xl border border-amber-200">
                            <p className="text-[10px] font-semibold text-slate-500 mb-1">Front of ID</p>
                            <img
                              src={userVerification.frontIdUrl}
                              alt="Front ID"
                              onClick={() => setFullScreenImage(userVerification.frontIdUrl)}
                              className="w-full h-24 rounded-lg object-cover cursor-pointer hover:opacity-90"
                            />
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          playClickSound();
                          if (userVerification?.selfieUrl) setSelfieDataUrl(userVerification.selfieUrl);
                          if (userVerification?.frontIdUrl) setFrontIdDataUrl(userVerification.frontIdUrl);
                          if (userVerification?.backIdUrl) setBackIdDataUrl(userVerification.backIdUrl);
                          if (userVerification?.idType) setIdType(userVerification.idType);
                          setVerificationStep(1);
                          setIsEditingVerification(true);
                        }}
                        className="w-full py-2 bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Update / Re-take Documents</span>
                      </button>
                    </div>
                  )}

                  {/* Screen-by-Screen Identity Verification Wizard */}
                  {!isVerified && (!userVerification || userVerification.status === 'rejected' || isEditingVerification) && (
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                        <h5 className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                          <Shield className="w-4 h-4 text-purple-600" />
                          Identity Verification (Step {verificationStep} of 4)
                        </h5>
                        <div className="flex items-center gap-2">
                          {isEditingVerification && (
                            <button
                              type="button"
                              onClick={() => setIsEditingVerification(false)}
                              className="text-[10px] font-semibold text-slate-500 hover:text-slate-700"
                            >
                              Cancel
                            </button>
                          )}
                          <div className="flex gap-1">
                            {[1, 2, 3, 4].map((s) => (
                              <div key={s} className={`w-5 h-1.5 rounded-full ${verificationStep === s ? 'bg-purple-600' : s < verificationStep ? 'bg-emerald-500' : 'bg-slate-200'}`} />
                            ))}
                          </div>
                        </div>
                      </div>

                      {verificationStep === 1 && (
                        <div className="space-y-3 pt-1">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">1. Capture Live Face Selfie *</label>
                            <p className="text-[11px] text-slate-500 mb-2">Please capture a live selfie using your camera or upload a photo.</p>

                            {cameraError && (
                              <div className="mb-2 p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-800 flex items-start gap-2">
                                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                <span>{cameraError}</span>
                              </div>
                            )}

                            {isCameraActive ? (
                              <div className="space-y-2">
                                <video ref={videoRef} className="w-full h-56 bg-black rounded-xl object-cover border border-purple-500 shadow-inner" autoPlay playsInline muted />
                                <div className="flex gap-2">
                                  <button
                                    type="button"
                                    onClick={() => { playClickSound(); captureLivePhoto(); }}
                                    className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow-md flex items-center justify-center gap-1.5"
                                  >
                                    <Camera className="w-4 h-4" /> Capture Photo
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => { playClickSound(); stopCamera(); }}
                                    className="py-2.5 px-4 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-semibold"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : selfieDataUrl ? (
                              <div className="flex items-center justify-between p-2.5 bg-white rounded-xl border border-slate-200">
                                <div className="flex items-center gap-3">
                                  <img src={selfieDataUrl} alt="Live Selfie" className="w-12 h-12 rounded-full object-cover border border-purple-500" />
                                  <div>
                                    <span className="text-xs text-emerald-600 font-bold flex items-center gap-1"><CheckCircle className="w-3.5 h-3.5" /> Face Selfie Captured</span>
                                    <span className="text-[10px] text-slate-400">Ready for verification</span>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => { playClickSound(); setSelfieDataUrl(''); startCamera(); }}
                                  className="text-xs text-purple-600 font-semibold underline hover:text-purple-700"
                                >
                                  Retake
                                </button>
                              </div>
                            ) : (
                              <div className="space-y-2">
                                <button
                                  type="button"
                                  onClick={() => { playClickSound(); startCamera(); }}
                                  className="w-full py-2.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-semibold shadow-md shadow-purple-600/20 transition-all flex items-center justify-center gap-2"
                                >
                                  <Camera className="w-4 h-4" /> Start Live Camera
                                </button>
                                <div className="text-center text-[10px] text-slate-400 uppercase font-bold tracking-wider my-1">or take / upload photo</div>
                                <input type="file" accept="image/*" capture="user" onChange={(e) => handleFileChange(e, setSelfieDataUrl)} className="text-xs w-full text-slate-500 file:mr-2 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-purple-50 file:text-purple-700 hover:file:bg-purple-100" />
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={!selfieDataUrl}
                            onClick={() => { playClickSound(); stopCamera(); setVerificationStep(2); }}
                            className={`w-full py-2.5 rounded-xl text-xs font-semibold transition-all shadow-md ${selfieDataUrl ? 'bg-purple-600 hover:bg-purple-500 text-white shadow-purple-600/20' : 'bg-slate-300 text-slate-500 cursor-not-allowed'}`}
                          >
                            Next: Select ID Type (Step 2 of 4)
                          </button>
                        </div>
                      )}

                      {verificationStep === 2 && (
                        <div className="space-y-3 pt-1">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">2. Select ID Document Type</label>
                            <p className="text-[11px] text-slate-500 mb-2">Choose the official government-issued ID you wish to verify with.</p>
                            <select
                              value={idType}
                              onChange={(e) => setIdType(e.target.value)}
                              className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500"
                            >
                              <option value="Passport">Passport</option>
                              <option value="National ID">National ID Card</option>
                              <option value="Driver's License">Driver's License</option>
                            </select>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => { playClickSound(); setVerificationStep(1); }}
                              className="w-1/3 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-semibold transition-all"
                            >
                              Back (Step 1)
                            </button>
                            <button
                              type="button"
                              onClick={() => { playClickSound(); setVerificationStep(3); }}
                              className="w-2/3 py-2.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-semibold shadow-md shadow-purple-600/20 transition-all"
                            >
                              Next: Front of ID (Step 3 of 4)
                            </button>
                          </div>
                        </div>
                      )}

                      {verificationStep === 3 && (
                        <div className="space-y-3 pt-1">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">3. Front of {idType} *</label>
                            <p className="text-[11px] text-slate-500 mb-2">Upload a clear photo showing your photo, name, and ID details.</p>
                            <input type="file" accept="image/*" onChange={(e) => handleFileChange(e, setFrontIdDataUrl)} className="text-xs w-full text-slate-500 file:mr-2 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-purple-50 file:text-purple-700 hover:file:bg-purple-100" />
                            {frontIdDataUrl && (
                              <div className="mt-2 flex items-center gap-3 p-2 bg-white rounded-xl border border-slate-200">
                                <img src={frontIdDataUrl} alt="Front ID preview" className="w-16 h-10 rounded object-cover border border-slate-300" />
                                <div>
                                  <span className="text-xs text-emerald-600 font-bold flex items-center gap-1"><CheckCircle className="w-3.5 h-3.5" /> Front ID Attached</span>
                                </div>
                              </div>
                            )}
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => { playClickSound(); setVerificationStep(2); }}
                              className="w-1/3 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-semibold transition-all"
                            >
                              Back (Step 2)
                            </button>
                            <button
                              type="button"
                              disabled={!frontIdDataUrl}
                              onClick={() => { playClickSound(); setVerificationStep(4); }}
                              className={`w-2/3 py-2.5 rounded-xl text-xs font-semibold transition-all shadow-md ${frontIdDataUrl ? 'bg-purple-600 hover:bg-purple-500 text-white shadow-purple-600/20' : 'bg-slate-300 text-slate-500 cursor-not-allowed'}`}
                            >
                              Next: Review &amp; Back ID (Step 4 of 4)
                            </button>
                          </div>
                        </div>
                      )}

                      {verificationStep === 4 && (
                        <div className="space-y-3 pt-1">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">4. Back of {idType} (Optional)</label>
                            <p className="text-[11px] text-slate-500 mb-2">Upload the reverse side if applicable.</p>
                            <input type="file" accept="image/*" onChange={(e) => handleFileChange(e, setBackIdDataUrl)} className="text-xs w-full text-slate-500 file:mr-2 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-purple-50 file:text-purple-700 hover:file:bg-purple-100" />
                            {backIdDataUrl && (
                              <div className="mt-2 flex items-center gap-3 p-2 bg-white rounded-xl border border-slate-200">
                                <img src={backIdDataUrl} alt="Back ID preview" className="w-16 h-10 rounded object-cover border border-slate-300" />
                                <div>
                                  <span className="text-xs text-emerald-600 font-bold flex items-center gap-1"><CheckCircle className="w-3.5 h-3.5" /> Back ID Attached</span>
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="p-3 bg-purple-50/60 rounded-xl border border-purple-100 space-y-1">
                            <h6 className="font-semibold text-xs text-purple-900">Summary Review</h6>
                            <p className="text-[10px] text-purple-700">Document Type: {idType} • Face Selfie: {selfieDataUrl ? '✓' : '✗'} • Front ID: {frontIdDataUrl ? '✓' : '✗'} • Back ID: {backIdDataUrl ? '✓' : 'None'}</p>
                          </div>

                          <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-xl space-y-1">
                            <div className="flex items-center gap-1.5 text-amber-900 font-semibold text-xs">
                              <Shield className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                              <span>24-Hour Review Notice</span>
                            </div>
                            <p className="text-[11px] text-amber-800 leading-relaxed">
                              Official document review takes up to <strong>24 hours</strong>. You can use all app features (explore, hire Seekers, apply to GiGs, and organize Marketplace meetups) immediately after submitting!
                            </p>
                          </div>

                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => { playClickSound(); setVerificationStep(3); }}
                              className="w-1/3 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-semibold transition-all"
                            >
                              Back (Step 3)
                            </button>
                            <button
                              type="button"
                              disabled={isSubmittingVerification || !selfieDataUrl || !frontIdDataUrl}
                              onClick={handleVerificationSubmit}
                              className="w-2/3 py-2.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-semibold shadow-md shadow-purple-600/20 transition-all flex items-center justify-center gap-2"
                            >
                              {isSubmittingVerification ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                              <span>Submit Verification</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {userSeekerProfile && (
                    <div className="p-4 bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-blue-500/10 border border-emerald-300 rounded-2xl space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                          <h5 className="font-bold text-xs text-emerald-900 uppercase tracking-wider">Your Seeker Profile (Live on Map)</h5>
                        </div>
                        <span className="text-[10px] font-bold text-emerald-800 bg-white px-2 py-0.5 rounded-full border border-emerald-200">
                          {formatPrice(userSeekerProfile.rate)}/hr
                        </span>
                      </div>
                      <div className="text-xs text-slate-700 space-y-0.5">
                        <p className="font-semibold text-slate-900">{userSeekerProfile.trade || userSeekerProfile.role}</p>
                        <p className="text-[11px] text-slate-600">{userSeekerProfile.location}</p>
                        {userSeekerProfile.experience && (
                          <p className="text-[10px] text-slate-500 line-clamp-2">Exp: {userSeekerProfile.experience}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            playClickSound();
                            setActiveMenuModal(null);
                            const map = mapInstanceRef.current;
                            if (map) {
                              const lat = typeof userSeekerProfile.lat === 'number' ? userSeekerProfile.lat : userCoords.lat;
                              const lng = typeof userSeekerProfile.lng === 'number' ? userSeekerProfile.lng : userCoords.lng;
                              map.setView([lat, lng], 16, { animate: true });
                              setTimeout(() => {
                                userMarkerRef.current?.openPopup();
                              }, 300);
                            }
                          }}
                          className="px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1 shadow-sm"
                        >
                          <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                          <span>View on Map</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditSeekerModal(userSeekerProfile)}
                          className="flex-1 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1 shadow-sm"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit Profile</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmTarget({ type: 'seeker', id: userSeekerProfile.id, title: userSeekerProfile.name })}
                          className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-xl text-xs font-bold flex items-center gap-1"
                          title="Delete Seeker Profile"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      onClick={handleGoogleSignIn}
                      className="flex-1 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm"
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                      </svg>
                      <span>Switch Google Account</span>
                    </button>
                    <button
                      onClick={handleSignOut}
                      className="flex-1 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                    >
                      <LogOut className="w-4 h-4" />
                      Sign Out
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex bg-slate-100 p-1 rounded-2xl">
                    <button
                      onClick={() => { playClickSound(); setAuthMode('signin'); }}
                      className={`flex-1 py-2 rounded-xl text-xs font-semibold transition-all ${authMode === 'signin' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'}`}
                    >
                      Sign In
                    </button>
                    <button
                      onClick={() => { playClickSound(); setAuthMode('signup'); }}
                      className={`flex-1 py-2 rounded-xl text-xs font-semibold transition-all ${authMode === 'signup' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'}`}
                    >
                      Sign Up
                    </button>
                  </div>

                  {authError && (
                    <p className="text-xs text-red-500 text-center bg-red-50 p-2 rounded-xl">{authError}</p>
                  )}

                  {/* Google Sign In Button */}
                  <button
                    onClick={handleGoogleSignIn}
                    className="w-full py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-2xl text-xs font-semibold flex items-center justify-center gap-2.5 shadow-sm transition-all"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24">
                      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                    </svg>
                    <span>Continue with Google</span>
                  </button>

                  <div className="relative flex py-1 items-center">
                    <div className="flex-grow border-t border-slate-200"></div>
                    <span className="flex-shrink mx-3 text-[10px] text-slate-400 uppercase">or email</span>
                    <div className="flex-grow border-t border-slate-200"></div>
                  </div>

                  <form onSubmit={handleEmailAuth} className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Email Address</label>
                      <div className="relative">
                        <Mail className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                        <input
                          type="email"
                          required
                          value={authEmail}
                          onChange={(e) => setAuthEmail(e.target.value)}
                          placeholder="user@mapsphere.app"
                          className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Password</label>
                      <div className="relative">
                        <Lock className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                        <input
                          type="password"
                          required
                          value={authPassword}
                          onChange={(e) => setAuthPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="w-full py-2.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-purple-600/20 transition-all flex items-center justify-center gap-2 mt-2"
                    >
                      <LogIn className="w-4 h-4" />
                      <span>{authMode === 'signin' ? 'Sign In' : 'Create Account'}</span>
                    </button>
                  </form>
                </div>
              )}
              </div>
            </div>
          </div>
        </div>
        );
      })()}

      {/* MODALS FOR OTHER FEATURES */}
      {activeMenuModal && activeMenuModal !== 'Profile' && (
        <div className="fixed inset-0 z-30 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 pb-20">
          <div className="relative bg-white rounded-3xl shadow-2xl border border-red-200/90 w-full max-w-md p-6 space-y-4 animate-in fade-in zoom-in duration-200 max-h-[80vh] flex flex-col overflow-hidden">
            <div className="holiday-garland-strip absolute top-0 inset-x-0 h-1 z-20" />
            
            <FloatingWallpaper />

            {/* Modal Header */}
            <div className="relative z-10 flex items-center justify-between pb-3 border-b border-red-100 shrink-0">
              <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
                {activeMenuModal === 'Seekers' && <Users className="w-5 h-5 text-blue-600" />}
                {activeMenuModal === 'Referrals' && <Gift className="w-5 h-5 text-emerald-600" />}
                {activeMenuModal === 'GiGs' && <Zap className="w-5 h-5 text-amber-500" />}
                {activeMenuModal === 'Notifications' && <Bell className="w-5 h-5 text-rose-500" />}
                {activeMenuModal}
              </h3>
              <button
                onClick={() => {
                  playClickSound();
                  stopCamera();
                  setActiveMenuModal(null);
                  setHiredSeeker(null);
                  setHireSuccess(false);
                  setShowBecomeSeekerForm(false);
                  setShowCreateGigForm(false);
                  setSelectedGigToApply(null);
                  setGigFormError('');
                }}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="relative z-10 flex-1 overflow-y-auto space-y-3 py-1">
              
              {/* SEEKERS FEATURE WITH SEARCH, HIRE & BECOME A SEEKER */}
              {activeMenuModal === 'Seekers' && !hiredSeeker && !showBecomeSeekerForm && (
                <div className="space-y-3">
                  {!canUseApp ? (
                    <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-center space-y-2">
                      <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto" />
                      <h4 className="font-bold text-xs text-amber-900">ID Verification Required</h4>
                      <p className="text-[11px] text-amber-700">Please submit your identity verification in your Profile. Review takes up to 24 hours, but you get full access to Seekers immediately upon submission!</p>
                      <button
                        onClick={() => setActiveMenuModal('Profile')}
                        className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-semibold shadow-sm"
                      >
                        Go to Profile Verification
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <div className="relative flex-1">
                          <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                          <input
                            type="text"
                            value={seekerSearch}
                            onChange={(e) => setSeekerSearch(e.target.value)}
                            placeholder="Search seekers..."
                            className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        {userSeekerProfile ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              onClick={() => openEditSeekerModal(userSeekerProfile)}
                              className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold flex items-center gap-1 shadow-md shadow-emerald-600/20"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit Profile
                            </button>
                            <button
                              onClick={() => setDeleteConfirmTarget({ type: 'seeker', id: userSeekerProfile.id, title: userSeekerProfile.name })}
                              className="p-2 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-xl text-xs font-semibold"
                              title="Delete Seeker Profile"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => {
                              playClickSound();
                              setShowBecomeSeekerForm(true);
                            }}
                            className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shrink-0 flex items-center gap-1 shadow-md shadow-emerald-600/20"
                          >
                            <PlusCircle className="w-3.5 h-3.5" />
                            Become Seeker
                          </button>
                        )}
                      </div>

                      <div className="space-y-2 pt-1">
                        {filteredSeekers.map(seeker => {
                          const isOwnSeekerProfile = Boolean(firebaseUser && seeker.uid === firebaseUser.uid);
                          return (
                            <div key={seeker.id} className="p-3.5 bg-slate-50/90 backdrop-blur-sm hover:bg-slate-100 rounded-2xl flex items-center justify-between gap-3 transition-all">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="relative shrink-0">
                                  <img src={seeker.avatar} alt={seeker.name} className="w-11 h-11 rounded-full object-cover border-2 border-emerald-400 seeker-green-glow" />
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <h4 className="font-bold text-xs text-slate-900 truncate">{seeker.name}</h4>
                                    <span className="flex items-center text-[10px] text-amber-500 font-bold shrink-0"><Star className="w-3 h-3 fill-amber-400 mr-0.5" />{Number(seeker.rating || 5).toFixed(1)}</span>
                                  </div>
                                  <p className="text-[11px] text-emerald-700 font-semibold truncate">{seeker.trade || seeker.role}</p>
                                  {seeker.experience && (
                                    <p className="text-[10px] text-slate-500 truncate">Exp: {seeker.experience}</p>
                                  )}
                                  <p className="text-[10px] text-slate-400">{seeker.location} • <span className="text-slate-700 font-semibold">{formatPrice(seeker.rate)}/hr</span></p>
                                </div>
                              </div>
                              {isOwnSeekerProfile ? (
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    onClick={() => openEditSeekerModal(seeker)}
                                    className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-[11px] font-bold flex items-center gap-1 shadow-sm"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    <span>Edit</span>
                                  </button>
                                  <button
                                    onClick={() => setDeleteConfirmTarget({ type: 'seeker', id: seeker.id, title: seeker.name })}
                                    className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-xl text-[11px] font-bold flex items-center gap-1"
                                    title="Delete Seeker Profile"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              ) : (
                                <button 
                                  onClick={() => { 
                                    playClickSound(); 
                                    setHiredSeeker(seeker); 
                                    setHireSuccess(false);
                                  }} 
                                  className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-semibold shadow-md shadow-blue-600/20 shrink-0"
                                >
                                  Hire
                                </button>
                              )}
                            </div>
                          );
                        })}
                        {filteredSeekers.length === 0 && (
                          <p className="text-center py-6 text-xs text-slate-400">No seekers available. Click "Become Seeker" to register your profile!</p>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* BECOME A SEEKER FORM (Work Trade + At Least 1 Experience & Reference) */}
              {activeMenuModal === 'Seekers' && showBecomeSeekerForm && (
                <div className="space-y-3.5 py-1">
                  <h4 className="font-bold text-xs text-slate-900 uppercase tracking-wider">Register as a Seeker</h4>
                  {seekerFormError && (
                    <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-[11px] text-rose-700 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{seekerFormError}</span>
                    </div>
                  )}
                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Your Full Name *</label>
                      <input
                        type="text"
                        value={newSeekerName}
                        onChange={(e) => setNewSeekerName(e.target.value)}
                        placeholder="e.g., Sarah Jenkins"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1 flex items-center gap-1">
                        <Briefcase className="w-3.5 h-3.5 text-emerald-600" />
                        Choose Work Trade / Casual Gig *
                      </label>
                      <select
                        value={newSeekerTrade}
                        onChange={(e) => setNewSeekerTrade(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      >
                        {WORK_TRADES.map((trade) => (
                          <option key={trade} value={trade}>{trade}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Short Headline / Specialty (Optional)</label>
                      <input
                        type="text"
                        value={newSeekerRole}
                        onChange={(e) => setNewSeekerRole(e.target.value)}
                        placeholder="e.g., Certified Nanny & Pet Care Specialist"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">Hourly Rate ({activeCurrency.code} {activeCurrency.symbol})</label>
                        <input
                          type="number"
                          value={newSeekerRate}
                          onChange={(e) => setNewSeekerRate(e.target.value)}
                          placeholder="e.g., 25"
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">Neighborhood / City</label>
                        <LocationAutocompleteInput
                          value={newSeekerLocation}
                          onChange={setNewSeekerLocation}
                          onSelectCoords={setNewSeekerLocationCoords}
                          placeholder="e.g., Downtown, Brooklyn"
                          inputClassName="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          dropdownClassName="right-0 min-w-[230px] sm:min-w-[260px]"
                        />
                      </div>
                    </div>

                    {/* At least 1 Experience Required */}
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-bold text-slate-700">Work Experience * (min 1)</label>
                        <button
                          type="button"
                          onClick={() => setNewSeekerExperiences([...newSeekerExperiences, { task: '', years: '' }])}
                          className="text-[10px] font-semibold text-emerald-600 hover:underline"
                        >
                          + Add Experience
                        </button>
                      </div>
                      {newSeekerExperiences.map((exp, idx) => (
                        <div key={idx} className="grid grid-cols-3 gap-1.5">
                          <input
                            type="text"
                            value={exp.task}
                            onChange={(e) => {
                              const next = [...newSeekerExperiences];
                              next[idx] = { ...next[idx], task: e.target.value };
                              setNewSeekerExperiences(next);
                            }}
                            placeholder="Job / Task done"
                            className="col-span-2 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-[11px] text-slate-900"
                          />
                          <input
                            type="text"
                            value={exp.years}
                            onChange={(e) => {
                              const next = [...newSeekerExperiences];
                              next[idx] = { ...next[idx], years: e.target.value };
                              setNewSeekerExperiences(next);
                            }}
                            placeholder="e.g. 2 yrs"
                            className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-[11px] text-slate-900"
                          />
                        </div>
                      ))}
                    </div>

                    {/* At least 1 Reference Required */}
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                          <Phone className="w-3 h-3 text-emerald-600" />
                          Reference * (min 1)
                        </label>
                        <button
                          type="button"
                          onClick={() => setNewSeekerReferences([...newSeekerReferences, { name: '', contact: '' }])}
                          className="text-[10px] font-semibold text-emerald-600 hover:underline"
                        >
                          + Add Reference
                        </button>
                      </div>
                      {newSeekerReferences.map((refItem, idx) => (
                        <div key={idx} className="grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            value={refItem.name}
                            onChange={(e) => {
                              const next = [...newSeekerReferences];
                              next[idx] = { ...next[idx], name: e.target.value };
                              setNewSeekerReferences(next);
                            }}
                            placeholder="Reference Name"
                            className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-[11px] text-slate-900"
                          />
                          <input
                            type="text"
                            value={refItem.contact}
                            onChange={(e) => {
                              const next = [...newSeekerReferences];
                              next[idx] = { ...next[idx], contact: e.target.value };
                              setNewSeekerReferences(next);
                            }}
                            placeholder="Phone or Email"
                            className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-[11px] text-slate-900"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="flex gap-2 pt-2">
                    <button
                      onClick={() => {
                        setShowBecomeSeekerForm(false);
                        setSeekerFormError('');
                      }}
                      className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
                    >
                      Back
                    </button>
                    <button
                      onClick={async () => {
                        const validExps = newSeekerExperiences.filter(e => e.task.trim());
                        const validRefs = newSeekerReferences.filter(r => r.name.trim() && r.contact.trim());
                        if (!newSeekerName.trim() || !newSeekerTrade) {
                          setSeekerFormError('Please enter your full name and choose a work trade.');
                          return;
                        }
                        if (validExps.length === 0) {
                          setSeekerFormError('Please add at least 1 work experience.');
                          return;
                        }
                        if (validRefs.length === 0) {
                          setSeekerFormError('Please provide at least 1 reference with name and contact.');
                          return;
                        }
                        setSeekerFormError('');
                        playClickSound();
                        const center = mapInstanceRef.current?.getCenter();
                        const lat = locationStatus === 'live' ? userCoords.lat : (newSeekerLocationCoords?.lat ?? center?.lat ?? userCoords.lat ?? 40.7128);
                        const lng = locationStatus === 'live' ? userCoords.lng : (newSeekerLocationCoords?.lng ?? center?.lng ?? userCoords.lng ?? -74.0060);
                        const expSummary = validExps.map(e => e.years ? `${e.task.trim()} (${e.years.trim()})` : e.task.trim()).join(' • ');
                        const refSummary = validRefs.map(r => `${r.name.trim()} (${r.contact.trim()})`).join(' • ');

                        try {
                          await apiRequest('/api/seekers', {
                            method: 'POST',
                            body: JSON.stringify({
                              name: newSeekerName.trim(),
                              trade: newSeekerTrade,
                              role: newSeekerRole.trim() || newSeekerTrade,
                              experience: expSummary,
                              reference: refSummary,
                              location: newSeekerLocation.trim() || 'Local Area',
                              rate: Number(newSeekerRate) || 25,
                              avatar: userSelfie,
                              lat,
                              lng
                            })
                          });
                          setShowBecomeSeekerForm(false);
                          setNewSeekerName('');
                          setNewSeekerRole('');
                          setNewSeekerRate('');
                          setNewSeekerLocation('');
                          setNewSeekerLocationCoords(null);
                          setNewSeekerExperiences([{ task: '', years: '' }]);
                          setNewSeekerReferences([{ name: '', contact: '' }]);
                          await syncPublicData();
                          showToast('You are now live on the map with a glowing green Seeker logo!');
                        } catch (err: any) {
                          showToast(err?.message || 'Error saving seeker profile.');
                        }
                      }}
                      className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-emerald-600/20"
                    >
                      Publish Seeker
                    </button>
                  </div>
                </div>
              )}

              {/* HIRE SEEKER CONFIRMATION & LIVE REQUEST */}
              {activeMenuModal === 'Seekers' && hiredSeeker && (
                <div className="py-4 text-center space-y-4">
                  {!hireSuccess ? (
                    <div className="space-y-3.5">
                      <img src={hiredSeeker.avatar} alt={hiredSeeker.name} className="w-20 h-20 rounded-full object-cover mx-auto border-2 border-emerald-400 seeker-green-glow" />
                      <div>
                        <h4 className="font-bold text-sm text-slate-900">Hire {hiredSeeker.name}</h4>
                        <p className="text-xs text-emerald-700 font-semibold mt-0.5">{hiredSeeker.trade || hiredSeeker.role}</p>
                        <p className="text-xs text-slate-500 mt-1">Rate: <strong className="text-slate-900">{formatPrice(hiredSeeker.rate)}/hr</strong> • ★ {Number(hiredSeeker.rating || 5).toFixed(1)}</p>
                      </div>
                      {hiredSeeker.experience && (
                        <div className="text-left p-3 bg-slate-50 rounded-xl border border-slate-100 space-y-1 text-[11px]">
                          <p className="text-slate-700"><strong>Experience:</strong> {hiredSeeker.experience}</p>
                          {hiredSeeker.reference && <p className="text-slate-600"><strong>Reference:</strong> {hiredSeeker.reference}</p>}
                        </div>
                      )}
                      <div className="text-left">
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">Job Details for Seeker (Optional)</label>
                        <textarea
                          rows={2}
                          maxLength={300}
                          value={hireJobNotes}
                          onChange={(e) => setHireJobNotes(e.target.value)}
                          placeholder="e.g., Need help walking 2 friendly dogs for 1 hour..."
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                        />
                      </div>
                      <div className="flex gap-2 pt-2">
                        <button
                          onClick={() => {
                            setHiredSeeker(null);
                            setHireJobNotes('');
                          }}
                          className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
                        >
                          Back
                        </button>
                        <button
                          disabled={isSubmittingHire || Boolean(firebaseUser && hiredSeeker.uid === firebaseUser.uid)}
                          onClick={async () => {
                            if (!firebaseUser) {
                              showToast('Please sign in via Profile first.');
                              setActiveMenuModal('Profile');
                              return;
                            }
                            if (hiredSeeker.uid === firebaseUser.uid) {
                              showToast('You cannot hire yourself.');
                              setHiredSeeker(null);
                              setHireJobNotes('');
                              return;
                            }
                            playClickSound();
                            setIsSubmittingHire(true);
                            const mapCenter = mapInstanceRef.current?.getCenter();
                            const destLat = userCoords?.lat ?? mapCenter?.lat ?? 40.7128;
                            const destLng = userCoords?.lng ?? mapCenter?.lng ?? -74.0060;
                            const ownerSelfie = userVerification?.selfieUrl || userSelfie;
                            try {
                              await apiRequest('/api/hire-requests', {
                                method: 'POST',
                                body: JSON.stringify({
                                  seekerId: hiredSeeker.id,
                                  ownerName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Gig Owner',
                                  ownerEmail: firebaseUser.email || '',
                                  ownerAvatar: ownerSelfie,
                                  ownerNotes: hireJobNotes.trim().slice(0, 300),
                                  destLat,
                                  destLng,
                                  destLabel: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Your Location'
                                })
                              });
                              setHiredSeeker(null);
                              setHireJobNotes('');
                              setActiveMenuModal(null);
                              if (notifPermission === 'default' && offlineAlertsEnabled) {
                                openPushConsentPrompt();
                              }
                              await syncHireRequests();
                            } catch (err: any) {
                              showToast(err?.message || 'Error sending hire request.');
                            } finally {
                              setIsSubmittingHire(false);
                            }
                          }}
                          className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-blue-600/20 flex items-center justify-center gap-1.5"
                        >
                          {isSubmittingHire ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                          <span>Confirm &amp; Hire</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 py-4">
                      <CheckCircle className="w-12 h-12 text-emerald-500 mx-auto animate-bounce" />
                      <h4 className="font-bold text-base text-slate-900">Hire Request Sent!</h4>
                      <button
                        onClick={() => {
                          playClickSound();
                          setHiredSeeker(null);
                          setActiveMenuModal(null);
                        }}
                        className="mt-4 px-6 py-2.5 bg-blue-600 text-white rounded-xl text-xs font-semibold"
                      >
                        Done
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* REFERRALS FEATURE / ADMIN ID VERIFICATION QUEUE FOR timegig2026@gmail.com */}
              {activeMenuModal === 'Referrals' && (
                <div className="space-y-3">
                  {isAdmin ? (
                    <div className="space-y-3">
                      <h4 className="font-bold text-xs text-slate-900 uppercase tracking-wider">Admin Verification Submissions ({verificationsList.length})</h4>
                      <p className="text-[11px] text-slate-500">Review user selfie and ID documents. Click any document to view full screen.</p>
                      
                      <div className="space-y-3 pt-1">
                        {verificationsList.map(verif => (
                          <div key={verif.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                            <div className="flex items-center justify-between">
                              <div>
                                <h5 className="font-bold text-xs text-slate-900">{verif.email}</h5>
                                <p className="text-[10px] text-slate-400">ID Type: <span className="font-semibold text-slate-700">{verif.idType}</span></p>
                              </div>
                              <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold uppercase ${
                                verif.status === 'approved' ? 'bg-emerald-100 text-emerald-800' :
                                verif.status === 'rejected' ? 'bg-rose-100 text-rose-800' :
                                'bg-amber-100 text-amber-800'
                              }`}>
                                {verif.status}
                              </span>
                            </div>

                            <div className="grid grid-cols-3 gap-2 pt-1">
                              <div>
                                <p className="text-[9px] font-semibold text-slate-500 mb-1">Selfie</p>
                                <img 
                                  src={verif.selfieUrl} 
                                  alt="Selfie" 
                                  onClick={() => setFullScreenImage(verif.selfieUrl)}
                                  className="w-full h-20 object-cover rounded-xl border border-slate-200 cursor-pointer hover:opacity-90 transition-opacity"
                                />
                              </div>
                              <div>
                                <p className="text-[9px] font-semibold text-slate-500 mb-1">Front ID</p>
                                <img 
                                  src={verif.frontIdUrl} 
                                  alt="Front ID" 
                                  onClick={() => setFullScreenImage(verif.frontIdUrl)}
                                  className="w-full h-20 object-cover rounded-xl border border-slate-200 cursor-pointer hover:opacity-90 transition-opacity"
                                />
                              </div>
                              {verif.backIdUrl && (
                                <div>
                                  <p className="text-[9px] font-semibold text-slate-500 mb-1">Back ID</p>
                                  <img 
                                    src={verif.backIdUrl} 
                                    alt="Back ID" 
                                    onClick={() => setFullScreenImage(verif.backIdUrl)}
                                    className="w-full h-20 object-cover rounded-xl border border-slate-200 cursor-pointer hover:opacity-90 transition-opacity"
                                  />
                                </div>
                              )}
                            </div>

                            {verif.status === 'pending' && (
                              <div className="flex gap-2 pt-2">
                                <button
                                  onClick={async () => {
                                    playClickSound();
                                    try {
                                      await apiRequest(`/api/verifications/${verif.id}`, {
                                        method: 'PATCH',
                                        body: JSON.stringify({ status: 'approved' })
                                      });
                                      await syncVerifications();
                                      showToast(`Approved ${verif.email}`);
                                    } catch (err: any) {
                                      showToast(err?.message || 'Error approving submission.');
                                    }
                                  }}
                                  className="flex-1 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1 shadow-sm"
                                >
                                  <Check className="w-3.5 h-3.5" /> Approve
                                </button>
                                <button
                                  onClick={async () => {
                                    playClickSound();
                                    try {
                                      await apiRequest(`/api/verifications/${verif.id}`, {
                                        method: 'PATCH',
                                        body: JSON.stringify({ status: 'rejected' })
                                      });
                                      await syncVerifications();
                                      showToast(`Rejected ${verif.email}`);
                                    } catch (err: any) {
                                      showToast(err?.message || 'Error rejecting submission.');
                                    }
                                  }}
                                  className="flex-1 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1 shadow-sm"
                                >
                                  <X className="w-3.5 h-3.5" /> Reject
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                        {verificationsList.length === 0 && (
                          <p className="text-center py-6 text-xs text-slate-400">No verification submissions yet.</p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="relative">
                        <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                        <input
                          type="text"
                          value={referralSearch}
                          onChange={(e) => setReferralSearch(e.target.value)}
                          placeholder="Search referrals..."
                          className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>

                      <div className="space-y-2 pt-1">
                        {filteredReferrals.map(ref => (
                          <div key={ref.id} className="p-3.5 bg-slate-50/90 backdrop-blur-sm rounded-2xl flex items-center justify-between">
                            <div>
                              <h4 className="font-bold text-xs text-slate-900">{ref.title}</h4>
                              <span className="inline-block mt-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                Reward: {formatPrice(ref.reward)}
                              </span>
                            </div>
                            <div className="text-right">
                              <span className="font-mono text-xs font-bold text-slate-600 bg-white px-2 py-1 rounded border border-slate-200">{ref.code}</span>
                            </div>
                          </div>
                        ))}
                        {filteredReferrals.length === 0 && (
                          <p className="text-center py-6 text-xs text-slate-400">No referrals available yet.</p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* GIGS FEATURE WITH CREATE GIG ICON, MAP VIEW & APPLY WORKFLOW */}
              {activeMenuModal === 'GiGs' && !showCreateGigForm && !selectedGigToApply && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-slate-500">Available local &amp; live map gigs:</p>
                    <button
                      onClick={() => {
                        if (!firebaseUser) {
                          showToast('Please sign in via Profile to post gigs.');
                          setActiveMenuModal('Profile');
                          return;
                        }
                        playClickSound();
                        setGigFormError('');
                        setShowCreateGigForm(true);
                      }}
                      className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-semibold flex items-center gap-1 shadow-md shadow-amber-500/20"
                    >
                      <PlusCircle className="w-3.5 h-3.5" />
                      Create Gig
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {gigsList.map(gig => {
                      const isOwnGig = Boolean(firebaseUser && gig.uid === firebaseUser.uid);
                      const hasApplied = Boolean(
                        firebaseUser &&
                          gigApplications.some(
                            a => a.gigId === gig.id && a.applicantUid === firebaseUser.uid && (a.status === 'waiting' || a.status === 'accepted')
                          )
                      );
                      const isInProgress = gig.status === 'in_progress';
                      const isCompleted = gig.status === 'completed';

                      return (
                        <div key={gig.id} className="p-3.5 bg-slate-50/90 backdrop-blur-sm hover:bg-slate-100 rounded-2xl space-y-2 transition-all border border-slate-100">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {gig.ownerAvatar ? (
                                <img
                                  src={gig.ownerAvatar}
                                  alt={gig.company}
                                  onClick={() => setFullScreenImage(gig.ownerAvatar!)}
                                  className="w-10 h-10 rounded-full object-cover border-2 border-amber-400 gig-amber-glow cursor-pointer shrink-0"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-600 border-2 border-amber-400 flex items-center justify-center shrink-0">
                                  <Zap className="w-4 h-4" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <h4 className="font-bold text-xs text-slate-900 truncate">{gig.title}</h4>
                                <p className="text-[11px] text-slate-600 truncate">{gig.company} • {gig.location}</p>
                              </div>
                            </div>
                            <span className="text-xs font-bold text-emerald-600 shrink-0">{formatPrice(gig.pay)}/hr</span>
                          </div>

                          <div className="flex flex-wrap gap-1.5 text-[10px]">
                            {(gig.experienceNeeded || gig.experienceYears) && (
                              <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700 font-medium">
                                Exp: {gig.experienceNeeded || 'General'}{gig.experienceYears ? ` (${gig.experienceYears})` : ''}
                              </span>
                            )}
                            <span className={`px-2 py-0.5 rounded-full font-semibold flex items-center gap-1 ${
                              gig.scheduleType === 'scheduled' ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            }`}>
                              <Clock className="w-3 h-3" />
                              {formatGigSchedule(gig)}
                            </span>
                            {isCompleted && (
                              <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-bold">Completed</span>
                            )}
                            {isInProgress && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">In Progress</span>
                            )}
                          </div>

                          <div className="pt-1 flex items-center justify-end gap-2">
                            {!isCompleted && (
                              <button
                                onClick={() => {
                                  playClickSound();
                                  setActiveMenuModal(null);
                                  const map = mapInstanceRef.current;
                                  const lat = typeof gig.lat === 'number' ? gig.lat : userCoords.lat;
                                  const lng = typeof gig.lng === 'number' ? gig.lng : userCoords.lng;
                                  if (map) {
                                    map.setView([lat, lng], 16, { animate: true });
                                    setTimeout(() => {
                                      gigMarkersMapRef.current.get(gig.id)?.openPopup();
                                    }, 250);
                                  }
                                }}
                                className="px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-[11px] font-semibold"
                              >
                                View on Map
                              </button>
                            )}
                            {isOwnGig ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditGigModal(gig)}
                                  className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-[11px] font-bold flex items-center gap-1 shadow-sm"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmTarget({ type: 'gig', id: gig.id, title: gig.title })}
                                  className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-xl text-[11px] font-bold flex items-center gap-1"
                                  title="Delete Gig"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Delete</span>
                                </button>
                              </div>
                            ) : hasApplied ? (
                              <span className="px-3 py-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl text-[11px] font-bold">
                                Applied
                              </span>
                            ) : !isCompleted && !isInProgress ? (
                              <button
                                onClick={() => {
                                  if (!firebaseUser) {
                                    showToast('Please sign in via Profile before applying to a Gig.');
                                    setActiveMenuModal('Profile');
                                    return;
                                  }
                                  if (gig.uid === firebaseUser.uid) {
                                    showToast('You cannot apply to your own gig.');
                                    return;
                                  }
                                  if (!canUseApp) {
                                    showToast('Please submit your ID verification in Profile before applying to a Gig. (Review takes ~24h, with immediate access upon submitting!)');
                                    setActiveMenuModal('Profile');
                                    return;
                                  }
                                  playClickSound();
                                  setApplyGigMessage('');
                                  setApplyGigExperience('');
                                  setSelectedGigToApply(gig);
                                }}
                                className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-[11px] font-semibold shadow-sm"
                              >
                                Apply
                              </button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                    {gigsList.length === 0 && (
                      <p className="text-center py-6 text-xs text-slate-400">No gigs available. Click "Create Gig" to post a new opportunity!</p>
                    )}
                  </div>
                </div>
              )}

              {/* CREATE GIG FORM (With Experience Needed, Years & Time/Date or Immediately) */}
              {activeMenuModal === 'GiGs' && showCreateGigForm && (
                <div className="space-y-3.5 py-1">
                  <h4 className="font-bold text-xs text-slate-900 uppercase tracking-wider">Post a New Gig</h4>
                  {gigFormError && (
                    <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-[11px] text-rose-700 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{gigFormError}</span>
                    </div>
                  )}
                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Gig Title *</label>
                      <input
                        type="text"
                        value={newGigTitle}
                        onChange={(e) => setNewGigTitle(e.target.value)}
                        placeholder="e.g., Dog Walker, House Cleaning, Helper"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Company / Your Name *</label>
                      <input
                        type="text"
                        value={newGigCompany}
                        onChange={(e) => setNewGigCompany(e.target.value)}
                        placeholder="e.g., Spatial Corp or John D."
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">Pay / Rate ({activeCurrency.code} {activeCurrency.symbol}) *</label>
                        <input
                          type="number"
                          value={newGigPay}
                          onChange={(e) => setNewGigPay(e.target.value)}
                          placeholder="e.g., 40"
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">Neighborhood / City *</label>
                        <LocationAutocompleteInput
                          value={newGigLocation}
                          onChange={setNewGigLocation}
                          onSelectCoords={setNewGigLocationCoords}
                          placeholder="e.g., Downtown, Brooklyn"
                          inputClassName="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                          dropdownClassName="right-0 min-w-[230px] sm:min-w-[260px]"
                        />
                      </div>
                    </div>

                    {/* Experience Needed & Years */}
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                      <label className="block text-[11px] font-bold text-slate-700">Experience Needed *</label>
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={newGigExperienceNeeded}
                          onChange={(e) => setNewGigExperienceNeeded(e.target.value)}
                          placeholder="e.g., Pet care, Carpentry"
                          className="col-span-2 px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                        <input
                          type="text"
                          value={newGigExperienceYears}
                          onChange={(e) => setNewGigExperienceYears(e.target.value)}
                          placeholder="e.g., 2 yrs"
                          className="px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </div>
                    </div>

                    {/* Time & Date or Immediately */}
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-2.5">
                      <label className="block text-[11px] font-bold text-slate-700 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-amber-600" />
                        When Needed *
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            playClickSound();
                            setNewGigScheduleType('immediately');
                          }}
                          className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                            newGigScheduleType === 'immediately'
                              ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          Immediately
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            playClickSound();
                            setNewGigScheduleType('scheduled');
                          }}
                          className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                            newGigScheduleType === 'scheduled'
                              ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          Time &amp; Date
                        </button>
                      </div>

                      {newGigScheduleType === 'scheduled' && (
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <div>
                            <label className="block text-[10px] font-medium text-slate-600 mb-1">Date *</label>
                            <input
                              type="date"
                              value={newGigDate}
                              onChange={(e) => setNewGigDate(e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-medium text-slate-600 mb-1">Time *</label>
                            <input
                              type="time"
                              value={newGigTime}
                              onChange={(e) => setNewGigTime(e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-2 pt-2">
                    <button
                      onClick={() => {
                        setShowCreateGigForm(false);
                        setGigFormError('');
                      }}
                      className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
                    >
                      Back
                    </button>
                    <button
                      onClick={async () => {
                        if (!newGigTitle.trim() || !newGigCompany.trim()) {
                          setGigFormError('Please enter a gig title and your name or company.');
                          return;
                        }
                        if (!newGigExperienceNeeded.trim()) {
                          setGigFormError('Please specify the experience needed.');
                          return;
                        }
                        if (newGigScheduleType === 'scheduled' && (!newGigDate || !newGigTime)) {
                          setGigFormError('Please choose a date and time, or select Immediately.');
                          return;
                        }
                        setGigFormError('');
                        playClickSound();
                        const center = mapInstanceRef.current?.getCenter();
                        const lat = newGigLocationCoords?.lat ?? (locationStatus === 'live' ? userCoords.lat : center?.lat ?? userCoords.lat ?? 40.7128);
                        const lng = newGigLocationCoords?.lng ?? (locationStatus === 'live' ? userCoords.lng : center?.lng ?? userCoords.lng ?? -74.0060);
                        const ownerSelfie = userVerification?.selfieUrl || userSelfie;

                        try {
                          await apiRequest('/api/gigs', {
                            method: 'POST',
                            body: JSON.stringify({
                              title: newGigTitle.trim(),
                              company: newGigCompany.trim(),
                              pay: Number(newGigPay) || 50,
                              location: newGigLocation.trim() || 'Local Area',
                              experienceNeeded: newGigExperienceNeeded.trim(),
                              experienceYears: newGigExperienceYears.trim() || 'Any',
                              scheduleType: newGigScheduleType,
                              gigDate: newGigScheduleType === 'scheduled' ? newGigDate : '',
                              gigTime: newGigScheduleType === 'scheduled' ? newGigTime : '',
                              lat,
                              lng,
                              ownerName: firebaseUser?.displayName || firebaseUser?.email?.split('@')[0] || newGigCompany.trim(),
                              ownerAvatar: ownerSelfie
                            })
                          });
                          setShowCreateGigForm(false);
                          setNewGigTitle('');
                          setNewGigCompany('');
                          setNewGigPay('');
                          setNewGigLocation('');
                          setNewGigLocationCoords(null);
                          setNewGigExperienceNeeded('');
                          setNewGigExperienceYears('');
                          setNewGigScheduleType('immediately');
                          setNewGigDate('');
                          setNewGigTime('');
                          setActiveMenuModal(null);
                          await syncPublicData();
                          if (mapInstanceRef.current) {
                            mapInstanceRef.current.setView([lat, lng], 15, { animate: true });
                          }
                          showToast('Gig posted and live on the map for everyone to apply!');
                        } catch (err: any) {
                          showToast(err?.message || 'Error saving gig.');
                        }
                      }}
                      className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-semibold shadow-lg shadow-amber-500/20"
                    >
                      Post Gig
                    </button>
                  </div>
                </div>
              )}

              {/* APPLY TO GIG CONFIRMATION VIEW (Mirrors Hire Seeker) */}
              {activeMenuModal === 'GiGs' && selectedGigToApply && (() => {
                const isOwnSelectedGig = Boolean(firebaseUser && selectedGigToApply.uid === firebaseUser.uid);
                return (
                <div className="py-3 text-center space-y-3.5">
                  {selectedGigToApply.ownerAvatar ? (
                    <img
                      src={selectedGigToApply.ownerAvatar}
                      alt={selectedGigToApply.company}
                      onClick={() => setFullScreenImage(selectedGigToApply.ownerAvatar!)}
                      className="w-20 h-20 rounded-full object-cover mx-auto border-2 border-amber-400 gig-amber-glow cursor-pointer"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-full bg-amber-100 text-amber-600 mx-auto border-2 border-amber-400 gig-amber-glow flex items-center justify-center">
                      <Zap className="w-9 h-9" />
                    </div>
                  )}

                  <div>
                    <h4 className="font-bold text-sm text-slate-900">Apply for {selectedGigToApply.title}</h4>
                    <p className="text-xs text-amber-700 font-semibold mt-0.5">{selectedGigToApply.company} • {selectedGigToApply.location}</p>
                    <p className="text-xs text-slate-500 mt-1">
                      Pay: <strong className="text-slate-900">{formatPrice(selectedGigToApply.pay)}/hr</strong> •{' '}
                      <strong className={selectedGigToApply.scheduleType === 'scheduled' ? 'text-blue-700' : 'text-emerald-700'}>
                        {formatGigSchedule(selectedGigToApply)}
                      </strong>
                    </p>
                  </div>

                  {isOwnSelectedGig && (
                    <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-[11px] text-rose-700 font-semibold flex items-center justify-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>You posted this gig and cannot apply to your own gig.</span>
                    </div>
                  )}

                  {(selectedGigToApply.experienceNeeded || selectedGigToApply.experienceYears) && (
                    <div className="text-left p-3 bg-slate-50 rounded-xl border border-slate-100 space-y-1 text-[11px]">
                      <p className="text-slate-700">
                        <strong>Experience Needed:</strong> {selectedGigToApply.experienceNeeded || 'General'}
                        {selectedGigToApply.experienceYears ? ` (${selectedGigToApply.experienceYears})` : ''}
                      </p>
                      <p className="text-slate-600"><strong>Schedule:</strong> {formatGigSchedule(selectedGigToApply)}</p>
                    </div>
                  )}

                  {!isOwnSelectedGig && (
                    <div className="text-left space-y-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">Your Relevant Experience (Optional)</label>
                        <input
                          type="text"
                          maxLength={200}
                          value={applyGigExperience}
                          onChange={(e) => setApplyGigExperience(e.target.value)}
                          placeholder="e.g., 3 years residential cleaning & pet care"
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">Note for Gig Owner (Optional)</label>
                        <textarea
                          rows={2}
                          maxLength={300}
                          value={applyGigMessage}
                          onChange={(e) => setApplyGigMessage(e.target.value)}
                          placeholder="e.g., I am nearby and ready to head over right away..."
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 resize-none"
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex gap-2 pt-2">
                    <button
                      onClick={() => {
                        setSelectedGigToApply(null);
                        setApplyGigMessage('');
                        setApplyGigExperience('');
                      }}
                      className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
                    >
                      Back
                    </button>
                    {!isOwnSelectedGig && (
                      <button
                        disabled={isSubmittingGigApply || isOwnSelectedGig}
                        onClick={async () => {
                          if (!firebaseUser) {
                            showToast('Please sign in via Profile first.');
                            setActiveMenuModal('Profile');
                            return;
                          }
                          if (selectedGigToApply.uid === firebaseUser.uid) {
                            showToast('You cannot apply to your own gig.');
                            setSelectedGigToApply(null);
                            return;
                          }
                          playClickSound();
                          setIsSubmittingGigApply(true);
                          const mapCenter = mapInstanceRef.current?.getCenter();
                          const applicantLat = userCoords?.lat ?? mapCenter?.lat ?? 40.7128;
                          const applicantLng = userCoords?.lng ?? mapCenter?.lng ?? -74.0060;
                          const applicantPhoto = userVerification?.selfieUrl || userSelfie;

                          try {
                            await apiRequest('/api/gig-applications', {
                              method: 'POST',
                              body: JSON.stringify({
                                gigId: selectedGigToApply.id,
                                applicantName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Applicant',
                                applicantEmail: firebaseUser.email || '',
                                applicantAvatar: applicantPhoto,
                                applicantExperience: applyGigExperience.trim(),
                                applicantMessage: applyGigMessage.trim(),
                                applicantLat,
                                applicantLng
                              })
                            });
                            setSelectedGigToApply(null);
                            setApplyGigMessage('');
                            setApplyGigExperience('');
                            setActiveMenuModal(null);
                            if (notifPermission === 'default' && offlineAlertsEnabled) {
                              openPushConsentPrompt();
                            }
                            await syncGigApplications();
                          } catch (err: any) {
                            showToast(err?.message || 'Error submitting gig application.');
                          } finally {
                            setIsSubmittingGigApply(false);
                          }
                        }}
                        className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-semibold shadow-lg shadow-amber-500/20 flex items-center justify-center gap-1.5"
                      >
                        {isSubmittingGigApply ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                        <span>Confirm &amp; Apply</span>
                      </button>
                    )}
                  </div>
                </div>
                );
              })()}

              {/* NOTIFICATIONS */}
              {activeMenuModal === 'Notifications' && (
                <div className="space-y-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between bg-slate-50 rounded-2xl px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            playClickSound();
                            setNotifViewMode('feed');
                          }}
                          className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-colors ${
                            notifViewMode === 'feed' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-200/70'
                          }`}
                        >
                          Alerts ({notificationsFeed.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            playClickSound();
                            setNotifViewMode('preferences');
                          }}
                          className={`px-2.5 py-1 rounded-xl text-[11px] font-bold flex items-center gap-1 transition-colors ${
                            notifViewMode === 'preferences' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-200/70'
                          }`}
                        >
                          <SlidersHorizontal className="w-3 h-3" />
                          <span>Preferences</span>
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        {notificationsFeed.length > 0 && notifViewMode === 'feed' && (
                          <button
                            onClick={() => {
                              playClickSound();
                              setNotificationsFeed([]);
                            }}
                            className="text-[11px] font-semibold text-slate-400 hover:text-slate-600"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 bg-emerald-50/70 border border-emerald-200/80 rounded-2xl px-3 py-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Shield className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="text-[11px] text-emerald-900 font-medium truncate">
                          Offline Web Push:{' '}
                          <strong className={offlineAlertsEnabled && notifPermission === 'granted' && pushSubscribed ? 'text-emerald-700' : 'text-amber-700'}>
                            {notifPermission === 'granted' && offlineAlertsEnabled && pushSubscribed
                              ? 'Active (Background & Closed)'
                              : notifPermission === 'granted' && offlineAlertsEnabled
                                ? 'Browser Granted'
                                : notifPermission === 'denied'
                                  ? 'Blocked in Browser'
                                  : 'Not Enabled Yet'}
                          </strong>
                        </span>
                      </div>
                      {notifPermission !== 'granted' && notifPermission !== 'unsupported' && notifPermission !== 'denied' && (
                        <button
                          type="button"
                          onClick={() => {
                            playClickSound();
                            setShowNotifConsentModal(true);
                          }}
                          className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-[10px] font-bold shrink-0 shadow-sm"
                        >
                          Enable Push
                        </button>
                      )}
                      {notifPermission === 'granted' && !pushSubscribed && firebaseUser && (
                        <button
                          type="button"
                          disabled={isUpdatingPush}
                          onClick={() => {
                            playClickSound();
                            void syncPushSubscriptionWithServer(true);
                          }}
                          className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-[10px] font-bold shrink-0 shadow-sm"
                        >
                          {isUpdatingPush ? 'Syncing...' : 'Sync Device'}
                        </button>
                      )}
                    </div>

                    {!isAppInstalled && (deferredInstallPrompt || isIOSDevice) && (
                      <div className="flex items-center justify-between gap-2 bg-blue-50 border border-blue-200/80 rounded-2xl px-3 py-2">
                        <span className="text-[11px] text-blue-900 font-medium">
                          Install TimeGiG app for reliable Android &amp; mobile push alerts
                        </span>
                        <button
                          type="button"
                          onClick={triggerPWAInstall}
                          className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-[10px] font-bold shrink-0 flex items-center gap-1"
                        >
                          <Download className="w-3 h-3" />
                          <span>Install</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {notifViewMode === 'preferences' ? (
                    <div className="space-y-2.5 pt-1">
                      {!firebaseUser ? (
                        <div className="p-4 bg-slate-50 rounded-2xl text-center text-xs text-slate-600">
                          Sign in to customize and save your account push notification categories.
                        </div>
                      ) : (
                        <>
                          {(
                            [
                              ['new_gigs', 'New Matching Gigs', 'Nearby gigs or gigs matching your interests'],
                              ['hiring_requests', 'Hiring Requests', 'Direct hire offers sent to your Seeker profile'],
                              ['application_updates', 'Approvals & Rejections', 'When your applications or meetups are accepted or declined'],
                              ['seeker_applications', 'Seeker Applications & Orders', 'New applicants for your posted gigs or marketplace items'],
                              ['account_verification', 'Account & Verification', 'ID review updates and verification approvals'],
                              ['subscription_payments', 'Subscription & Payments', 'Completed payouts, ratings, and push alert status'],
                            ] as Array<[NotificationCategoryKey, string, string]>
                          ).map(([catKey, label, desc]) => (
                            <div key={catKey} className="flex items-center justify-between gap-3 p-2.5 bg-slate-50 rounded-2xl">
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-slate-900">{label}</p>
                                <p className="text-[10px] text-slate-500">{desc}</p>
                              </div>
                              <button
                                type="button"
                                disabled={isSavingPrefs}
                                onClick={() => {
                                  playClickSound();
                                  void saveNotificationPreferences({ [catKey]: !notificationPrefs[catKey] });
                                }}
                                className={`w-11 h-6 flex items-center rounded-full p-1 shrink-0 transition-colors ${
                                  notificationPrefs[catKey] ? 'bg-emerald-600 justify-end' : 'bg-slate-300 justify-start'
                                }`}
                              >
                                <div className="w-4 h-4 rounded-full bg-white shadow-md" />
                              </button>
                            </div>
                          ))}

                          <div className="p-3 bg-slate-50 rounded-2xl space-y-2">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-800 mb-1">
                                Gig Interest Keywords (comma-separated)
                              </label>
                              <input
                                type="text"
                                value={notificationPrefs.interestKeywords}
                                onChange={(e) => setNotificationPrefs((p) => ({ ...p, interestKeywords: e.target.value }))}
                                placeholder="e.g. electrician, plumbing, delivery, moving"
                                className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                              />
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-slate-700">
                                Nearby Gig Radius: {notificationPrefs.radiusKm} km
                              </span>
                              <select
                                value={notificationPrefs.radiusKm}
                                onChange={(e) => {
                                  const nextRadius = Number(e.target.value);
                                  void saveNotificationPreferences({ radiusKm: nextRadius });
                                }}
                                className="px-2.5 py-1 bg-white border border-slate-200 rounded-xl text-xs text-slate-800"
                              >
                                <option value={10}>10 km</option>
                                <option value={25}>25 km</option>
                                <option value={50}>50 km</option>
                                <option value={100}>100 km</option>
                                <option value={250}>250 km</option>
                              </select>
                            </div>
                            <button
                              type="button"
                              disabled={isSavingPrefs}
                              onClick={() => {
                                playClickSound();
                                void saveNotificationPreferences({
                                  interestKeywords: notificationPrefs.interestKeywords,
                                  radiusKm: notificationPrefs.radiusKm,
                                });
                              }}
                              className="w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold"
                            >
                              {isSavingPrefs ? 'Saving...' : 'Save Gig Filter Preferences'}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ) : notificationsFeed.length === 0 ? (
                    <div className="py-8 text-center space-y-3">
                      <Bell className="w-8 h-8 text-rose-500 mx-auto" />
                      <div>
                        <h4 className="font-bold text-xs text-slate-900">No New Alerts Yet</h4>
                        <p className="text-xs text-slate-500 mt-1">You will receive background &amp; offline push alerts for matching gigs, hiring requests, approvals, applications, verification, and payments.</p>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {notificationsFeed.map((alertItem) => {
                        const openNotificationTarget = () => {
                          playClickSound();
                          navigateFromNotificationPayload({
                            id: alertItem.id,
                            url: alertItem.url,
                            type: alertItem.type,
                            category: alertItem.category,
                            entityId: alertItem.entityId,
                          });
                        };
                        const badgeColor =
                          alertItem.type === 'gig' || alertItem.type === 'gig_app'
                            ? 'bg-amber-500 text-white'
                            : alertItem.type === 'marketplace' || alertItem.type === 'market_order'
                              ? 'bg-indigo-600 text-white'
                              : alertItem.type === 'verification'
                                ? 'bg-emerald-600 text-white'
                                : 'bg-blue-600 text-white';
                        const fallbackBg =
                          alertItem.type === 'gig' || alertItem.type === 'gig_app'
                            ? 'bg-amber-100 text-amber-600'
                            : alertItem.type === 'marketplace' || alertItem.type === 'market_order'
                              ? 'bg-indigo-100 text-indigo-600'
                              : alertItem.type === 'verification'
                                ? 'bg-emerald-100 text-emerald-600'
                                : 'bg-blue-100 text-blue-600';

                        return (
                          <div
                            key={alertItem.id}
                            role="button"
                            tabIndex={0}
                            onClick={openNotificationTarget}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                openNotificationTarget();
                              }
                            }}
                            className="w-full text-left p-3 bg-slate-50 hover:bg-slate-100 rounded-2xl flex items-center gap-3 transition-colors cursor-pointer"
                          >
                            {alertItem.avatar ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  playClickSound();
                                  setFullScreenImage(alertItem.avatar!);
                                }}
                                title="View face selfie"
                                className="relative w-11 h-11 shrink-0 rounded-full focus:outline-none group"
                              >
                                <img
                                  src={alertItem.avatar}
                                  alt={alertItem.title}
                                  className="w-11 h-11 rounded-full object-cover border-2 border-white shadow-sm group-hover:scale-105 transition-transform"
                                />
                                <span className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full border-2 border-white flex items-center justify-center shadow ${badgeColor}`}>
                                  {(alertItem.type === 'gig' || alertItem.type === 'gig_app') && <Zap className="w-2.5 h-2.5" />}
                                  {(alertItem.type === 'marketplace' || alertItem.type === 'market_order') && <Store className="w-2.5 h-2.5" />}
                                  {(alertItem.type === 'seeker' || alertItem.type === 'hire') && <Users className="w-2.5 h-2.5" />}
                                  {alertItem.type === 'verification' && <Shield className="w-2.5 h-2.5" />}
                                </span>
                              </button>
                            ) : (
                              <div className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 border-2 border-white shadow-sm ${fallbackBg}`}>
                                {(alertItem.type === 'gig' || alertItem.type === 'gig_app') && <Zap className="w-5 h-5" />}
                                {(alertItem.type === 'marketplace' || alertItem.type === 'market_order') && <Store className="w-5 h-5" />}
                                {(alertItem.type === 'seeker' || alertItem.type === 'hire') && <Users className="w-5 h-5" />}
                                {alertItem.type === 'verification' && <Shield className="w-5 h-5" />}
                              </div>
                            )}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <h5 className="font-bold text-xs text-slate-900 truncate">{alertItem.title}</h5>
                                <span className="text-[10px] text-slate-400 shrink-0">{alertItem.createdAt}</span>
                              </div>
                              <p className="text-[11px] text-slate-500 truncate mt-0.5">{alertItem.subtitle}</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

            </div>

            {/* Modal Footer */}
            {!hiredSeeker && !selectedGigToApply && !showBecomeSeekerForm && !showCreateGigForm && (
              <div className="relative z-10 pt-2 shrink-0">
                <button
                  onClick={() => {
                    playClickSound();
                    setActiveMenuModal(null);
                  }}
                  className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-blue-600/20 transition-all"
                >
                  Close
                </button>
              </div>
            )}

          </div>
        </div>
      )}

      {/* CIRCLE LOADING WAITING FOR SEEKER TO ACCEPT (GIG OWNER) */}
      {ownerActiveHire?.status === 'waiting' && !isWaitingBoardMinimized && (
        <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 pb-20">
          <div className="relative bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-sm p-6 text-center space-y-4">
            <button
              type="button"
              onClick={() => {
                playClickSound();
                setIsWaitingBoardMinimized(true);
              }}
              title="Minimize"
              aria-label="Minimize waiting board"
              className="absolute top-3.5 right-3.5 p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors"
            >
              <Minimize2 className="w-4 h-4" />
            </button>
            <div className="relative w-20 h-20 mx-auto flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border-4 border-emerald-100" />
              <div className="absolute inset-0 rounded-full border-4 border-emerald-500 border-t-transparent animate-spin" />
              <img src={ownerActiveHire.seekerAvatar} alt={ownerActiveHire.seekerName} className="w-14 h-14 rounded-full object-cover border border-white shadow" />
            </div>
            <div>
              <h4 className="font-bold text-sm text-slate-900">Waiting for {ownerActiveHire.seekerName} to accept...</h4>
              <p className="text-xs text-emerald-700 font-semibold mt-1">{ownerActiveHire.seekerTrade}</p>
              <p className="text-[11px] text-slate-500 mt-1">Once accepted, {ownerActiveHire.seekerName} will navigate directly to your destination on the map.</p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  setIsWaitingBoardMinimized(true);
                }}
                className="flex-1 py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Minimize</span>
              </button>
              <button
                onClick={async () => {
                  playClickSound();
                  try {
                    await apiRequest(`/api/hire-requests/${ownerActiveHire.id}`, {
                      method: 'PATCH',
                      body: JSON.stringify({ status: 'cancelled' })
                    });
                    await syncHireRequests();
                  } catch (err: any) {
                    showToast(err?.message || 'Error cancelling request.');
                  }
                }}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
              >
                Cancel Request
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MINIMIZED FLOATING WAITING BAR */}
      {ownerActiveHire?.status === 'waiting' && isWaitingBoardMinimized && (
        <div className="fixed bottom-20 left-4 right-4 z-30 max-w-md mx-auto bg-white/95 backdrop-blur-md border border-emerald-200 rounded-2xl shadow-2xl p-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              playClickSound();
              setIsWaitingBoardMinimized(false);
            }}
            className="flex items-center gap-3 min-w-0 flex-1 text-left"
          >
            <div className="relative w-10 h-10 shrink-0 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border-2 border-emerald-100" />
              <div className="absolute inset-0 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin" />
              <img src={ownerActiveHire.seekerAvatar} alt={ownerActiveHire.seekerName} className="w-7 h-7 rounded-full object-cover" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">
                Waiting for {ownerActiveHire.seekerName} to accept...
              </p>
              <p className="text-[10px] text-emerald-700 font-semibold truncate">
                {ownerActiveHire.seekerTrade} • Tap to expand
              </p>
            </div>
          </button>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                playClickSound();
                setIsWaitingBoardMinimized(false);
              }}
              title="Expand"
              aria-label="Expand waiting board"
              className="p-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={async () => {
                playClickSound();
                try {
                  await apiRequest(`/api/hire-requests/${ownerActiveHire.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ status: 'cancelled' })
                  });
                  await syncHireRequests();
                } catch (err: any) {
                  showToast(err?.message || 'Error cancelling request.');
                }
              }}
              title="Cancel Request"
              aria-label="Cancel hire request"
              className="p-2 rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-600 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* INCOMING HIRE REQUEST POPUP FOR SEEKER */}
      {seekerIncomingHire && (() => {
        const ownerVerif = verificationsList.find(v => v.uid === seekerIncomingHire.ownerUid);
        const ownerPhoto = seekerIncomingHire.ownerAvatar || ownerVerif?.selfieUrl;
        const ownerIsVerified = seekerIncomingHire.ownerVerified ?? (ownerVerif?.status === 'approved');
        const seekerOriginLat = userCoords?.lat ?? seekerIncomingHire.seekerLat;
        const seekerOriginLng = userCoords?.lng ?? seekerIncomingHire.seekerLng;
        const distKm = (
          L.latLng(seekerOriginLat, seekerOriginLng).distanceTo(
            L.latLng(seekerIncomingHire.destLat, seekerIncomingHire.destLng)
          ) / 1000
        ).toFixed(2);

        return (
          <div className="fixed inset-0 z-40 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 pb-20">
            <div className="bg-white rounded-3xl shadow-2xl border border-emerald-200 w-full max-w-sm max-h-[85vh] overflow-y-auto p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 animate-bounce">
                    <Briefcase className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-slate-900">New Job Request!</h4>
                    <p className="text-[11px] text-slate-500">Review client selfie &amp; details before accepting</p>
                  </div>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 shrink-0 ${ownerIsVerified ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                  <Shield className="w-3 h-3" />
                  {ownerIsVerified ? 'Verified' : 'Unverified'}
                </span>
              </div>

              {/* Client Face Selfie + Identity Card */}
              <div className="p-3.5 bg-gradient-to-br from-slate-50 to-emerald-50/40 rounded-2xl border border-slate-200 flex items-center gap-3.5">
                {ownerPhoto ? (
                  <button
                    type="button"
                    onClick={() => {
                      playClickSound();
                      setFullScreenImage(ownerPhoto);
                    }}
                    className="relative group shrink-0 focus:outline-none"
                    title="View client face selfie full screen"
                  >
                    <img
                      src={ownerPhoto}
                      alt={`${seekerIncomingHire.ownerName} face selfie`}
                      className="w-16 h-16 rounded-2xl object-cover border-2 border-white shadow-md group-hover:scale-105 transition-transform"
                    />
                    <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 bg-slate-900/85 text-white text-[9px] font-semibold rounded-full flex items-center gap-0.5 whitespace-nowrap shadow">
                      <Eye className="w-2.5 h-2.5" />
                      View
                    </span>
                  </button>
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-slate-200 text-slate-500 flex items-center justify-center shrink-0 border-2 border-white shadow-sm">
                    <UserIcon className="w-7 h-7" />
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-bold text-sm text-slate-900 truncate">{seekerIncomingHire.ownerName}</p>
                  {seekerIncomingHire.ownerEmail && (
                    <p className="text-[11px] text-slate-600 flex items-center gap-1 truncate">
                      <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                      <span className="truncate">{seekerIncomingHire.ownerEmail}</span>
                    </p>
                  )}
                  <p className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span>~{distKm} km away</span>
                  </p>
                </div>
              </div>

              {/* Gig & Destination Information */}
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-1.5 text-xs">
                <p className="text-slate-700"><strong>Trade:</strong> {seekerIncomingHire.seekerTrade}</p>
                <p className="text-slate-700"><strong>Hourly Rate:</strong> {formatPrice(seekerIncomingHire.rate)}/hr</p>
                <p className="text-slate-600 flex items-center gap-1">
                  <Flag className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                  <span><strong>Destination:</strong> {seekerIncomingHire.destLabel}</span>
                </p>
                {seekerIncomingHire.ownerNotes && (
                  <div className="pt-1.5 mt-1.5 border-t border-slate-200/70">
                    <p className="text-[11px] text-slate-700">
                      <strong>Client Notes:</strong> {seekerIncomingHire.ownerNotes}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex gap-2">
                <button
                  onClick={async () => {
                    playClickSound();
                    try {
                      await apiRequest(`/api/hire-requests/${seekerIncomingHire.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ status: 'declined' })
                      });
                      await syncHireRequests();
                    } catch (err: any) {
                      showToast(err?.message || 'Error declining request.');
                    }
                  }}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
                >
                  Decline
                </button>
                <button
                  onClick={async () => {
                    playClickSound();
                    const center = mapInstanceRef.current?.getCenter();
                    const sLat = userCoords?.lat ?? center?.lat ?? seekerIncomingHire.seekerLat;
                    const sLng = userCoords?.lng ?? center?.lng ?? seekerIncomingHire.seekerLng;
                    try {
                      await apiRequest(`/api/hire-requests/${seekerIncomingHire.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({
                          status: 'accepted',
                          seekerLat: sLat,
                          seekerLng: sLng
                        })
                      });
                      setActiveMenuModal(null);
                      setIsMarketplaceOpen(false);
                      await syncHireRequests();
                      showToast(`Navigating to ${seekerIncomingHire.destLabel}!`);
                    } catch (err: any) {
                      showToast(err?.message || 'Error accepting request.');
                    }
                  }}
                  className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-1.5"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Accept &amp; Navigate</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* CIRCLE LOADING WAITING FOR GIG OWNER TO ACCEPT (APPLICANT) */}
      {applicantActiveGigApp?.status === 'waiting' && !isWaitingGigBoardMinimized && (
        <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 pb-20">
          <div className="relative bg-white rounded-3xl shadow-2xl border border-amber-100 w-full max-w-sm p-6 text-center space-y-4">
            <button
              type="button"
              onClick={() => {
                playClickSound();
                setIsWaitingGigBoardMinimized(true);
              }}
              title="Minimize"
              aria-label="Minimize gig waiting board"
              className="absolute top-3.5 right-3.5 p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors"
            >
              <Minimize2 className="w-4 h-4" />
            </button>
            <div className="relative w-20 h-20 mx-auto flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border-4 border-amber-100" />
              <div className="absolute inset-0 rounded-full border-4 border-amber-500 border-t-transparent animate-spin" />
              {applicantActiveGigApp.ownerAvatar ? (
                <img src={applicantActiveGigApp.ownerAvatar} alt={applicantActiveGigApp.ownerName} className="w-14 h-14 rounded-full object-cover border border-white shadow" />
              ) : (
                <div className="w-14 h-14 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center border border-white shadow">
                  <Zap className="w-7 h-7" />
                </div>
              )}
            </div>
            <div>
              <h4 className="font-bold text-sm text-slate-900">Waiting for {applicantActiveGigApp.ownerName} to accept...</h4>
              <p className="text-xs text-amber-700 font-semibold mt-1">{applicantActiveGigApp.gigTitle} • {formatPrice(applicantActiveGigApp.gigPay)}/hr</p>
              <p className="text-[11px] text-slate-500 mt-1">Once accepted, your live route to {applicantActiveGigApp.gigLocation} will start automatically.</p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  setIsWaitingGigBoardMinimized(true);
                }}
                className="flex-1 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-700 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Minimize</span>
              </button>
              <button
                onClick={async () => {
                  playClickSound();
                  try {
                    await apiRequest(`/api/gig-applications/${applicantActiveGigApp.id}`, {
                      method: 'PATCH',
                      body: JSON.stringify({ status: 'cancelled' })
                    });
                    await syncGigApplications();
                  } catch (err: any) {
                    showToast(err?.message || 'Error withdrawing application.');
                  }
                }}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
              >
                Cancel Request
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MINIMIZED FLOATING GIG WAITING BAR */}
      {applicantActiveGigApp?.status === 'waiting' && isWaitingGigBoardMinimized && (
        <div className="fixed bottom-20 left-4 right-4 z-30 max-w-md mx-auto bg-white/95 backdrop-blur-md border border-amber-200 rounded-2xl shadow-2xl p-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              playClickSound();
              setIsWaitingGigBoardMinimized(false);
            }}
            className="flex items-center gap-3 min-w-0 flex-1 text-left"
          >
            <div className="relative w-10 h-10 shrink-0 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border-2 border-amber-100" />
              <div className="absolute inset-0 rounded-full border-2 border-amber-500 border-t-transparent animate-spin" />
              {applicantActiveGigApp.ownerAvatar ? (
                <img src={applicantActiveGigApp.ownerAvatar} alt={applicantActiveGigApp.ownerName} className="w-7 h-7 rounded-full object-cover" />
              ) : (
                <Zap className="w-4 h-4 text-amber-600" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">
                Waiting for {applicantActiveGigApp.ownerName} to accept...
              </p>
              <p className="text-[10px] text-amber-700 font-semibold truncate">
                {applicantActiveGigApp.gigTitle} • Tap to expand
              </p>
            </div>
          </button>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                playClickSound();
                setIsWaitingGigBoardMinimized(false);
              }}
              title="Expand"
              aria-label="Expand gig waiting board"
              className="p-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={async () => {
                playClickSound();
                try {
                  await apiRequest(`/api/gig-applications/${applicantActiveGigApp.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ status: 'cancelled' })
                  });
                  await syncGigApplications();
                } catch (err: any) {
                  showToast(err?.message || 'Error cancelling application.');
                }
              }}
              title="Cancel Request"
              aria-label="Cancel gig application"
              className="p-2 rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-600 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* INCOMING GIG APPLICATION POPUP FOR GIG OWNER */}
      {ownerIncomingGigApp && (() => {
        const applicantVerif = verificationsList.find(v => v.uid === ownerIncomingGigApp.applicantUid);
        const applicantPhoto = ownerIncomingGigApp.applicantAvatar || applicantVerif?.selfieUrl;
        const applicantIsVerified = ownerIncomingGigApp.applicantVerified ?? (applicantVerif?.status === 'approved');
        const distKm = (
          L.latLng(ownerIncomingGigApp.applicantLat, ownerIncomingGigApp.applicantLng).distanceTo(
            L.latLng(ownerIncomingGigApp.destLat, ownerIncomingGigApp.destLng)
          ) / 1000
        ).toFixed(2);

        return (
          <div className="fixed inset-0 z-40 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 pb-20">
            <div className="bg-white rounded-3xl shadow-2xl border border-amber-200 w-full max-w-sm max-h-[85vh] overflow-y-auto p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 animate-bounce">
                    <Zap className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-slate-900">New Gig Applicant!</h4>
                    <p className="text-[11px] text-slate-500">Review applicant selfie &amp; experience</p>
                  </div>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 shrink-0 ${applicantIsVerified ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                  <Shield className="w-3 h-3" />
                  {applicantIsVerified ? 'Verified' : 'Unverified'}
                </span>
              </div>

              {/* Applicant Face Selfie + Identity Card */}
              <div className="p-3.5 bg-gradient-to-br from-slate-50 to-amber-50/40 rounded-2xl border border-slate-200 flex items-center gap-3.5">
                {applicantPhoto ? (
                  <button
                    type="button"
                    onClick={() => {
                      playClickSound();
                      setFullScreenImage(applicantPhoto);
                    }}
                    className="relative group shrink-0 focus:outline-none"
                    title="View applicant face selfie full screen"
                  >
                    <img
                      src={applicantPhoto}
                      alt={`${ownerIncomingGigApp.applicantName} face selfie`}
                      className="w-16 h-16 rounded-2xl object-cover border-2 border-white shadow-md group-hover:scale-105 transition-transform"
                    />
                    <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 bg-slate-900/85 text-white text-[9px] font-semibold rounded-full flex items-center gap-0.5 whitespace-nowrap shadow">
                      <Eye className="w-2.5 h-2.5" />
                      View
                    </span>
                  </button>
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-slate-200 text-slate-500 flex items-center justify-center shrink-0 border-2 border-white shadow-sm">
                    <UserIcon className="w-7 h-7" />
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-bold text-sm text-slate-900 truncate">{ownerIncomingGigApp.applicantName}</p>
                  {ownerIncomingGigApp.applicantEmail && (
                    <p className="text-[11px] text-slate-600 flex items-center gap-1 truncate">
                      <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                      <span className="truncate">{ownerIncomingGigApp.applicantEmail}</span>
                    </p>
                  )}
                  <p className="text-[11px] text-amber-700 font-semibold flex items-center gap-1">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span>~{distKm} km away</span>
                  </p>
                </div>
              </div>

              {/* Gig & Applicant Information */}
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-1.5 text-xs">
                <p className="text-slate-700"><strong>Gig:</strong> {ownerIncomingGigApp.gigTitle}</p>
                <p className="text-slate-700"><strong>Pay Rate:</strong> {formatPrice(ownerIncomingGigApp.gigPay)}/hr</p>
                <p className="text-slate-600 flex items-center gap-1">
                  <Flag className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                  <span><strong>Location:</strong> {ownerIncomingGigApp.destLabel}</span>
                </p>
                {ownerIncomingGigApp.applicantExperience && (
                  <p className="text-[11px] text-slate-700">
                    <strong>Applicant Exp:</strong> {ownerIncomingGigApp.applicantExperience}
                  </p>
                )}
                {ownerIncomingGigApp.applicantMessage && (
                  <div className="pt-1.5 mt-1.5 border-t border-slate-200/70">
                    <p className="text-[11px] text-slate-700">
                      <strong>Applicant Note:</strong> {ownerIncomingGigApp.applicantMessage}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex gap-2">
                <button
                  onClick={async () => {
                    playClickSound();
                    try {
                      await apiRequest(`/api/gig-applications/${ownerIncomingGigApp.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ status: 'declined' })
                      });
                      await syncGigApplications();
                    } catch (err: any) {
                      showToast(err?.message || 'Error declining applicant.');
                    }
                  }}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
                >
                  Decline
                </button>
                <button
                  onClick={async () => {
                    playClickSound();
                    try {
                      await apiRequest(`/api/gig-applications/${ownerIncomingGigApp.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ status: 'accepted' })
                      });
                      setActiveMenuModal(null);
                      setIsMarketplaceOpen(false);
                      await Promise.all([syncGigApplications(), syncPublicData()]);
                      showToast(`${ownerIncomingGigApp.applicantName} is now navigating to your gig!`);
                    } catch (err: any) {
                      showToast(err?.message || 'Error accepting applicant.');
                    }
                  }}
                  className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-1.5"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Accept &amp; Navigate</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ORGANIZE TO VIEW / BUY MARKETPLACE ITEM MODAL (Mirrors Hire Seeker) */}
      {selectedMarketItemToOrganize && (() => {
        const isOwnItem = Boolean(firebaseUser && selectedMarketItemToOrganize.uid === firebaseUser.uid);
        return (
          <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 pb-20">
            <div className="bg-white rounded-3xl shadow-2xl border border-indigo-200 w-full max-w-sm p-6 text-center space-y-4">
              <img
                src={selectedMarketItemToOrganize.image}
                alt={selectedMarketItemToOrganize.title}
                onClick={() => setFullScreenImage(selectedMarketItemToOrganize.image)}
                className="w-20 h-20 rounded-2xl object-cover mx-auto border-2 border-indigo-400 market-indigo-glow cursor-pointer"
              />
              <div>
                <h4 className="font-bold text-sm text-slate-900">{selectedMarketItemToOrganize.title}</h4>
                <p className="text-xs text-indigo-700 font-semibold mt-0.5">
                  {formatPrice(selectedMarketItemToOrganize.price)} • {selectedMarketItemToOrganize.location}
                </p>
                {selectedMarketItemToOrganize.ownerName && (
                  <p className="text-[11px] text-slate-500 mt-0.5">Seller: {selectedMarketItemToOrganize.ownerName}</p>
                )}
              </div>

              {isOwnItem ? (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-[11px] text-rose-700 font-semibold flex items-center justify-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>You cannot organize to view or buy your own listing.</span>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        playClickSound();
                        setOrganizeIntent('view');
                      }}
                      className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                        organizeIntent === 'view'
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      View Item
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        playClickSound();
                        setOrganizeIntent('buy');
                      }}
                      className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                        organizeIntent === 'buy'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Buy Item
                    </button>
                  </div>

                  <div className="text-left">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Meetup Note for Seller (Optional)</label>
                    <textarea
                      rows={2}
                      maxLength={300}
                      value={organizeMarketNotes}
                      onChange={(e) => setOrganizeMarketNotes(e.target.value)}
                      placeholder="e.g., Ready to head over now to inspect and pick up..."
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                    />
                  </div>
                </>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMarketItemToOrganize(null);
                    setOrganizeMarketNotes('');
                  }}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
                >
                  Back
                </button>
                {!isOwnItem && (
                  <button
                    type="button"
                    disabled={isSubmittingMarketOrder}
                    onClick={async () => {
                      if (!firebaseUser) {
                        showToast('Please sign in via Profile first.');
                        setSelectedMarketItemToOrganize(null);
                        setIsMarketplaceOpen(false);
                        setActiveMenuModal('Profile');
                        return;
                      }
                      if (selectedMarketItemToOrganize.uid === firebaseUser.uid) {
                        showToast('You cannot organize to view or buy your own listing.');
                        setSelectedMarketItemToOrganize(null);
                        return;
                      }
                      playClickSound();
                      setIsSubmittingMarketOrder(true);
                      const mapCenter = mapInstanceRef.current?.getCenter();
                      const buyerLat = userCoords?.lat ?? mapCenter?.lat ?? 40.7128;
                      const buyerLng = userCoords?.lng ?? mapCenter?.lng ?? -74.0060;
                      const buyerPhoto = userVerification?.selfieUrl || userSelfie;

                      try {
                        await apiRequest('/api/marketplace-orders', {
                          method: 'POST',
                          body: JSON.stringify({
                            itemId: selectedMarketItemToOrganize.id,
                            intent: organizeIntent,
                            buyerName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Buyer',
                            buyerEmail: firebaseUser.email || '',
                            buyerAvatar: buyerPhoto,
                            buyerNotes: organizeMarketNotes.trim(),
                            buyerLat,
                            buyerLng
                          })
                        });
                        setSelectedMarketItemToOrganize(null);
                        setOrganizeMarketNotes('');
                        setIsMarketplaceOpen(false);
                        setActiveMenuModal(null);
                        if (notifPermission === 'default' && offlineAlertsEnabled) {
                          openPushConsentPrompt();
                        }
                        await syncMarketplaceOrders();
                      } catch (err: any) {
                        showToast(err?.message || 'Error sending meetup request.');
                      } finally {
                        setIsSubmittingMarketOrder(false);
                      }
                    }}
                    className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-indigo-600/20 flex items-center justify-center gap-1.5"
                  >
                    {isSubmittingMarketOrder ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                    <span>Send Request</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* CIRCLE LOADING WAITING FOR SELLER TO ACCEPT (BUYER) */}
      {buyerActiveMarketOrder?.status === 'waiting' && !isWaitingMarketBoardMinimized && (
        <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 pb-20">
          <div className="relative bg-white rounded-3xl shadow-2xl border border-indigo-100 w-full max-w-sm p-6 text-center space-y-4">
            <button
              type="button"
              onClick={() => {
                playClickSound();
                setIsWaitingMarketBoardMinimized(true);
              }}
              title="Minimize"
              aria-label="Minimize marketplace waiting board"
              className="absolute top-3.5 right-3.5 p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors"
            >
              <Minimize2 className="w-4 h-4" />
            </button>
            <div className="relative w-20 h-20 mx-auto flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border-4 border-indigo-100" />
              <div className="absolute inset-0 rounded-full border-4 border-indigo-500 border-t-transparent animate-spin" />
              <img
                src={buyerActiveMarketOrder.sellerAvatar || buyerActiveMarketOrder.itemImage}
                alt={buyerActiveMarketOrder.sellerName}
                className="w-14 h-14 rounded-full object-cover border border-white shadow"
              />
            </div>
            <div>
              <h4 className="font-bold text-sm text-slate-900">Waiting for {buyerActiveMarketOrder.sellerName} to accept...</h4>
              <p className="text-xs text-indigo-700 font-semibold mt-1">
                {buyerActiveMarketOrder.intent === 'buy' ? 'Buying' : 'Viewing'}: {buyerActiveMarketOrder.itemTitle} • {formatPrice(buyerActiveMarketOrder.itemPrice)}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Once accepted, your live route to {buyerActiveMarketOrder.itemLocation} will start automatically.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  setIsWaitingMarketBoardMinimized(true);
                }}
                className="flex-1 py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Minimize</span>
              </button>
              <button
                onClick={async () => {
                  playClickSound();
                  try {
                    await apiRequest(`/api/marketplace-orders/${buyerActiveMarketOrder.id}`, {
                      method: 'PATCH',
                      body: JSON.stringify({ status: 'cancelled' })
                    });
                    await syncMarketplaceOrders();
                  } catch (err: any) {
                    showToast(err?.message || 'Error cancelling request.');
                  }
                }}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
              >
                Cancel Request
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MINIMIZED FLOATING MARKETPLACE WAITING BAR */}
      {buyerActiveMarketOrder?.status === 'waiting' && isWaitingMarketBoardMinimized && (
        <div className="fixed bottom-20 left-4 right-4 z-30 max-w-md mx-auto bg-white/95 backdrop-blur-md border border-indigo-200 rounded-2xl shadow-2xl p-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              playClickSound();
              setIsWaitingMarketBoardMinimized(false);
            }}
            className="flex items-center gap-3 min-w-0 flex-1 text-left"
          >
            <div className="relative w-10 h-10 shrink-0 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border-2 border-indigo-100" />
              <div className="absolute inset-0 rounded-full border-2 border-indigo-500 border-t-transparent animate-spin" />
              <img
                src={buyerActiveMarketOrder.sellerAvatar || buyerActiveMarketOrder.itemImage}
                alt={buyerActiveMarketOrder.sellerName}
                className="w-7 h-7 rounded-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">
                Waiting for {buyerActiveMarketOrder.sellerName} to accept...
              </p>
              <p className="text-[10px] text-indigo-700 font-semibold truncate">
                {buyerActiveMarketOrder.itemTitle} • Tap to expand
              </p>
            </div>
          </button>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                playClickSound();
                setIsWaitingMarketBoardMinimized(false);
              }}
              title="Expand"
              aria-label="Expand marketplace waiting board"
              className="p-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={async () => {
                playClickSound();
                try {
                  await apiRequest(`/api/marketplace-orders/${buyerActiveMarketOrder.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ status: 'cancelled' })
                  });
                  await syncMarketplaceOrders();
                } catch (err: any) {
                  showToast(err?.message || 'Error cancelling request.');
                }
              }}
              title="Cancel Request"
              aria-label="Cancel marketplace request"
              className="p-2 rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-600 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* INCOMING VIEW / BUY REQUEST POPUP FOR SELLER */}
      {sellerIncomingMarketOrder && (() => {
        const buyerVerif = verificationsList.find(v => v.uid === sellerIncomingMarketOrder.buyerUid);
        const buyerPhoto = sellerIncomingMarketOrder.buyerAvatar || buyerVerif?.selfieUrl;
        const buyerIsVerified = sellerIncomingMarketOrder.buyerVerified ?? (buyerVerif?.status === 'approved');
        const distKm = (
          L.latLng(sellerIncomingMarketOrder.buyerLat, sellerIncomingMarketOrder.buyerLng).distanceTo(
            L.latLng(sellerIncomingMarketOrder.destLat, sellerIncomingMarketOrder.destLng)
          ) / 1000
        ).toFixed(2);

        return (
          <div className="fixed inset-0 z-40 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 pb-20">
            <div className="bg-white rounded-3xl shadow-2xl border border-indigo-200 w-full max-w-sm max-h-[85vh] overflow-y-auto p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0 animate-bounce">
                    <Store className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-slate-900">
                      New {sellerIncomingMarketOrder.intent === 'buy' ? 'Buy' : 'Viewing'} Request!
                    </h4>
                    <p className="text-[11px] text-slate-500">Review buyer selfie &amp; meetup details</p>
                  </div>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 shrink-0 ${buyerIsVerified ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                  <Shield className="w-3 h-3" />
                  {buyerIsVerified ? 'Verified' : 'Unverified'}
                </span>
              </div>

              {/* Buyer Face Selfie + Identity Card */}
              <div className="p-3.5 bg-gradient-to-br from-slate-50 to-indigo-50/40 rounded-2xl border border-slate-200 flex items-center gap-3.5">
                {buyerPhoto ? (
                  <button
                    type="button"
                    onClick={() => {
                      playClickSound();
                      setFullScreenImage(buyerPhoto);
                    }}
                    className="relative group shrink-0 focus:outline-none"
                    title="View buyer face selfie full screen"
                  >
                    <img
                      src={buyerPhoto}
                      alt={`${sellerIncomingMarketOrder.buyerName} face selfie`}
                      className="w-16 h-16 rounded-2xl object-cover border-2 border-white shadow-md group-hover:scale-105 transition-transform"
                    />
                    <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 bg-slate-900/85 text-white text-[9px] font-semibold rounded-full flex items-center gap-0.5 whitespace-nowrap shadow">
                      <Eye className="w-2.5 h-2.5" />
                      View
                    </span>
                  </button>
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-slate-200 text-slate-500 flex items-center justify-center shrink-0 border-2 border-white shadow-sm">
                    <UserIcon className="w-7 h-7" />
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-bold text-sm text-slate-900 truncate">{sellerIncomingMarketOrder.buyerName}</p>
                  {sellerIncomingMarketOrder.buyerEmail && (
                    <p className="text-[11px] text-slate-600 flex items-center gap-1 truncate">
                      <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                      <span className="truncate">{sellerIncomingMarketOrder.buyerEmail}</span>
                    </p>
                  )}
                  <p className="text-[11px] text-indigo-700 font-semibold flex items-center gap-1">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span>~{distKm} km away</span>
                  </p>
                </div>
              </div>

              {/* Item & Request Details */}
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-1.5 text-xs">
                <div className="flex items-center gap-2.5 pb-1">
                  <img src={sellerIncomingMarketOrder.itemImage} alt={sellerIncomingMarketOrder.itemTitle} className="w-10 h-10 rounded-xl object-cover shrink-0 border border-slate-200" />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-slate-900 truncate">{sellerIncomingMarketOrder.itemTitle}</p>
                    <p className="text-[11px] text-indigo-700 font-semibold">{formatPrice(sellerIncomingMarketOrder.itemPrice)}</p>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                    sellerIncomingMarketOrder.intent === 'buy' ? 'bg-emerald-100 text-emerald-700' : 'bg-indigo-100 text-indigo-700'
                  }`}>
                    {sellerIncomingMarketOrder.intent === 'buy' ? 'Buy' : 'View'}
                  </span>
                </div>
                <p className="text-slate-600 flex items-center gap-1">
                  <Flag className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                  <span><strong>Pickup Area:</strong> {sellerIncomingMarketOrder.destLabel}</span>
                </p>
                {sellerIncomingMarketOrder.buyerNotes && (
                  <div className="pt-1.5 mt-1.5 border-t border-slate-200/70">
                    <p className="text-[11px] text-slate-700">
                      <strong>Buyer Note:</strong> {sellerIncomingMarketOrder.buyerNotes}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex gap-2">
                <button
                  onClick={async () => {
                    playClickSound();
                    try {
                      await apiRequest(`/api/marketplace-orders/${sellerIncomingMarketOrder.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ status: 'declined' })
                      });
                      await syncMarketplaceOrders();
                    } catch (err: any) {
                      showToast(err?.message || 'Error declining request.');
                    }
                  }}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
                >
                  Decline
                </button>
                <button
                  onClick={async () => {
                    playClickSound();
                    try {
                      await apiRequest(`/api/marketplace-orders/${sellerIncomingMarketOrder.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ status: 'accepted' })
                      });
                      setActiveMenuModal(null);
                      setIsMarketplaceOpen(false);
                      await Promise.all([syncMarketplaceOrders(), syncPublicData()]);
                      showToast(`${sellerIncomingMarketOrder.buyerName} is now navigating to your item!`);
                    } catch (err: any) {
                      showToast(err?.message || 'Error accepting request.');
                    }
                  }}
                  className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-1.5"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Accept &amp; Navigate</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* CANCEL NAVIGATION WITH REQUIRED REASON MODAL */}
      {cancelNavTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-rose-200 w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-bold text-sm text-slate-900">Cancel Navigation</h4>
                  <p className="text-[11px] text-slate-500">
                    Share a reason with {firebaseUser?.uid === cancelNavTarget.ownerUid ? cancelNavTarget.workerName : cancelNavTarget.ownerName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCancelNavTarget(null)}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {cancelReasonError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-[11px] text-rose-700">
                {cancelReasonError}
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              {['Traffic or heavy delay', 'Wrong address', 'Emergency came up', 'Schedule changed', 'No longer needed'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    playClickSound();
                    setCancelReasonText(preset);
                    setCancelReasonError('');
                  }}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                    cancelReasonText === preset
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Reason for cancelling *
              </label>
              <textarea
                rows={3}
                maxLength={300}
                value={cancelReasonText}
                onChange={(e) => {
                  setCancelReasonText(e.target.value);
                  if (cancelReasonError) setCancelReasonError('');
                }}
                placeholder="Explain why you need to cancel..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500 resize-none"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCancelNavTarget(null)}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
              >
                Keep Navigating
              </button>
              <button
                type="button"
                disabled={isCancellingNav}
                onClick={async () => {
                  const trimmed = cancelReasonText.trim();
                  if (trimmed.length < 3) {
                    setCancelReasonError('Please give a brief reason before cancelling.');
                    return;
                  }
                  if (!firebaseUser) return;
                  playClickSound();
                  setIsCancellingNav(true);
                  const isOwner = firebaseUser.uid === cancelNavTarget.ownerUid;
                  const actorName =
                    firebaseUser.displayName ||
                    firebaseUser.email?.split('@')[0] ||
                    (isOwner ? cancelNavTarget.ownerName : cancelNavTarget.workerName);
                  const endpoint =
                    cancelNavTarget.kind === 'hire'
                      ? `/api/hire-requests/${cancelNavTarget.id}`
                      : cancelNavTarget.kind === 'gig'
                        ? `/api/gig-applications/${cancelNavTarget.id}`
                        : `/api/marketplace-orders/${cancelNavTarget.id}`;
                  try {
                    await apiRequest(endpoint, {
                      method: 'PATCH',
                      body: JSON.stringify({
                        status: 'cancelled',
                        cancelReason: trimmed.slice(0, 300),
                        cancelledByName: actorName
                      })
                    });
                    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                      window.speechSynthesis.cancel();
                    }
                    setCancelNavTarget(null);
                    setCancelReasonText('');
                    await Promise.all([syncHireRequests(), syncGigApplications(), syncMarketplaceOrders(), syncPublicData()]);
                    showToast('Navigation cancelled and reason sent.');
                  } catch (err: any) {
                    showToast(err?.message || 'Error cancelling navigation.');
                  } finally {
                    setIsCancellingNav(false);
                  }
                }}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-rose-600/20 flex items-center justify-center gap-1.5"
              >
                {isCancellingNav ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                <span>Confirm Cancel</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CANCELLATION REASON NOTIFICATION MODAL FOR OTHER PARTY (SEEKER, GIG OR MARKETPLACE) */}
      {(cancelledNavNotice || cancelledGigAppNotice || cancelledMarketOrderNotice) && (() => {
        const notice = cancelledNavNotice
          ? {
              kind: 'hire' as const,
              id: cancelledNavNotice.id,
              actorName: cancelledNavNotice.cancelledByName || (cancelledNavNotice.cancelledByRole === 'owner' ? cancelledNavNotice.ownerName : cancelledNavNotice.seekerName),
              roleLabel: cancelledNavNotice.cancelledByRole === 'owner' ? 'Client' : 'Seeker',
              reason: cancelledNavNotice.cancelReason
            }
          : cancelledGigAppNotice
            ? {
                kind: 'gig' as const,
                id: cancelledGigAppNotice.id,
                actorName: cancelledGigAppNotice.cancelledByName || (cancelledGigAppNotice.cancelledByRole === 'owner' ? cancelledGigAppNotice.ownerName : cancelledGigAppNotice.applicantName),
                roleLabel: cancelledGigAppNotice.cancelledByRole === 'owner' ? 'Gig Owner' : 'Applicant',
                reason: cancelledGigAppNotice.cancelReason
              }
            : {
                kind: 'market' as const,
                id: cancelledMarketOrderNotice!.id,
                actorName: cancelledMarketOrderNotice!.cancelledByName || (cancelledMarketOrderNotice!.cancelledByRole === 'seller' ? cancelledMarketOrderNotice!.sellerName : cancelledMarketOrderNotice!.buyerName),
                roleLabel: cancelledMarketOrderNotice!.cancelledByRole === 'seller' ? 'Seller' : 'Buyer',
                reason: cancelledMarketOrderNotice!.cancelReason
              };

        return (
          <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-rose-200 w-full max-w-sm p-6 text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
                <AlertTriangle className="w-7 h-7" />
              </div>
              <div>
                <h4 className="font-bold text-base text-slate-900">Navigation Cancelled</h4>
                <p className="text-xs text-slate-600 mt-1">
                  <strong>{notice.actorName}</strong> ({notice.roleLabel}) cancelled the trip.
                </p>
              </div>
              <div className="p-3 bg-rose-50 border border-rose-100 rounded-2xl text-left">
                <p className="text-[10px] font-bold uppercase tracking-wider text-rose-700 mb-1">Reason Provided</p>
                <p className="text-xs text-slate-800">{notice.reason}</p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  playClickSound();
                  const endpoint =
                    notice.kind === 'hire'
                      ? `/api/hire-requests/${notice.id}`
                      : notice.kind === 'gig'
                        ? `/api/gig-applications/${notice.id}`
                        : `/api/marketplace-orders/${notice.id}`;
                  try {
                    await apiRequest(endpoint, {
                      method: 'PATCH',
                      body: JSON.stringify({ cancelAcknowledged: true })
                    });
                    await (notice.kind === 'hire'
                      ? syncHireRequests()
                      : notice.kind === 'gig'
                        ? syncGigApplications()
                        : syncMarketplaceOrders());
                  } catch (err: any) {
                    showToast(err?.message || 'Error acknowledging cancellation.');
                  }
                }}
                className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold"
              >
                Got It
              </button>
            </div>
          </div>
        );
      })()}

      {/* OWNER / SELLER STAR RATING MODAL (SEEKER, GIG OR MARKETPLACE) */}
      {ratingModalTarget && firebaseUser?.uid === ratingModalTarget.ownerUid && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-sm p-6 text-center space-y-4">
            <img src={ratingModalTarget.workerAvatar} alt={ratingModalTarget.workerName} className="w-16 h-16 rounded-full object-cover mx-auto border-2 border-emerald-400 seeker-green-glow" />
            <div>
              <h4 className="font-bold text-base text-slate-900">Rate {ratingModalTarget.workerName}</h4>
              <p className="text-xs text-slate-500 mt-1">
                {ratingModalTarget.kind === 'market'
                  ? 'Select a star rating to complete this meetup.'
                  : 'Select a star rating to mark this gig as completed.'}
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 py-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => {
                    playClickSound();
                    setSelectedStarRating(star);
                  }}
                  className="p-1 transform hover:scale-125 transition-transform"
                >
                  <Star className={`w-8 h-8 ${star <= selectedStarRating ? 'fill-amber-400 text-amber-400 drop-shadow' : 'text-slate-300'}`} />
                </button>
              ))}
            </div>
            <p className="text-xs font-bold text-amber-600">{selectedStarRating} out of 5 Stars</p>
            {ratingModalTarget.kind === 'market' && (
              <label className="flex items-center justify-center gap-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ratingMarkSold}
                  onChange={(e) => setRatingMarkSold(e.target.checked)}
                  className="rounded text-indigo-600 focus:ring-indigo-500"
                />
                <span className="font-medium">Mark listing as Sold</span>
              </label>
            )}
            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setRatingModalTarget(null)}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
              >
                Back
              </button>
              <button
                disabled={isSubmittingRating}
                onClick={async () => {
                  if (firebaseUser?.uid !== ratingModalTarget.ownerUid) return;
                  playClickSound();
                  setIsSubmittingRating(true);
                  const endpoint =
                    ratingModalTarget.kind === 'hire'
                      ? `/api/hire-requests/${ratingModalTarget.id}`
                      : ratingModalTarget.kind === 'gig'
                        ? `/api/gig-applications/${ratingModalTarget.id}`
                        : `/api/marketplace-orders/${ratingModalTarget.id}`;
                  try {
                    await apiRequest(endpoint, {
                      method: 'PATCH',
                      body: JSON.stringify({
                        status: 'completed',
                        rating: selectedStarRating,
                        ...(ratingModalTarget.kind === 'market' ? { markSold: ratingMarkSold } : {})
                      })
                    });
                    await Promise.all([syncHireRequests(), syncGigApplications(), syncMarketplaceOrders(), syncPublicData()]);
                    setOwnerCongratsData({
                      kind: ratingModalTarget.kind,
                      seekerName: ratingModalTarget.workerName,
                      rating: selectedStarRating
                    });
                    setRatingModalTarget(null);
                    playNotificationBellSound();
                  } catch (err: any) {
                    showToast(err?.message || 'Error submitting rating.');
                  } finally {
                    setIsSubmittingRating(false);
                  }
                }}
                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-1.5"
              >
                {isSubmittingRating ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                <span>Submit Rating</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* OWNER / SELLER CONGRATULATIONS MODAL */}
      {ownerCongratsData && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-emerald-200 w-full max-w-sm p-6 text-center space-y-4">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto animate-bounce">
              <CheckCircle className="w-10 h-10" />
            </div>
            <div>
              <h4 className="font-bold text-lg text-slate-900">Congratulations!</h4>
              <p className="text-xs text-slate-600 mt-1">
                Thank you for completing the {ownerCongratsData.kind === 'market' ? 'meetup' : 'gig'} and giving <strong>{ownerCongratsData.seekerName}</strong> a <strong>{ownerCongratsData.rating}-Star</strong> rating!
              </p>
            </div>
            <div className="flex justify-center gap-1.5 py-1">
              {[1, 2, 3, 4, 5].map((s) => (
                <Star
                  key={s}
                  style={{ animationDelay: `${s * 90}ms` }}
                  className={`w-7 h-7 animate-star-pop ${s <= ownerCongratsData.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-200'}`}
                />
              ))}
            </div>
            <button
              onClick={() => {
                playClickSound();
                setOwnerCongratsData(null);
              }}
              className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow-md"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* ANIMATED CONGRATULATIONS POPUP WITH STAR RATING (SEEKER, GIG APPLICANT OR BUYER) */}
      {(seekerCompletedCelebration || applicantCompletedGigCelebration || buyerCompletedMarketCelebration) && (() => {
        const celebration = seekerCompletedCelebration
          ? {
              kind: 'hire' as const,
              id: seekerCompletedCelebration.id,
              ownerName: seekerCompletedCelebration.ownerName,
              jobLabel: seekerCompletedCelebration.seekerTrade,
              rating: seekerCompletedCelebration.rating || 5
            }
          : applicantCompletedGigCelebration
            ? {
                kind: 'gig' as const,
                id: applicantCompletedGigCelebration.id,
                ownerName: applicantCompletedGigCelebration.ownerName,
                jobLabel: applicantCompletedGigCelebration.gigTitle,
                rating: applicantCompletedGigCelebration.rating || 5
              }
            : {
                kind: 'market' as const,
                id: buyerCompletedMarketCelebration!.id,
                ownerName: buyerCompletedMarketCelebration!.sellerName,
                jobLabel: buyerCompletedMarketCelebration!.itemTitle,
                rating: buyerCompletedMarketCelebration!.rating || 5
              };

        return (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md flex items-center justify-center p-4">
            <div className="relative bg-gradient-to-b from-white to-amber-50/40 rounded-3xl shadow-2xl border-2 border-amber-200 w-full max-w-sm p-6 text-center space-y-4 overflow-hidden">
              <div className="relative w-20 h-20 rounded-full bg-gradient-to-br from-amber-300 to-amber-500 text-white flex items-center justify-center mx-auto shadow-xl animate-bounce">
                <Trophy className="w-10 h-10 drop-shadow" />
                <Sparkles className="w-5 h-5 text-amber-200 absolute -top-1 -right-1 animate-pulse" />
              </div>
              <div>
                <h4 className="font-extrabold text-lg text-slate-900">
                  {celebration.kind === 'market' ? 'Congratulations! Meetup Completed!' : 'Congratulations! Gig Completed!'}
                </h4>
                <p className="text-xs text-slate-600 mt-1">
                  <strong>{celebration.ownerName}</strong> marked your <strong>{celebration.jobLabel}</strong>{' '}
                  {celebration.kind === 'market' ? 'meetup' : 'gig'} complete and rewarded you:
                </p>
              </div>
              <div className="flex justify-center gap-2 py-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    style={{ animationDelay: `${star * 120}ms` }}
                    className={`w-9 h-9 animate-star-pop ${
                      star <= celebration.rating
                        ? 'fill-amber-400 text-amber-400 drop-shadow-[0_4px_10px_rgba(251,191,36,0.65)]'
                        : 'text-slate-200'
                    }`}
                  />
                ))}
              </div>
              <div className="inline-block px-4 py-1.5 bg-amber-100 text-amber-900 rounded-full text-xs font-extrabold">
                {celebration.rating}.0 Star Rating Earned!
              </div>
              <button
                onClick={async () => {
                  playClickSound();
                  const endpoint =
                    celebration.kind === 'hire'
                      ? `/api/hire-requests/${celebration.id}`
                      : celebration.kind === 'gig'
                        ? `/api/gig-applications/${celebration.id}`
                        : `/api/marketplace-orders/${celebration.id}`;
                  const payload =
                    celebration.kind === 'hire'
                      ? { seekerAcknowledged: true }
                      : celebration.kind === 'gig'
                        ? { applicantAcknowledged: true }
                        : { buyerAcknowledged: true };
                  try {
                    await apiRequest(endpoint, {
                      method: 'PATCH',
                      body: JSON.stringify(payload)
                    });
                    await (celebration.kind === 'hire'
                      ? syncHireRequests()
                      : celebration.kind === 'gig'
                        ? syncGigApplications()
                        : syncMarketplaceOrders());
                  } catch (err: any) {
                    showToast(err?.message || 'Error dismissing celebration.');
                  }
                }}
                className="w-full py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-emerald-600/25"
              >
                Awesome, Continue!
              </button>
            </div>
          </div>
        );
      })()}

      {/* FULL SCREEN MARKETPLACE ITEM VIEWER (MAP CLICK OR GRID CLICK) */}
      {fullScreenMarketItem && (() => {
        const isOwnItem = Boolean(firebaseUser && fullScreenMarketItem.uid === firebaseUser.uid);
        const isSold = fullScreenMarketItem.status === 'sold';
        const isReserved = fullScreenMarketItem.status === 'reserved';
        const sellerSelfie =
          fullScreenMarketItem.ownerAvatar ||
          verificationsList.find(v => v.uid === fullScreenMarketItem.uid)?.selfieUrl;
        const galleryImages =
          fullScreenMarketItem.images && fullScreenMarketItem.images.length > 0
            ? fullScreenMarketItem.images
            : [fullScreenMarketItem.image];
        const safePhotoIndex = Math.min(fullScreenMarketPhotoIndex, galleryImages.length - 1);
        const activePhotoUrl = galleryImages[safePhotoIndex] || fullScreenMarketItem.image;

        const handleOpenOrganize = (intent: 'view' | 'buy') => {
          if (!firebaseUser) {
            showToast('Please sign in via Profile to organize viewing or buying.');
            setFullScreenMarketItem(null);
            setIsMarketplaceOpen(false);
            setActiveMenuModal('Profile');
            return;
          }
          if (fullScreenMarketItem.uid === firebaseUser.uid) {
            showToast('You cannot organize to view or buy your own listing.');
            return;
          }
          if (!canUseApp) {
            showToast('Please submit your ID verification in Profile before organizing a meetup. (Pending review takes up to 24h, with immediate access upon submitting!)');
            setFullScreenMarketItem(null);
            setIsMarketplaceOpen(false);
            setActiveMenuModal('Profile');
            return;
          }
          playClickSound();
          const targetItem = fullScreenMarketItem;
          setFullScreenMarketItem(null);
          setOrganizeIntent(intent);
          setOrganizeMarketNotes('');
          setSelectedMarketItemToOrganize(targetItem);
        };

        return (
          <div className="fixed inset-0 z-50 bg-black/92 backdrop-blur-md flex flex-col items-center justify-center p-4 overflow-y-auto">
            <div className="relative w-full max-w-2xl max-h-[94vh] flex flex-col items-center gap-3">
              <div className="w-full flex items-center justify-between text-white">
                <div className="flex items-center gap-2">
                  <span className="px-3 py-1 bg-indigo-600 text-white text-xs font-bold rounded-full">
                    {fullScreenMarketItem.category}
                  </span>
                  <span className="px-3 py-1 bg-white/15 text-white text-xs font-bold rounded-full">
                    {formatPrice(fullScreenMarketItem.price)}
                  </span>
                  {galleryImages.length > 1 && (
                    <span className="px-2.5 py-1 bg-white/15 text-white text-xs font-semibold rounded-full">
                      {safePhotoIndex + 1} / {galleryImages.length}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    playClickSound();
                    setFullScreenMarketItem(null);
                  }}
                  className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
                  aria-label="Close full screen item view"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="relative w-full flex flex-col items-center gap-2">
                <div className="relative w-full flex items-center justify-center">
                  <img
                    src={activePhotoUrl}
                    alt={`${fullScreenMarketItem.title} photo ${safePhotoIndex + 1}`}
                    className="max-w-full max-h-[44vh] object-contain rounded-2xl shadow-2xl border border-white/20 bg-slate-900"
                  />
                  {galleryImages.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          playClickSound();
                          setFullScreenMarketPhotoIndex((prev) => (prev - 1 + galleryImages.length) % galleryImages.length);
                        }}
                        aria-label="Previous photo"
                        className="absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/60 hover:bg-black/80 text-white border border-white/20 shadow-lg"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          playClickSound();
                          setFullScreenMarketPhotoIndex((prev) => (prev + 1) % galleryImages.length);
                        }}
                        aria-label="Next photo"
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/60 hover:bg-black/80 text-white border border-white/20 shadow-lg"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                    </>
                  )}
                </div>

                {galleryImages.length > 1 && (
                  <div className="flex items-center justify-center gap-2">
                    {galleryImages.map((imgUrl, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          playClickSound();
                          setFullScreenMarketPhotoIndex(idx);
                        }}
                        className={`w-12 h-12 rounded-xl overflow-hidden border-2 transition-all ${
                          idx === safePhotoIndex ? 'border-indigo-400 scale-105 shadow-lg' : 'border-white/25 opacity-65 hover:opacity-100'
                        }`}
                        aria-label={`View photo ${idx + 1}`}
                      >
                        <img src={imgUrl} alt={`Thumbnail ${idx + 1}`} className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="w-full bg-white rounded-3xl p-4 sm:p-5 shadow-2xl space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-bold text-base text-slate-900 truncate">{fullScreenMarketItem.title}</h3>
                    <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <span className="truncate">{fullScreenMarketItem.location}</span>
                    </p>
                  </div>
                  <span className="text-base font-extrabold text-indigo-600 shrink-0">
                    {formatPrice(fullScreenMarketItem.price)}
                  </span>
                </div>

                {fullScreenMarketItem.description && (
                  <p className="text-xs text-slate-600 bg-slate-50 rounded-2xl p-2.5 border border-slate-100">
                    {fullScreenMarketItem.description}
                  </p>
                )}

                <div className="flex items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {sellerSelfie ? (
                      <img
                        src={sellerSelfie}
                        alt={fullScreenMarketItem.ownerName || 'Seller'}
                        className="w-9 h-9 rounded-full object-cover border-2 border-indigo-400 shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
                        <UserIcon className="w-4 h-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-[10px] text-slate-400 font-medium">Posted by</p>
                      <p className="text-xs font-bold text-slate-900 truncate">{fullScreenMarketItem.ownerName || 'Seller'}</p>
                    </div>
                  </div>

                  {!isSold && typeof fullScreenMarketItem.lat === 'number' && typeof fullScreenMarketItem.lng === 'number' && (
                    <button
                      type="button"
                      onClick={() => {
                        playClickSound();
                        setFullScreenMarketItem(null);
                        setIsMarketplaceOpen(false);
                        if (mapInstanceRef.current) {
                          mapInstanceRef.current.setView([fullScreenMarketItem.lat!, fullScreenMarketItem.lng!], 16, { animate: true });
                        }
                      }}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1 shrink-0"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Map</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  {isOwnItem ? (
                    <div className="flex items-center gap-2 w-full">
                      <button
                        type="button"
                        onClick={() => {
                          setFullScreenMarketItem(null);
                          openEditMarketModal(fullScreenMarketItem);
                        }}
                        className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-indigo-600/25 flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                        <span>Edit Listing</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFullScreenMarketItem(null);
                          setDeleteConfirmTarget({
                            type: 'market',
                            id: fullScreenMarketItem.id,
                            title: fullScreenMarketItem.title
                          });
                        }}
                        className="py-2.5 px-4 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>Delete</span>
                      </button>
                    </div>
                  ) : isSold ? (
                    <span className="flex-1 py-2.5 bg-slate-100 text-slate-600 rounded-xl text-xs font-bold text-center">
                      Item Sold
                    </span>
                  ) : isReserved ? (
                    <span className="flex-1 py-2.5 bg-amber-50 text-amber-700 border border-amber-200 rounded-xl text-xs font-bold text-center">
                      Meetup Currently In Progress
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleOpenOrganize('view')}
                        className="flex-1 py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
                      >
                        <Eye className="w-4 h-4" />
                        <span>Organize to View</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenOrganize('buy')}
                        className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-indigo-600/25 flex items-center justify-center gap-1.5"
                      >
                        <Navigation className="w-4 h-4" />
                        <span>Organize to Buy</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* FULL SCREEN IMAGE VIEWER MODAL */}
      {fullScreenImage && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
          <div className="relative max-w-4xl max-h-[90vh] flex flex-col items-center">
            <button
              onClick={() => setFullScreenImage(null)}
              className="absolute -top-12 right-0 p-2 text-white hover:text-gray-300"
            >
              <X className="w-8 h-8" />
            </button>
            <img src={fullScreenImage} alt="Full Screen View" className="max-w-full max-h-[80vh] object-contain rounded-2xl shadow-2xl border border-white/20" />
          </div>
        </div>
      )}

      {/* EDIT SEEKER PROFILE MODAL */}
      {editingSeeker && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-md p-6 space-y-4 animate-in fade-in zoom-in duration-200 max-h-[88vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 shrink-0">
              <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
                <Pencil className="w-5 h-5 text-emerald-600" />
                <span>Edit Seeker Profile</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  setEditingSeeker(null);
                  setSeekerEditError('');
                }}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3.5 pr-1 text-xs">
              {seekerEditError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{seekerEditError}</span>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Full Name / Display Name *</label>
                <input
                  type="text"
                  value={editSeekerName}
                  onChange={(e) => setEditSeekerName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Work Trade *</label>
                <select
                  value={editSeekerTrade}
                  onChange={(e) => {
                    setEditSeekerTrade(e.target.value);
                    if (!editSeekerRole || WORK_TRADES.includes(editSeekerRole)) {
                      setEditSeekerRole(e.target.value);
                    }
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                >
                  <option value="">Select a trade...</option>
                  {WORK_TRADES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Specialized Role / Sub-title</label>
                <input
                  type="text"
                  value={editSeekerRole}
                  onChange={(e) => setEditSeekerRole(e.target.value)}
                  placeholder="e.g. Master Electrician & Smart Home Specialist"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Hourly Rate ({activeCurrency.symbol}/hr) *</label>
                  <input
                    type="number"
                    min="1"
                    value={editSeekerRate}
                    onChange={(e) => setEditSeekerRate(e.target.value)}
                    placeholder="25"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Location / Service Area *</label>
                  <input
                    type="text"
                    value={editSeekerLocation}
                    onChange={(e) => setEditSeekerLocation(e.target.value)}
                    placeholder="e.g. Manhattan & Brooklyn"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Work Experience Summary</label>
                <textarea
                  rows={2}
                  value={editSeekerExperience}
                  onChange={(e) => setEditSeekerExperience(e.target.value)}
                  placeholder="Summary of your past jobs, skills, or projects..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">References / Contacts</label>
                <textarea
                  rows={2}
                  value={editSeekerReference}
                  onChange={(e) => setEditSeekerReference(e.target.value)}
                  placeholder="Client references or supervisor contacts..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-3 border-t border-slate-100 shrink-0">
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  setEditingSeeker(null);
                  setSeekerEditError('');
                }}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmittingSeekerEdit}
                onClick={handleSaveSeekerEdit}
                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-600/20 flex items-center justify-center gap-1.5"
              >
                {isSubmittingSeekerEdit ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                <span>Save Changes</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EDIT GIG MODAL */}
      {editingGig && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-md p-6 space-y-4 animate-in fade-in zoom-in duration-200 max-h-[88vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 shrink-0">
              <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
                <Pencil className="w-5 h-5 text-amber-500" />
                <span>Edit GiG</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  setEditingGig(null);
                  setGigEditError('');
                }}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1 text-xs">
              {gigEditError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{gigEditError}</span>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Gig Title *</label>
                <input
                  type="text"
                  value={editGigTitle}
                  onChange={(e) => setEditGigTitle(e.target.value)}
                  placeholder="e.g. Electrical Panel Upgrade"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Company / Host *</label>
                  <input
                    type="text"
                    value={editGigCompany}
                    onChange={(e) => setEditGigCompany(e.target.value)}
                    placeholder="e.g. Apex Electrical"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Pay Rate ({activeCurrency.symbol}/hr) *</label>
                  <input
                    type="number"
                    min="1"
                    value={editGigPay}
                    onChange={(e) => setEditGigPay(e.target.value)}
                    placeholder="35"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Location *</label>
                <input
                  type="text"
                  value={editGigLocation}
                  onChange={(e) => setEditGigLocation(e.target.value)}
                  placeholder="e.g. Downtown Metro"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Experience Needed</label>
                  <select
                    value={editGigExpNeeded}
                    onChange={(e) => setEditGigExpNeeded(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 font-medium"
                  >
                    <option value="">General / None</option>
                    <option value="Entry Level">Entry Level</option>
                    <option value="Specialized">Specialized</option>
                    <option value="Licensed Journeyman">Licensed Journeyman</option>
                    <option value="Master / Expert">Master / Expert</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Years of Exp</label>
                  <input
                    type="text"
                    value={editGigExpYears}
                    onChange={(e) => setEditGigExpYears(e.target.value)}
                    placeholder="e.g. 2+ years"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Gig Schedule</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEditGigScheduleType('immediately')}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                      editGigScheduleType === 'immediately' ? 'bg-amber-500 text-white border-amber-600 shadow-sm' : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5" /> Immediately
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditGigScheduleType('scheduled')}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                      editGigScheduleType === 'scheduled' ? 'bg-blue-600 text-white border-blue-700 shadow-sm' : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" /> Specific Date/Time
                  </button>
                </div>
              </div>

              {editGigScheduleType === 'scheduled' && (
                <div className="grid grid-cols-2 gap-3 p-3 bg-blue-50/70 border border-blue-200 rounded-2xl">
                  <div>
                    <label className="block text-[10px] font-semibold text-blue-900 mb-1">Date *</label>
                    <input
                      type="date"
                      value={editGigDate}
                      onChange={(e) => setEditGigDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-blue-200 rounded-xl text-xs text-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-blue-900 mb-1">Time *</label>
                    <input
                      type="time"
                      value={editGigTime}
                      onChange={(e) => setEditGigTime(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-blue-200 rounded-xl text-xs text-slate-900 focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 pt-3 border-t border-slate-100 shrink-0">
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  setEditingGig(null);
                  setGigEditError('');
                }}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmittingGigEdit}
                onClick={handleSaveGigEdit}
                className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-bold shadow-md shadow-amber-500/20 flex items-center justify-center gap-1.5"
              >
                {isSubmittingGigEdit ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                <span>Save Changes</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EDIT MARKETPLACE ITEM MODAL */}
      {editingMarketItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-md p-6 space-y-4 animate-in fade-in zoom-in duration-200 max-h-[88vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 shrink-0">
              <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
                <Pencil className="w-5 h-5 text-indigo-600" />
                <span>Edit Marketplace Listing</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  setEditingMarketItem(null);
                  setMarketEditError('');
                }}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3.5 pr-1 text-xs">
              {marketEditError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{marketEditError}</span>
                </div>
              )}

              {/* Photos upload & gallery up to 4 */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-[11px] font-semibold text-slate-700">Item Photos ({editMarketImages.length} / 4)</label>
                  <span className="text-[10px] text-slate-400">First photo is cover</span>
                </div>

                {editMarketImages.length > 0 && (
                  <div className="grid grid-cols-4 gap-2">
                    {editMarketImages.map((imgSrc, idx) => (
                      <div key={idx} className="relative aspect-square rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                        <img src={imgSrc} alt={`Photo ${idx + 1}`} className="w-full h-full object-cover" />
                        {idx === 0 && (
                          <span className="absolute bottom-1 left-1 px-1.5 py-0.5 bg-indigo-600 text-white text-[8px] font-bold rounded">
                            Cover
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            playClickSound();
                            setEditMarketImages((prev) => prev.filter((_, i) => i !== idx));
                          }}
                          className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 hover:bg-rose-600 text-white flex items-center justify-center shadow"
                          title="Remove photo"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {editMarketImages.length < 4 && (
                  <label className="flex items-center gap-3 p-2.5 bg-slate-50 hover:bg-slate-100 border border-dashed border-slate-300 rounded-2xl cursor-pointer transition-colors">
                    <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                      <Camera className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-800">
                        {editMarketImages.length === 0 ? 'Upload Item Photos' : `Add ${4 - editMarketImages.length} more photo${4 - editMarketImages.length > 1 ? 's' : ''}`}
                      </p>
                      <p className="text-[10px] text-slate-500">Shown in full screen viewer on map</p>
                    </div>
                    <Upload className="w-4 h-4 text-slate-400 shrink-0" />
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={handleEditMarketPhotosChange}
                    />
                  </label>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Item Title *</label>
                <input
                  type="text"
                  value={editMarketTitle}
                  onChange={(e) => setEditMarketTitle(e.target.value)}
                  placeholder="e.g. Bosch Professional Laser Measure"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Price ({activeCurrency.symbol}) *</label>
                  <input
                    type="number"
                    min="0"
                    value={editMarketPrice}
                    onChange={(e) => setEditMarketPrice(e.target.value)}
                    placeholder="75"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Category *</label>
                  <select
                    value={editMarketCategory}
                    onChange={(e) => setEditMarketCategory(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                  >
                    <option value="Hardware">Hardware &amp; Tools</option>
                    <option value="Electronics">Electronics &amp; Gadgets</option>
                    <option value="Vehicles">Vehicles &amp; Transport</option>
                    <option value="Materials">Building Materials</option>
                    <option value="Furniture">Furniture &amp; Fixtures</option>
                    <option value="Services">Services &amp; Subscriptions</option>
                    <option value="General">General Goods</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Location / Pickup Area *</label>
                <input
                  type="text"
                  value={editMarketLocation}
                  onChange={(e) => setEditMarketLocation(e.target.value)}
                  placeholder="e.g. Downtown Metro or Local"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Item Description</label>
                <textarea
                  rows={2}
                  value={editMarketDescription}
                  onChange={(e) => setEditMarketDescription(e.target.value)}
                  placeholder="Condition, specs, inclusions, pickup notes..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-3 border-t border-slate-100 shrink-0">
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  setEditingMarketItem(null);
                  setMarketEditError('');
                }}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmittingMarketEdit}
                onClick={handleSaveMarketEdit}
                className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-600/20 flex items-center justify-center gap-1.5"
              >
                {isSubmittingMarketEdit ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                <span>Save Changes</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PERMANENT DELETION CONFIRMATION MODAL */}
      {deleteConfirmTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-sm p-6 space-y-4 animate-in fade-in zoom-in duration-200">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1.5">
              <h3 className="font-bold text-base text-slate-900">
                Delete {deleteConfirmTarget.type === 'seeker' ? 'Seeker Profile' : deleteConfirmTarget.type === 'gig' ? 'GiG' : 'Marketplace Listing'}?
              </h3>
              <p className="text-xs text-slate-600">
                Are you sure you want to permanently delete <strong>"{deleteConfirmTarget.title}"</strong>?
              </p>
              <p className="text-[11px] text-slate-400">
                It will be immediately removed from the map pin layer and directory for all users.
              </p>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                disabled={isDeletingEntity}
                onClick={() => {
                  playClickSound();
                  setDeleteConfirmTarget(null);
                }}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingEntity}
                onClick={handleConfirmDelete}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold shadow-md shadow-rose-600/20 flex items-center justify-center gap-1.5"
              >
                {isDeletingEntity ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                <span>Delete Permanently</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* APP SETTINGS MODAL */}
      {firebaseUser && showProfileSettingsModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-sm p-6 space-y-4 animate-in fade-in zoom-in duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
                <Settings className="w-5 h-5 text-purple-600" />
                <span>App Settings</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  setShowProfileSettingsModal(false);
                }}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between p-3 bg-slate-50 rounded-2xl">
                <div className="flex items-center gap-2.5">
                  {notificationSoundEnabled ? <Bell className="w-5 h-5 text-rose-500" /> : <Bell className="w-5 h-5 text-slate-400" />}
                  <div>
                    <h4 className="font-semibold text-xs text-slate-900">Notification Bell Sound</h4>
                    <p className="text-[10px] text-slate-500">Chime on new gigs, items &amp; seekers</p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    playClickSound();
                    setNotificationSoundEnabled(!notificationSoundEnabled);
                  }}
                  className={`w-12 h-6 flex items-center rounded-full p-1 transition-colors ${
                    notificationSoundEnabled ? 'bg-rose-500 justify-end' : 'bg-slate-300 justify-start'
                  }`}
                >
                  <div className="w-4 h-4 rounded-full bg-white shadow-md" />
                </button>
              </div>

              <div className="flex items-center justify-between p-3 bg-slate-50 rounded-2xl">
                <div className="flex items-center gap-2.5">
                  <Shield className={`w-5 h-5 ${offlineAlertsEnabled && pushSubscribed ? 'text-emerald-600' : 'text-slate-400'}`} />
                  <div>
                    <h4 className="font-semibold text-xs text-slate-900">Offline Web Push Alerts</h4>
                    <p className="text-[10px] text-slate-500">
                      {notifPermission === 'granted' && offlineAlertsEnabled && pushSubscribed
                        ? 'Subscribed for background & closed-app push'
                        : 'Get real-time alerts even when TimeGiG is closed'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={async () => {
                    playClickSound();
                    const next = !offlineAlertsEnabled;
                    setOfflineAlertsEnabled(next);
                    if (next) {
                      if (notifPermission === 'default') {
                        setShowNotifConsentModal(true);
                      } else {
                        await requestOfflineNotificationPermission(false);
                      }
                    } else {
                      await unsubscribeDevicePush(true);
                      showToast('Device push alerts paused for this browser.');
                    }
                  }}
                  className={`w-12 h-6 flex items-center rounded-full p-1 transition-colors ${
                    offlineAlertsEnabled && notifPermission === 'granted' ? 'bg-emerald-600 justify-end' : 'bg-slate-300 justify-start'
                  }`}
                >
                  <div className="w-4 h-4 rounded-full bg-white shadow-md" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  setShowProfileSettingsModal(false);
                  setNotifViewMode('preferences');
                  setActiveMenuModal('Notifications');
                }}
                className="w-full flex items-center justify-between p-3 bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-200 rounded-2xl transition-colors"
              >
                <div className="flex items-center gap-2.5 text-left">
                  <SlidersHorizontal className="w-5 h-5 text-emerald-600" />
                  <div>
                    <h4 className="font-semibold text-xs text-emerald-950">Push Notification Categories</h4>
                    <p className="text-[10px] text-emerald-700">Choose gigs, hire offers, approvals &amp; payments</p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-emerald-600" />
              </button>

              {!isAppInstalled && (deferredInstallPrompt || isIOSDevice) && (
                <button
                  type="button"
                  onClick={triggerPWAInstall}
                  className="w-full flex items-center justify-between p-3 bg-blue-50 hover:bg-blue-100/80 border border-blue-200 rounded-2xl transition-colors"
                >
                  <div className="flex items-center gap-2.5 text-left">
                    <Download className="w-5 h-5 text-blue-600" />
                    <div>
                      <h4 className="font-semibold text-xs text-blue-950">Install TimeGiG PWA</h4>
                      <p className="text-[10px] text-blue-700">Recommended for Android Chrome push alerts</p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-blue-600" />
                </button>
              )}

              <div className="flex items-center justify-between p-3 bg-slate-50 rounded-2xl">
                <div className="flex items-center gap-2.5">
                  {soundEnabled ? <Volume2 className="w-5 h-5 text-blue-600" /> : <VolumeX className="w-5 h-5 text-slate-400" />}
                  <div>
                    <h4 className="font-semibold text-xs text-slate-900">Sound Effects</h4>
                    <p className="text-[10px] text-slate-500">Play click sound on icon actions</p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    playClickSound();
                    setSoundEnabled(!soundEnabled);
                  }}
                  className={`w-12 h-6 flex items-center rounded-full p-1 transition-colors ${
                    soundEnabled ? 'bg-blue-600 justify-end' : 'bg-slate-300 justify-start'
                  }`}
                >
                  <div className="w-4 h-4 rounded-full bg-white shadow-md" />
                </button>
              </div>

              <div className="p-3 bg-slate-50 rounded-2xl space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Coins className="w-5 h-5 text-emerald-600 shrink-0" />
                    <div>
                      <h4 className="font-semibold text-xs text-slate-900">Country Currency</h4>
                      <p className="text-[10px] text-slate-500">
                        {activeCurrency.countryName} • {activeCurrency.code} ({activeCurrency.symbol})
                      </p>
                    </div>
                  </div>
                </div>
                <select
                  value={manualCountryCode}
                  onChange={(e) => {
                    playClickSound();
                    setManualCountryCode(e.target.value);
                  }}
                  aria-label="Select country currency"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="AUTO">
                    Auto-Detect ({getCurrencyInfoForCountry(detectedCountryCode).countryName} • {getCurrencyInfoForCountry(detectedCountryCode).code})
                  </option>
                  {Object.entries(COUNTRY_NAMES).map(([cc, name]) => {
                    const info = getCurrencyInfoForCountry(cc);
                    return (
                      <option key={cc} value={cc}>
                        {name} ({info.code} {info.symbol})
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                playClickSound();
                setShowProfileSettingsModal(false);
              }}
              className="w-full py-2.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-semibold shadow-md"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* EXPLICIT NOTIFICATION PERMISSION CONSENT MODAL */}
      {firebaseUser && showNotifConsentModal && notifPermission === 'default' && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-sm p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <Bell className="w-6 h-6" />
              </div>
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  localStorage.setItem(`timegig_push_consent_dismissed_${firebaseUser.uid}`, '1');
                  setShowNotifConsentModal(false);
                }}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              <h3 className="font-bold text-base text-slate-900">Stay Notified Even When TimeGiG Is Closed</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Allow TimeGiG push notifications so you never miss time-sensitive activity while using another app or when your screen is locked:
              </p>
              <ul className="text-[11px] text-slate-700 space-y-1 pt-1 pl-1">
                <li>• New gigs matching your skills &amp; nearby area</li>
                <li>• Incoming hiring requests &amp; seeker applications</li>
                <li>• Application approvals, rejections &amp; verification updates</li>
                <li>• Completed job payment receipts</li>
              </ul>
              <p className="text-[10px] text-slate-400 pt-1">
                Delivered securely only to your signed-in account. Customize categories anytime in Settings.
              </p>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  localStorage.setItem(`timegig_push_consent_dismissed_${firebaseUser.uid}`, '1');
                  setShowNotifConsentModal(false);
                }}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
              >
                Not Now
              </button>
              <button
                type="button"
                disabled={isUpdatingPush}
                onClick={() => {
                  playClickSound();
                  localStorage.setItem(`timegig_push_consent_dismissed_${firebaseUser.uid}`, '1');
                  void requestOfflineNotificationPermission(false);
                }}
                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-1.5"
              >
                {isUpdatingPush ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bell className="w-3.5 h-3.5" />}
                <span>Allow Notifications</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* IOS SAFARI INSTALL GUIDE MODAL */}
      {showIOSInstallGuide && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-xs p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900">Install TimeGiG on iOS</h3>
              <button
                type="button"
                onClick={() => setShowIOSInstallGuide(false)}
                className="p-1 rounded-full hover:bg-slate-100 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Tap the <strong>Share</strong> button in Safari, then choose <strong>Add to Home Screen</strong> to receive background Web Push notifications on iOS.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSInstallGuide(false)}
              className="w-full py-2 bg-slate-900 text-white rounded-xl text-xs font-semibold"
            >
              Got It
            </button>
          </div>
        </div>
      )}

      {/* PROFILE SUBSCRIPTIONS POP-UP MODAL (2 SIDE-BY-SIDE CARDS) */}
      {showSubscriptionsModal && (() => {
        const hasExpired = Boolean(
          activeSubscription?.expiresAt &&
          Number.isFinite(Date.parse(activeSubscription.expiresAt)) &&
          Date.parse(activeSubscription.expiresAt) <= countdownNowMs
        );
        const isSubscriptionLocked = Boolean(activeSubscription && !hasExpired);

        return (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
                <Crown className="w-5 h-5 text-amber-500" />
                <span>Subscriptions</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  setShowSubscriptionsModal(false);
                }}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600"
                aria-label="Close subscriptions"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isSubscriptionLocked && activeSubscription && (
              <div className="p-3 rounded-2xl bg-slate-900 text-white flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="truncate">
                    {activeSubscription.plan === 'tenant' ? 'Tenant Sub' : 'User Sub'} is locked until your current cycle ends.
                  </span>
                </div>
                <span className="font-mono tabular-nums font-semibold text-amber-300 shrink-0">
                  {formatCountdownShort(activeSubscription.expiresAt, countdownNowMs)}
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 sm:gap-4 items-stretch">
              {/* First Card: Tenant Sub */}
              <div
                className={`flex flex-col justify-between rounded-2xl border-2 p-3 sm:p-4 transition-all ${
                  activeSubscription?.plan === 'tenant' && !hasExpired
                    ? 'border-amber-500 bg-amber-50/70 shadow-md'
                    : isSubscriptionLocked
                      ? 'border-slate-200 bg-slate-50/70 opacity-75'
                      : 'border-amber-200 bg-gradient-to-b from-amber-50/40 to-white'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-1">
                    <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                      <Crown className="w-4 h-4" />
                    </div>
                    {activeSubscription?.plan === 'tenant' && !hasExpired && (
                      <span className="px-2 py-0.5 bg-amber-500 text-white text-[9px] font-bold uppercase rounded-full">
                        Active
                      </span>
                    )}
                  </div>
                  <div>
                    <h4 className="font-extrabold text-sm sm:text-base text-slate-900">Tenant Sub</h4>
                    <div className="mt-1 flex items-baseline gap-1">
                      <span className="text-lg sm:text-2xl font-black text-amber-700">R299,99</span>
                      <span className="text-[10px] sm:text-xs font-medium text-slate-500">/month</span>
                    </div>
                  </div>
                  <p className="text-[11px] sm:text-xs text-slate-600 leading-relaxed">
                    Become a Tenant and earn a monthly passive income through user subscriptions. Monthly subscription fee of R299,99 keeps your Tenant account active.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isUpdatingSubscription || isSubscriptionLocked}
                  onClick={() => handleSelectSubscription('tenant')}
                  className={`mt-3 w-full py-2 px-2.5 rounded-xl text-[11px] sm:text-xs font-bold transition-colors flex items-center justify-center gap-1 ${
                    activeSubscription?.plan === 'tenant' && !hasExpired
                      ? 'bg-amber-600 text-white shadow-sm cursor-not-allowed'
                      : isSubscriptionLocked
                        ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                        : 'bg-amber-500 hover:bg-amber-600 text-white shadow-md shadow-amber-500/20'
                  }`}
                >
                  {isSubscriptionLocked ? (
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <CreditCard className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {activeSubscription?.plan === 'tenant' && !hasExpired
                      ? 'Active · Locked'
                      : isSubscriptionLocked
                        ? 'Locked'
                        : 'Select Tenant'}
                  </span>
                </button>
              </div>

              {/* Second Card: User Sub */}
              <div
                className={`flex flex-col justify-between rounded-2xl border-2 p-3 sm:p-4 transition-all ${
                  activeSubscription?.plan === 'user' && !hasExpired
                    ? 'border-emerald-500 bg-emerald-50/70 shadow-md'
                    : isSubscriptionLocked
                      ? 'border-slate-200 bg-slate-50/70 opacity-75'
                      : 'border-emerald-200 bg-gradient-to-b from-emerald-50/40 to-white'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-1">
                    <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                      <UserIcon className="w-4 h-4" />
                    </div>
                    {activeSubscription?.plan === 'user' && !hasExpired && (
                      <span className="px-2 py-0.5 bg-emerald-600 text-white text-[9px] font-bold uppercase rounded-full">
                        Active
                      </span>
                    )}
                  </div>
                  <div>
                    <h4 className="font-extrabold text-sm sm:text-base text-slate-900">User Sub</h4>
                    <div className="mt-1 flex items-baseline gap-1">
                      <span className="text-lg sm:text-2xl font-black text-emerald-700">R29,99</span>
                      <span className="text-[10px] sm:text-xs font-medium text-slate-500">/month</span>
                    </div>
                  </div>
                  <p className="text-[11px] sm:text-xs text-slate-600 leading-relaxed">
                    Use the app and pay a monthly subscription fee of R29,99 to keep your User account active.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isUpdatingSubscription || isSubscriptionLocked}
                  onClick={() => handleSelectSubscription('user')}
                  className={`mt-3 w-full py-2 px-2.5 rounded-xl text-[11px] sm:text-xs font-bold transition-colors flex items-center justify-center gap-1 ${
                    activeSubscription?.plan === 'user' && !hasExpired
                      ? 'bg-emerald-700 text-white shadow-sm cursor-not-allowed'
                      : isSubscriptionLocked
                        ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                        : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/20'
                  }`}
                >
                  {isSubscriptionLocked ? (
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <CreditCard className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {activeSubscription?.plan === 'user' && !hasExpired
                      ? 'Active · Locked'
                      : isSubscriptionLocked
                        ? 'Locked'
                        : 'Select User'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
        );
      })()}

      {/* INLINE TOAST NOTIFICATION */}
      {toastMessage && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[60] max-w-sm w-[90%] bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-2xl border border-white/10 flex items-center justify-between gap-3 text-xs font-medium">
          <span>{toastMessage}</span>
          <button onClick={() => setToastMessage(null)} className="text-slate-400 hover:text-white shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

    </div>
  );
}
