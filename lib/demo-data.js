export const DEMO_USER = {
  username: 'demo_guest',
  email: 'demo@catatstruk.id',
  isDemo: true,
  is_premium_until: '9999-01-01',
};

export const DEMO_GROUPS = ['Umum', 'Kantor', 'Date', 'Nongkrong', 'Trip Bali Squad'];

export const DEMO_GROUPS_META = [
  { name: 'Kantor', isLocked: false },
  { name: 'Date', isLocked: false },
  { name: 'Nongkrong', isLocked: false },
  { name: 'Trip Bali Squad', isLocked: false },
];

export const DEMO_FRIENDS = [
  { username: 'dera', email: 'dera@catatstruk.id', groupName: 'Kantor, Trip Bali Squad', createdAt: '2025-03-14 10:15:00' },
  { username: 'rama', email: 'rama@catatstruk.id', groupName: 'Kantor, Nongkrong', createdAt: '2025-06-21 18:40:00' },
  { username: 'nadia', email: 'nadia@catatstruk.id', groupName: 'Date, Nongkrong', createdAt: '2025-09-05 14:20:00' },
  { username: 'bima', email: 'bima@catatstruk.id', groupName: 'Trip Bali Squad, Nongkrong', createdAt: '2026-02-11 09:05:00' },
  { username: 'tara', email: 'tara@catatstruk.id', groupName: 'Kantor', createdAt: '2026-05-19 16:30:00' },
  { username: 'keiko', email: 'keiko@catatstruk.id', groupName: 'Umum', createdAt: '2026-10-08 11:45:00' },
];

export const DEMO_INCOMING_REQUESTS = [
  { requestId: 'demo-freq-1', fromUsername: 'sinta', fromEmail: 'sinta@catatstruk.id', groupName: 'Nongkrong' },
  { requestId: 'demo-freq-2', fromUsername: 'bagas', fromEmail: 'bagas@catatstruk.id', groupName: 'Kantor' },
];

export const DEMO_OUTGOING_REQUESTS = [
  { requestId: 'demo-ofreq-1', toUsername: 'farhan', toEmail: 'farhan@catatstruk.id', groupName: 'Trip Bali Squad' },
];

