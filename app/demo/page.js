import DashboardPage from '@/components/pages/DashboardPage';

export const metadata = {
  description:
    'Coba fitur lengkap JourniPay tanpa perlu daftar atau login: dashboard analitik, diagram kategori, toko teratas, klaim dana, patungan, dan itinerary multi-mata uang.',
  alternates: {
    canonical: '/demo',
  },
};

export default function DemoPage() {
  return <DashboardPage />;
}
