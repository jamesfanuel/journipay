import FinancialPlannerPageView from '@/components/pages/FinancialPlannerPageView';

export const metadata = {
  description:
    'Hitung rasio gaji, cicilan maksimal 30%, kategori pengeluaran Low/Medium/High, dan rekomendasi gaji minimal bersama Personal Finance Advisor JourniPay.',
};

export default function FinancialPlannerPage() {
  return <FinancialPlannerPageView />;
}