export const DEMO_TRANSACTIONS = [
  // === 2026 Q4 (Oct - Dec) ===
  {
    id: 'demo-tx-1',
    date: '2026-12-02',
    merchant: 'Grand Lucky Superstore',
    category: 'Daily Needs',
    paymentMethod: 'Debit',
    notes: 'Belanja harian Desember',
    items: [
      { name: 'Kopi Bubuk Arabica 250g', qty: 1, price: 95000 },
      { name: 'Yogurt Greek Plain', qty: 2, price: 76000 },
      { name: 'Roti Gandum Whole Wheat', qty: 1, price: 32000 },
    ],
    total: 203000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-2',
    date: '2026-12-01',
    merchant: 'Kopi Kenangan',
    category: 'Food n Beverages',
    paymentMethod: 'QRIS',
    notes: 'Ngopi pagi sebelum meeting',
    items: [
      { name: 'Kopi Susu Gula Aren', qty: 2, price: 44000, owner: 'dera' },
      { name: 'Banana Bread Slice', qty: 1, price: 22000 },
    ],
    total: 66000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-3',
    date: '2026-12-02',
    merchant: 'Blue Bird Taxi',
    category: 'Utility',
    utilityName: 'Transportasi Kantor',
    paymentMethod: 'QRIS',
    notes: 'Transportasi kunjungan klien',
    items: [{ name: 'Taksi Bandara - Kantor', qty: 1, price: 125000 }],
    total: 125000,
    status: 'expense',
    reimburse: true,
    reimburseStatus: 'pending',
    synced: true,
  },
  {
    id: 'demo-tx-4',
    date: '2026-12-02',
    merchant: 'Sate Khas Senayan',
    category: 'Food n Beverages',
    paymentMethod: 'QRIS',
    notes: 'Patungan makan siang bareng @dera',
    items: [{ name: 'Porsi Patungan Sate Ayam', qty: 1, price: 72500, owner: 'dera' }],
    total: 72500,
    status: 'outstanding',
    sharedBy: 'dera',
    synced: true,
  },
  {
    id: 'demo-tx-5',
    date: '2026-11-24',
    merchant: 'Uniqlo Gandaria City',
    category: 'Self Reward',
    paymentMethod: 'Credit Card',
    notes: 'Kaos kerja',
    items: [{ name: 'AIRism Cotton Oversized T-Shirt', qty: 2, price: 398000 }],
    total: 398000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-5b',
    date: '2026-11-12',
    merchant: 'PLN Pascabayar',
    category: 'Utility',
    utilityName: 'Listrik Rumah',
    paymentMethod: 'Debit',
    notes: 'Tagihan listrik November',
    items: [{ name: 'Token & Tagihan Listrik', qty: 1, price: 485000 }],
    total: 485000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-5c',
    date: '2026-11-04',
    merchant: 'Ramen Ya! Plaza Senayan',
    category: 'Food n Beverages',
    paymentMethod: 'QRIS',
    notes: 'Makan malam bareng @nadia',
    items: [
      { name: 'Legendary Chicken Ramen', qty: 2, price: 96000, owner: 'nadia' },
      { name: 'Gyoza Panggang', qty: 1, price: 34000 },
    ],
    total: 130000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-6',
    date: '2026-10-18',
    merchant: 'Sushi Tei',
    category: 'Food n Beverages',
    paymentMethod: 'Credit Card',
    notes: 'Dinner tim proyek',
    items: [
      { name: 'Salmon Mentai Roll', qty: 2, price: 156000, owner: 'rama' },
      { name: 'Ocha Refill', qty: 2, price: 36000 },
    ],
    total: 248000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-6b',
    date: '2026-10-09',
    merchant: 'Shell V-Power',
    category: 'Utility',
    utilityName: 'BBM Kendaraan',
    paymentMethod: 'Debit',
    notes: 'Isi bensin mingguan',
    items: [{ name: 'Shell V-Power 20L', qty: 1, price: 310000 }],
    total: 310000,
    status: 'expense',
    synced: true,
  },

  // === 2026 Q3 (Jul - Sep) ===
  {
    id: 'demo-tx-7',
    date: '2026-09-21',
    merchant: 'Biznet Home Internet',
    category: 'Utility',
    utilityName: 'Internet Wi-Fi',
    paymentMethod: 'Debit',
    notes: 'Langganan internet September',
    items: [{ name: 'Paket Home 150 Mbps', qty: 1, price: 375000 }],
    total: 375000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-7b',
    date: '2026-09-10',
    merchant: 'Kopi Kenangan',
    category: 'Food n Beverages',
    paymentMethod: 'QRIS',
    notes: 'Ngopi sore',
    items: [{ name: 'Caramel Macchiato', qty: 1, price: 34000 }],
    total: 66000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-8',
    date: '2026-08-25',
    merchant: 'Apple Authorised Store',
    category: 'Self Reward',
    paymentMethod: 'Credit Card',
    notes: 'Monitor kerja (over budget)',
    items: [{ name: 'USB-C Monitor 27"', qty: 1, price: 3250000 }],
    total: 3250000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-8b',
    date: '2026-08-14',
    merchant: 'Ranch Market Kemang',
    category: 'Daily Needs',
    paymentMethod: 'Debit',
    notes: 'Stok dapur bulanan',
    items: [
      { name: 'Beras Organik 5kg', qty: 1, price: 118000 },
      { name: 'Minyak Zaitun Extra Virgin', qty: 1, price: 142000 },
    ],
    total: 260000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-9',
    date: '2026-07-15',
    merchant: 'Apotek Guardian',
    category: 'Emergency',
    paymentMethod: 'QRIS',
    notes: 'Vitamin & P3K',
    items: [{ name: 'Vitamin C 1000mg', qty: 2, price: 96000 }],
    total: 121000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-9b',
    date: '2026-07-06',
    merchant: 'Haidilao Hot Pot',
    category: 'Food n Beverages',
    paymentMethod: 'Credit Card',
    notes: 'Makan malam bareng @bima & @rama',
    items: [
      { name: 'Soup Base 2 Rasa', qty: 1, price: 185000, owner: 'bima' },
      { name: 'US Shortplate Beef', qty: 2, price: 270000, owner: 'rama' },
    ],
    total: 455000,
    status: 'expense',
    synced: true,
  },

  // === 2026 Q2 (Apr - Jun) ===
  {
    id: 'demo-tx-10',
    date: '2026-06-22',
    merchant: 'Garuda Indonesia',
    category: 'Utility',
    utilityName: 'Tiket Dinas',
    paymentMethod: 'Credit Card',
    notes: 'Tiket perjalanan dinas Surabaya',
    items: [{ name: 'CGK - SUB Round Trip', qty: 1, price: 1680000 }],
    total: 1680000,
    status: 'expense',
    reimburse: true,
    reimburseStatus: 'claimed',
    synced: true,
  },
  {
    id: 'demo-tx-11',
    date: '2026-06-08',
    merchant: 'Fore Coffee Senopati',
    category: 'Food n Beverages',
    paymentMethod: 'QRIS',
    notes: 'Meeting santai bareng @tara',
    items: [{ name: 'Butterscotch Sea Salt Latte', qty: 2, price: 70000, owner: 'tara' }],
    total: 70000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-12',
    date: '2026-05-19',
    merchant: 'Grand Lucky Superstore',
    category: 'Daily Needs',
    paymentMethod: 'Debit',
    notes: 'Kebutuhan rumah tangga Mei',
    items: [{ name: 'Groceries & Cleaning Supplies', qty: 1, price: 412000 }],
    total: 412000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-13',
    date: '2026-04-27',
    merchant: 'Bakmi GM',
    category: 'Food n Beverages',
    paymentMethod: 'QRIS',
    notes: 'Makan siang kantor bareng @dera',
    items: [{ name: 'Bakmi Spesial Pangsit Goreng', qty: 2, price: 94000, owner: 'dera' }],
    total: 94000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-14',
    date: '2026-04-11',
    merchant: 'Gramedia Central Park',
    category: 'Self Reward',
    paymentMethod: 'Debit',
    notes: 'Buku desain sistem & alat tulis',
    items: [{ name: 'Buku & Notebook', qty: 2, price: 265000 }],
    total: 265000,
    status: 'expense',
    synced: true,
  },

  // === 2026 Q1 (Jan - Mar) ===
  {
    id: 'demo-tx-15',
    date: '2026-03-25',
    merchant: 'Shell V-Power',
    category: 'Utility',
    utilityName: 'BBM Kendaraan',
    paymentMethod: 'QRIS',
    notes: 'Isi BBM Maret',
    items: [{ name: 'Shell V-Power 22L', qty: 1, price: 340000 }],
    total: 340000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-16',
    date: '2026-03-08',
    merchant: 'Kopi Tuku Cipete',
    category: 'Food n Beverages',
    paymentMethod: 'QRIS',
    notes: 'Ngopi weekend bareng @nadia',
    items: [{ name: 'Es Kopi Susu Tetangga', qty: 2, price: 46000, owner: 'nadia' }],
    total: 46000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-17',
    date: '2026-02-17',
    merchant: 'RS Pondok Indah',
    category: 'Emergency',
    paymentMethod: 'Debit',
    notes: 'Cek kesehatan & obat flu',
    items: [{ name: 'Konsultasi Dokter & Resep', qty: 1, price: 540000 }],
    total: 540000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-18',
    date: '2026-01-20',
    merchant: 'IKEA Alam Sutera',
    category: 'Daily Needs',
    paymentMethod: 'Credit Card',
    notes: 'Lampu meja & organizer kabel',
    items: [{ name: 'Desk Lamp & Cable Box', qty: 2, price: 520000 }],
    total: 520000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-19',
    date: '2026-01-05',
    merchant: 'Sushi Tei',
    category: 'Food n Beverages',
    paymentMethod: 'Credit Card',
    notes: 'New Year dinner bareng @bima',
    items: [{ name: 'Aburi Salmon & Sashimi', qty: 2, price: 315000, owner: 'bima' }],
    total: 315000,
    status: 'expense',
    synced: true,
  },

  // === 2025 Q4 (Oct - Dec) ===
  {
    id: 'demo-tx-20',
    date: '2025-12-22',
    merchant: 'Grand Lucky Superstore',
    category: 'Daily Needs',
    paymentMethod: 'Debit',
    notes: 'Belanja akhir tahun 2025',
    items: [{ name: 'Groceries Desember', qty: 1, price: 460000 }],
    total: 460000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-21',
    date: '2025-11-18',
    merchant: 'Sate Khas Senayan',
    category: 'Food n Beverages',
    paymentMethod: 'QRIS',
    notes: 'Makan malam bareng @rama',
    items: [{ name: 'Sate Ayam & Tahu Telor', qty: 2, price: 168000, owner: 'rama' }],
    total: 168000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-22',
    date: '2025-10-12',
    merchant: 'PLN Pascabayar',
    category: 'Utility',
    utilityName: 'Listrik Rumah',
    paymentMethod: 'Debit',
    notes: 'Tagihan listrik Oktober 2025',
    items: [{ name: 'Tagihan Listrik', qty: 1, price: 440000 }],
    total: 440000,
    status: 'expense',
    synced: true,
  },

  // === 2025 Q3 (Jul - Sep) ===
  {
    id: 'demo-tx-23',
    date: '2025-09-14',
    merchant: 'Uniqlo Pondok Indah',
    category: 'Self Reward',
    paymentMethod: 'Credit Card',
    notes: 'Jaket travel',
    items: [{ name: 'Ultra Light Down Jacket', qty: 1, price: 899000 }],
    total: 899000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-24',
    date: '2025-08-21',
    merchant: 'Kopi Kenangan',
    category: 'Food n Beverages',
    paymentMethod: 'QRIS',
    notes: 'Ngopi bareng @dera',
    items: [{ name: 'Kenangan Mantan', qty: 2, price: 44000, owner: 'dera' }],
    total: 44000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-25',
    date: '2025-07-09',
    merchant: 'Biznet Home Internet',
    category: 'Utility',
    utilityName: 'Internet Wi-Fi',
    paymentMethod: 'Debit',
    notes: 'Tagihan internet Juli 2025',
    items: [{ name: 'Paket Home 150 Mbps', qty: 1, price: 375000 }],
    total: 375000,
    status: 'expense',
    synced: true,
  },

  // === 2025 Q2 (Apr - Jun) ===
  {
    id: 'demo-tx-26',
    date: '2025-06-16',
    merchant: 'Ranch Market Kemang',
    category: 'Daily Needs',
    paymentMethod: 'Debit',
    notes: 'Belanja bulanan Juni 2025',
    items: [{ name: 'Kebutuhan Dapur', qty: 1, price: 385000 }],
    total: 385000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-27',
    date: '2025-05-11',
    merchant: 'Sushi Tei',
    category: 'Food n Beverages',
    paymentMethod: 'Credit Card',
    notes: 'Dinner bareng @nadia',
    items: [{ name: 'Salmon Sashimi & Udon', qty: 2, price: 290000, owner: 'nadia' }],
    total: 290000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-28',
    date: '2025-04-04',
    merchant: 'Apotek Guardian',
    category: 'Emergency',
    paymentMethod: 'QRIS',
    notes: 'Obat & vitamin',
    items: [{ name: 'Suplemen & Plester', qty: 1, price: 115000 }],
    total: 115000,
    status: 'expense',
    synced: true,
  },

  // === 2025 Q1 (Jan - Mar) ===
  {
    id: 'demo-tx-29',
    date: '2025-03-19',
    merchant: 'Shell V-Power',
    category: 'Utility',
    utilityName: 'BBM Kendaraan',
    paymentMethod: 'QRIS',
    notes: 'Isi bensin Maret 2025',
    items: [{ name: 'Shell V-Power 18L', qty: 1, price: 278000 }],
    total: 278000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-30',
    date: '2025-02-14',
    merchant: 'Osteria Gia',
    category: 'Food n Beverages',
    paymentMethod: 'Credit Card',
    notes: 'Valentine dinner bareng @nadia',
    items: [{ name: 'Truffle Pasta & Tiramisu', qty: 2, price: 540000, owner: 'nadia' }],
    total: 540000,
    status: 'expense',
    synced: true,
  },
  {
    id: 'demo-tx-31',
    date: '2025-01-12',
    merchant: 'Grand Lucky Superstore',
    category: 'Daily Needs',
    paymentMethod: 'Debit',
    notes: 'Stok awal tahun 2025',
    items: [{ name: 'Groceries Januari', qty: 1, price: 345000 }],
    total: 345000,
    status: 'expense',
    synced: true,
  },
];

