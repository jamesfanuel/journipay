import fs from 'node:fs';
import path from 'node:path';
import { getSupabaseRestBase, buildSupabaseHeaders, getWibTimestamp } from './auth-service.js';
import { isDevDummyMode, getDevUserStore } from './dev-dummy-store.js';

const DB_PATH = path.join(process.cwd(), 'db', 'wallets.json');
let warnedMissingTable = false;

function readLocalWallets() {
  try {
    if (!fs.existsSync(DB_PATH)) return {};
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalWallets(map) {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  fs.writeFileSync(DB_PATH, JSON.stringify(map, null, 2), 'utf8');
}

function normalizeWallet(w, idx = 0) {
  return {
    id: String(w?.id || `wallet_${Date.now()}_${idx}`),
    icon: String(w?.icon || '💳'),
    name: String(w?.name || 'Dompet').trim() || 'Dompet',
    allocated: Math.max(0, Math.round(Number(w?.allocated) || 0)),
    used: Math.max(0, Math.round(Number(w?.used) || 0)),
    note: String(w?.note || ''),
    owner: String(w?.owner || ''),
    entries: Array.isArray(w?.entries) ? w.entries : [],
  };
}

export async function listUserWallets(username) {
  const cleanUser = String(username || '').trim();
  if (!cleanUser) return [];

  if (isDevDummyMode()) {
    const store = getDevUserStore(cleanUser);
    return store.wallets.map((w, i) => normalizeWallet(w, i));
  }

  const base = getSupabaseRestBase();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (base && key) {
    const url = `${base}/rest/v1/digital_wallets?username=eq.${encodeURIComponent(cleanUser)}&select=wallet_id,icon,name,allocated,used,note,owner,entries&order=id.asc`;
    const res = await fetch(url, { method: 'GET', headers: buildSupabaseHeaders(key) });
    if (res.status === 404) {
      if (!warnedMissingTable) {
        warnedMissingTable = true;
        console.warn('[wallets] Table public.digital_wallets not found in Supabase (404). Falling back to db/wallets.json. Run db/supabase-migration.sql in Supabase SQL Editor.');
      }
    } else if (!res.ok) {
      throw new Error(`Supabase digital_wallets GET failed: ${res.status}`);
    } else {
      const rows = await res.json();
      return (Array.isArray(rows) ? rows : []).map((r, i) =>
        normalizeWallet(
          {
            id: r.wallet_id,
            icon: r.icon,
            name: r.name,
            allocated: r.allocated,
            used: r.used,
            note: r.note,
            owner: r.owner,
            entries: r.entries,
          },
          i
        )
      );
    }
  }

  const map = readLocalWallets();
  return Array.isArray(map[cleanUser]) ? map[cleanUser] : [];
}

export async function replaceUserWallets(username, wallets) {
  const cleanUser = String(username || '').trim();
  if (!cleanUser) throw new Error('Username required');

  const safeWallets = (Array.isArray(wallets) ? wallets : []).map((w, i) => normalizeWallet(w, i));
  if (isDevDummyMode()) {
    const store = getDevUserStore(cleanUser);
    store.wallets = safeWallets;
    return safeWallets;
  }
  const now = getWibTimestamp();
  const base = getSupabaseRestBase();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (base && key) {
    const delUrl = `${base}/rest/v1/digital_wallets?username=eq.${encodeURIComponent(cleanUser)}`;
    const delRes = await fetch(delUrl, { method: 'DELETE', headers: buildSupabaseHeaders(key) });
    if (delRes.status === 404) {
      if (!warnedMissingTable) {
        warnedMissingTable = true;
        console.warn('[wallets] Table public.digital_wallets not found in Supabase (404). Falling back to db/wallets.json. Run db/supabase-migration.sql in Supabase SQL Editor.');
      }
    } else if (!delRes.ok) {
      throw new Error(`Supabase digital_wallets DELETE failed: ${delRes.status}`);
    } else {
      if (safeWallets.length > 0) {
        const payload = safeWallets.map((w) => ({
          wallet_id: w.id,
          username: cleanUser,
          icon: w.icon,
          name: w.name,
          allocated: w.allocated,
          used: w.used,
          note: w.note,
          owner: w.owner,
          entries: w.entries,
          created_at: now,
          updated_at: now,
        }));
        const insRes = await fetch(`${base}/rest/v1/digital_wallets`, {
          method: 'POST',
          headers: buildSupabaseHeaders(key, { 'Content-Type': 'application/json' }),
          body: JSON.stringify(payload),
        });
        if (!insRes.ok) throw new Error(`Supabase digital_wallets POST failed: ${insRes.status}`);
      }
      return safeWallets;
    }
  }

  const map = readLocalWallets();
  map[cleanUser] = safeWallets;
  writeLocalWallets(map);
  return safeWallets;
}
