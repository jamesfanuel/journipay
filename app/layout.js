import './globals.css';

const SITE_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://catat-struk.vercel.app';

export const metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'JourniPay — Menggambarkan Perjalanan Keuangan: Masa Lalu, Sekarang, dan Masa Depan',
  description:
    'CatatStruk adalah aplikasi pencatat keuangan & struk belanja berbasis AI Indonesia. Scan struk otomatis, split bill patungan teman, klaim reimbursement kantor, itinerary planner multi-mata uang, social journal privat, dan sinkron Google Sheets.',
  keywords: [
    'CatatStruk',
    'aplikasi catat struk',
    'scan struk belanja AI',
    'aplikasi pengatur keuangan Indonesia',
    'split bill patungan online',
    'reimbursement tracker kantor',
    'itinerary planner budget',
    'social food journal',
    'sync google sheets keuangan',
    'receipt tracker app',
  ],
  authors: [{ name: 'CatatStruk' }],
  creator: 'CatatStruk',
  publisher: 'CatatStruk',
  category: 'FinanceApplication',
  alternates: {
    canonical: '/',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  openGraph: {
    type: 'website',
    locale: 'id_ID',
    alternateLocale: ['en_US', 'ja_JP'],
    url: SITE_URL,
    siteName: 'JourniPay',
    title: 'JourniPay — Menggambarkan Perjalanan Keuangan: Masa Lalu, Sekarang, dan Masa Depan',
    description:
      'Foto struk langsung tercatat otomatis! Kelola pengeluaran bulanan, streak anggaran, patungan grup, klaim kantor, itinerary perjalanan multi-currency, dan Google Sheets sync.',
    images: [
      {
        url: '/icon.svg',
        width: 512,
        height: 512,
        alt: 'CatatStruk Logo',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'JourniPay — Menggambarkan Perjalanan Keuangan: Masa Lalu, Sekarang, dan Masa Depan',
    description:
      'Aplikasi catat struk AI Indonesia: scan struk, split bill, reimbursement, itinerary multi-currency, dan sync Google Sheets.',
    images: ['/icon.svg'],
  },
  manifest: '/manifest.json',
  icons: {
    icon: [{ url: '/icon.svg', type: 'image/svg+xml' }],
    shortcut: '/icon.svg',
    apple: '/icon.svg',
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#0f766e',
};

export default function RootLayout({ children }) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'CatatStruk',
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'Web, Android',
    url: SITE_URL,
    description:
      'Aplikasi pencatat keuangan & struk belanja berbasis AI: scan struk, split bill patungan, reimbursement kantor, itinerary planner multi-mata uang, social journal privat, dan sinkron Google Sheets.',
    inLanguage: ['id', 'en', 'ja', 'es', 'ko', 'zh'],
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'IDR',
    },
  };

  return (
    <html lang="id" data-theme="light">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
        />
      </head>
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        {children}
      </body>
    </html>
  );
}