export const DEMO_ITINERARIES = [
  {
    id: 'demo-itin-bali',
    title: 'Trip Bali 2027 (Offsite)',
    limit: 6500000,
    groupName: 'Trip Bali Squad',
    currency: 'IDR',
    items: [
      { id: 'db-1', day: 1, time: '07:30', activity: 'Tiket Pesawat CGK – DPS', cost: 1850000, payMode: 'personal', currency: 'IDR', confirmed: 'match', actualCost: 1850000 },
      { id: 'db-2', day: 1, time: '14:00', activity: 'Villa Seminyak (Split Bill)', cost: 2400000, payMode: 'split', currency: 'IDR', paidBy: 'dera' },
      { id: 'db-3', day: 2, time: '12:30', activity: 'Lunch Naughty Nuri’s Ubud', cost: 480000, payMode: 'split', currency: 'IDR' },
      { id: 'db-4', day: 3, time: '16:00', activity: 'Oleh-oleh Krisna Bali', cost: 350000, payMode: 'personal', currency: 'IDR' },
    ],
  },
  {
    id: 'demo-itin-japan',
    title: 'Trip Jepang 2027 (Sakura)',
    limit: 280000,
    groupName: 'Date',
    currency: 'JPY',
    items: [
      { id: 'dj-1', day: 1, time: '08:00', activity: 'Tiket Pesawat CGK – HND', cost: 115000, payMode: 'personal', currency: 'JPY' },
      { id: 'dj-2', day: 1, time: '18:30', activity: 'Shibuya Sky & Dinner', cost: 16500, payMode: 'split', currency: 'JPY' },
      { id: 'dj-3', day: 2, time: '09:30', activity: 'Shinkansen Tokyo – Kyoto', cost: 28000, payMode: 'personal', currency: 'JPY' },
    ],
  },
  {
    id: 'demo-itin-bandung',
    title: 'Staycation Bandung Weekend',
    limit: 2400000,
    groupName: 'Nongkrong',
    currency: 'IDR',
    items: [
      { id: 'dbd-1', day: 1, time: '10:00', activity: 'Whoosh KCIC Jakarta – Bandung', cost: 300000, payMode: 'personal', currency: 'IDR' },
      { id: 'dbd-2', day: 1, time: '15:00', activity: 'Hotel Dago Pakar (Split 3)', cost: 1350000, payMode: 'split', currency: 'IDR', paidBy: 'rama' },
      { id: 'dbd-3', day: 2, time: '11:00', activity: 'Brunch Kopi Toko Djawa', cost: 220000, payMode: 'split', currency: 'IDR' },
    ],
  },
];

