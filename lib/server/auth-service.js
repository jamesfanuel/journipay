import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DEV_FALLBACK_SECRET = 'catatstruk_dev_secret_change_in_prod';
const IS_PROD = process.env.APP_ENV === 'production' && process.env.APP_ENV !== 'development';

function getAuthSecret() {
  const raw = String(process.env.AUTH_SECRET || '').trim();
  const usingRemoteDb = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (IS_PROD || usingRemoteDb) {
    if (!raw || raw === DEV_FALLBACK_SECRET || raw === 'ganti_dengan_string_acak_panjang') {
      throw new Error('AUTH_SECRET wajib diisi saat menggunakan database remote (Supabase) atau mode production!');
    }
    return raw;
  }
  // Mode development lokal (JSON fallback) saja yang boleh pakai dev fallback
  return raw || DEV_FALLBACK_SECRET;
}

const AUTH_SECRET = getAuthSecret();
const ENC_KEY = crypto
  .createHash('sha256')
  .update(process.env.DATA_ENCRYPTION_KEY || AUTH_SECRET)
  .digest();
const LEGACY_ENC_KEY = crypto
  .createHash('sha256')
  .update(DEV_FALLBACK_SECRET)
  .digest();

export function encryptField(plain) {
  const text = String(plain || '').trim();
  if (!text) return '';
  if (text.startsWith('enc$v1$')) return text;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENC_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc$v1$${iv.toString('base64url')}$${tag.toString('base64url')}$${encrypted.toString('base64url')}`;
}

export function decryptField(stored) {
  const s = String(stored || '').trim();
  if (!s) return '';
  if (!s.startsWith('enc$v1$')) return s;
  const parts = s.split('$');
  if (parts.length !== 5) return '';
  const [, , ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64url');
  const tag = Buffer.from(tagB64, 'base64url');
  const data = Buffer.from(dataB64, 'base64url');

  for (const key of [ENC_KEY, LEGACY_ENC_KEY]) {
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
      return decrypted.toString('utf8');
    } catch { }
  }
  return '';
}

export function maskEmail(email) {
  const raw = String(email || '').trim();
  if (!raw || !raw.includes('@')) return raw;
  const [local, domain] = raw.split('@');
  if (!local || !domain) return raw;
  const maskedLocal = local.length <= 2
    ? `${local[0]}****`
    : `${local.slice(0, 2)}****${local.length > 4 ? local.slice(-1) : ''}`;
  return `${maskedLocal}@${domain}`;
}

export function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(plain, stored) {
  const s = String(stored || '');
  if (s.startsWith('scrypt$')) {
    const parts = s.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    const actualBuf = crypto.scryptSync(String(plain), salt, 64);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (actualBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  }
  return s === String(plain);
}

export function getWibParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = map.hour === '24' ? '00' : map.hour;
  return {
    date: `${map.year}-${map.month}-${map.day}`,
    timestamp: `${map.year}-${map.month}-${map.day} ${hour}:${map.minute}:${map.second}`,
  };
}

export function getWibTimestamp() {
  return getWibParts().timestamp;
}

export function computePremiumMeta(untilRaw) {
  const until = untilRaw ? String(untilRaw).slice(0, 10) : '';
  if (!until || !/^\d{4}-\d{2}-\d{2}$/.test(until)) {
    return {
      is_premium_until: null,
      is_premium: false,
      is_lifetime: false,
      is_expired: false,
      is_expiring_soon: false,
      days_remaining: 0,
    };
  }
  if (until === '9999-01-01') {
    return {
      is_premium_until: '9999-01-01',
      is_premium: true,
      is_lifetime: true,
      is_expired: false,
      is_expiring_soon: false,
      days_remaining: null,
    };
  }

  const todayWib = getWibParts().date;
  const todayMs = Date.parse(`${todayWib}T00:00:00Z`);
  const untilMs = Date.parse(`${until}T00:00:00Z`);
  const diffDays = Math.floor((untilMs - todayMs) / (24 * 60 * 60 * 1000));

  if (diffDays < 0) {
    return {
      is_premium_until: until,
      is_premium: false,
      is_lifetime: false,
      is_expired: true,
      is_expiring_soon: false,
      days_remaining: 0,
    };
  }

  return {
    is_premium_until: until,
    is_premium: true,
    is_lifetime: false,
    is_expired: false,
    is_expiring_soon: diffDays <= 7,
    days_remaining: diffDays,
  };
}

export function getSupabaseRestBase() {
  return String(process.env.SUPABASE_URL || '')
    .trim()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

export function buildSupabaseHeaders(key = process.env.SUPABASE_SERVICE_ROLE_KEY || '', extra = {}) {
  const headers = { apikey: key, ...extra };
  if (String(key).startsWith('eyJ')) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

export function signToken(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifySignedPayload(token) {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', AUTH_SECRET).update(data).digest('base64url');
  if (sig !== expected) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function createOtpToken({ username, email, otp, type = 'register_otp' }) {
  const otpHash = crypto.createHmac('sha256', AUTH_SECRET).update(`${email.toLowerCase()}:${otp}`).digest('hex');
  return signToken({
    type,
    username: String(username || '').trim(),
    email: String(email || '').trim().toLowerCase(),
    otpHash,
    exp: Date.now() + 10 * 60 * 1000,
  });
}

export function verifyOtpToken({ otpToken, username, email, otp, type = 'register_otp' }) {
  const parsed = verifySignedPayload(otpToken);
  if (!parsed || parsed.type !== type) return false;
  if (parsed.username !== String(username || '').trim()) return false;
  if (parsed.email !== String(email || '').trim().toLowerCase()) return false;
  const expectedHash = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(`${parsed.email}:${String(otp || '').trim()}`)
    .digest('hex');
  return crypto.timingSafeEqual(Buffer.from(parsed.otpHash, 'hex'), Buffer.from(expectedHash, 'hex'));
}

export function sanitizeUser(row) {
  const meta = computePremiumMeta(row.is_premium_until);
  return {
    id: row.id ?? null,
    username: row.username,
    email: maskEmail(decryptField(row.email || '')),
    sheet_url: decryptField(row.sheet_url || ''),
    seen_version: String(row.seen_version || ''),
    created_at: row.created_at || '',
    ...meta,
  };
}

export async function markUserSeenVersion(username, version) {
  const cleanUser = String(username || '').trim();
  const cleanVer = String(version || '').trim().slice(0, 32);
  if (!cleanUser || !cleanVer) return false;

  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const url = `${getSupabaseRestBase()}/rest/v1/users?username=eq.${encodeURIComponent(cleanUser)}`;
      const res = await fetch(url, {
        method: 'PATCH',
        headers: buildSupabaseHeaders(process.env.SUPABASE_SERVICE_ROLE_KEY, {
          'Content-Type': 'application/json',
        }),
        body: JSON.stringify({ seen_version: cleanVer }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  try {
    const localDbPath = path.join(process.cwd(), 'db', 'users.json');
    if (!fs.existsSync(localDbPath)) return false;
    const users = JSON.parse(fs.readFileSync(localDbPath, 'utf8'));
    const next = (Array.isArray(users) ? users : []).map((u) =>
      u.username === cleanUser ? { ...u, seen_version: cleanVer } : u
    );
    fs.writeFileSync(localDbPath, JSON.stringify(next, null, 2));
    return true;
  } catch {
    return false;
  }
}

export async function getUserByUsername(username) {
  const cleanUser = String(username || '').trim();

  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const url = `${getSupabaseRestBase()}/rest/v1/users?username=eq.${encodeURIComponent(cleanUser)}&select=*&limit=1`;
    const res = await fetch(url, {
      headers: buildSupabaseHeaders(process.env.SUPABASE_SERVICE_ROLE_KEY),
    });
    if (!res.ok) throw new Error('DB_ERROR');
    const rows = await res.json();
    return rows?.[0] || null;
  }

  const localDbPath = path.join(process.cwd(), 'db', 'users.json');
  if (fs.existsSync(localDbPath)) {
    const users = JSON.parse(fs.readFileSync(localDbPath, 'utf8'));
    return users.find((u) => u.username === cleanUser) || null;
  }

  throw new Error('DB_NOT_CONFIGURED');
}

export async function updateUserEmail(username, email) {
  const cleanUser = String(username || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const encryptedEmail = encryptField(cleanEmail);

  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const url = `${getSupabaseRestBase()}/rest/v1/users?username=eq.${encodeURIComponent(cleanUser)}`;
    const res = await fetch(url, {
      method: 'PATCH',
      headers: buildSupabaseHeaders(process.env.SUPABASE_SERVICE_ROLE_KEY, {
        'Content-Type': 'application/json',
      }),
      body: JSON.stringify({ email: encryptedEmail }),
    });
    if (!res.ok) throw new Error('DB_ERROR');
    return;
  }

  const localDbPath = path.join(process.cwd(), 'db', 'users.json');
  if (fs.existsSync(localDbPath)) {
    const users = JSON.parse(fs.readFileSync(localDbPath, 'utf8'));
    const idx = users.findIndex((u) => u.username === cleanUser);
    if (idx === -1) throw new Error('User tidak ditemukan');
    users[idx].email = encryptedEmail;
    fs.writeFileSync(localDbPath, JSON.stringify(users, null, 2));
    return;
  }

  throw new Error('DB_NOT_CONFIGURED');
}

export async function getUserByEmail(email) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return null;

  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const url = `${getSupabaseRestBase()}/rest/v1/users?select=*`;
    const res = await fetch(url, {
      headers: buildSupabaseHeaders(process.env.SUPABASE_SERVICE_ROLE_KEY),
    });
    if (!res.ok) throw new Error('DB_ERROR');
    const rows = await res.json();
    const match = (rows || []).find((u) => decryptField(u.email || '').trim().toLowerCase() === cleanEmail);
    return match ? { ...match, email: decryptField(match.email || '') } : null;
  }

  const localDbPath = path.join(process.cwd(), 'db', 'users.json');
  if (fs.existsSync(localDbPath)) {
    const users = JSON.parse(fs.readFileSync(localDbPath, 'utf8'));
    const match = users.find((u) => decryptField(u.email || '').trim().toLowerCase() === cleanEmail);
    return match ? { ...match, email: decryptField(match.email || '') } : null;
  }

  return null;
}

export async function countUsersInDb() {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const url = `${getSupabaseRestBase()}/rest/v1/users?select=id`;
    const res = await fetch(url, {
      headers: buildSupabaseHeaders(process.env.SUPABASE_SERVICE_ROLE_KEY, {
        Prefer: 'count=exact',
      }),
    });
    if (!res.ok) return 0;
    const range = res.headers.get('content-range') || '';
    const match = range.match(/\/(\d+)$/);
    if (match) return Number(match[1]) || 0;
    const rows = await res.json().catch(() => []);
    return Array.isArray(rows) ? rows.length : 0;
  }

  const localDbPath = path.join(process.cwd(), 'db', 'users.json');
  if (fs.existsSync(localDbPath)) {
    const users = JSON.parse(fs.readFileSync(localDbPath, 'utf8'));
    return Array.isArray(users) ? users.length : 0;
  }
  return 0;
}

export async function listUsernames() {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const url = `${getSupabaseRestBase()}/rest/v1/users?select=username&order=username.asc&limit=200`;
    const res = await fetch(url, {
      headers: buildSupabaseHeaders(process.env.SUPABASE_SERVICE_ROLE_KEY),
    });
    if (!res.ok) throw new Error('DB_ERROR');
    const rows = await res.json();
    return (rows || []).map((r) => r.username).filter(Boolean);
  }

  const localDbPath = path.join(process.cwd(), 'db', 'users.json');
  if (fs.existsSync(localDbPath)) {
    const users = JSON.parse(fs.readFileSync(localDbPath, 'utf8'));
    return (users || []).map((u) => u.username).filter(Boolean);
  }

  return [];
}

export async function updateUserSheetUrl(username, sheetUrl) {
  const cleanUser = String(username || '').trim();
  const cleanUrl = encryptField(sheetUrl);

  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const url = `${getSupabaseRestBase()}/rest/v1/users?username=eq.${encodeURIComponent(cleanUser)}`;
    const res = await fetch(url, {
      method: 'PATCH',
      headers: buildSupabaseHeaders(process.env.SUPABASE_SERVICE_ROLE_KEY, {
        'Content-Type': 'application/json',
      }),
      body: JSON.stringify({ sheet_url: cleanUrl }),
    });
    if (!res.ok) throw new Error('DB_ERROR');
    return;
  }

  const localDbPath = path.join(process.cwd(), 'db', 'users.json');
  if (fs.existsSync(localDbPath)) {
    const users = JSON.parse(fs.readFileSync(localDbPath, 'utf8'));
    const idx = users.findIndex((u) => u.username === cleanUser);
    if (idx === -1) throw new Error('User tidak ditemukan');
    users[idx].sheet_url = cleanUrl;
    fs.writeFileSync(localDbPath, JSON.stringify(users, null, 2));
    return;
  }

  throw new Error('DB_NOT_CONFIGURED');
}

export async function createUserInDb({ username = '', email = '', phone = '', password, sheetUrl = '' }) {
  const rawEmail = String(email || '').trim().toLowerCase();
  const baseUser = rawEmail ? maskEmail(rawEmail) : String(username || '').trim().toLowerCase();
  let cleanUser = baseUser;
  if (rawEmail && (await getUserByUsername(cleanUser))) {
    const suffix = crypto.createHash('sha256').update(rawEmail).digest('hex').slice(0, 4);
    cleanUser = `${baseUser}#${suffix}`;
  }
  const cleanEmail = encryptField(rawEmail);
  const cleanPhone = encryptField(String(phone || '').trim());
  const hashedPass = hashPassword(password);
  const cleanUrl = encryptField(sheetUrl);
  const createdAt = getWibTimestamp();
  const defaultPremiumUntil = '9999-01-01';

  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const url = `${getSupabaseRestBase()}/rest/v1/users`;
    const baseBody = {
      username: cleanUser,
      email: cleanEmail,
      password: hashedPass,
      is_premium_until: defaultPremiumUntil,
      sheet_url: cleanUrl,
      created_at: createdAt,
    };
    let res = await fetch(url, {
      method: 'POST',
      headers: buildSupabaseHeaders(process.env.SUPABASE_SERVICE_ROLE_KEY, {
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      }),
      body: JSON.stringify(cleanPhone ? { ...baseBody, phone: cleanPhone } : baseBody),
    });
    if (!res.ok && cleanPhone) {
      const errTxt = await res.text().catch(() => '');
      if (errTxt.includes('42703') || errTxt.includes('phone')) {
        res = await fetch(url, {
          method: 'POST',
          headers: buildSupabaseHeaders(process.env.SUPABASE_SERVICE_ROLE_KEY, {
            'Content-Type': 'application/json',
            Prefer: 'return=representation',
          }),
          body: JSON.stringify(baseBody),
        });
      }
    }
    if (!res.ok) throw new Error('DB_ERROR');
    const rows = await res.json();
    return rows?.[0];
  }

  const localDbPath = path.join(process.cwd(), 'db', 'users.json');
  const users = fs.existsSync(localDbPath) ? JSON.parse(fs.readFileSync(localDbPath, 'utf8')) : [];
  if (users.some((u) => u.username === cleanUser)) {
    throw new Error('Email sudah terdaftar.');
  }
  const newUser = {
    username: cleanUser,
    email: cleanEmail,
    phone: cleanPhone,
    password: hashedPass,
    is_premium_until: defaultPremiumUntil,
    sheet_url: cleanUrl,
    created_at: createdAt,
  };
  users.push(newUser);
  fs.writeFileSync(localDbPath, JSON.stringify(users, null, 2));
  return newUser;
}

