import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express, { Request, Response, NextFunction } from 'express';
import * as webpush from 'web-push';
import { WebSocketServer, WebSocket } from 'ws';

let DatabaseSync: any = null;
try {
  const sqliteModule = await import('node:sqlite');
  DatabaseSync = sqliteModule.DatabaseSync;
} catch {
  // Fallback if node:sqlite is not available
}

const PORT = 3000;
const ADMIN_EMAIL = 'timegig2026@gmail.com';
const FIREBASE_CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const DEFAULT_FIREBASE_PROJECT_ID = 'ai-studio-mapsphereopenstr-44e90429-dc1f-4adf-b75a-316e7846807e';

process.on('uncaughtException', (err) => {
  console.warn('Process uncaughtException caught safely:', err?.message || err);
});
process.on('unhandledRejection', (reason: any) => {
  console.warn('Process unhandledRejection caught safely:', reason?.message || reason);
});

interface FirebaseConfig {
  projectId: string;
}

function loadFirebaseProjectId(): string {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(import.meta.dirname || process.cwd(), 'firebase-applet-config.json'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const raw = fs.readFileSync(candidate, 'utf8');
        const parsed = JSON.parse(raw) as FirebaseConfig;
        if (parsed.projectId) return parsed.projectId;
      }
    } catch {
      // Try next candidate
    }
  }
  return process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID;
}

const FIREBASE_PROJECT_ID = loadFirebaseProjectId();

// Cache Google's Firebase Auth public x509 certificates
let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const res = await fetch(FIREBASE_CERTS_URL);
  if (!res.ok) {
    throw new Error('Failed to fetch Firebase public certificates');
  }
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await res.json()) as Record<string, string>;
  certsExpiresAt = now + Math.max(60, maxAgeSec) * 1000;
  return cachedCerts;
}

interface AuthUser {
  uid: string;
  email: string;
  name: string;
}

interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
}