export const DEMO_SOCIAL_POSTS = [
  {
    id: 'demo-post-1',
    username: 'demo_guest',
    resto: 'Kopi Kenangan SCBD',
    menu: 'Kopi Susu Gula Aren & Banana Bread',
    cat: 'fnb',
    price: 66000,
    rating: 4.8,
    distanceKm: 0.6,
    location: 'SCBD, Jakarta Selatan',
    mapsUrl: 'https://maps.google.com/?q=Kopi+Kenangan+SCBD',
    note: 'Tempat paling pas buat quick coffee sebelum standup pagi bareng tim.',
    tags: ['#kopisusu', '#scbd', '#demo'],
    createdAt: 1796170000000,
    isUserPost: true,
  },
  {
    id: 'demo-post-2',
    username: 'dera',
    resto: 'Sushi Tei Senayan City',
    menu: 'Salmon Mentai Roll',
    cat: 'fnb',
    price: 156000,
    rating: 4.9,
    distanceKm: 1.4,
    location: 'Senayan, Jakarta',
    mapsUrl: 'https://maps.google.com/?q=Sushi+Tei+Senayan+City',
    note: 'Selalu jadi pilihan aman buat dinner proyek, salmonnya fresh dan servis cepat.',
    tags: ['#sushi', '#dinner'],
    createdAt: 1796120000000,
    isUserPost: true,
  },
  {
    id: 'demo-post-3',
    username: 'nadia',
    resto: 'Gramedia Creative Hub',
    menu: 'Travelers Notebook & Brush Pen',
    cat: 'hobby',
    price: 145000,
    rating: 4.7,
    distanceKm: 2.1,
    location: 'Grand Indonesia, Jakarta',
    mapsUrl: 'https://maps.google.com/?q=Grand+Indonesia+Jakarta',
    note: 'Koleksi alat journaling lengkap banget, cocok buat ngisi waktu weekend.',
    tags: ['#journaling', '#hobby'],
    createdAt: 1796050000000,
    isUserPost: true,
  },
  {
    id: 'demo-post-4',
    username: 'rama',
    resto: 'Sate Khas Senayan Menteng',
    menu: 'Sate Ayam Bumbu Kacang',
    cat: 'fnb',
    price: 78000,
    rating: 4.8,
    distanceKm: 1.8,
    location: 'Menteng, Jakarta Pusat',
    mapsUrl: 'https://maps.google.com/?q=Sate+Khas+Senayan+Menteng',
    note: 'Patungan makan siang rame-rame makin hemat karena langsung ke-split di CatatStruk.',
    tags: ['#sate', '#lunch'],
    createdAt: 1795980000000,
    isUserPost: true,
  },
];

