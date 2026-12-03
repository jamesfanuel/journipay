/**
 * Personal Finance Advisor & Planning Engine
 * Standardized categories:
 * - Gaji (THP)
 * - Cicilan (Cicilan & Paylater — max 30%)
 * - Pengeluaran Sehari-hari (makan, minum, transport, air, listrik, internet)
 * - Self Reward (beli baju, modif otomotif, coffee shop)
 * - Emergency (dana darurat: sakit, kecelakaan)
 * - Persembahan (perpuluhan, zakat, kasih ke orang tua / sedekah)
 */

import { GLOBAL_EXPENSE_CATEGORIES } from './categories.js';

export const ADVISOR_CATEGORIES = GLOBAL_EXPENSE_CATEGORIES;

export function mapTxToAdvisorCategory(tx, overrides = {}) {
  if (tx?.id && overrides[tx.id]) {
    return overrides[tx.id];
  }
  const cat = String(tx?.category || '').trim();
  const merchant = String(tx?.merchant || '').toLowerCase();
  if (cat === 'Gaji (THP)') return 'income';
  if (cat === 'Emergency') return 'emergency';
  if (cat === 'Self Reward') return 'self_reward';
  if (cat === 'Persembahan' || cat === 'Offering') return 'offering';
  if (cat === 'Cicilan / Paylater' || cat === 'Cicilan' || /paylater|kredivo|akulaku|spaylater/.test(merchant)) return 'cicilan';
  if (cat === 'Pengeluaran Sehari-hari') return 'daily';
  if (cat === 'Food n Beverages' && /kopi|coffee|starbucks|kenangan|fore|tuku|janji jiwa/.test(merchant)) {
    return 'self_reward';
  }
  return 'daily';
}

export function classifyRatioLevel(ratioPct, { lowMax, mediumMax }) {
  if (ratioPct <= lowMax) return 'low';
  if (ratioPct <= mediumMax) return 'medium';
  return 'high';
}

