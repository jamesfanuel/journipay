import fs from 'node:fs';
import path from 'node:path';
import { getSupabaseRestBase, buildSupabaseHeaders, getWibTimestamp } from './auth-service.js';
import { isDevDummyMode, getDevUserStore } from './dev-dummy-store.js';

const DB_PATH = path.join(process.cwd(), 'db', 'financial-plans.json');

function readLocalFinancialPlans() {
  try {
    if (!fs.existsSync(DB_PATH)) return {};
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalFinancialPlans(map) {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  fs.writeFileSync(DB_PATH, JSON.stringify(map, null, 2), 'utf8');
}

function normalizePlanPayload(username, data = {}) {
  const salary = Math.max(0, Number(data.monthlySalary) || 0);
  const sideIncome = Math.max(0, Number(data.sideIncome) || 0);
  const totalIncome = salary + sideIncome;
  const capNeedsPct = Number.isFinite(Number(data.capNeedsPct)) ? Number(data.capNeedsPct) : 50;
  const capDebtPct = Number.isFinite(Number(data.capDebtPct)) ? Number(data.capDebtPct) : 30;
  const capRewardPct = Number.isFinite(Number(data.capRewardPct)) ? Number(data.capRewardPct) : 10;
  const capOfferingPct = Number.isFinite(Number(data.capOfferingPct)) ? Number(data.capOfferingPct) : 0;
  const targetSavingPct = Number.isFinite(Number(data.targetSavingPct)) ? Number(data.targetSavingPct) : 10;
  const plannedMaxBudget = Number.isFinite(Number(data.plannedMaxBudget))
    ? Math.max(0, Math.round(Number(data.plannedMaxBudget)))
    : Math.round((totalIncome * (capNeedsPct + capDebtPct + capRewardPct)) / 100);

  return {
    username: String(username || '').trim(),
    birthDate: String(data.birthDate || ''),
    monthlySalary: salary,
    sideIncome,
    monthlyInstallment: Math.max(0, Number(data.monthlyInstallment) || 0),
    monthlyOffering: Math.max(0, Number(data.monthlyOffering) || 0),
    targetSavingPct,
    capNeedsPct,
    capDebtPct,
    capRewardPct,
    capOfferingPct,
    plannedMaxBudget,
    dreamHousePrice: Math.max(0, Number(data.dreamHousePrice) || 0),
    dreamHouseTenorMonths: Math.max(1, parseInt(data.dreamHouseTenorMonths, 10) || 180),
    dreamCarPrice: Math.max(0, Number(data.dreamCarPrice) || 0),
    dreamCarTenorMonths: Math.max(1, Math.min(60, parseInt(data.dreamCarTenorMonths, 10) || 60)),
    childrenCount: Math.max(0, parseInt(data.childrenCount, 10) || 0),
    schoolCostPerChild: Math.max(0, Number(data.schoolCostPerChild) || 0),
    futureLivingMonthly: Math.max(0, Number(data.futureLivingMonthly) || 0),
    targetAge: Math.max(18, parseInt(data.targetAge, 10) || 40),
    futureTargetYear: Math.max(2026, parseInt(data.futureTargetYear, 10) || (new Date().getFullYear() + 5)),
    weddingBudget: Math.max(0, Number(data.weddingBudget) || 0),
    dreamCustomItems: Array.isArray(data.dreamCustomItems) ? data.dreamCustomItems : [],
    txOverrides: data.txOverrides && typeof data.txOverrides === 'object' ? data.txOverrides : {},
    itineraryTargets: data.itineraryTargets && typeof data.itineraryTargets === 'object' ? data.itineraryTargets : {},
    salaryJourney: Array.isArray(data.salaryJourney) ? data.salaryJourney : [],
    assets: Array.isArray(data.assets) ? data.assets : [],
    assetHistory: Array.isArray(data.assetHistory) ? data.assetHistory : [],
  };
}

function rowToPlan(row) {
  if (!row) return null;
  return {
    username: row.username,
    birthDate: row.birth_date || '',
    monthlySalary: Number(row.monthly_salary) || 0,
    sideIncome: Number(row.side_income) || 0,
    monthlyInstallment: Number(row.monthly_installment) || 0,
    monthlyOffering: Number(row.monthly_offering) || 0,
    targetSavingPct: Number(row.target_saving_pct ?? 10),
    capNeedsPct: Number(row.cap_needs_pct ?? 50),
    capDebtPct: Number(row.cap_debt_pct ?? 30),
    capRewardPct: Number(row.cap_reward_pct ?? 10),
    capOfferingPct: Number(row.cap_offering_pct ?? 0),
    plannedMaxBudget: Number(row.planned_max_budget) || 0,
    dreamHousePrice: Number(row.dream_house_price) || 0,
    dreamHouseTenorMonths: Number(row.dream_house_tenor_months ?? 180),
    dreamCarPrice: Number(row.dream_car_price) || 0,
    dreamCarTenorMonths: Number(row.dream_car_tenor_months ?? 60),
    childrenCount: Number(row.children_count) || 0,
    schoolCostPerChild: Number(row.school_cost_per_child) || 0,
    futureLivingMonthly: Number(row.future_living_monthly) || 0,
    targetAge: Number(row.target_age ?? 40),
    futureTargetYear: Number(row.future_target_year ?? (new Date().getFullYear() + 5)),
    weddingBudget: Number(row.wedding_budget) || 0,
    dreamCustomItems: Array.isArray(row.dream_custom_items) ? row.dream_custom_items : [],
    txOverrides: row.tx_overrides && typeof row.tx_overrides === 'object' ? row.tx_overrides : {},
    itineraryTargets: row.itinerary_targets && typeof row.itinerary_targets === 'object' ? row.itinerary_targets : {},
    salaryJourney: Array.isArray(row.salary_journey) ? row.salary_journey : [],
    assets: Array.isArray(row.assets) ? row.assets : [],
    assetHistory: Array.isArray(row.asset_history) ? row.asset_history : [],
    updatedAt: row.updated_at || '',
  };
}

let warnedMissingTable = false;

export async function getUserFinancialPlan(username) {
  const cleanUser = String(username || '').trim();
  if (!cleanUser) return null;

  if (isDevDummyMode()) {
    const store = getDevUserStore(cleanUser);
    return { username: cleanUser, ...store.financialPlan };
  }

  const base = getSupabaseRestBase();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (base && key) {
    const url = `${base}/rest/v1/financial_plans?username=eq.${encodeURIComponent(cleanUser)}&limit=1`;
    const res = await fetch(url, { method: 'GET', headers: buildSupabaseHeaders(key) });
    if (res.status === 404) {
      if (!warnedMissingTable) {
        warnedMissingTable = true;
        console.warn('[financial-plans] Table public.financial_plans not found in Supabase (404). Falling back to db/financial-plans.json. Run db/schema.sql in Supabase SQL Editor.');
      }
    } else if (!res.ok) {
      throw new Error(`Supabase financial_plans GET failed: ${res.status}`);
    } else {
      const rows = await res.json();
      return Array.isArray(rows) && rows[0] ? rowToPlan(rows[0]) : null;
    }
  }

  const map = readLocalFinancialPlans();
  return map[cleanUser] || null;
}

export async function upsertUserFinancialPlan(username, data) {
  const cleanUser = String(username || '').trim();
  if (!cleanUser) throw new Error('Username required');

  const normalized = normalizePlanPayload(cleanUser, data);
  const now = getWibTimestamp();
  if (isDevDummyMode()) {
    const store = getDevUserStore(cleanUser);
    store.financialPlan = { ...normalized, updatedAt: now };
    return store.financialPlan;
  }
  const base = getSupabaseRestBase();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (base && key) {
    const existing = await getUserFinancialPlan(cleanUser).catch(() => null);
    const payload = {
      username: cleanUser,
      birth_date: normalized.birthDate,
      monthly_salary: normalized.monthlySalary,
      side_income: normalized.sideIncome,
      monthly_installment: normalized.monthlyInstallment,
      monthly_offering: normalized.monthlyOffering,
      target_saving_pct: normalized.targetSavingPct,
      cap_needs_pct: normalized.capNeedsPct,
      cap_debt_pct: normalized.capDebtPct,
      cap_reward_pct: normalized.capRewardPct,
      cap_offering_pct: normalized.capOfferingPct,
      planned_max_budget: normalized.plannedMaxBudget,
      dream_house_price: normalized.dreamHousePrice,
      dream_house_tenor_months: normalized.dreamHouseTenorMonths,
      dream_car_price: normalized.dreamCarPrice,
      dream_car_tenor_months: normalized.dreamCarTenorMonths,
      children_count: normalized.childrenCount,
      school_cost_per_child: normalized.schoolCostPerChild,
      future_living_monthly: normalized.futureLivingMonthly,
      target_age: normalized.targetAge,
      future_target_year: normalized.futureTargetYear,
      wedding_budget: normalized.weddingBudget,
      dream_custom_items: normalized.dreamCustomItems,
      tx_overrides: normalized.txOverrides,
      itinerary_targets: normalized.itineraryTargets,
      salary_journey: normalized.salaryJourney,
      assets: normalized.assets,
      asset_history: normalized.assetHistory,
      updated_at: now,
      ...(existing ? {} : { created_at: now }),
    };

    const res = await fetch(`${base}/rest/v1/financial_plans?on_conflict=username`, {
      method: 'POST',
      headers: buildSupabaseHeaders(key, {
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation',
      }),
      body: JSON.stringify(payload),
    });
    if (res.status === 404) {
      if (!warnedMissingTable) {
        warnedMissingTable = true;
        console.warn('[financial-plans] Table public.financial_plans not found in Supabase (404). Falling back to db/financial-plans.json. Run db/schema.sql in Supabase SQL Editor.');
      }
    } else if (!res.ok) {
      throw new Error(`Supabase financial_plans UPSERT failed: ${res.status}`);
    } else {
      const rows = await res.json().catch(() => []);
      return Array.isArray(rows) && rows[0] ? rowToPlan(rows[0]) : { ...normalized, updatedAt: now };
    }
  }

  const map = readLocalFinancialPlans();
  const prev = map[cleanUser];
  const saved = {
    ...normalized,
    createdAt: prev?.createdAt || now,
    updatedAt: now,
  };
  map[cleanUser] = saved;
  writeLocalFinancialPlans(map);
  return saved;
}