export const DEMO_ASSETS = [
  {
    id: 'demo-asset-1',
    type: 'stock',
    name: 'Bank Central Asia (BBCA)',
    symbol: 'BBCA.JK',
    qty: 500, // 5 lot = 500 lembar
    unitLabel: 'lembar (5 lot)',
    buyPrice: 9200,
    currentPrice: 10150,
    source: 'Yahoo Finance / Manual',
  },
  {
    id: 'demo-asset-2',
    type: 'stock',
    name: 'Bank Rakyat Indonesia (BBRI)',
    symbol: 'BBRI.JK',
    qty: 1000, // 10 lot
    unitLabel: 'lembar (10 lot)',
    buyPrice: 4650,
    currentPrice: 4820,
    source: 'Yahoo Finance / Manual',
  },
  {
    id: 'demo-asset-3',
    type: 'gold',
    name: 'Emas Antam / Logam Mulia',
    symbol: 'XAU/IDR',
    qty: 15, // gram
    unitLabel: 'gram',
    buyPrice: 1280000,
    currentPrice: 1520000,
    source: 'Spot / Manual',
  },
  {
    id: 'demo-asset-4',
    type: 'mutual_fund',
    name: 'Reksadana Pasar Uang (RDPU)',
    symbol: 'RDPU',
    qty: 1,
    unitLabel: 'portofolio',
    buyPrice: 15000000,
    currentPrice: 15950000,
    source: 'Manual',
  },
  {
    id: 'demo-asset-5',
    type: 'cash',
    name: 'Deposito & Dana Darurat',
    symbol: 'IDR',
    qty: 1,
    unitLabel: 'rekening',
    buyPrice: 20000000,
    currentPrice: 20000000,
    source: 'Manual',
  },
];