function base64UrlToBuffer(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

async function verifyFirebaseIdToken(token: string): Promise<AuthUser> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed token');
  }
  const [headerB64, payloadB64, signatureB64] = parts;
  const header = JSON.parse(base64UrlToBuffer(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(base64UrlToBuffer(payloadB64).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    name?: string;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token header');
  }
  if (!FIREBASE_PROJECT_ID) {
    throw new Error('Missing Firebase project configuration');
  }
  const expectedIssuer = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== FIREBASE_PROJECT_ID || payload.iss !== expectedIssuer) {
    throw new Error('Token audience or issuer mismatch');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Token expired');
  }
  if (typeof payload.sub !== 'string' || !payload.sub) {
    throw new Error('Missing subject');
  }

  let certs = await getFirebasePublicCerts();
  let cert = certs[header.kid];
  if (!cert) {
    certsExpiresAt = 0;
    certs = await getFirebasePublicCerts();
    cert = certs[header.kid];
  }
  if (!cert) {
    throw new Error('Signing certificate not found');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const isValid = verifier.verify(cert, base64UrlToBuffer(signatureB64));
  if (!isValid) {
    throw new Error('Invalid token signature');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
    name: typeof payload.name === 'string' ? payload.name : '',
  };
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  try {
    req.authUser = await verifyFirebaseIdToken(token);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

const preferredDataDir = process.env.VERCEL
  ? path.resolve(os.tmpdir(), 'timegig-data')
  : path.resolve(process.cwd(), 'data');
let dataDir = preferredDataDir;
try {
  fs.mkdirSync(dataDir, { recursive: true });
} catch {
  dataDir = path.resolve(os.tmpdir(), 'timegig-data');
  fs.mkdirSync(dataDir, { recursive: true });
}
const dbPath = path.resolve(dataDir, 'mapsphere.db');
const sqlite = DatabaseSync ? new DatabaseSync(dbPath) : {
  exec: () => {},
  prepare: () => ({ all: () => [], get: () => undefined, run: () => ({ changes: 0 }) })
};
try {
  sqlite.exec?.('PRAGMA journal_mode = WAL;');
} catch {
  // Ignore WAL pragma errors on restricted filesystems
}

sqlite.exec(`

  CREATE TABLE IF NOT EXISTS seekers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL,
    trade TEXT NOT NULL,
    experience TEXT NOT NULL,
    reference TEXT NOT NULL,
    location TEXT NOT NULL,
    avatar TEXT NOT NULL,
    rate REAL NOT NULL,
    rating REAL NOT NULL DEFAULT 5.0,
    ratingCount INTEGER NOT NULL DEFAULT 0,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    isOnline INTEGER NOT NULL DEFAULT 1,
    uid TEXT NOT NULL,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS referrals (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    reward REAL NOT NULL,
    code TEXT NOT NULL,
    uid TEXT NOT NULL,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS gigs (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    company TEXT NOT NULL,
    pay REAL NOT NULL,
    location TEXT NOT NULL,
    experienceNeeded TEXT NOT NULL DEFAULT '',
    experienceYears TEXT NOT NULL DEFAULT '',
    scheduleType TEXT NOT NULL DEFAULT 'immediately',
    gigDate TEXT NOT NULL DEFAULT '',
    gigTime TEXT NOT NULL DEFAULT '',
    lat REAL NOT NULL DEFAULT 40.7128,
    lng REAL NOT NULL DEFAULT -74.0060,
    ownerName TEXT NOT NULL DEFAULT '',
    ownerAvatar TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open',
    uid TEXT NOT NULL,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS gig_applications (
    id TEXT PRIMARY KEY,
    gigId TEXT NOT NULL,
    gigTitle TEXT NOT NULL,
    gigCompany TEXT NOT NULL,
    gigPay REAL NOT NULL,
    gigLocation TEXT NOT NULL,
    gigExperienceNeeded TEXT NOT NULL DEFAULT '',
    gigExperienceYears TEXT NOT NULL DEFAULT '',
    gigScheduleType TEXT NOT NULL DEFAULT 'immediately',
    gigDate TEXT NOT NULL DEFAULT '',
    gigTime TEXT NOT NULL DEFAULT '',
    ownerUid TEXT NOT NULL,
    ownerName TEXT NOT NULL,
    ownerAvatar TEXT NOT NULL DEFAULT '',
    applicantUid TEXT NOT NULL,
    applicantName TEXT NOT NULL,
    applicantEmail TEXT NOT NULL,
    applicantAvatar TEXT NOT NULL DEFAULT '',
    applicantVerified INTEGER NOT NULL DEFAULT 0,
    applicantMessage TEXT NOT NULL DEFAULT '',
    applicantExperience TEXT NOT NULL DEFAULT '',
    applicantLat REAL NOT NULL,
    applicantLng REAL NOT NULL,
    destLat REAL NOT NULL,
    destLng REAL NOT NULL,
    destLabel TEXT NOT NULL,
    status TEXT NOT NULL,
    rating REAL,
    applicantAcknowledged INTEGER NOT NULL DEFAULT 0,
    cancelReason TEXT NOT NULL DEFAULT '',
    cancelledByUid TEXT NOT NULL DEFAULT '',
    cancelledByName TEXT NOT NULL DEFAULT '',
    cancelledByRole TEXT NOT NULL DEFAULT '',
    cancelAcknowledged INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL,
    acceptedAt TEXT NOT NULL DEFAULT '',
    completedAt TEXT NOT NULL DEFAULT '',
    cancelledAt TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS marketplace (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    price REAL NOT NULL,
    location TEXT NOT NULL,
    image TEXT NOT NULL,
    images TEXT NOT NULL DEFAULT '[]',
    category TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    lat REAL NOT NULL DEFAULT 40.7128,
    lng REAL NOT NULL DEFAULT -74.0060,
    ownerName TEXT NOT NULL DEFAULT '',
    ownerAvatar TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'available',
    uid TEXT NOT NULL,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS marketplace_orders (
    id TEXT PRIMARY KEY,
    itemId TEXT NOT NULL,
    itemTitle TEXT NOT NULL,
    itemPrice REAL NOT NULL,
    itemCategory TEXT NOT NULL DEFAULT 'General',
    itemLocation TEXT NOT NULL,
    itemImage TEXT NOT NULL,
    intent TEXT NOT NULL DEFAULT 'buy',
    sellerUid TEXT NOT NULL,
    sellerName TEXT NOT NULL,
    sellerAvatar TEXT NOT NULL DEFAULT '',
    sellerLat REAL NOT NULL,
    sellerLng REAL NOT NULL,
    buyerUid TEXT NOT NULL,
    buyerName TEXT NOT NULL,
    buyerEmail TEXT NOT NULL,
    buyerAvatar TEXT NOT NULL DEFAULT '',
    buyerVerified INTEGER NOT NULL DEFAULT 0,
    buyerNotes TEXT NOT NULL DEFAULT '',
    buyerLat REAL NOT NULL,
    buyerLng REAL NOT NULL,
    destLat REAL NOT NULL,
    destLng REAL NOT NULL,
    destLabel TEXT NOT NULL,
    status TEXT NOT NULL,
    rating REAL,
    buyerAcknowledged INTEGER NOT NULL DEFAULT 0,
    cancelReason TEXT NOT NULL DEFAULT '',
    cancelledByUid TEXT NOT NULL DEFAULT '',
    cancelledByName TEXT NOT NULL DEFAULT '',
    cancelledByRole TEXT NOT NULL DEFAULT '',
    cancelAcknowledged INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL,
    acceptedAt TEXT NOT NULL DEFAULT '',
    completedAt TEXT NOT NULL DEFAULT '',
    cancelledAt TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS verifications (
    id TEXT PRIMARY KEY,
    uid TEXT NOT NULL,
    email TEXT NOT NULL,
    idType TEXT NOT NULL,
    selfieUrl TEXT NOT NULL,
    frontIdUrl TEXT NOT NULL,
    backIdUrl TEXT NOT NULL,
    status TEXT NOT NULL,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS hire_requests (
    id TEXT PRIMARY KEY,
    seekerId TEXT NOT NULL,
    seekerUid TEXT NOT NULL,
    seekerName TEXT NOT NULL,
    seekerAvatar TEXT NOT NULL,
    seekerTrade TEXT NOT NULL,
    seekerLat REAL NOT NULL,
    seekerLng REAL NOT NULL,
    rate REAL NOT NULL,
    ownerUid TEXT NOT NULL,
    ownerName TEXT NOT NULL,
    ownerEmail TEXT NOT NULL,
    ownerAvatar TEXT NOT NULL DEFAULT '',
    ownerVerified INTEGER NOT NULL DEFAULT 0,
    ownerNotes TEXT NOT NULL DEFAULT '',
    destLat REAL NOT NULL,
    destLng REAL NOT NULL,
    destLabel TEXT NOT NULL,
    status TEXT NOT NULL,
    rating REAL,
    seekerAcknowledged INTEGER NOT NULL DEFAULT 0,
    cancelReason TEXT NOT NULL DEFAULT '',
    cancelledByUid TEXT NOT NULL DEFAULT '',
    cancelledByName TEXT NOT NULL DEFAULT '',
    cancelledByRole TEXT NOT NULL DEFAULT '',
    cancelAcknowledged INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL,
    acceptedAt TEXT NOT NULL DEFAULT '',
    completedAt TEXT NOT NULL DEFAULT '',
    cancelledAt TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS push_config (
    id TEXT PRIMARY KEY,
    publicKey TEXT NOT NULL,
    privateKey TEXT NOT NULL,
    subject TEXT NOT NULL,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS push_subscriptions (
    id TEXT PRIMARY KEY,
    uid TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    userAgent TEXT NOT NULL DEFAULT '',
    lastLat REAL,
    lastLng REAL,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_push_subscriptions_uid ON push_subscriptions(uid);

  CREATE TABLE IF NOT EXISTS notification_preferences (
    uid TEXT PRIMARY KEY,
    new_gigs INTEGER NOT NULL DEFAULT 1,
    hiring_requests INTEGER NOT NULL DEFAULT 1,
    application_updates INTEGER NOT NULL DEFAULT 1,
    seeker_applications INTEGER NOT NULL DEFAULT 1,
    account_verification INTEGER NOT NULL DEFAULT 1,
    subscription_payments INTEGER NOT NULL DEFAULT 1,
    interestKeywords TEXT NOT NULL DEFAULT '',
    radiusKm REAL NOT NULL DEFAULT 50,
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS push_delivery_log (
    dedupeKey TEXT PRIMARY KEY,
    uid TEXT NOT NULL,
    category TEXT NOT NULL,
    status TEXT NOT NULL,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_notifications (
    id TEXT PRIMARY KEY,
    uid TEXT NOT NULL,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    url TEXT NOT NULL,
    actionType TEXT NOT NULL DEFAULT '',
    entityId TEXT NOT NULL DEFAULT '',
    avatar TEXT NOT NULL DEFAULT '',
    dedupeKey TEXT NOT NULL UNIQUE,
    isRead INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_user_notifications_uid ON user_notifications(uid, createdAt DESC);

  CREATE TABLE IF NOT EXISTS user_subscriptions (
    uid TEXT PRIMARY KEY,
    plan TEXT NOT NULL,
    monthlyFeeZar REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    referralCode TEXT NOT NULL DEFAULT '',
    startedAt TEXT NOT NULL DEFAULT '',
    expiresAt TEXT NOT NULL DEFAULT '',
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_profiles (
    uid TEXT PRIMARY KEY,
    firstName TEXT NOT NULL DEFAULT '',
    surname TEXT NOT NULL DEFAULT '',
    contactInfo TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tenant_referrals (
    referredUid TEXT PRIMARY KEY,
    referrerUid TEXT NOT NULL,
    referralCode TEXT NOT NULL,
    referredEmail TEXT NOT NULL DEFAULT '',
    referredName TEXT NOT NULL DEFAULT '',
    referredPlan TEXT NOT NULL DEFAULT '',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_tenant_referrals_referrer ON tenant_referrals(referrerUid, createdAt DESC);

  CREATE TABLE IF NOT EXISTS tenant_earnings (
    id TEXT PRIMARY KEY,
    tenantUid TEXT NOT NULL,
    fromUid TEXT NOT NULL,
    fromEmail TEXT NOT NULL DEFAULT '',
    sourcePlan TEXT NOT NULL,
    amountZar REAL NOT NULL,
    dedupeKey TEXT NOT NULL UNIQUE,
    createdAt TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_tenant_earnings_tenant ON tenant_earnings(tenantUid, createdAt DESC);
`);

const subCols = (sqlite.prepare('PRAGMA table_info(user_subscriptions)').all() as Array<{ name: string }>).map((c) => c.name);
const requiredSubColumns: Array<[string, string]> = [
  ['referralCode', "TEXT NOT NULL DEFAULT ''"],
  ['startedAt', "TEXT NOT NULL DEFAULT ''"],
  ['expiresAt', "TEXT NOT NULL DEFAULT ''"],
];
for (const [colName, colDef] of requiredSubColumns) {
  if (!subCols.includes(colName)) {
    sqlite.exec(`ALTER TABLE user_subscriptions ADD COLUMN ${colName} ${colDef};`);
  }
}

// Ensure existing SQLite gigs tables upgrade cleanly with new columns
const gigCols = (sqlite.prepare('PRAGMA table_info(gigs)').all() as Array<{ name: string }>).map((c) => c.name);
const requiredGigColumns: Array<[string, string]> = [
  ['experienceNeeded', "TEXT NOT NULL DEFAULT ''"],
  ['experienceYears', "TEXT NOT NULL DEFAULT ''"],
  ['scheduleType', "TEXT NOT NULL DEFAULT 'immediately'"],
  ['gigDate', "TEXT NOT NULL DEFAULT ''"],
  ['gigTime', "TEXT NOT NULL DEFAULT ''"],
  ['lat', 'REAL NOT NULL DEFAULT 40.7128'],
  ['lng', 'REAL NOT NULL DEFAULT -74.0060'],
  ['ownerName', "TEXT NOT NULL DEFAULT ''"],
  ['ownerAvatar', "TEXT NOT NULL DEFAULT ''"],
  ['status', "TEXT NOT NULL DEFAULT 'open'"],
];
for (const [colName, colDef] of requiredGigColumns) {
  if (!gigCols.includes(colName)) {
    sqlite.exec(`ALTER TABLE gigs ADD COLUMN ${colName} ${colDef};`);
  }
}

const marketCols = (sqlite.prepare('PRAGMA table_info(marketplace)').all() as Array<{ name: string }>).map((c) => c.name);
const requiredMarketColumns: Array<[string, string]> = [
  ['description', "TEXT NOT NULL DEFAULT ''"],
  ['lat', 'REAL NOT NULL DEFAULT 40.7128'],
  ['lng', 'REAL NOT NULL DEFAULT -74.0060'],
  ['ownerName', "TEXT NOT NULL DEFAULT ''"],
  ['ownerAvatar', "TEXT NOT NULL DEFAULT ''"],
  ['status', "TEXT NOT NULL DEFAULT 'available'"],
  ['images', "TEXT NOT NULL DEFAULT '[]'"],
];
for (const [colName, colDef] of requiredMarketColumns) {
  if (!marketCols.includes(colName)) {
    sqlite.exec(`ALTER TABLE marketplace ADD COLUMN ${colName} ${colDef};`);
  }
}

function mapSeekerRow(row: Record<string, unknown>) {
  return {
    ...row,
    isOnline: Boolean(row.isOnline),
  };
}

function mapHireRow(row: Record<string, unknown>) {
  return {
    ...row,
    ownerVerified: Boolean(row.ownerVerified),
    seekerAcknowledged: Boolean(row.seekerAcknowledged),
    cancelAcknowledged: Boolean(row.cancelAcknowledged),
    rating: row.rating === null ? undefined : Number(row.rating),
  };
}

function mapGigApplicationRow(row: Record<string, unknown>) {
  return {
    ...row,
    applicantVerified: Boolean(row.applicantVerified),
    applicantAcknowledged: Boolean(row.applicantAcknowledged),
    cancelAcknowledged: Boolean(row.cancelAcknowledged),
    rating: row.rating === null ? undefined : Number(row.rating),
  };
}

function mapMarketplaceRow(row: Record<string, unknown>) {
  let parsedImages: string[] = [];
  if (typeof row.images === 'string' && row.images.trim()) {
    try {
      const raw = JSON.parse(row.images);
      if (Array.isArray(raw)) {
        parsedImages = raw
          .map((item) => safeImageDataOrUrl(item))
          .filter(Boolean)
          .slice(0, 4);
      }
    } catch {
      parsedImages = [];
    }
  }
  const coverImage = parsedImages[0] || safeImageDataOrUrl(row.image) || String(row.image || '');
  if (parsedImages.length === 0 && coverImage) {
    parsedImages = [coverImage];
  }
  return {
    ...row,
    image: coverImage,
    images: parsedImages,
  };
}

function mapMarketplaceOrderRow(row: Record<string, unknown>) {
  return {
    ...row,
    buyerVerified: Boolean(row.buyerVerified),
    buyerAcknowledged: Boolean(row.buyerAcknowledged),
    cancelAcknowledged: Boolean(row.cancelAcknowledged),
    rating: row.rating === null ? undefined : Number(row.rating),
  };
}

function clampString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function safeImageDataOrUrl(val: unknown, maxLen = 1500000): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > maxLen) return '';
  if (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://')
  ) {
    return trimmed;
  }
  return '';
}

type NotificationCategory =
  | 'new_gigs'
  | 'hiring_requests'
  | 'application_updates'
  | 'seeker_applications'
  | 'account_verification'
  | 'subscription_payments';

const NOTIFICATION_CATEGORIES: NotificationCategory[] = [
  'new_gigs',
  'hiring_requests',
  'application_updates',
  'seeker_applications',
  'account_verification',
  'subscription_payments',
];

function initVapidConfig(): { publicKey: string; subject: string } {
  const envPublic = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPrivate = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const envSubject = (process.env.VAPID_SUBJECT || `mailto:${ADMIN_EMAIL}`).trim();

  if (envPublic && envPrivate) {
    webpush.setVapidDetails(envSubject, envPublic, envPrivate);
    return { publicKey: envPublic, subject: envSubject };
  }

  const existing = sqlite
    .prepare("SELECT publicKey, privateKey, subject FROM push_config WHERE id = 'vapid' LIMIT 1")
    .get() as { publicKey: string; privateKey: string; subject: string } | undefined;

  if (existing?.publicKey && existing?.privateKey) {
    webpush.setVapidDetails(existing.subject || envSubject, existing.publicKey, existing.privateKey);
    return { publicKey: existing.publicKey, subject: existing.subject || envSubject };
  }

  const generated = webpush.generateVAPIDKeys();
  const nowIso = new Date().toISOString();
  sqlite
    .prepare(
      `INSERT OR REPLACE INTO push_config (id, publicKey, privateKey, subject, createdAt)
       VALUES ('vapid', ?, ?, ?, ?)`
    )
    .run(generated.publicKey, generated.privateKey, envSubject, nowIso);
  webpush.setVapidDetails(envSubject, generated.publicKey, generated.privateKey);
  return { publicKey: generated.publicKey, subject: envSubject };
}

const vapidConfig = initVapidConfig();

interface NotificationPreferencesRecord {
  uid: string;
  new_gigs: boolean;
  hiring_requests: boolean;
  application_updates: boolean;
  seeker_applications: boolean;
  account_verification: boolean;
  subscription_payments: boolean;
  interestKeywords: string;
  radiusKm: number;
  updatedAt: string;
}

function getOrCreateNotificationPreferences(uid: string): NotificationPreferencesRecord {
  const row = sqlite
    .prepare('SELECT * FROM notification_preferences WHERE uid = ? LIMIT 1')
    .get(uid) as Record<string, unknown> | undefined;
  if (!row) {
    const nowIso = new Date().toISOString();
    sqlite
      .prepare(
        `INSERT OR IGNORE INTO notification_preferences (
          uid, new_gigs, hiring_requests, application_updates, seeker_applications,
          account_verification, subscription_payments, interestKeywords, radiusKm, updatedAt
        ) VALUES (?, 1, 1, 1, 1, 1, 1, '', 50, ?)`
      )
      .run(uid, nowIso);
    return {
      uid,
      new_gigs: true,
      hiring_requests: true,
      application_updates: true,
      seeker_applications: true,
      account_verification: true,
      subscription_payments: true,
      interestKeywords: '',
      radiusKm: 50,
      updatedAt: nowIso,
    };
  }
  return {
    uid: String(row.uid),
    new_gigs: Boolean(row.new_gigs),
    hiring_requests: Boolean(row.hiring_requests),
    application_updates: Boolean(row.application_updates),
    seeker_applications: Boolean(row.seeker_applications),
    account_verification: Boolean(row.account_verification),
    subscription_payments: Boolean(row.subscription_payments),
    interestKeywords: String(row.interestKeywords || ''),
    radiusKm: Number.isFinite(Number(row.radiusKm)) ? Number(row.radiusKm) : 50,
    updatedAt: String(row.updatedAt || ''),
  };
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function isValidPushEndpoint(endpoint: string): boolean {
  try {
    const parsed = new URL(endpoint);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

interface DispatchNotificationInput {
  uid: string;
  category: NotificationCategory;
  title: string;
  body: string;
  url: string;
  actionType?: string;
  entityId?: string;
  avatar?: string;
  dedupeKey: string;
}

async function sendPushToUser(input: DispatchNotificationInput): Promise<{ delivered: number; stored: boolean; skippedReason?: string }> {
  const targetUid = clampString(input.uid, 160);
  if (!targetUid) {
    return { delivered: 0, stored: false, skippedReason: 'missing_uid' };
  }

  const prefs = getOrCreateNotificationPreferences(targetUid);
  if (!prefs[input.category]) {
    return { delivered: 0, stored: false, skippedReason: 'disabled_by_preference' };
  }

  const nowIso = new Date().toISOString();
  const dedupeResult = sqlite
    .prepare(
      `INSERT OR IGNORE INTO push_delivery_log (dedupeKey, uid, category, status, createdAt)
       VALUES (?, ?, ?, 'queued', ?)`
    )
    .run(input.dedupeKey, targetUid, input.category, nowIso);

  if (dedupeResult.changes === 0) {
    return { delivered: 0, stored: false, skippedReason: 'duplicate' };
  }

  const notifId = crypto.randomUUID();
  sqlite
    .prepare(
      `INSERT OR IGNORE INTO user_notifications (
        id, uid, category, title, body, url, actionType, entityId, avatar, dedupeKey, isRead, createdAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    )
    .run(
      notifId,
      targetUid,
      input.category,
      clampString(input.title, 140),
      clampString(input.body, 320),
      clampString(input.url, 300) || '/',
      clampString(input.actionType || '', 60),
      clampString(input.entityId || '', 120),
      safeImageDataOrUrl(input.avatar) || '',
      input.dedupeKey,
      nowIso
    );

  const subscriptions = sqlite
    .prepare('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE uid = ?')
    .all(targetUid) as Array<{ id: string; endpoint: string; p256dh: string; auth: string }>;

  if (subscriptions.length === 0) {
    sqlite
      .prepare("UPDATE push_delivery_log SET status = 'inbox_only' WHERE dedupeKey = ?")
      .run(input.dedupeKey);
    return { delivered: 0, stored: true, skippedReason: 'no_push_subscription' };
  }

  const payload = JSON.stringify({
    id: notifId,
    category: input.category,
    title: clampString(input.title, 140),
    body: clampString(input.body, 320),
    url: clampString(input.url, 300) || '/',
    actionType: input.actionType || '',
    entityId: input.entityId || '',
    dedupeKey: input.dedupeKey,
    createdAt: nowIso,
  });

  let delivered = 0;
  for (const sub of subscriptions) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        },
        payload,
        { TTL: 86400, urgency: 'high' }
      );
      delivered += 1;
    } catch (err: any) {
      const statusCode = Number(err?.statusCode || 0);
      if (statusCode === 404 || statusCode === 410) {
        sqlite.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(sub.endpoint);
      } else {
        console.warn(`WebPush delivery warning (${statusCode || 'network'}):`, err?.message || err);
      }
    }
  }

  sqlite
    .prepare('UPDATE push_delivery_log SET status = ? WHERE dedupeKey = ?')
    .run(delivered > 0 ? 'pushed' : 'inbox_only', input.dedupeKey);

  return { delivered, stored: true };
}

function notifyUsersForNewGig(gig: {
  id: string;
  title: string;
  company: string;
  pay: number;
  location: string;
  experienceNeeded: string;
  lat: number;
  lng: number;
  uid: string;
  ownerAvatar: string;
}) {
  const candidateRows = sqlite
    .prepare(
      `SELECT DISTINCT uid FROM (
        SELECT uid FROM push_subscriptions
        UNION
        SELECT uid FROM notification_preferences
        UNION
        SELECT uid FROM seekers
      )`
    )
    .all() as Array<{ uid: string }>;

  const gigText = `${gig.title} ${gig.experienceNeeded} ${gig.location} ${gig.company}`.toLowerCase();

  for (const row of candidateRows) {
    const candidateUid = String(row.uid || '');
    if (!candidateUid || candidateUid === gig.uid) continue;

    const prefs = getOrCreateNotificationPreferences(candidateUid);
    if (!prefs.new_gigs) continue;

    // Check keyword match if user saved interest keywords
    const keywords = prefs.interestKeywords
      .split(',')
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean);
    const matchesKeywords = keywords.length > 0 && keywords.some((kw) => gigText.includes(kw));

    // Check location match using user's push subscription coords or seeker coords
    const subCoords = sqlite
      .prepare('SELECT lastLat, lastLng FROM push_subscriptions WHERE uid = ? AND lastLat IS NOT NULL AND lastLng IS NOT NULL ORDER BY updatedAt DESC LIMIT 1')
      .get(candidateUid) as { lastLat?: number; lastLng?: number } | undefined;
    const seekerRow = sqlite
      .prepare('SELECT trade, role, experience, lat, lng FROM seekers WHERE uid = ? LIMIT 1')
      .get(candidateUid) as { trade?: string; role?: string; experience?: string; lat?: number; lng?: number } | undefined;

    const userLat = Number.isFinite(Number(subCoords?.lastLat))
      ? Number(subCoords?.lastLat)
      : Number.isFinite(Number(seekerRow?.lat))
      ? Number(seekerRow?.lat)
      : null;
    const userLng = Number.isFinite(Number(subCoords?.lastLng))
      ? Number(subCoords?.lastLng)
      : Number.isFinite(Number(seekerRow?.lng))
      ? Number(seekerRow?.lng)
      : null;

    const withinRadius =
      userLat !== null && userLng !== null
        ? haversineKm(userLat, userLng, gig.lat, gig.lng) <= Math.max(5, prefs.radiusKm || 50)
        : false;

    const seekerTradeTerms = `${seekerRow?.trade || ''} ${seekerRow?.role || ''}`
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 3);
    const matchesSeekerTrade = seekerTradeTerms.some((term) => gigText.includes(term));

    // Match if keywords match, seeker trade matches, nearby location matches, or user has general alerts with no strict filters
    const hasFilter = keywords.length > 0 || (userLat !== null && userLng !== null);
    if (matchesKeywords || matchesSeekerTrade || withinRadius || !hasFilter) {
      void sendPushToUser({
        uid: candidateUid,
        category: 'new_gigs',
        title: `New Gig Nearby: ${gig.title}`,
        body: `${gig.company} • $${gig.pay} in ${gig.location}`,
        url: `/?open=gigs&entityId=${encodeURIComponent(gig.id)}`,
        actionType: 'open_gig',
        entityId: gig.id,
        avatar: gig.ownerAvatar,
        dedupeKey: `new_gig:${gig.id}:${candidateUid}`,
      });
    }
  }
}

function getAdminUids(): string[] {
  const fromSubs = sqlite
    .prepare('SELECT DISTINCT uid FROM push_subscriptions WHERE LOWER(email) = LOWER(?)')
    .all(ADMIN_EMAIL) as Array<{ uid: string }>;
  const fromVerifs = sqlite
    .prepare('SELECT DISTINCT uid FROM verifications WHERE LOWER(email) = LOWER(?)')
    .all(ADMIN_EMAIL) as Array<{ uid: string }>;
  const set = new Set<string>();
  for (const r of [...fromSubs, ...fromVerifs]) {
    if (r.uid) set.add(String(r.uid));
  }
  return Array.from(set);
}

export function createExpressApp(options?: {
  onBroadcastSync?: (collectionName: string, actorUid?: string) => void;
}) {
  const app = express();
  const jsonParser = express.json({ limit: '15mb' });
  app.use((req, res, next) => {
    if (req.body !== undefined && typeof req.body === 'object') {
      next();
      return;
    }
    jsonParser(req, res, next);
  });

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    const allowed =
      !origin ||
      origin.endsWith('.vercel.app') ||
      origin.endsWith('.run.app') ||
      origin.startsWith('http://localhost:') ||
      origin.startsWith('http://127.0.0.1:') ||
      (process.env.APP_URL && origin === process.env.APP_URL);

    if (allowed && origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  function broadcastSync(collectionName: string, actorUid?: string) {
    options?.onBroadcastSync?.(collectionName, actorUid);
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, storage: 'sqlite' });
  });

  app.get('/sw.js', (_req, res) => {
    const swPath = path.resolve(process.cwd(), 'public', 'sw.js');
    if (fs.existsSync(swPath)) {
      res.type('application/javascript');
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(swPath);
      return;
    }
    res.status(404).end();
  });

  app.get('/manifest.webmanifest', (_req, res) => {
    const manifestPath = path.resolve(process.cwd(), 'public', 'manifest.webmanifest');
    if (fs.existsSync(manifestPath)) {
      res.type('application/manifest+json');
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(manifestPath);
      return;
    }
    res.status(404).end();
  });

  // Serve public static assets (PWA icons, SVG, manifest) in both dev and prod
  app.use(express.static(path.resolve(process.cwd(), 'public')));

  // --- Web Push & Notification Preferences Endpoints (Authenticated User Only) ---
  app.get('/api/push/vapid-public-key', (_req, res) => {
    res.json({ publicKey: vapidConfig.publicKey });
  });

  app.get('/api/push/status', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const endpointParam = clampString(req.query?.endpoint, 1000);
    const subRows = sqlite
      .prepare('SELECT id, endpoint, userAgent, updatedAt FROM push_subscriptions WHERE uid = ? ORDER BY updatedAt DESC')
      .all(authUser.uid) as Array<{ id: string; endpoint: string; userAgent: string; updatedAt: string }>;
    const currentDeviceSubscribed = endpointParam
      ? subRows.some((s) => s.endpoint === endpointParam)
      : false;
    const preferences = getOrCreateNotificationPreferences(authUser.uid);
    res.json({
      subscribedCount: subRows.length,
      currentDeviceSubscribed,
      preferences,
    });
  });

  app.post('/api/push/subscribe', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const subscription = req.body?.subscription;
    const endpoint = clampString(subscription?.endpoint, 2000);
    const p256dh = clampString(subscription?.keys?.p256dh, 500);
    const auth = clampString(subscription?.keys?.auth, 500);
    const userAgent = clampString(req.headers['user-agent'] || '', 300);
    const latNum = Number(req.body?.lat);
    const lngNum = Number(req.body?.lng);
    const lastLat = Number.isFinite(latNum) ? latNum : null;
    const lastLng = Number.isFinite(lngNum) ? lngNum : null;

    if (!endpoint || !isValidPushEndpoint(endpoint) || !p256dh || !auth) {
      res.status(400).json({ error: 'Valid HTTPS Web Push subscription with keys is required.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const id = crypto.randomUUID();
    // Upsert by unique endpoint so switching accounts on one browser binds alerts strictly to the active authenticated uid
    sqlite
      .prepare(
        `INSERT INTO push_subscriptions (id, uid, email, endpoint, p256dh, auth, userAgent, lastLat, lastLng, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(endpoint) DO UPDATE SET
           uid = excluded.uid,
           email = excluded.email,
           p256dh = excluded.p256dh,
           auth = excluded.auth,
           userAgent = excluded.userAgent,
           lastLat = COALESCE(excluded.lastLat, push_subscriptions.lastLat),
           lastLng = COALESCE(excluded.lastLng, push_subscriptions.lastLng),
           updatedAt = excluded.updatedAt`
      )
      .run(id, authUser.uid, authUser.email || '', endpoint, p256dh, auth, userAgent, lastLat, lastLng, nowIso, nowIso);

    const preferences = getOrCreateNotificationPreferences(authUser.uid);
    if (req.body?.notifyOnEnable === true) {
      void sendPushToUser({
        uid: authUser.uid,
        category: 'subscription_payments',
        title: 'Offline Push Alerts Enabled',
        body: 'This device is now subscribed to secure TimeGiG alerts even when the app is closed.',
        url: '/?open=notifications',
        actionType: 'open_notifications',
        entityId: id,
        dedupeKey: `push_sub_enabled:${authUser.uid}:${nowIso.slice(0, 16)}`,
      });
    }
    res.status(201).json({ ok: true, preferences });
  });

  app.post('/api/push/unsubscribe', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const endpoint = clampString(req.body?.endpoint, 2000);
    if (!endpoint) {
      sqlite.prepare('DELETE FROM push_subscriptions WHERE uid = ?').run(authUser.uid);
      res.json({ ok: true });
      return;
    }
    sqlite.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND uid = ?').run(endpoint, authUser.uid);
    res.json({ ok: true });
  });

  app.get('/api/push/preferences', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    res.json({ preferences: getOrCreateNotificationPreferences(authUser.uid) });
  });

  app.put('/api/push/preferences', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const current = getOrCreateNotificationPreferences(authUser.uid);
    const body = req.body || {};

    const nextNewGigs = typeof body.new_gigs === 'boolean' ? (body.new_gigs ? 1 : 0) : (current.new_gigs ? 1 : 0);
    const nextHiringRequests = typeof body.hiring_requests === 'boolean' ? (body.hiring_requests ? 1 : 0) : (current.hiring_requests ? 1 : 0);
    const nextAppUpdates = typeof body.application_updates === 'boolean' ? (body.application_updates ? 1 : 0) : (current.application_updates ? 1 : 0);
    const nextSeekerApps = typeof body.seeker_applications === 'boolean' ? (body.seeker_applications ? 1 : 0) : (current.seeker_applications ? 1 : 0);
    const nextAccountVerif = typeof body.account_verification === 'boolean' ? (body.account_verification ? 1 : 0) : (current.account_verification ? 1 : 0);
    const nextSubPayments = typeof body.subscription_payments === 'boolean' ? (body.subscription_payments ? 1 : 0) : (current.subscription_payments ? 1 : 0);
    const nextKeywords = typeof body.interestKeywords === 'string' ? clampString(body.interestKeywords, 300) : current.interestKeywords;
    const rawRadius = Number(body.radiusKm);
    const nextRadius = Number.isFinite(rawRadius) ? Math.min(500, Math.max(5, rawRadius)) : current.radiusKm;
    const nowIso = new Date().toISOString();

    sqlite
      .prepare(
        `INSERT INTO notification_preferences (
          uid, new_gigs, hiring_requests, application_updates, seeker_applications,
          account_verification, subscription_payments, interestKeywords, radiusKm, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(uid) DO UPDATE SET
          new_gigs = excluded.new_gigs,
          hiring_requests = excluded.hiring_requests,
          application_updates = excluded.application_updates,
          seeker_applications = excluded.seeker_applications,
          account_verification = excluded.account_verification,
          subscription_payments = excluded.subscription_payments,
          interestKeywords = excluded.interestKeywords,
          radiusKm = excluded.radiusKm,
          updatedAt = excluded.updatedAt`
      )
      .run(
        authUser.uid,
        nextNewGigs,
        nextHiringRequests,
        nextAppUpdates,
        nextSeekerApps,
        nextAccountVerif,
        nextSubPayments,
        nextKeywords,
        nextRadius,
        nowIso
      );

    res.json({ preferences: getOrCreateNotificationPreferences(authUser.uid) });
  });

  app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const rows = sqlite
      .prepare('SELECT * FROM user_notifications WHERE uid = ? ORDER BY createdAt DESC LIMIT 50')
      .all(authUser.uid) as Record<string, unknown>[];
    res.json({
      items: rows.map((r) => ({
        ...r,
        isRead: Boolean(r.isRead),
      })),
    });
  });

  app.patch('/api/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    sqlite
      .prepare('UPDATE user_notifications SET isRead = 1 WHERE id = ? AND uid = ?')
      .run(req.params.id, authUser.uid);
    res.json({ ok: true });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    sqlite.prepare('UPDATE user_notifications SET isRead = 1 WHERE uid = ?').run(authUser.uid);
    res.json({ ok: true });
  });

  // --- User & Tenant Subscriptions + Tenant Dash Network ---
  const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

  function makeTenantReferralCode(uid: string): string {
    return `TG-${crypto.createHash('sha256').update(uid).digest('hex').slice(0, 8).toUpperCase()}`;
  }

  function hydrateSubscriptionRow(uid: string, row: Record<string, unknown> | undefined) {
    if (!row) return null;
    const plan = String(row.plan || 'user');
    const updatedAt = String(row.updatedAt || new Date().toISOString());
    let startedAt = String(row.startedAt || '');
    let expiresAt = String(row.expiresAt || '');
    let referralCode = String(row.referralCode || '');
    let dirty = false;

    if (!startedAt) {
      startedAt = updatedAt;
      dirty = true;
    }
    if (!expiresAt) {
      const baseMs = Date.parse(startedAt) || Date.now();
      expiresAt = new Date(baseMs + THIRTY_DAYS_MS).toISOString();
      dirty = true;
    }
    if (plan === 'tenant' && !referralCode) {
      referralCode = makeTenantReferralCode(uid);
      dirty = true;
    }
    if (dirty) {
      sqlite
        .prepare('UPDATE user_subscriptions SET referralCode = ?, startedAt = ?, expiresAt = ? WHERE uid = ?')
        .run(referralCode, startedAt, expiresAt, uid);
    }

    const isExpired = Boolean(expiresAt && Number.isFinite(Date.parse(expiresAt)) && Date.parse(expiresAt) <= Date.now());

    return {
      uid: String(row.uid || uid),
      plan,
      monthlyFeeZar: Number(row.monthlyFeeZar || (plan === 'tenant' ? 299.99 : 29.99)),
      status: isExpired ? 'expired' : String(row.status || 'active'),
      referralCode,
      startedAt,
      expiresAt,
      updatedAt,
    };
  }

  function getOrBuildUserProfile(authUser: AuthUser) {
    const existing = sqlite
      .prepare('SELECT uid, firstName, surname, contactInfo, email, updatedAt FROM user_profiles WHERE uid = ? LIMIT 1')
      .get(authUser.uid) as Record<string, unknown> | undefined;
    if (existing) {
      return {
        uid: String(existing.uid),
        firstName: String(existing.firstName || ''),
        surname: String(existing.surname || ''),
        contactInfo: String(existing.contactInfo || ''),
        email: String(existing.email || authUser.email || ''),
        updatedAt: String(existing.updatedAt || ''),
      };
    }

    const parts = (authUser.name || '').trim().split(/\s+/).filter(Boolean);
    const defaultFirst = parts[0] || authUser.email.split('@')[0] || '';
    const defaultSurname = parts.length > 1 ? parts.slice(1).join(' ') : '';

    return {
      uid: authUser.uid,
      firstName: defaultFirst,
      surname: defaultSurname,
      contactInfo: '',
      email: authUser.email || '',
      updatedAt: '',
    };
  }

  function attachTenantReferral(referredUser: AuthUser, rawCode: string) {
    const code = clampString(rawCode, 40).toUpperCase();
    if (!code) return null;
    const referrerSub = sqlite
      .prepare("SELECT uid, referralCode, plan FROM user_subscriptions WHERE UPPER(referralCode) = ? AND plan = 'tenant' LIMIT 1")
      .get(code) as { uid?: string; referralCode?: string; plan?: string } | undefined;
    if (!referrerSub?.uid || referrerSub.uid === referredUser.uid) {
      return null;
    }

    const existingLink = sqlite
      .prepare('SELECT referredUid, referrerUid, referralCode FROM tenant_referrals WHERE referredUid = ? LIMIT 1')
      .get(referredUser.uid) as { referredUid?: string; referrerUid?: string; referralCode?: string } | undefined;
    if (existingLink) {
      return existingLink;
    }

    const nowIso = new Date().toISOString();
    const mySub = sqlite
      .prepare('SELECT plan FROM user_subscriptions WHERE uid = ? LIMIT 1')
      .get(referredUser.uid) as { plan?: string } | undefined;

    sqlite
      .prepare(
        `INSERT INTO tenant_referrals (referredUid, referrerUid, referralCode, referredEmail, referredName, referredPlan, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        referredUser.uid,
        referrerSub.uid,
        String(referrerSub.referralCode || code),
        referredUser.email || '',
        referredUser.name || referredUser.email.split('@')[0] || '',
        String(mySub?.plan || ''),
        nowIso,
        nowIso
      );

    return {
      referredUid: referredUser.uid,
      referrerUid: referrerSub.uid,
      referralCode: String(referrerSub.referralCode || code),
    };
  }

  app.get('/api/subscriptions/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const row = sqlite
      .prepare('SELECT uid, plan, monthlyFeeZar, status, referralCode, startedAt, expiresAt, updatedAt FROM user_subscriptions WHERE uid = ? LIMIT 1')
      .get(authUser.uid) as Record<string, unknown> | undefined;
    res.json({ subscription: hydrateSubscriptionRow(authUser.uid, row) });
  });

  app.post('/api/subscriptions/select', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const plan = req.body?.plan === 'tenant' ? 'tenant' : req.body?.plan === 'user' ? 'user' : '';
    if (!plan) {
      res.status(400).json({ error: 'Invalid subscription plan.' });
      return;
    }

    const monthlyFeeZar = plan === 'tenant' ? 299.99 : 29.99;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + THIRTY_DAYS_MS).toISOString();

    const existingSubRaw = sqlite
      .prepare('SELECT uid, plan, monthlyFeeZar, status, referralCode, startedAt, expiresAt, updatedAt FROM user_subscriptions WHERE uid = ? LIMIT 1')
      .get(authUser.uid) as Record<string, unknown> | undefined;
    const existingSub = hydrateSubscriptionRow(authUser.uid, existingSubRaw);

    if (existingSub) {
      const existingExpiresMs = Date.parse(existingSub.expiresAt);
      if (Number.isFinite(existingExpiresMs) && existingExpiresMs > nowMs) {
        const activePlanLabel = existingSub.plan === 'tenant' ? 'Tenant Sub' : 'User Sub';
        res.status(403).json({
          error: `Subscription locked: your ${activePlanLabel} cannot be changed until it ends on ${new Date(existingExpiresMs).toLocaleDateString()}.`,
          subscription: existingSub,
        });
        return;
      }
    }

    const referralCode =
      plan === 'tenant'
        ? existingSub?.referralCode || makeTenantReferralCode(authUser.uid)
        : existingSub?.referralCode || '';

    sqlite
      .prepare(
        `INSERT INTO user_subscriptions (uid, plan, monthlyFeeZar, status, referralCode, startedAt, expiresAt, updatedAt)
         VALUES (?, ?, ?, 'active', ?, ?, ?, ?)
         ON CONFLICT(uid) DO UPDATE SET
           plan = excluded.plan,
           monthlyFeeZar = excluded.monthlyFeeZar,
           status = 'active',
           referralCode = excluded.referralCode,
           startedAt = excluded.startedAt,
           expiresAt = excluded.expiresAt,
           updatedAt = excluded.updatedAt`
      )
      .run(authUser.uid, plan, monthlyFeeZar, referralCode, nowIso, expiresAt, nowIso);

    if (typeof req.body?.referralCode === 'string' && req.body.referralCode.trim()) {
      attachTenantReferral(authUser, req.body.referralCode);
    }

    // Credit referring active Tenant if this subscriber was referred
    const refLink = sqlite
      .prepare('SELECT referrerUid FROM tenant_referrals WHERE referredUid = ? LIMIT 1')
      .get(authUser.uid) as { referrerUid?: string } | undefined;

    if (refLink?.referrerUid && refLink.referrerUid !== authUser.uid) {
      sqlite
        .prepare('UPDATE tenant_referrals SET referredPlan = ?, updatedAt = ? WHERE referredUid = ?')
        .run(plan, nowIso, authUser.uid);

      const referrerSub = sqlite
        .prepare("SELECT plan, expiresAt FROM user_subscriptions WHERE uid = ? AND plan = 'tenant' LIMIT 1")
        .get(refLink.referrerUid) as { plan?: string; expiresAt?: string } | undefined;

      if (referrerSub?.plan === 'tenant') {
        const profitShareZar = plan === 'tenant' ? 150.0 : 15.0;
        const billingPeriod = nowIso.slice(0, 7);
        const dedupeKey = `tenant_earn:${refLink.referrerUid}:${authUser.uid}:${plan}:${billingPeriod}`;
        const existingEarn = sqlite
          .prepare('SELECT id FROM tenant_earnings WHERE dedupeKey = ? LIMIT 1')
          .get(dedupeKey);

        if (!existingEarn) {
          sqlite
            .prepare(
              `INSERT INTO tenant_earnings (id, tenantUid, fromUid, fromEmail, sourcePlan, amountZar, dedupeKey, createdAt)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              crypto.randomUUID(),
              refLink.referrerUid,
              authUser.uid,
              authUser.email || '',
              plan,
              profitShareZar,
              dedupeKey,
              nowIso
            );

          void sendPushToUser({
            uid: refLink.referrerUid,
            category: 'subscription_payments',
            title: `New ${plan === 'tenant' ? 'Tenant Sub' : 'User Sub'} Profit Earned`,
            body: `A member in your network activated ${plan === 'tenant' ? 'Tenant Sub' : 'User Sub'}. +R${profitShareZar.toFixed(2).replace('.', ',')} added to your Tenant Dash profit balance.`,
            url: '/?open=profile',
            actionType: 'open_profile',
            entityId: authUser.uid,
            dedupeKey,
          });
        }
      }
    }

    const subLabel = plan === 'tenant' ? 'Tenant Sub (R299,99/month)' : 'User Sub (R29,99/month)';
    const subBody =
      plan === 'tenant'
        ? 'Your Tenant Dash is active (R299,99/month). Share your Tenant referral link to build your network and earn passive monthly income.'
        : 'Your User account is active (R29,99/month) for full app access.';

    void sendPushToUser({
      uid: authUser.uid,
      category: 'subscription_payments',
      title: `${subLabel} Activated`,
      body: subBody,
      url: '/?open=profile',
      actionType: 'open_profile',
      entityId: plan,
      dedupeKey: `sub_select:${authUser.uid}:${plan}:${nowIso.slice(0, 16)}`,
    });

    res.json({
      subscription: {
        uid: authUser.uid,
        plan,
        monthlyFeeZar,
        status: 'active',
        referralCode,
        startedAt: nowIso,
        expiresAt,
        updatedAt: nowIso,
      },
    });
  });

  app.get('/api/profile/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    res.json({ profile: getOrBuildUserProfile(authUser) });
  });

  app.patch('/api/profile/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const firstName = clampString(req.body?.firstName, 80);
    const surname = clampString(req.body?.surname, 80);
    const contactInfo = clampString(req.body?.contactInfo, 120);
    const nowIso = new Date().toISOString();

    sqlite
      .prepare(
        `INSERT INTO user_profiles (uid, firstName, surname, contactInfo, email, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(uid) DO UPDATE SET
           firstName = excluded.firstName,
           surname = excluded.surname,
           contactInfo = excluded.contactInfo,
           email = excluded.email,
           updatedAt = excluded.updatedAt`
      )
      .run(authUser.uid, firstName, surname, contactInfo, authUser.email || '', nowIso);

    res.json({
      profile: {
        uid: authUser.uid,
        firstName,
        surname,
        contactInfo,
        email: authUser.email || '',
        updatedAt: nowIso,
      },
    });
  });

  app.post('/api/tenant/attach-referral', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const referralCode = clampString(req.body?.referralCode, 40);
    if (!referralCode) {
      res.status(400).json({ error: 'Referral code is required.' });
      return;
    }
    const attached = attachTenantReferral(authUser, referralCode);
    res.json({ attached: Boolean(attached), referral: attached });
  });

  app.get('/api/tenant/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const subRow = sqlite
      .prepare('SELECT uid, plan, monthlyFeeZar, status, referralCode, startedAt, expiresAt, updatedAt FROM user_subscriptions WHERE uid = ? LIMIT 1')
      .get(authUser.uid) as Record<string, unknown> | undefined;
    const subscription = hydrateSubscriptionRow(authUser.uid, subRow);
    const profile = getOrBuildUserProfile(authUser);

    const earningTotals = sqlite
      .prepare(
        `SELECT
           COALESCE(SUM(amountZar), 0) AS totalProfitZar,
           COALESCE(SUM(CASE WHEN sourcePlan = 'tenant' THEN amountZar ELSE 0 END), 0) AS tenantSubProfitZar,
           COALESCE(SUM(CASE WHEN sourcePlan = 'user' THEN amountZar ELSE 0 END), 0) AS userSubProfitZar
         FROM tenant_earnings
         WHERE tenantUid = ?`
      )
      .get(authUser.uid) as { totalProfitZar?: number; tenantSubProfitZar?: number; userSubProfitZar?: number } | undefined;

    const networkRows = sqlite
      .prepare(
        `SELECT referredUid, referredName, referredEmail, referredPlan, createdAt, updatedAt
         FROM tenant_referrals
         WHERE referrerUid = ?
         ORDER BY updatedAt DESC
         LIMIT 50`
      )
      .all(authUser.uid) as Array<{
        referredUid: string;
        referredName: string;
        referredEmail: string;
        referredPlan: string;
        createdAt: string;
        updatedAt: string;
      }>;

    const activeTenants = networkRows.filter((r) => r.referredPlan === 'tenant').length;
    const activeUsers = networkRows.filter((r) => r.referredPlan === 'user').length;

    res.json({
      profile,
      subscription,
      balances: {
        totalProfitZar: Number(earningTotals?.totalProfitZar || 0),
        tenantSubProfitZar: Number(earningTotals?.tenantSubProfitZar || 0),
        userSubProfitZar: Number(earningTotals?.userSubProfitZar || 0),
      },
      network: {
        totalMembers: networkRows.length,
        activeTenants,
        activeUsers,
        members: networkRows.map((r) => ({
          uid: r.referredUid,
          name: r.referredName || (r.referredEmail ? r.referredEmail.split('@')[0] : 'Member'),
          plan: r.referredPlan || 'pending',
          joinedAt: r.createdAt,
        })),
      },
    });
  });

  // Public bootstrap data for map markers and community directories
  app.get('/api/bootstrap', (_req, res) => {
    const seekers = (sqlite.prepare('SELECT * FROM seekers ORDER BY createdAt DESC').all() as Record<string, unknown>[]).map(mapSeekerRow);
    const referrals = sqlite.prepare('SELECT * FROM referrals ORDER BY createdAt DESC').all();
    const gigs = sqlite.prepare('SELECT * FROM gigs ORDER BY createdAt DESC').all();
    const marketplace = (sqlite.prepare('SELECT * FROM marketplace ORDER BY createdAt DESC').all() as Record<string, unknown>[]).map(mapMarketplaceRow);
    res.json({ seekers, referrals, gigs, marketplace });
  });

  // Protected verifications list: admin sees full IDs, regular users see their own full record + public avatar/status badges only
  app.get('/api/verifications', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const rows = sqlite.prepare('SELECT * FROM verifications ORDER BY createdAt DESC').all() as Record<string, unknown>[];
    if (authUser.email === ADMIN_EMAIL) {
      res.json({ items: rows });
      return;
    }
    const sanitized = rows.map((row) => {
      if (row.uid === authUser.uid) {
        return row;
      }
      return {
        id: row.id,
        uid: row.uid,
        email: '',
        idType: '',
        selfieUrl: row.selfieUrl,
        frontIdUrl: '',
        backIdUrl: '',
        status: row.status,
        createdAt: row.createdAt,
      };
    });
    res.json({ items: sanitized });
  });

  app.post('/api/verifications', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const idType = clampString(req.body?.idType, 80);
    const selfieUrl = safeImageDataOrUrl(req.body?.selfieUrl);
    const frontIdUrl = safeImageDataOrUrl(req.body?.frontIdUrl);
    const backIdUrl = safeImageDataOrUrl(req.body?.backIdUrl);

    if (!idType || !selfieUrl || !frontIdUrl) {
      res.status(400).json({ error: 'Selfie photo, ID type, and front ID photo are required.' });
      return;
    }

    const id = crypto.randomUUID();
    const status = authUser.email === ADMIN_EMAIL ? 'approved' : 'pending';
    const createdAt = new Date().toISOString();
    const email = authUser.email || clampString(req.body?.email, 160);

    sqlite
      .prepare(
        `INSERT INTO verifications (id, uid, email, idType, selfieUrl, frontIdUrl, backIdUrl, status, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, authUser.uid, email, idType, selfieUrl, frontIdUrl, backIdUrl, status, createdAt);

    broadcastSync('verifications', authUser.uid);
    if (status === 'pending') {
      for (const adminUid of getAdminUids()) {
        if (adminUid !== authUser.uid) {
          void sendPushToUser({
            uid: adminUid,
            category: 'account_verification',
            title: 'New Account Verification Submitted',
            body: `${email || 'A user'} submitted ${idType} for review.`,
            url: `/?open=admin&entityId=${encodeURIComponent(id)}`,
            actionType: 'open_verification',
            entityId: id,
            avatar: selfieUrl,
            dedupeKey: `verif_submitted:${id}:${adminUid}`,
          });
        }
      }
    }
    res.status(201).json({
      item: { id, uid: authUser.uid, email, idType, selfieUrl, frontIdUrl, backIdUrl, status, createdAt },
    });
  });

  app.patch('/api/verifications/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    if (authUser.email !== ADMIN_EMAIL) {
      res.status(403).json({ error: 'Only admin can approve or reject verifications.' });
      return;
    }
    const status = req.body?.status;
    if (status !== 'approved' && status !== 'rejected') {
      res.status(400).json({ error: 'Invalid verification status.' });
      return;
    }
    const existingVerif = sqlite
      .prepare('SELECT id, uid, idType, selfieUrl FROM verifications WHERE id = ?')
      .get(req.params.id) as { id: string; uid: string; idType: string; selfieUrl: string } | undefined;
    if (!existingVerif) {
      res.status(404).json({ error: 'Verification submission not found.' });
      return;
    }
    sqlite.prepare('UPDATE verifications SET status = ? WHERE id = ?').run(status, req.params.id);
    broadcastSync('verifications', authUser.uid);

    void sendPushToUser({
      uid: existingVerif.uid,
      category: 'account_verification',
      title: status === 'approved' ? 'Account Verification Approved!' : 'Account Verification Rejected',
      body:
        status === 'approved'
          ? `Your ${existingVerif.idType} verification is approved. Verified badge is now active.`
          : `Your ${existingVerif.idType} verification needs attention. Please resubmit clear ID photos.`,
      url: `/?open=profile&entityId=${encodeURIComponent(existingVerif.id)}`,
      actionType: 'open_profile',
      entityId: existingVerif.id,
      avatar: existingVerif.selfieUrl,
      dedupeKey: `verif_status:${existingVerif.id}:${status}`,
    });

    res.json({ ok: true });
  });

  // Register Seeker
  app.post('/api/seekers', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const name = clampString(req.body?.name, 100);
    const trade = clampString(req.body?.trade, 100);
    const role = clampString(req.body?.role, 100) || trade;
    const experience = clampString(req.body?.experience, 1000);
    const reference = clampString(req.body?.reference, 500);
    const location = clampString(req.body?.location, 100) || 'Local Area';
    const avatar = safeImageDataOrUrl(req.body?.avatar) || '';
    const rate = Number(req.body?.rate) || 25;
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);

    if (!name || !trade || !experience || !reference || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({ error: 'Name, trade, experience, reference, and valid coordinates are required.' });
      return;
    }

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    sqlite
      .prepare(
        `INSERT INTO seekers (id, name, role, trade, experience, reference, location, avatar, rate, rating, ratingCount, lat, lng, isOnline, uid, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 5.0, 0, ?, ?, 1, ?, ?)`
      )
      .run(id, name, role, trade, experience, reference, location, avatar, rate, lat, lng, authUser.uid, createdAt);

    broadcastSync('seekers', authUser.uid);
    res.status(201).json({
      item: {
        id,
        name,
        role,
        trade,
        experience,
        reference,
        location,
        avatar,
        rate,
        rating: 5.0,
        ratingCount: 0,
        lat,
        lng,
        isOnline: true,
        uid: authUser.uid,
        createdAt,
      },
    });
  });

  // Edit Seeker Profile (Owner Only)
  app.patch('/api/seekers/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const existing = sqlite.prepare('SELECT * FROM seekers WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Seeker profile not found.' });
      return;
    }
    if (existing.uid !== authUser.uid) {
      res.status(403).json({ error: 'You can only edit your own seeker profile.' });
      return;
    }

    const name = clampString(req.body?.name, 100) || String(existing.name);
    const trade = clampString(req.body?.trade, 100) || String(existing.trade);
    const role = clampString(req.body?.role, 100) || trade || String(existing.role);
    const experience = clampString(req.body?.experience, 1000) || String(existing.experience);
    const reference = clampString(req.body?.reference, 500) || String(existing.reference);
    const location = clampString(req.body?.location, 100) || String(existing.location);
    const avatar = safeImageDataOrUrl(req.body?.avatar) || String(existing.avatar || '');
    const rate = Number.isFinite(Number(req.body?.rate)) ? Number(req.body?.rate) : Number(existing.rate);
    const lat = Number.isFinite(Number(req.body?.lat)) ? Number(req.body?.lat) : Number(existing.lat);
    const lng = Number.isFinite(Number(req.body?.lng)) ? Number(req.body?.lng) : Number(existing.lng);

    sqlite
      .prepare(
        `UPDATE seekers
         SET name = ?, role = ?, trade = ?, experience = ?, reference = ?, location = ?, avatar = ?, rate = ?, lat = ?, lng = ?
         WHERE id = ?`
      )
      .run(name, role, trade, experience, reference, location, avatar, rate, lat, lng, req.params.id);

    broadcastSync('seekers', authUser.uid);
    const updated = sqlite.prepare('SELECT * FROM seekers WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ item: mapSeekerRow(updated) });
  });

  // Delete Seeker Profile (Owner Only)
  app.delete('/api/seekers/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const existing = sqlite.prepare('SELECT * FROM seekers WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Seeker profile not found.' });
      return;
    }
    if (existing.uid !== authUser.uid) {
      res.status(403).json({ error: 'You can only delete your own seeker profile.' });
      return;
    }

    sqlite.prepare('DELETE FROM seekers WHERE id = ?').run(req.params.id);
    broadcastSync('seekers', authUser.uid);
    res.json({ ok: true, deletedId: req.params.id });
  });

  // Post Gig
  app.post('/api/gigs', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const title = clampString(req.body?.title, 150);
    const company = clampString(req.body?.company, 100);
    const pay = Number(req.body?.pay) || 50;
    const location = clampString(req.body?.location, 100) || 'Local Area';
    const experienceNeeded = clampString(req.body?.experienceNeeded, 300);
    const experienceYears = clampString(req.body?.experienceYears, 40);
    const scheduleType = req.body?.scheduleType === 'scheduled' ? 'scheduled' : 'immediately';
    const gigDate = scheduleType === 'scheduled' ? clampString(req.body?.gigDate, 20) : '';
    const gigTime = scheduleType === 'scheduled' ? clampString(req.body?.gigTime, 20) : '';
    const lat = Number.isFinite(Number(req.body?.lat)) ? Number(req.body?.lat) : 40.7128;
    const lng = Number.isFinite(Number(req.body?.lng)) ? Number(req.body?.lng) : -74.0060;
    const ownerName = clampString(req.body?.ownerName, 100) || authUser.name || authUser.email.split('@')[0] || company;
    let ownerAvatar = safeImageDataOrUrl(req.body?.ownerAvatar) || '';
    if (!ownerAvatar) {
      const verifAvatarRow = sqlite
        .prepare('SELECT selfieUrl FROM verifications WHERE uid = ? ORDER BY createdAt DESC LIMIT 1')
        .get(authUser.uid) as { selfieUrl?: string } | undefined;
      ownerAvatar = safeImageDataOrUrl(verifAvatarRow?.selfieUrl) || '';
    }

    if (!title || !company) {
      res.status(400).json({ error: 'Gig title and poster/company are required.' });
      return;
    }
    if (!experienceNeeded) {
      res.status(400).json({ error: 'Experience needed is required.' });
      return;
    }
    if (scheduleType === 'scheduled' && (!gigDate || !gigTime)) {
      res.status(400).json({ error: 'Please select a date and time for a scheduled gig, or choose Immediately.' });
      return;
    }

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    sqlite
      .prepare(
        `INSERT INTO gigs (
          id, title, company, pay, location, experienceNeeded, experienceYears,
          scheduleType, gigDate, gigTime, lat, lng, ownerName, ownerAvatar, status, uid, createdAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`
      )
      .run(
        id,
        title,
        company,
        pay,
        location,
        experienceNeeded,
        experienceYears,
        scheduleType,
        gigDate,
        gigTime,
        lat,
        lng,
        ownerName,
        ownerAvatar,
        authUser.uid,
        createdAt
      );

    broadcastSync('gigs', authUser.uid);
    notifyUsersForNewGig({
      id,
      title,
      company,
      pay,
      location,
      experienceNeeded,
      lat,
      lng,
      uid: authUser.uid,
      ownerAvatar,
    });
    res.status(201).json({
      item: {
        id,
        title,
        company,
        pay,
        location,
        experienceNeeded,
        experienceYears,
        scheduleType,
        gigDate,
        gigTime,
        lat,
        lng,
        ownerName,
        ownerAvatar,
        status: 'open',
        uid: authUser.uid,
        createdAt,
      },
    });
  });

  // Edit Gig (Owner Only)
  app.patch('/api/gigs/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const existing = sqlite.prepare('SELECT * FROM gigs WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Gig not found.' });
      return;
    }
    if (existing.uid !== authUser.uid) {
      res.status(403).json({ error: 'You can only edit your own gig.' });
      return;
    }

    const title = clampString(req.body?.title, 150) || String(existing.title);
    const company = clampString(req.body?.company, 100) || String(existing.company);
    const pay = Number.isFinite(Number(req.body?.pay)) ? Number(req.body?.pay) : Number(existing.pay);
    const location = clampString(req.body?.location, 100) || String(existing.location);
    const experienceNeeded = clampString(req.body?.experienceNeeded, 300) || String(existing.experienceNeeded || '');
    const experienceYears = clampString(req.body?.experienceYears, 40) || String(existing.experienceYears || '');
    const scheduleType = req.body?.scheduleType === 'scheduled' ? 'scheduled' : req.body?.scheduleType === 'immediately' ? 'immediately' : String(existing.scheduleType || 'immediately');
    const gigDate = scheduleType === 'scheduled' ? clampString(req.body?.gigDate, 20) : '';
    const gigTime = scheduleType === 'scheduled' ? clampString(req.body?.gigTime, 20) : '';
    const lat = Number.isFinite(Number(req.body?.lat)) ? Number(req.body?.lat) : Number(existing.lat);
    const lng = Number.isFinite(Number(req.body?.lng)) ? Number(req.body?.lng) : Number(existing.lng);

    sqlite
      .prepare(
        `UPDATE gigs
         SET title = ?, company = ?, pay = ?, location = ?, experienceNeeded = ?, experienceYears = ?,
             scheduleType = ?, gigDate = ?, gigTime = ?, lat = ?, lng = ?
         WHERE id = ?`
      )
      .run(title, company, pay, location, experienceNeeded, experienceYears, scheduleType, gigDate, gigTime, lat, lng, req.params.id);

    broadcastSync('gigs', authUser.uid);
    const updated = sqlite.prepare('SELECT * FROM gigs WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ item: updated });
  });

  // Delete Gig (Owner Only)
  app.delete('/api/gigs/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const existing = sqlite.prepare('SELECT * FROM gigs WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Gig not found.' });
      return;
    }
    if (existing.uid !== authUser.uid) {
      res.status(403).json({ error: 'You can only delete your own gig.' });
      return;
    }

    sqlite.prepare('DELETE FROM gigs WHERE id = ?').run(req.params.id);
    sqlite
      .prepare("UPDATE gig_applications SET status = 'cancelled', cancelReason = 'Gig was removed by owner', cancelledAt = ? WHERE gigId = ? AND status = 'waiting'")
      .run(new Date().toISOString(), req.params.id);

    broadcastSync('gigs', authUser.uid);
    broadcastSync('gig_applications', authUser.uid);
    res.json({ ok: true, deletedId: req.params.id });
  });

  // Post Marketplace Item
  app.post('/api/marketplace', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const title = clampString(req.body?.title, 150);
    const price = Number(req.body?.price);
    const category = clampString(req.body?.category, 50) || 'General';
    const location = clampString(req.body?.location, 100) || 'Local';
    const description = clampString(req.body?.description, 500);
    const lat = Number.isFinite(Number(req.body?.lat)) ? Number(req.body?.lat) : 40.7128;
    const lng = Number.isFinite(Number(req.body?.lng)) ? Number(req.body?.lng) : -74.0060;
    const ownerName = clampString(req.body?.ownerName, 100) || authUser.name || authUser.email.split('@')[0] || 'Seller';
    const defaultMarketImage = 'https://images.unsplash.com/photo-1526738549149-8e07eca6c147?w=600&h=600&fit=crop';
    const rawImages = Array.isArray(req.body?.images) ? req.body.images : [];
    const uploadedImages = rawImages
      .map((img: unknown) => safeImageDataOrUrl(img))
      .filter(Boolean)
      .slice(0, 4);
    const singleFallback = safeImageDataOrUrl(req.body?.image);
    const images = uploadedImages.length > 0 ? uploadedImages : [singleFallback || defaultMarketImage];
    const image = images[0];
    let ownerAvatar = safeImageDataOrUrl(req.body?.ownerAvatar) || '';
    if (!ownerAvatar) {
      const verifAvatarRow = sqlite
        .prepare('SELECT selfieUrl FROM verifications WHERE uid = ? ORDER BY createdAt DESC LIMIT 1')
        .get(authUser.uid) as { selfieUrl?: string } | undefined;
      ownerAvatar = safeImageDataOrUrl(verifAvatarRow?.selfieUrl) || '';
    }

    if (!title || !Number.isFinite(price) || price < 0) {
      res.status(400).json({ error: 'Valid item title and price are required.' });
      return;
    }

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    sqlite
      .prepare(
        `INSERT INTO marketplace (id, title, price, location, image, images, category, description, lat, lng, ownerName, ownerAvatar, status, uid, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'available', ?, ?)`
      )
      .run(id, title, price, location, image, JSON.stringify(images), category, description, lat, lng, ownerName, ownerAvatar, authUser.uid, createdAt);

    broadcastSync('marketplace', authUser.uid);
    res.status(201).json({
      item: {
        id,
        title,
        price,
        location,
        image,
        images,
        category,
        description,
        lat,
        lng,
        ownerName,
        ownerAvatar,
        status: 'available',
        uid: authUser.uid,
        createdAt,
      },
    });
  });

  // Edit Marketplace Item (Owner Only)
  app.patch('/api/marketplace/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const existing = sqlite.prepare('SELECT * FROM marketplace WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Marketplace item not found.' });
      return;
    }
    if (existing.uid !== authUser.uid) {
      res.status(403).json({ error: 'You can only edit your own listing.' });
      return;
    }

    const title = clampString(req.body?.title, 150) || String(existing.title);
    const price = Number.isFinite(Number(req.body?.price)) ? Number(req.body?.price) : Number(existing.price);
    const category = clampString(req.body?.category, 50) || String(existing.category || 'General');
    const location = clampString(req.body?.location, 100) || String(existing.location || 'Local');
    const description = typeof req.body?.description === 'string' ? clampString(req.body.description, 500) : String(existing.description || '');
    const lat = Number.isFinite(Number(req.body?.lat)) ? Number(req.body?.lat) : Number(existing.lat);
    const lng = Number.isFinite(Number(req.body?.lng)) ? Number(req.body?.lng) : Number(existing.lng);

    let images: string[] = [];
    if (Array.isArray(req.body?.images)) {
      images = req.body.images
        .map((img: unknown) => safeImageDataOrUrl(img))
        .filter(Boolean)
        .slice(0, 4);
    }
    if (images.length === 0) {
      const fallback = safeImageDataOrUrl(req.body?.image);
      if (fallback) {
        images = [fallback];
      } else {
        const mapped = mapMarketplaceRow(existing);
        images = (mapped.images as string[]) || [String(existing.image)];
      }
    }
    const image = images[0] || String(existing.image);

    sqlite
      .prepare(
        `UPDATE marketplace
         SET title = ?, price = ?, category = ?, location = ?, description = ?, lat = ?, lng = ?, image = ?, images = ?
         WHERE id = ?`
      )
      .run(title, price, category, location, description, lat, lng, image, JSON.stringify(images), req.params.id);

    broadcastSync('marketplace', authUser.uid);
    const updated = sqlite.prepare('SELECT * FROM marketplace WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ item: mapMarketplaceRow(updated) });
  });

  // Delete Marketplace Item (Owner Only)
  app.delete('/api/marketplace/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const existing = sqlite.prepare('SELECT * FROM marketplace WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Marketplace item not found.' });
      return;
    }
    if (existing.uid !== authUser.uid) {
      res.status(403).json({ error: 'You can only delete your own listing.' });
      return;
    }

    sqlite.prepare('DELETE FROM marketplace WHERE id = ?').run(req.params.id);
    sqlite
      .prepare("UPDATE marketplace_orders SET status = 'cancelled', cancelReason = 'Listing was removed by seller', cancelledAt = ? WHERE itemId = ? AND status = 'waiting'")
      .run(new Date().toISOString(), req.params.id);

    broadcastSync('marketplace', authUser.uid);
    broadcastSync('marketplace_orders', authUser.uid);
    res.json({ ok: true, deletedId: req.params.id });
  });

  // Post Referral
  app.post('/api/referrals', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const title = clampString(req.body?.title, 150);
    const reward = Number(req.body?.reward) || 20;
    const code = clampString(req.body?.code, 50) || `MAP-${Math.floor(1000 + Math.random() * 9000)}`;

    if (!title) {
      res.status(400).json({ error: 'Referral program title is required.' });
      return;
    }

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    sqlite
      .prepare(
        `INSERT INTO referrals (id, title, reward, code, uid, createdAt)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(id, title, reward, code, authUser.uid, createdAt);

    broadcastSync('referrals', authUser.uid);
    res.status(201).json({ item: { id, title, reward, code, uid: authUser.uid, createdAt } });
  });

  // Hire Requests (scoped strictly to the signed-in owner or seeker)
  app.get('/api/hire-requests', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const rows = sqlite
      .prepare('SELECT * FROM hire_requests WHERE ownerUid = ? OR seekerUid = ? ORDER BY createdAt DESC')
      .all(authUser.uid, authUser.uid) as Record<string, unknown>[];
    res.json({ items: rows.map(mapHireRow) });
  });

  app.post('/api/hire-requests', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const seekerId = clampString(req.body?.seekerId, 120);
    const seekerRow = sqlite.prepare('SELECT * FROM seekers WHERE id = ?').get(seekerId) as Record<string, unknown> | undefined;
    if (!seekerRow) {
      res.status(404).json({ error: 'Selected Seeker was not found.' });
      return;
    }
    const seekerUid = String(seekerRow.uid || '');
    if (seekerUid === authUser.uid) {
      res.status(400).json({ error: 'You cannot hire yourself.' });
      return;
    }

    const destLat = Number(req.body?.destLat);
    const destLng = Number(req.body?.destLng);
    if (!Number.isFinite(destLat) || !Number.isFinite(destLng)) {
      res.status(400).json({ error: 'Valid destination coordinates are required.' });
      return;
    }

    const ownerName = clampString(req.body?.ownerName, 100) || authUser.name || authUser.email.split('@')[0] || 'Gig Owner';
    const ownerEmail = authUser.email || clampString(req.body?.ownerEmail, 160);
    const ownerAvatar = safeImageDataOrUrl(req.body?.ownerAvatar) || '';
    const ownerVerifRow = sqlite
      .prepare("SELECT status FROM verifications WHERE uid = ? AND status IN ('approved', 'pending') LIMIT 1")
      .get(authUser.uid) as Record<string, unknown> | undefined;
    const ownerVerified = authUser.email === ADMIN_EMAIL || Boolean(ownerVerifRow) ? 1 : 0;
    const ownerNotes = clampString(req.body?.ownerNotes, 300);
    const destLabel = clampString(req.body?.destLabel, 120) || ownerName;

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const seekerLat = Number(seekerRow.lat ?? destLat + 0.008);
    const seekerLng = Number(seekerRow.lng ?? destLng + 0.008);

    sqlite
      .prepare(
        `INSERT INTO hire_requests (
          id, seekerId, seekerUid, seekerName, seekerAvatar, seekerTrade, seekerLat, seekerLng, rate,
          ownerUid, ownerName, ownerEmail, ownerAvatar, ownerVerified, ownerNotes,
          destLat, destLng, destLabel, status, seekerAcknowledged, createdAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting', 0, ?)`
      )
      .run(
        id,
        seekerId,
        seekerUid,
        String(seekerRow.name),
        String(seekerRow.avatar),
        String(seekerRow.trade || seekerRow.role),
        seekerLat,
        seekerLng,
        Number(seekerRow.rate),
        authUser.uid,
        ownerName,
        ownerEmail,
        ownerAvatar,
        ownerVerified,
        ownerNotes,
        destLat,
        destLng,
        destLabel,
        createdAt
      );

    broadcastSync('hire_requests', authUser.uid);
    void sendPushToUser({
      uid: seekerUid,
      category: 'hiring_requests',
      title: `New Hiring Request from ${ownerName}`,
      body: `${String(seekerRow.trade || seekerRow.role)} • $${Number(seekerRow.rate)}/hr at ${destLabel}`,
      url: `/?open=seekers&entityId=${encodeURIComponent(id)}`,
      actionType: 'open_hire_request',
      entityId: id,
      avatar: ownerAvatar,
      dedupeKey: `hire_request_created:${id}`,
    });
    const createdRow = sqlite.prepare('SELECT * FROM hire_requests WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json({ item: mapHireRow(createdRow) });
  });

  app.patch('/api/hire-requests/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const existing = sqlite.prepare('SELECT * FROM hire_requests WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Hire request not found.' });
      return;
    }
    const isOwner = existing.ownerUid === authUser.uid;
    const isSeeker = existing.seekerUid === authUser.uid;
    if (!isOwner && !isSeeker) {
      res.status(403).json({ error: 'Not authorized to modify this hire request.' });
      return;
    }

    const body = req.body || {};
    let touchSeekers = false;

    if (body.status === 'accepted') {
      if (!isSeeker) {
        res.status(403).json({ error: 'Only the Seeker can accept this request.' });
        return;
      }
      const sLat = Number.isFinite(Number(body.seekerLat)) ? Number(body.seekerLat) : Number(existing.seekerLat);
      const sLng = Number.isFinite(Number(body.seekerLng)) ? Number(body.seekerLng) : Number(existing.seekerLng);
      sqlite
        .prepare("UPDATE hire_requests SET status = 'accepted', acceptedAt = ?, seekerLat = ?, seekerLng = ? WHERE id = ?")
        .run(new Date().toISOString(), sLat, sLng, req.params.id);
    } else if (body.status === 'declined') {
      if (!isSeeker) {
        res.status(403).json({ error: 'Only the Seeker can decline this request.' });
        return;
      }
      sqlite.prepare("UPDATE hire_requests SET status = 'declined' WHERE id = ?").run(req.params.id);
    } else if (body.status === 'cancelled') {
      const reason = clampString(body.cancelReason, 300);
      if (existing.status === 'accepted' && reason.length < 3) {
        res.status(400).json({ error: 'A cancellation reason is required to cancel navigation.' });
        return;
      }
      const actorRole = isOwner ? 'owner' : 'seeker';
      const actorName =
        clampString(body.cancelledByName, 100) ||
        authUser.name ||
        authUser.email.split('@')[0] ||
        (isOwner ? String(existing.ownerName) : String(existing.seekerName));
      sqlite
        .prepare(
          `UPDATE hire_requests
           SET status = 'cancelled', cancelReason = ?, cancelledByUid = ?, cancelledByName = ?, cancelledByRole = ?, cancelAcknowledged = 0, cancelledAt = ?
           WHERE id = ?`
        )
        .run(reason, authUser.uid, actorName, actorRole, new Date().toISOString(), req.params.id);
    } else if (body.status === 'completed') {
      if (!isOwner) {
        res.status(403).json({ error: 'Only the Gig Owner can mark a gig completed and rate the Seeker.' });
        return;
      }
      const ratingVal = Number(body.rating);
      if (!Number.isFinite(ratingVal) || ratingVal < 1 || ratingVal > 5) {
        res.status(400).json({ error: 'Rating must be between 1 and 5 stars.' });
        return;
      }
      sqlite
        .prepare(
          `UPDATE hire_requests
           SET status = 'completed', rating = ?, seekerAcknowledged = 0, completedAt = ?
           WHERE id = ?`
        )
        .run(ratingVal, new Date().toISOString(), req.params.id);

      const seekerRow = sqlite.prepare('SELECT rating, ratingCount FROM seekers WHERE id = ?').get(String(existing.seekerId)) as
        | { rating: number; ratingCount: number }
        | undefined;
      if (seekerRow) {
        const prevCount = Number(seekerRow.ratingCount || 0);
        const prevAvg = Number(seekerRow.rating || 5);
        const nextCount = prevCount + 1;
        const nextAvg = Number(((prevAvg * prevCount + ratingVal) / nextCount).toFixed(1));
        sqlite
          .prepare('UPDATE seekers SET rating = ?, ratingCount = ? WHERE id = ?')
          .run(nextAvg, nextCount, String(existing.seekerId));
        touchSeekers = true;
      }
    } else if (body.seekerAcknowledged === true) {
      if (!isSeeker) {
        res.status(403).json({ error: 'Only the Seeker can acknowledge completion.' });
        return;
      }
      sqlite.prepare('UPDATE hire_requests SET seekerAcknowledged = 1 WHERE id = ?').run(req.params.id);
    } else if (body.cancelAcknowledged === true) {
      if (existing.cancelledByUid === authUser.uid) {
        res.status(403).json({ error: 'Only the recipient can acknowledge cancellation.' });
        return;
      }
      sqlite.prepare('UPDATE hire_requests SET cancelAcknowledged = 1 WHERE id = ?').run(req.params.id);
    } else if (Number.isFinite(Number(body.seekerLat)) && Number.isFinite(Number(body.seekerLng))) {
      if (!isSeeker || existing.status !== 'accepted') {
        res.status(403).json({ error: 'Only active Seeker can update live route coordinates.' });
        return;
      }
      sqlite
        .prepare('UPDATE hire_requests SET seekerLat = ?, seekerLng = ? WHERE id = ?')
        .run(Number(body.seekerLat), Number(body.seekerLng), req.params.id);
    } else {
      res.status(400).json({ error: 'No valid update fields supplied.' });
      return;
    }

    broadcastSync('hire_requests', authUser.uid);
    if (touchSeekers) {
      broadcastSync('seekers', authUser.uid);
    }

    if (body.status === 'accepted') {
      void sendPushToUser({
        uid: String(existing.ownerUid),
        category: 'application_updates',
        title: `Request Accepted: ${String(existing.seekerName)}`,
        body: `${String(existing.seekerName)} accepted your hire request for ${String(existing.destLabel)}.`,
        url: `/?open=seekers&entityId=${encodeURIComponent(req.params.id)}`,
        actionType: 'open_hire_request',
        entityId: req.params.id,
        avatar: String(existing.seekerAvatar || ''),
        dedupeKey: `hire_request_accepted:${req.params.id}`,
      });
    } else if (body.status === 'declined') {
      void sendPushToUser({
        uid: String(existing.ownerUid),
        category: 'application_updates',
        title: `Request Declined: ${String(existing.seekerName)}`,
        body: `${String(existing.seekerName)} could not take your hiring request right now.`,
        url: `/?open=seekers&entityId=${encodeURIComponent(req.params.id)}`,
        actionType: 'open_hire_request',
        entityId: req.params.id,
        avatar: String(existing.seekerAvatar || ''),
        dedupeKey: `hire_request_declined:${req.params.id}`,
      });
    } else if (body.status === 'cancelled') {
      const targetUid = isOwner ? String(existing.seekerUid) : String(existing.ownerUid);
      const actorName = isOwner ? String(existing.ownerName) : String(existing.seekerName);
      void sendPushToUser({
        uid: targetUid,
        category: 'hiring_requests',
        title: `Hire Request Cancelled`,
        body: `${actorName} cancelled the hire request${body.cancelReason ? `: ${clampString(body.cancelReason, 120)}` : '.'}`,
        url: `/?open=seekers&entityId=${encodeURIComponent(req.params.id)}`,
        actionType: 'open_hire_request',
        entityId: req.params.id,
        dedupeKey: `hire_request_cancelled:${req.params.id}:${targetUid}`,
      });
    } else if (body.status === 'completed') {
      void sendPushToUser({
        uid: String(existing.seekerUid),
        category: 'subscription_payments',
        title: `Payment & Completion Receipt: $${Number(existing.rate)}`,
        body: `${String(existing.ownerName)} marked the hire completed (${Number(body.rating)}★ rating).`,
        url: `/?open=seekers&entityId=${encodeURIComponent(req.params.id)}`,
        actionType: 'open_hire_request',
        entityId: req.params.id,
        avatar: String(existing.ownerAvatar || ''),
        dedupeKey: `hire_request_completed:${req.params.id}`,
      });
    }

    const updatedRow = sqlite.prepare('SELECT * FROM hire_requests WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ item: mapHireRow(updatedRow) });
  });

  // Gig Applications (mirrors Seeker hire requests, scoped to Gig Owner or Applicant)
  app.get('/api/gig-applications', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const rows = sqlite
      .prepare('SELECT * FROM gig_applications WHERE ownerUid = ? OR applicantUid = ? ORDER BY createdAt DESC')
      .all(authUser.uid, authUser.uid) as Record<string, unknown>[];
    res.json({ items: rows.map(mapGigApplicationRow) });
  });

  app.post('/api/gig-applications', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const gigId = clampString(req.body?.gigId, 120);
    if (!gigId) {
      res.status(400).json({ error: 'Gig ID is required.' });
      return;
    }
    const gigRow = sqlite.prepare('SELECT * FROM gigs WHERE id = ?').get(gigId) as Record<string, unknown> | undefined;
    if (!gigRow) {
      res.status(404).json({ error: 'Selected Gig was not found.' });
      return;
    }
    const ownerUid = String(gigRow.uid || '');
    if (ownerUid && ownerUid === authUser.uid) {
      res.status(400).json({ error: 'You cannot apply to your own gig.' });
      return;
    }
    if (String(gigRow.status || 'open') !== 'open') {
      res.status(400).json({ error: 'This gig is no longer accepting applications.' });
      return;
    }

    const duplicate = sqlite
      .prepare("SELECT id FROM gig_applications WHERE gigId = ? AND applicantUid = ? AND status IN ('waiting', 'accepted') LIMIT 1")
      .get(gigId, authUser.uid);
    if (duplicate) {
      res.status(400).json({ error: 'You already have an active application for this gig.' });
      return;
    }

    const applicantLat = Number(req.body?.applicantLat);
    const applicantLng = Number(req.body?.applicantLng);
    if (!Number.isFinite(applicantLat) || !Number.isFinite(applicantLng)) {
      res.status(400).json({ error: 'Valid current location coordinates are required.' });
      return;
    }

    const applicantName = clampString(req.body?.applicantName, 100) || authUser.name || authUser.email.split('@')[0] || 'Applicant';
    const applicantEmail = authUser.email || clampString(req.body?.applicantEmail, 160);
    const applicantAvatar = safeImageDataOrUrl(req.body?.applicantAvatar) || '';
    const applicantVerifRow = sqlite
      .prepare("SELECT status FROM verifications WHERE uid = ? AND status IN ('approved', 'pending') LIMIT 1")
      .get(authUser.uid) as Record<string, unknown> | undefined;
    const applicantVerified = authUser.email === ADMIN_EMAIL || Boolean(applicantVerifRow) ? 1 : 0;
    const applicantMessage = clampString(req.body?.applicantMessage, 300);
    const applicantExperience = clampString(req.body?.applicantExperience, 300);

    const destLat = Number(gigRow.lat ?? 40.7128);
    const destLng = Number(gigRow.lng ?? -74.0060);
    const destLabel = String(gigRow.location || gigRow.title || 'Gig Location');
    const ownerName = String(gigRow.ownerName || gigRow.company || 'Gig Owner');
    const ownerAvatar = String(gigRow.ownerAvatar || '');

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();

    sqlite
      .prepare(
        `INSERT INTO gig_applications (
          id, gigId, gigTitle, gigCompany, gigPay, gigLocation, gigExperienceNeeded, gigExperienceYears,
          gigScheduleType, gigDate, gigTime, ownerUid, ownerName, ownerAvatar,
          applicantUid, applicantName, applicantEmail, applicantAvatar, applicantVerified,
          applicantMessage, applicantExperience, applicantLat, applicantLng,
          destLat, destLng, destLabel, status, applicantAcknowledged, createdAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting', 0, ?)`
      )
      .run(
        id,
        gigId,
        String(gigRow.title),
        String(gigRow.company),
        Number(gigRow.pay),
        String(gigRow.location),
        String(gigRow.experienceNeeded || ''),
        String(gigRow.experienceYears || ''),
        String(gigRow.scheduleType || 'immediately'),
        String(gigRow.gigDate || ''),
        String(gigRow.gigTime || ''),
        ownerUid,
        ownerName,
        ownerAvatar,
        authUser.uid,
        applicantName,
        applicantEmail,
        applicantAvatar,
        applicantVerified,
        applicantMessage,
        applicantExperience,
        applicantLat,
        applicantLng,
        destLat,
        destLng,
        destLabel,
        createdAt
      );

    broadcastSync('gig_applications', authUser.uid);
    if (ownerUid) {
      void sendPushToUser({
        uid: ownerUid,
        category: 'seeker_applications',
        title: `New Seeker Application: ${String(gigRow.title)}`,
        body: `${applicantName} applied for $${Number(gigRow.pay)} in ${String(gigRow.location)}.`,
        url: `/?open=gigs&entityId=${encodeURIComponent(id)}`,
        actionType: 'open_gig_application',
        entityId: id,
        avatar: applicantAvatar,
        dedupeKey: `gig_application_created:${id}`,
      });
    }
    const createdRow = sqlite.prepare('SELECT * FROM gig_applications WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json({ item: mapGigApplicationRow(createdRow) });
  });

  app.patch('/api/gig-applications/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const existing = sqlite.prepare('SELECT * FROM gig_applications WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Gig application not found.' });
      return;
    }
    const isOwner = existing.ownerUid === authUser.uid;
    const isApplicant = existing.applicantUid === authUser.uid;
    if (!isOwner && !isApplicant) {
      res.status(403).json({ error: 'Not authorized to modify this gig application.' });
      return;
    }

    const body = req.body || {};
    let touchGigs = false;
    let touchSeekers = false;

    if (body.status === 'accepted') {
      if (!isOwner) {
        res.status(403).json({ error: 'Only the Gig Owner can accept an applicant.' });
        return;
      }
      sqlite
        .prepare("UPDATE gig_applications SET status = 'accepted', acceptedAt = ? WHERE id = ?")
        .run(new Date().toISOString(), req.params.id);
      sqlite
        .prepare("UPDATE gig_applications SET status = 'declined' WHERE gigId = ? AND id != ? AND status = 'waiting'")
        .run(String(existing.gigId), req.params.id);
      sqlite
        .prepare("UPDATE gigs SET status = 'in_progress' WHERE id = ?")
        .run(String(existing.gigId));
      touchGigs = true;
    } else if (body.status === 'declined') {
      if (!isOwner) {
        res.status(403).json({ error: 'Only the Gig Owner can decline an applicant.' });
        return;
      }
      sqlite.prepare("UPDATE gig_applications SET status = 'declined' WHERE id = ?").run(req.params.id);
    } else if (body.status === 'cancelled') {
      const reason = clampString(body.cancelReason, 300);
      if (existing.status === 'accepted' && reason.length < 3) {
        res.status(400).json({ error: 'A cancellation reason is required to cancel navigation.' });
        return;
      }
      const actorRole = isOwner ? 'owner' : 'applicant';
      const actorName =
        clampString(body.cancelledByName, 100) ||
        authUser.name ||
        authUser.email.split('@')[0] ||
        (isOwner ? String(existing.ownerName) : String(existing.applicantName));
      sqlite
        .prepare(
          `UPDATE gig_applications
           SET status = 'cancelled', cancelReason = ?, cancelledByUid = ?, cancelledByName = ?, cancelledByRole = ?, cancelAcknowledged = 0, cancelledAt = ?
           WHERE id = ?`
        )
        .run(reason, authUser.uid, actorName, actorRole, new Date().toISOString(), req.params.id);
      if (existing.status === 'accepted') {
        sqlite.prepare("UPDATE gigs SET status = 'open' WHERE id = ?").run(String(existing.gigId));
        touchGigs = true;
      }
      const targetUid = isOwner ? String(existing.applicantUid) : String(existing.ownerUid);
      void sendPushToUser({
        uid: targetUid,
        category: 'application_updates',
        title: `Gig Update: ${String(existing.gigTitle)} Cancelled`,
        body: `${actorName} cancelled the gig${reason ? `: ${reason}` : '.'}`,
        url: `/?open=gigs&entityId=${encodeURIComponent(req.params.id)}`,
        actionType: 'open_gig_application',
        entityId: req.params.id,
        dedupeKey: `gig_app_cancelled:${req.params.id}:${targetUid}`,
      });
    } else if (body.status === 'completed') {
      if (!isOwner) {
        res.status(403).json({ error: 'Only the Gig Owner can mark a gig completed and rate the worker.' });
        return;
      }
      const ratingVal = Number(body.rating);
      if (!Number.isFinite(ratingVal) || ratingVal < 1 || ratingVal > 5) {
        res.status(400).json({ error: 'Rating must be between 1 and 5 stars.' });
        return;
      }
      sqlite
        .prepare(
          `UPDATE gig_applications
           SET status = 'completed', rating = ?, applicantAcknowledged = 0, completedAt = ?
           WHERE id = ?`
        )
        .run(ratingVal, new Date().toISOString(), req.params.id);
      sqlite.prepare("UPDATE gigs SET status = 'completed' WHERE id = ?").run(String(existing.gigId));
      touchGigs = true;

      // Also update applicant's Seeker rating if they are a registered Seeker
      const seekerRow = sqlite
        .prepare('SELECT id, rating, ratingCount FROM seekers WHERE uid = ? LIMIT 1')
        .get(String(existing.applicantUid)) as { id: string; rating: number; ratingCount: number } | undefined;
      if (seekerRow) {
        const prevCount = Number(seekerRow.ratingCount || 0);
        const prevAvg = Number(seekerRow.rating || 5);
        const nextCount = prevCount + 1;
        const nextAvg = Number(((prevAvg * prevCount + ratingVal) / nextCount).toFixed(1));
        sqlite
          .prepare('UPDATE seekers SET rating = ?, ratingCount = ? WHERE id = ?')
          .run(nextAvg, nextCount, seekerRow.id);
        touchSeekers = true;
      }
    } else if (body.applicantAcknowledged === true) {
      if (!isApplicant) {
        res.status(403).json({ error: 'Only the Applicant can acknowledge completion.' });
        return;
      }
      sqlite.prepare('UPDATE gig_applications SET applicantAcknowledged = 1 WHERE id = ?').run(req.params.id);
    } else if (body.cancelAcknowledged === true) {
      if (existing.cancelledByUid === authUser.uid) {
        res.status(403).json({ error: 'Only the recipient can acknowledge cancellation.' });
        return;
      }
      sqlite.prepare('UPDATE gig_applications SET cancelAcknowledged = 1 WHERE id = ?').run(req.params.id);
    } else if (Number.isFinite(Number(body.applicantLat)) && Number.isFinite(Number(body.applicantLng))) {
      if (!isApplicant || existing.status !== 'accepted') {
        res.status(403).json({ error: 'Only active Applicant can update live route coordinates.' });
        return;
      }
      sqlite
        .prepare('UPDATE gig_applications SET applicantLat = ?, applicantLng = ? WHERE id = ?')
        .run(Number(body.applicantLat), Number(body.applicantLng), req.params.id);
    } else {
      res.status(400).json({ error: 'No valid update fields supplied.' });
      return;
    }

    let declinedOthers: Array<{ id: string; applicantUid: string }> = [];
    if (body.status === 'accepted') {
      declinedOthers = sqlite
        .prepare("SELECT id, applicantUid FROM gig_applications WHERE gigId = ? AND id != ? AND status = 'declined'")
        .all(String(existing.gigId), req.params.id) as Array<{ id: string; applicantUid: string }>;
    }

    broadcastSync('gig_applications', authUser.uid);
    if (touchGigs) {
      broadcastSync('gigs', authUser.uid);
    }
    if (touchSeekers) {
      broadcastSync('seekers', authUser.uid);
    }

    if (body.status === 'accepted') {
      void sendPushToUser({
        uid: String(existing.applicantUid),
        category: 'application_updates',
        title: `Application Approved: ${String(existing.gigTitle)}`,
        body: `${String(existing.ownerName)} accepted you for $${Number(existing.gigPay)} at ${String(existing.destLabel)}.`,
        url: `/?open=gigs&entityId=${encodeURIComponent(req.params.id)}`,
        actionType: 'open_gig_application',
        entityId: req.params.id,
        avatar: String(existing.ownerAvatar || ''),
        dedupeKey: `gig_app_accepted:${req.params.id}`,
      });
      for (const other of declinedOthers) {
        if (other.applicantUid && other.applicantUid !== String(existing.applicantUid)) {
          void sendPushToUser({
            uid: other.applicantUid,
            category: 'application_updates',
            title: `Application Update: ${String(existing.gigTitle)}`,
            body: `Another seeker was selected for ${String(existing.gigTitle)}. Browse nearby open gigs.`,
            url: `/?open=gigs`,
            actionType: 'open_gigs',
            entityId: String(existing.gigId),
            dedupeKey: `gig_app_declined:${other.id}`,
          });
        }
      }
    } else if (body.status === 'declined') {
      void sendPushToUser({
        uid: String(existing.applicantUid),
        category: 'application_updates',
        title: `Application Declined: ${String(existing.gigTitle)}`,
        body: `${String(existing.ownerName)} declined your application for ${String(existing.gigTitle)}.`,
        url: `/?open=gigs`,
        actionType: 'open_gigs',
        entityId: String(existing.gigId),
        avatar: String(existing.ownerAvatar || ''),
        dedupeKey: `gig_app_declined:${req.params.id}`,
      });
    } else if (body.status === 'completed') {
      void sendPushToUser({
        uid: String(existing.applicantUid),
        category: 'subscription_payments',
        title: `Gig Payment Confirmed: $${Number(existing.gigPay)}`,
        body: `${String(existing.ownerName)} marked ${String(existing.gigTitle)} completed (${Number(body.rating)}★).`,
        url: `/?open=gigs&entityId=${encodeURIComponent(req.params.id)}`,
        actionType: 'open_gig_application',
        entityId: req.params.id,
        avatar: String(existing.ownerAvatar || ''),
        dedupeKey: `gig_app_completed:${req.params.id}`,
      });
    }

    const updatedRow = sqlite.prepare('SELECT * FROM gig_applications WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ item: mapGigApplicationRow(updatedRow) });
  });

  // Marketplace View/Buy Meetup Orders (mirrors Seeker hire requests, scoped to Seller or Buyer)
  app.get('/api/marketplace-orders', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const rows = sqlite
      .prepare('SELECT * FROM marketplace_orders WHERE sellerUid = ? OR buyerUid = ? ORDER BY createdAt DESC')
      .all(authUser.uid, authUser.uid) as Record<string, unknown>[];
    res.json({ items: rows.map(mapMarketplaceOrderRow) });
  });

  app.post('/api/marketplace-orders', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const itemId = clampString(req.body?.itemId, 120);
    if (!itemId) {
      res.status(400).json({ error: 'Item ID is required.' });
      return;
    }
    const itemRow = sqlite.prepare('SELECT * FROM marketplace WHERE id = ?').get(itemId) as Record<string, unknown> | undefined;
    if (!itemRow) {
      res.status(404).json({ error: 'Marketplace item was not found.' });
      return;
    }
    const sellerUid = String(itemRow.uid || '');
    if (sellerUid && sellerUid === authUser.uid) {
      res.status(400).json({ error: 'You cannot organize to view or buy your own listing.' });
      return;
    }
    if (String(itemRow.status || 'available') === 'sold') {
      res.status(400).json({ error: 'This item has already been sold.' });
      return;
    }

    const duplicate = sqlite
      .prepare("SELECT id FROM marketplace_orders WHERE itemId = ? AND buyerUid = ? AND status IN ('waiting', 'accepted') LIMIT 1")
      .get(itemId, authUser.uid);
    if (duplicate) {
      res.status(400).json({ error: 'You already have an active request for this item.' });
      return;
    }

    const buyerLat = Number(req.body?.buyerLat);
    const buyerLng = Number(req.body?.buyerLng);
    if (!Number.isFinite(buyerLat) || !Number.isFinite(buyerLng)) {
      res.status(400).json({ error: 'Valid current location coordinates are required.' });
      return;
    }

    const intent = req.body?.intent === 'view' ? 'view' : 'buy';
    const buyerName = clampString(req.body?.buyerName, 100) || authUser.name || authUser.email.split('@')[0] || 'Buyer';
    const buyerEmail = authUser.email || clampString(req.body?.buyerEmail, 160);
    let buyerAvatar = safeImageDataOrUrl(req.body?.buyerAvatar) || '';
    if (!buyerAvatar) {
      const verifAvatarRow = sqlite
        .prepare('SELECT selfieUrl FROM verifications WHERE uid = ? ORDER BY createdAt DESC LIMIT 1')
        .get(authUser.uid) as { selfieUrl?: string } | undefined;
      buyerAvatar = safeImageDataOrUrl(verifAvatarRow?.selfieUrl) || '';
    }
    const buyerVerifRow = sqlite
      .prepare("SELECT status FROM verifications WHERE uid = ? AND status IN ('approved', 'pending') LIMIT 1")
      .get(authUser.uid) as Record<string, unknown> | undefined;
    const buyerVerified = authUser.email === ADMIN_EMAIL || Boolean(buyerVerifRow) ? 1 : 0;
    const buyerNotes = clampString(req.body?.buyerNotes, 300);

    const sellerLat = Number(itemRow.lat ?? 40.7128);
    const sellerLng = Number(itemRow.lng ?? -74.0060);
    const destLat = sellerLat;
    const destLng = sellerLng;
    const destLabel = String(itemRow.location || itemRow.title || 'Pickup Location');
    const sellerName = String(itemRow.ownerName || 'Seller');
    const sellerAvatar = String(itemRow.ownerAvatar || '');

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();

    sqlite
      .prepare(
        `INSERT INTO marketplace_orders (
          id, itemId, itemTitle, itemPrice, itemCategory, itemLocation, itemImage, intent,
          sellerUid, sellerName, sellerAvatar, sellerLat, sellerLng,
          buyerUid, buyerName, buyerEmail, buyerAvatar, buyerVerified, buyerNotes,
          buyerLat, buyerLng, destLat, destLng, destLabel,
          status, buyerAcknowledged, createdAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting', 0, ?)`
      )
      .run(
        id,
        itemId,
        String(itemRow.title),
        Number(itemRow.price),
        String(itemRow.category || 'General'),
        String(itemRow.location || 'Local'),
        String(itemRow.image),
        intent,
        sellerUid,
        sellerName,
        sellerAvatar,
        sellerLat,
        sellerLng,
        authUser.uid,
        buyerName,
        buyerEmail,
        buyerAvatar,
        buyerVerified,
        buyerNotes,
        buyerLat,
        buyerLng,
        destLat,
        destLng,
        destLabel,
        createdAt
      );

    broadcastSync('marketplace_orders', authUser.uid);
    if (sellerUid) {
      void sendPushToUser({
        uid: sellerUid,
        category: 'seeker_applications',
        title: `New ${intent === 'view' ? 'Viewing' : 'Buy'} Request: ${String(itemRow.title)}`,
        body: `${buyerName} wants to ${intent === 'view' ? 'inspect' : 'buy'} this item ($${Number(itemRow.price)}).`,
        url: `/?open=marketplace&entityId=${encodeURIComponent(id)}`,
        actionType: 'open_marketplace_order',
        entityId: id,
        avatar: buyerAvatar,
        dedupeKey: `market_order_created:${id}`,
      });
    }
    const createdRow = sqlite.prepare('SELECT * FROM marketplace_orders WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json({ item: mapMarketplaceOrderRow(createdRow) });
  });

  app.patch('/api/marketplace-orders/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const existing = sqlite.prepare('SELECT * FROM marketplace_orders WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Marketplace request not found.' });
      return;
    }
    const isSeller = existing.sellerUid === authUser.uid;
    const isBuyer = existing.buyerUid === authUser.uid;
    if (!isSeller && !isBuyer) {
      res.status(403).json({ error: 'Not authorized to modify this marketplace request.' });
      return;
    }

    const body = req.body || {};
    let touchMarketplace = false;

    if (body.status === 'accepted') {
      if (!isSeller) {
        res.status(403).json({ error: 'Only the Seller can accept this request.' });
        return;
      }
      sqlite
        .prepare("UPDATE marketplace_orders SET status = 'accepted', acceptedAt = ? WHERE id = ?")
        .run(new Date().toISOString(), req.params.id);
      sqlite
        .prepare("UPDATE marketplace SET status = 'reserved' WHERE id = ?")
        .run(String(existing.itemId));
      touchMarketplace = true;
    } else if (body.status === 'declined') {
      if (!isSeller) {
        res.status(403).json({ error: 'Only the Seller can decline this request.' });
        return;
      }
      sqlite.prepare("UPDATE marketplace_orders SET status = 'declined' WHERE id = ?").run(req.params.id);
    } else if (body.status === 'cancelled') {
      const reason = clampString(body.cancelReason, 300);
      if (existing.status === 'accepted' && reason.length < 3) {
        res.status(400).json({ error: 'A cancellation reason is required to cancel navigation.' });
        return;
      }
      const actorRole = isSeller ? 'seller' : 'buyer';
      const actorName =
        clampString(body.cancelledByName, 100) ||
        authUser.name ||
        authUser.email.split('@')[0] ||
        (isSeller ? String(existing.sellerName) : String(existing.buyerName));
      sqlite
        .prepare(
          `UPDATE marketplace_orders
           SET status = 'cancelled', cancelReason = ?, cancelledByUid = ?, cancelledByName = ?, cancelledByRole = ?, cancelAcknowledged = 0, cancelledAt = ?
           WHERE id = ?`
        )
        .run(reason, authUser.uid, actorName, actorRole, new Date().toISOString(), req.params.id);
      if (existing.status === 'accepted') {
        sqlite.prepare("UPDATE marketplace SET status = 'available' WHERE id = ? AND status = 'reserved'").run(String(existing.itemId));
        touchMarketplace = true;
      }
    } else if (body.status === 'completed') {
      if (!isSeller) {
        res.status(403).json({ error: 'Only the Seller can mark this meetup completed and give a star rating.' });
        return;
      }
      const ratingVal = Number(body.rating);
      if (!Number.isFinite(ratingVal) || ratingVal < 1 || ratingVal > 5) {
        res.status(400).json({ error: 'Rating must be between 1 and 5 stars.' });
        return;
      }
      sqlite
        .prepare(
          `UPDATE marketplace_orders
           SET status = 'completed', rating = ?, buyerAcknowledged = 0, completedAt = ?
           WHERE id = ?`
        )
        .run(ratingVal, new Date().toISOString(), req.params.id);
      const nextItemStatus = body.markSold === true || (body.markSold !== false && existing.intent === 'buy') ? 'sold' : 'available';
      sqlite.prepare('UPDATE marketplace SET status = ? WHERE id = ?').run(nextItemStatus, String(existing.itemId));
      touchMarketplace = true;
    } else if (body.buyerAcknowledged === true) {
      if (!isBuyer) {
        res.status(403).json({ error: 'Only the Buyer can acknowledge completion.' });
        return;
      }
      sqlite.prepare('UPDATE marketplace_orders SET buyerAcknowledged = 1 WHERE id = ?').run(req.params.id);
    } else if (body.cancelAcknowledged === true) {
      if (existing.cancelledByUid === authUser.uid) {
        res.status(403).json({ error: 'Only the recipient can acknowledge cancellation.' });
        return;
      }
      sqlite.prepare('UPDATE marketplace_orders SET cancelAcknowledged = 1 WHERE id = ?').run(req.params.id);
    } else if (Number.isFinite(Number(body.buyerLat)) && Number.isFinite(Number(body.buyerLng))) {
      if (!isBuyer || existing.status !== 'accepted') {
        res.status(403).json({ error: 'Only active Buyer can update live route coordinates.' });
        return;
      }
      sqlite
        .prepare('UPDATE marketplace_orders SET buyerLat = ?, buyerLng = ? WHERE id = ?')
        .run(Number(body.buyerLat), Number(body.buyerLng), req.params.id);
    } else {
      res.status(400).json({ error: 'No valid update fields supplied.' });
      return;
    }

    broadcastSync('marketplace_orders', authUser.uid);
    if (touchMarketplace) {
      broadcastSync('marketplace', authUser.uid);
    }

    if (body.status === 'accepted') {
      void sendPushToUser({
        uid: String(existing.buyerUid),
        category: 'application_updates',
        title: `Meetup Accepted: ${String(existing.itemTitle)}`,
        body: `${String(existing.sellerName)} accepted your ${String(existing.intent)} request at ${String(existing.destLabel)}.`,
        url: `/?open=marketplace&entityId=${encodeURIComponent(req.params.id)}`,
        actionType: 'open_marketplace_order',
        entityId: req.params.id,
        avatar: String(existing.sellerAvatar || ''),
        dedupeKey: `market_order_accepted:${req.params.id}`,
      });
    } else if (body.status === 'declined') {
      void sendPushToUser({
        uid: String(existing.buyerUid),
        category: 'application_updates',
        title: `Meetup Declined: ${String(existing.itemTitle)}`,
        body: `${String(existing.sellerName)} declined your request for ${String(existing.itemTitle)}.`,
        url: `/?open=marketplace`,
        actionType: 'open_marketplace',
        entityId: String(existing.itemId),
        avatar: String(existing.sellerAvatar || ''),
        dedupeKey: `market_order_declined:${req.params.id}`,
      });
    } else if (body.status === 'completed') {
      void sendPushToUser({
        uid: String(existing.buyerUid),
        category: 'subscription_payments',
        title: `Transaction Completed: ${String(existing.itemTitle)}`,
        body: `${String(existing.sellerName)} confirmed completion ($${Number(existing.itemPrice)} • ${Number(body.rating)}★).`,
        url: `/?open=marketplace&entityId=${encodeURIComponent(req.params.id)}`,
        actionType: 'open_marketplace_order',
        entityId: req.params.id,
        avatar: String(existing.sellerAvatar || ''),
        dedupeKey: `market_order_completed:${req.params.id}`,
      });
    }

    const updatedRow = sqlite.prepare('SELECT * FROM marketplace_orders WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ item: mapMarketplaceOrderRow(updatedRow) });
  });

  // Ensure unmatched /api/* endpoints return JSON 404 rather than HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  // Global API error handler
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    console.warn('API error caught safely:', err?.message || err);
    if (!res.headersSent) {
      res.status(err?.status || 500).json({ error: err?.message || 'Internal server error' });
    }
  });

  return app;
}