export function analyzeFinancialPlan({
  monthlySalary = 0,
  sideIncome = 0,
  monthlyInstallment = 0,
  monthlyOffering = 0,
  transactions = [],
  txOverrides = {},
  period = '',
  targetSavingPct = 10,
  capNeedsPct = 50,
  capDebtPct = 30,
  capRewardPct = 10,
  capOfferingPct = 0,
}) {
  const salary = Math.max(0, Number(monthlySalary) || 0);
  const extraIncome = Math.max(0, Number(sideIncome) || 0);
  const manualInstallment = Math.max(0, Number(monthlyInstallment) || 0);
  const manualOffering = Math.max(0, Number(monthlyOffering) || 0);
  const savingGoalPct = Math.min(80, Math.max(1, Number(targetSavingPct) || 10));
  const safeNeedsPct = Math.min(80, Math.max(0, Number(capNeedsPct) || 50));
  const safeDebtPct = Math.min(50, Math.max(0, Number(capDebtPct) || 30));
  const safeRewardPct = Math.min(50, Math.max(0, Number(capRewardPct) || 10));
  const safeOfferingPct = Math.min(30, Math.max(0, Number.isFinite(Number(capOfferingPct)) ? Number(capOfferingPct) : 0));

  const periodTxs = (Array.isArray(transactions) ? transactions : []).filter((tx) => {
    if (!tx || tx.status === 'outstanding') return false;
    if (!period) return true;
    return String(tx.date || '').startsWith(period);
  });

  const buckets = {
    cicilan: manualInstallment,
    daily: 0,
    self_reward: 0,
    emergency: 0,
    offering: manualOffering,
  };

  let recordedIncome = 0;
  const expenseTxs = [];

  periodTxs.forEach((tx) => {
    const amt = Math.max(0, Number(tx.total) || 0);
    const key = mapTxToAdvisorCategory(tx, txOverrides);
    if (key === 'income') {
      recordedIncome += amt;
    } else {
      buckets[key] = (buckets[key] || 0) + amt;
      expenseTxs.push(tx);
    }
  });

  const baseSalary = salary > 0 ? salary : recordedIncome;
  const effectiveSalary = baseSalary + extraIncome;

  const installment = buckets.cicilan;
  const needsSpent = buckets.daily + buckets.emergency;
  const wantsSpent = buckets.self_reward;
  const offeringSpent = buckets.offering;
  const totalOutflow = buckets.cicilan + buckets.daily + buckets.self_reward + buckets.emergency + buckets.offering;
  const pctOf = (val) => (effectiveSalary > 0 ? Math.round((val / effectiveSalary) * 1000) / 10 : (val > 0 ? 100 : 0));

  const netCashflow = effectiveSalary - totalOutflow;
  const expenseRatioPct = pctOf(totalOutflow);
  const debtRatioPct = pctOf(installment);
  const dailyRatioPct = pctOf(buckets.daily);
  const selfRewardRatioPct = pctOf(buckets.self_reward);
  const emergencyRatioPct = pctOf(buckets.emergency);
  const offeringRatioPct = pctOf(buckets.offering);
  const savingRatioPct = effectiveSalary > 0 ? Math.round((netCashflow / effectiveSalary) * 1000) / 10 : 0;

  const overallLevel = classifyRatioLevel(expenseRatioPct, { lowMax: 60, mediumMax: 100 - savingGoalPct });
  const debtLevel = classifyRatioLevel(debtRatioPct, { lowMax: safeDebtPct * 0.65, mediumMax: safeDebtPct });
  const dailyLevel = classifyRatioLevel(dailyRatioPct, { lowMax: safeNeedsPct * 0.7, mediumMax: safeNeedsPct });
  const wantsLevel = classifyRatioLevel(selfRewardRatioPct, { lowMax: safeRewardPct * 0.6, mediumMax: safeRewardPct });
  const emergencyLevel = classifyRatioLevel(emergencyRatioPct, { lowMax: 5, mediumMax: 10 });
  const offeringLevel = safeOfferingPct > 0
    ? classifyRatioLevel(offeringRatioPct, { lowMax: safeOfferingPct * 0.7, mediumMax: safeOfferingPct })
    : classifyRatioLevel(offeringRatioPct, { lowMax: 10, mediumMax: 15 });

  const maxAllowedOutflowPct = Math.max(0.2, (100 - savingGoalPct) / 100);
  const salaryForOutflow = totalOutflow > 0 ? Math.ceil(totalOutflow / maxAllowedOutflowPct) : 0;
  const salaryForNeedsCap = buckets.daily > 0 && safeNeedsPct > 0 ? Math.ceil(buckets.daily / (safeNeedsPct / 100)) : 0;
  const salaryForDebtCap = installment > 0 && safeDebtPct > 0 ? Math.ceil(installment / (safeDebtPct / 100)) : 0;
  const salaryForRewardCap = buckets.self_reward > 0 && safeRewardPct > 0 ? Math.ceil(buckets.self_reward / (safeRewardPct / 100)) : 0;
  const recommendedMinSalary = Math.max(
    salaryForOutflow,
    salaryForNeedsCap,
    salaryForDebtCap,
    salaryForRewardCap
  );
  const salaryGap = Math.max(0, recommendedMinSalary - effectiveSalary);

  return {
    salary: effectiveSalary,
    baseSalary,
    sideIncome: extraIncome,
    recordedIncome,
    installment,
    savingGoalPct,
    safeNeedsPct,
    safeDebtPct,
    safeRewardPct,
    safeOfferingPct,
    buckets,
    needsSpent,
    wantsSpent,
    offeringSpent,
    totalOutflow,
    netCashflow,
    expenseRatioPct,
    debtRatioPct,
    dailyRatioPct,
    selfRewardRatioPct,
    emergencyRatioPct,
    offeringRatioPct,
    savingRatioPct,
    overallLevel,
    debtLevel,
    dailyLevel,
    wantsLevel,
    emergencyLevel,
    offeringLevel,
    recommendedMinSalary,
    salaryGap,
    maxSafeInstallment: Math.round(effectiveSalary * (safeDebtPct / 100)),
    maxSafeNeeds: Math.round(effectiveSalary * (safeNeedsPct / 100)),
    maxSafeWants: Math.round(effectiveSalary * (safeRewardPct / 100)),
    maxSafeOffering: Math.round(effectiveSalary * (safeOfferingPct / 100)),
    targetMonthlySaving: Math.round(effectiveSalary * (savingGoalPct / 100)),
    recommendedEmergencyFund: Math.round(
      Math.max(buckets.daily + buckets.cicilan, Math.round(effectiveSalary * ((safeNeedsPct + safeDebtPct) / 100))) * 6
    ),
    periodTxs: expenseTxs,
    txCount: expenseTxs.length,
  };
}