export const DEMO_WALLETS = [
  {
    id: 'demo-wallet-1',
    icon: '🧑',
    name: 'Pribadi',
    allocated: 3500000,
    used: 1450000,
    note: 'Transport, ngopi & kebutuhan pribadi',
  },
  {
    id: 'demo-wallet-2',
    icon: '💍',
    name: 'Istri',
    allocated: 4000000,
    used: 2100000,
    note: 'Belanja rumah tangga & kebutuhan istri',
  },
  {
    id: 'demo-wallet-3',
    icon: '🧒',
    name: 'Anak',
    allocated: 2500000,
    used: 950000,
    note: 'Sekolah, susu, vitamin & les anak',
  },
  {
    id: 'demo-wallet-4',
    icon: '🛡️',
    name: 'Tabungan Keluarga',
    allocated: 2000000,
    used: 0,
    note: 'Disisihkan otomatis tiap gajian',
  },
];

export function isDemoSession() {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname || '';
  if (path === '/login' || path.startsWith('/admin')) return false;
  try {
    const authRaw = localStorage.getItem('catatstruk_auth_v1');
    const auth = authRaw ? JSON.parse(authRaw) : null;
    if (auth?.token) {
      sessionStorage.removeItem('catatstruk_demo_mode');
      return false;
    }
  } catch { }
  if (path === '/demo' || path.startsWith('/demo/')) {
    try { sessionStorage.setItem('catatstruk_demo_mode', '1'); } catch { }
    return true;
  }
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('demo') === '1') {
      sessionStorage.setItem('catatstruk_demo_mode', '1');
      return true;
    }
    return sessionStorage.getItem('catatstruk_demo_mode') === '1';
  } catch {
    return false;
  }
}

