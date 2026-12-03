import fs from 'node:fs';
import path from 'node:path';
import { getSupabaseRestBase, buildSupabaseHeaders, getWibTimestamp } from './auth-service.js';
import { isDevDummyMode, getDevUserStore } from './dev-dummy-store.js';

const DB_PATH = path.join(process.cwd(), 'db', 'installments.json');
let warnedMissingTable = false;

function readLocalInstallments() {
  try {
    if (!fs.existsSync(DB_PATH)) return {};
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalInstallments(map) {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  fs.writeFileSync(DB_PATH, JSON.stringify(map, null, 2), 'utf8');
}

function normalizeInstallment(item, idx = 0) {
  return {
    id: String(item?.id || `inst_${Date.now()}_${idx}`),
    name: String(item?.name || 'Cicilan').trim() || 'Cicilan',
    lender: String(item?.lender || '').trim(),
    interestType: ['simple', 'annuity', 'flat'].includes(item?.interestType)
      ? item.interestType
      : (item?.hasFloating ? 'annuity' : 'simple'),
    principal: Math.max(0, Math.round(Number(item?.principal) || 0)),
    monthlyAmount: Math.max(0, Math.round(Number(item?.monthlyAmount) || 0)),
    totalTenor: Math.max(1, parseInt(item?.totalTenor, 10) || 12),
    startMonth: /^\d{4}-\d{2}$/.test(String(item?.startMonth || ''))
      ? String(item.startMonth)
      : new Date().toISOString().slice(0, 7),
    dueDay: Math.min(31, Math.max(1, parseInt(item?.dueDay, 10) || 25)),
    hasFloating: Boolean(item?.hasFloating),
    fixedMonths: Math.max(0, parseInt(item?.fixedMonths, 10) || 0),
    fixedRatePct: Math.max(0, Number(item?.fixedRatePct) || 0),
    floatingRatePct: Math.max(0, Number(item?.floatingRatePct) || 0),
    floatingMonthlyAmount: Math.max(0, Math.round(Number(item?.floatingMonthlyAmount) || 0)),
    paidMonths: Array.isArray(item?.paidMonths)
      ? Array.from(new Set(item.paidMonths.filter((m) => /^\d{4}-\d{2}$/.test(String(m)))))
      : [],
    paidTimestamps: item?.paidTimestamps && typeof item.paidTimestamps === 'object' ? item.paidTimestamps : {},
    isClosed: Boolean(item?.isClosed),
    closedAt: String(item?.closedAt || ''),
    closeReason: String(item?.closeReason || ''),
    note: String(item?.note || ''),
  };
}

export async function listUserInstallments(username) {
  const cleanUser = String(username || '').trim();
  if (!cleanUser) return [];

  if (isDevDummyMode()) {
    const store = getDevUserStore(cleanUser);
    return store.installments.map((item, i) => normalizeInstallment(item, i));
  }

  const base = getSupabaseRestBase();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (base && key) {
    const url = `${base}/rest/v1/installments?username=eq.${encodeURIComponent(cleanUser)}&select=installment_id,name,lender,principal,monthly_amount,total_tenor,start_month,due_day,has_floating,fixed_months,fixed_rate_pct,floating_rate_pct,floating_monthly_amount,paid_months,note&order=id.asc`;
    const res = await fetch(url, { method: 'GET', headers: buildSupabaseHeaders(key) });
    if (res.status === 404) {
      if (!warnedMissingTable) {
        warnedMissingTable = true;
        console.warn('[installments] Table public.installments not found in Supabase (404). Falling back to db/installments.json. Run db/supabase-migration.sql in Supabase SQL Editor.');
      }
    } else if (!res.ok) {
      throw new Error(`Supabase installments GET failed: ${res.status}`);
    } else {
      const rows = await res.json();
      return (Array.isArray(rows) ? rows : []).map((r, i) =>
        normalizeInstallment(
          {
            id: r.installment_id,
            name: r.name,
            lender: r.lender,
            principal: r.principal,
            monthlyAmount: r.monthly_amount,
            totalTenor: r.total_tenor,
            startMonth: r.start_month,
            dueDay: r.due_day,
            hasFloating: r.has_floating,
            fixedMonths: r.fixed_months,
            fixedRatePct: r.fixed_rate_pct,
            floatingRatePct: r.floating_rate_pct,
            floatingMonthlyAmount: r.floating_monthly_amount,
            paidMonths: r.paid_months,
            note: r.note,
          },
          i
        )
      );
    }
  }

  const map = readLocalInstallments();
  return Array.isArray(map[cleanUser]) ? map[cleanUser] : [];
}

export async function replaceUserInstallments(username, installments) {
  const cleanUser = String(username || '').trim();
  if (!cleanUser) throw new Error('Username required');

  const safeList = (Array.isArray(installments) ? installments : []).map((item, i) => normalizeInstallment(item, i));
  if (isDevDummyMode()) {
    const store = getDevUserStore(cleanUser);
    store.installments = safeList;
    return safeList;
  }
  const now = getWibTimestamp();
  const base = getSupabaseRestBase();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (base && key) {
    const delUrl = `${base}/rest/v1/installments?username=eq.${encodeURIComponent(cleanUser)}`;
    const delRes = await fetch(delUrl, { method: 'DELETE', headers: buildSupabaseHeaders(key) });
    if (delRes.status === 404) {
      if (!warnedMissingTable) {
        warnedMissingTable = true;
        console.warn('[installments] Table public.installments not found in Supabase (404). Falling back to db/installments.json. Run db/supabase-migration.sql in Supabase SQL Editor.');
      }
    } else if (!delRes.ok) {
      throw new Error(`Supabase installments DELETE failed: ${delRes.status}`);
    } else {
      if (safeList.length > 0) {
        const payload = safeList.map((it) => ({
          installment_id: it.id,
          username: cleanUser,
          name: it.name,
          lender: it.lender,
          principal: it.principal,
          monthly_amount: it.monthlyAmount,
          total_tenor: it.totalTenor,
          start_month: it.startMonth,
          due_day: it.dueDay,
          has_floating: it.hasFloating,
          fixed_months: it.fixedMonths,
          fixed_rate_pct: it.fixedRatePct,
          floating_rate_pct: it.floatingRatePct,
          floating_monthly_amount: it.floatingMonthlyAmount,
          paid_months: it.paidMonths,
          note: it.note,
          created_at: now,
          updated_at: now,
        }));
        const insRes = await fetch(`${base}/rest/v1/installments`, {
          method: 'POST',
          headers: buildSupabaseHeaders(key, { 'Content-Type': 'application/json' }),
          body: JSON.stringify(payload),
        });
        if (!insRes.ok) throw new Error(`Supabase installments POST failed: ${insRes.status}`);
      }
      return safeList;
    }
  }

  const map = readLocalInstallments();
  map[cleanUser] = safeList;
  writeLocalInstallments(map);
  return safeList;
}