export const MAX_PASSWORD_ATTEMPTS = 5;
export const PASSWORD_COOLDOWN_BASE_SECONDS = 5;
const passwordAttemptMem = globalThis.__catatstrukPwAttempts || new Map();
globalThis.__catatstrukPwAttempts = passwordAttemptMem;
const ATTEMPTS_DB_PATH = path.join(process.cwd(), 'db', 'login_attempts.json');

function readAttemptsStore() {
  try {
    if (fs.existsSync(ATTEMPTS_DB_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(ATTEMPTS_DB_PATH, 'utf8'));
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch { }
  return Object.fromEntries(passwordAttemptMem.entries());
}

function writeAttemptsStore(store) {
  for (const [k, v] of Object.entries(store)) {
    passwordAttemptMem.set(k, v);
  }
  try {
    fs.mkdirSync(path.dirname(ATTEMPTS_DB_PATH), { recursive: true });
    fs.writeFileSync(ATTEMPTS_DB_PATH, JSON.stringify(store, null, 2), 'utf8');
  } catch { }
}

function normalizeAttemptKey(username) {
  return String(username || '').trim().toLowerCase();
}

export function getPasswordAttemptStatus(username) {
  const key = normalizeAttemptKey(username);
  if (!key) return { attempts: 0, maxAttempts: MAX_PASSWORD_ATTEMPTS, locked: false, cooldownRemaining: 0 };
  const store = readAttemptsStore();
  const entry = store[key] || passwordAttemptMem.get(key) || { attempts: 0, cooldownUntil: 0, locked: false };
  const now = Date.now();
  const cooldownRemaining = entry.locked ? 0 : Math.max(0, Math.ceil(((Number(entry.cooldownUntil) || 0) - now) / 1000));
  return {
    attempts: Number(entry.attempts) || 0,
    maxAttempts: MAX_PASSWORD_ATTEMPTS,
    locked: Boolean(entry.locked),
    cooldownRemaining,
  };
}

export function recordFailedPasswordAttempt(username) {
  const key = normalizeAttemptKey(username);
  if (!key) return { attempts: 0, maxAttempts: MAX_PASSWORD_ATTEMPTS, locked: false, cooldownRemaining: 0 };
  const store = readAttemptsStore();
  const prev = store[key] || passwordAttemptMem.get(key) || { attempts: 0, cooldownUntil: 0, locked: false };
  const attempts = Math.min(MAX_PASSWORD_ATTEMPTS, (Number(prev.attempts) || 0) + 1);
  const locked = attempts >= MAX_PASSWORD_ATTEMPTS;
  const cooldownSeconds = locked ? 0 : PASSWORD_COOLDOWN_BASE_SECONDS * Math.pow(2, attempts - 1);
  const cooldownUntil = locked ? 0 : Date.now() + cooldownSeconds * 1000;
  store[key] = { attempts, cooldownUntil, locked, updatedAt: Date.now() };
  writeAttemptsStore(store);
  return {
    attempts,
    maxAttempts: MAX_PASSWORD_ATTEMPTS,
    locked,
    cooldownRemaining: cooldownSeconds,
  };
}

export function clearPasswordAttempts(username) {
  const key = normalizeAttemptKey(username);
  if (!key) return;
  passwordAttemptMem.delete(key);
  const store = readAttemptsStore();
  if (store[key]) {
    delete store[key];
    writeAttemptsStore(store);
  }
}