function getOrCreateVisitorSessionId(storageKey = 'catatstruk_visitor_sid', prefix = 'vis') {
  let sid = sessionStorage.getItem(storageKey);
  if (!sid) {
    sid = `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem(storageKey, sid);
  }
  return sid;
}

export function trackLoginVisitOnce() {
  if (typeof window === 'undefined') return;
  try {
    if (sessionStorage.getItem('catatstruk_login_visit_logged')) return;
    sessionStorage.setItem('catatstruk_login_visit_logged', '1');
    const sid = getOrCreateVisitorSessionId('catatstruk_login_sid', 'login');
    const payload = JSON.stringify({
      sessionId: sid,
      visitorLabel: 'Login Visitor',
      isDemo: false,
      path: window.location.pathname || '/login',
      referrer: document.referrer || 'Direct',
      utmSource: new URLSearchParams(window.location.search).get('utm_source') || '',
      durationSec: 0,
    });
    fetch('/api/visitor-log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  } catch { }
}

export function trackDemoClick() {
  if (typeof window === 'undefined') return;
  try {
    const sid = getOrCreateVisitorSessionId('catatstruk_demo_sid', 'demo');
    const payload = JSON.stringify({
      sessionId: sid,
      visitorLabel: 'Demo Guest',
      isDemo: true,
      path: '/demo',
      referrer: document.referrer || 'Direct',
      utmSource: new URLSearchParams(window.location.search).get('utm_source') || '',
      durationSec: 0,
    });
    if (navigator.sendBeacon) {
      const blob = new Blob([payload], { type: 'application/json' });
      navigator.sendBeacon('/api/visitor-log', blob);
      return;
    }
    fetch('/api/visitor-log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  } catch { }
}

export function startVisitorImpressionTracker({ isDemo = false, path = '', visitorLabel = '' } = {}) {
  if (typeof window === 'undefined' || !isDemo) return () => {};
  try {
    if (window.__catatstrukVisitorTimer) return () => {};
    const sid = getOrCreateVisitorSessionId('catatstruk_demo_sid', 'demo');
    const startMs = Date.now();
    const visitPath = path || window.location.pathname || '/demo';
    const referrer = document.referrer || 'Direct';
    const utmSource = new URLSearchParams(window.location.search).get('utm_source') || '';
    const label = visitorLabel || 'Demo Guest';

    const sendPayload = (useBeacon = false) => {
      const durationSec = Math.max(0, Math.round((Date.now() - startMs) / 1000));
      const payload = JSON.stringify({
        sessionId: sid,
        visitorLabel: label,
        isDemo: true,
        path: visitPath,
        referrer,
        utmSource,
        durationSec,
      });
      if (useBeacon && navigator.sendBeacon) {
        const blob = new Blob([payload], { type: 'application/json' });
        navigator.sendBeacon('/api/visitor-log', blob);
        return;
      }
      fetch('/api/visitor-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    };

    sendPayload(false);
    window.__catatstrukVisitorTimer = setInterval(() => sendPayload(false), 60000);
    const onHide = () => {
      if (document.visibilityState === 'hidden') sendPayload(true);
    };
    const onUnload = () => sendPayload(true);
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onUnload);

    return () => {
      clearInterval(window.__catatstrukVisitorTimer);
      window.__catatstrukVisitorTimer = null;
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onUnload);
    };
  } catch {
    return () => {};
  }
}