let cachedServerlessApp: express.Express | null = null;
export function getServerlessApp(): express.Express {
  if (!cachedServerlessApp) {
    cachedServerlessApp = createExpressApp();
  }
  return cachedServerlessApp;
}

export async function startServer() {
  let wss: WebSocketServer | null = null;
  const app = createExpressApp({
    onBroadcastSync: (collectionName, actorUid) => {
      if (!wss) return;
      const payload = JSON.stringify({
        type: 'sync',
        collection: collectionName,
        actorUid: actorUid || null,
        at: Date.now(),
      });
      wss.clients.forEach((client) => {
        try {
          if (client.readyState === WebSocket.OPEN) {
            client.send(payload);
          }
        } catch (err: any) {
          console.warn('Broadcast send error:', err?.message || err);
        }
      });
    },
  });

  const server = http.createServer(app);
  wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('error', (err) => {
    console.warn('WSS server warning:', err?.message || err);
  });
  wss.on('connection', (ws) => {
    ws.on('error', (err) => {
      console.warn('Client socket warning:', err?.message || err);
    });
    try {
      ws.send(JSON.stringify({ type: 'connected', at: Date.now() }));
    } catch {
      // Socket not writable
    }
  });

  // Vite dev middleware or production static serving
  if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MapSphere server listening on http://0.0.0.0:${PORT}`);
  });
}

const isDirectEntry =
  !process.env.VERCEL &&
  !process.env.DISABLE_SERVER_AUTOSTART &&
  Boolean(process.argv[1] && (process.argv[1].endsWith('server.ts') || process.argv[1].endsWith('server.js')));

if (isDirectEntry) {
  void startServer();
}
