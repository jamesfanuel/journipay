'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import AppNavigation from '@/components/AppNavigation';
import CustomSelect from '@/components/CustomSelect';
import LoadingOverlay from '@/components/LoadingOverlay';
import { TrashIcon } from '@/components/AppIcons';
import InfoCallout from '@/components/InfoCallout';
import { I18N, getSavedLang } from '@/lib/i18n';
import { CurrencyHelper, formatRp as formatRupiah, formatRupiahInput } from '@/lib/currency';
import {
  isDemoSession,
  DEMO_USER,
  DEMO_FRIENDS,
  DEMO_TRANSACTIONS,
  DEMO_SOCIAL_POSTS,
  startVisitorImpressionTracker,
} from '@/lib/demo-data';

const SOCIAL_POSTS_KEY = 'catatstruk_social_posts_v1';

const SOCIAL_CATEGORIES = [
  { value: 'fnb', icon: '🍔', labelId: 'Food & Beverage', labelEn: 'Food & Beverage', bg1: '#0f766e', bg2: '#064e3b' },
  { value: 'hobby', icon: '🎨', labelId: 'Hobi & Kreatif', labelEn: 'Hobby & Creative', bg1: '#7c3aed', bg2: '#4c1d95' },
  { value: 'travel', icon: '✈️', labelId: 'Travel & Staycation', labelEn: 'Travel & Staycation', bg1: '#0369a1', bg2: '#0c4a6e' },
  { value: 'hiddengem', icon: '✨', labelId: 'Hidden Gem', labelEn: 'Hidden Gems', bg1: '#b45309', bg2: '#78350f' },
  { value: 'wellness', icon: '🌿', labelId: 'Wellness', labelEn: 'Wellness', bg1: '#059669', bg2: '#065f46' },
  { value: 'thrift', icon: '🛍️', labelId: 'Thrift & Shop', labelEn: 'Thrift & Shop', bg1: '#be123c', bg2: '#881337' },
];

function getCatMeta(catValue) {
  return SOCIAL_CATEGORIES.find((c) => c.value === catValue) || SOCIAL_CATEGORIES[0];
}

function mapReceiptCategoryToSocial(rawCat = '') {
  const c = String(rawCat).toLowerCase();
  if (c.includes('makan') || c.includes('minum') || c.includes('food') || c.includes('kopi') || c.includes('beverage')) return 'fnb';
  if (c.includes('hibur') || c.includes('game') || c.includes('hobi')) return 'hobby';
  if (c.includes('transport') || c.includes('travel') || c.includes('hotel')) return 'travel';
  if (c.includes('sehat') || c.includes('health') || c.includes('salon')) return 'wellness';
  if (c.includes('belanja') || c.includes('shop') || c.includes('reward')) return 'thrift';
  return 'hiddengem';
}

function createFoodPreviewSvg(emoji, title, bg1, bg2) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="440" viewBox="0 0 640 440">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs>
    <rect width="640" height="440" fill="url(#g)"/>
    <circle cx="540" cy="80" r="95" fill="rgba(255,255,255,0.12)"/>
    <circle cx="90" cy="360" r="115" fill="rgba(255,255,255,0.08)"/>
    <text x="320" y="210" text-anchor="middle" font-size="100">${emoji}</text>
    <text x="320" y="295" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="700" font-size="24" fill="rgba(255,255,255,0.92)">${title}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function compressSocialPhoto(file, maxWidth = 900, quality = 0.78) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve('');
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve('');
      img.onload = () => {
        const scale = Math.min(1, maxWidth / (img.width || maxWidth));
        const w = Math.max(1, Math.round((img.width || maxWidth) * scale));
        const h = Math.max(1, Math.round((img.height || maxWidth) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

const SAMPLE_COMMUNITY_POSTS = [
  {
    id: 'sample_1',
    username: 'andi.pratama',
    resto: 'Nasi Goreng Kambing Kebon Sirih',
    menu: 'Nasi Goreng Kambing Rempah',
    cat: 'fnb',
    price: 42000,
    rating: 4.8,
    distanceKm: 1.2,
    location: 'Menteng, Jakarta',
    photo: createFoodPreviewSvg('🍛', 'Nasi Goreng Kambing', '#0f766e', '#064e3b'),
    note: 'Legendaris dengan bumbu rempah khas & acar segar, porsi pas buat makan malam.',
    tags: ['#nasigoreng', '#kulinerjakarta'],
    createdAt: 1795880000000,
  },
  {
    id: 'sample_2',
    username: 'citra.lestari',
    resto: 'Fore Coffee Senopati',
    menu: 'Butterscotch Sea Salt Latte',
    cat: 'fnb',
    price: 35000,
    rating: 4.8,
    distanceKm: 0.8,
    location: 'Senopati, Jakarta',
    photo: createFoodPreviewSvg('☕', 'Sea Salt Latte', '#0d9488', '#115e59'),
    note: 'Spot WFC tenang, colokan banyak & Wi-Fi kencang.',
    tags: ['#wfc', '#kopisusu'],
    createdAt: 1795870000000,
  },
  {
    id: 'sample_3',
    username: 'dewi.anggraini',
    resto: 'Gramedia & Creative Hub',
    menu: 'Workshop Watercolor & Journaling',
    cat: 'hobby',
    price: 85000,
    rating: 4.9,
    distanceKm: 1.5,
    location: 'Bandung Wetan',
    photo: createFoodPreviewSvg('🎨', 'Watercolor & Journaling', '#7c3aed', '#4c1d95'),
    note: 'Alat lengkap, cocok buat weekend santai bareng komunitas gambar.',
    tags: ['#hobi', '#journaling'],
    createdAt: 1795860000000,
  },
  {
    id: 'sample_4',
    username: 'andi.pratama',
    resto: 'Tebet Eco Park Picnic Spot',
    menu: 'Morning Walk & Coffee Picnic',
    cat: 'hiddengem',
    price: 25000,
    rating: 4.7,
    distanceKm: 2.1,
    location: 'Tebet, Jakarta Selatan',
    photo: createFoodPreviewSvg('✨', 'Hidden Gem Picnic', '#b45309', '#78350f'),
    note: 'Datang jam 7 pagi masih sejuk, banyak spot foto estetik gratis.',
    tags: ['#hiddengem', '#healing'],
    createdAt: 1795850000000,
  },
  {
    id: 'sample_5',
    username: 'budi.santoso',
    resto: 'Bobobox Pods Dago',
    menu: 'Weekend Short Staycation',
    cat: 'travel',
    price: 245000,
    rating: 4.6,
    distanceKm: 3.4,
    location: 'Dago, Bandung',
    photo: createFoodPreviewSvg('✈️', 'Staycation Dago', '#0369a1', '#0c4a6e'),
    note: 'Bersih, check-in gampang via app, dekat banyak cafe sarapan.',
    tags: ['#staycation', '#bandung'],
    createdAt: 1795840000000,
  },
  {
    id: 'sample_6',
    username: 'citra.lestari',
    resto: 'Pasar Santa Thrift Corner',
    menu: 'Vintage Jacket & Vinyl Hunting',
    cat: 'thrift',
    price: 120000,
    rating: 4.7,
    distanceKm: 1.9,
    location: 'Kebayoran Baru',
    photo: createFoodPreviewSvg('🛍️', 'Thrift & Vinyl', '#be123c', '#881337'),
    note: 'Banyak pilihan jaket vintage kondisi mulus & kaset jadul.',
    tags: ['#thrift', '#vinyl'],
    createdAt: 1795830000000,
  },
];

function parseLatLng(str) {
  const m = String(str || '').match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/);
  if (!m) return null;
  return { lat: Number(m[1]), lng: Number(m[2]) };
}

function calcDistanceKm(a, b) {
  if (!a || !b) return null;
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lng - a.lng) * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)) * 10) / 10;
}

export default function SocialPage() {
  const [transactions, setTransactions] = useState([]);
  const [userPosts, setUserPosts] = useState([]);
  const [cat, setCat] = useState('all');
  const [query, setQuery] = useState('');
  const [locText, setLocText] = useState('');
  const [coords, setCoords] = useState(null);
  const [sortBy, setSortBy] = useState('newest');
  const [selectedAuthor, setSelectedAuthor] = useState('');
  const [friendUsernames, setFriendUsernames] = useState([]);
  const [copiedId, setCopiedId] = useState('');
  const [lang, setLang] = useState('en');
  const [currentUsername, setCurrentUsername] = useState('premium');
  const [isLoading, setIsLoading] = useState(true);
  const [authReady, setAuthReady] = useState(false);

  // Composer state for sharing user's own review
  const [showComposer, setShowComposer] = useState(false);
  const [draftPlace, setDraftPlace] = useState('');
  const [draftMenu, setDraftMenu] = useState('');
  const [draftCat, setDraftCat] = useState('fnb');
  const [draftRating, setDraftRating] = useState(5);
  const [draftPrice, setDraftPrice] = useState('');
  const [draftLoc, setDraftLoc] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [draftTags, setDraftTags] = useState('');
  const [draftPhotos, setDraftPhotos] = useState([]);
  const [slideById, setSlideById] = useState({});
  const [postToast, setPostToast] = useState('');

  useEffect(() => {
    setLang(getSavedLang());
    const onLang = (e) => setLang(e.detail || getSavedLang());
    window.addEventListener('catatstruk-lang-change', onLang);
    return () => window.removeEventListener('catatstruk-lang-change', onLang);
  }, []);

  const t = I18N[lang] || I18N.en;

  useEffect(() => {
    let active = true;
    const loadAll = async () => {
      try {
        const demoMode = isDemoSession();
        const authRaw = localStorage.getItem('catatstruk_auth_v1');
        const auth = authRaw ? JSON.parse(authRaw) : null;
        if (!demoMode && (!auth?.token || !auth?.user?.username)) {
          window.location.replace('/login');
          return;
        }
        if (active) setAuthReady(true);
        if (demoMode) {
          setCurrentUsername(DEMO_USER.username);
          setTransactions(DEMO_TRANSACTIONS.map((tx) => ({ ...tx })));
          setFriendUsernames(DEMO_FRIENDS.map((f) => String(f.username || '').toLowerCase()).filter(Boolean));
          const hydratedDemoPosts = DEMO_SOCIAL_POSTS.map((p) => {
            const meta = getCatMeta(p.cat);
            return {
              ...p,
              photo: p.photo || createFoodPreviewSvg(meta.icon, (p.resto || '').slice(0, 24), meta.bg1, meta.bg2),
              isUserPost: true,
            };
          });
          setUserPosts(hydratedDemoPosts);
          startVisitorImpressionTracker({
            isDemo: true,
            path: window.location.pathname || '/social',
            visitorLabel: 'Demo Guest',
          });
          return;
        }
        if (auth?.user?.username) setCurrentUsername(auth.user.username);

        const rawTx = localStorage.getItem('catatstruk_transactions_v1');
        const txList = rawTx ? JSON.parse(rawTx) : [];
        if (Array.isArray(txList)) setTransactions(txList);

        const rawPosts = localStorage.getItem(SOCIAL_POSTS_KEY);
        const postList = rawPosts ? JSON.parse(rawPosts) : [];
        if (Array.isArray(postList)) setUserPosts(postList);

        const headers = auth?.token ? { Authorization: `Bearer ${auth.token}` } : {};
        const reqs = [
          fetch('/api/friends', { headers })
            .then((r) => r.json())
            .then((d) => {
              if (!active) return;
              if (d?.ok && Array.isArray(d.friends)) {
                setFriendUsernames(d.friends.map((f) => String(f.friend_username || '').toLowerCase()).filter(Boolean));
              }
            })
            .catch(() => { }),
          fetch('/api/social-journal', { headers })
            .then((r) => r.json())
            .then((d) => {
              if (!active) return;
              if (d?.ok && Array.isArray(d.posts) && d.posts.length > 0) {
                const hydrated = d.posts.map((p) => {
                  const meta = getCatMeta(p.cat);
                  return {
                    ...p,
                    photo: p.photo || createFoodPreviewSvg(meta.icon, (p.resto || '').slice(0, 24), meta.bg1, meta.bg2),
                    isUserPost: true,
                  };
                });
                setUserPosts(hydrated);
                localStorage.setItem(SOCIAL_POSTS_KEY, JSON.stringify(hydrated));
              }
            })
            .catch(() => { }),
        ];

        if (auth?.token) {
          reqs.push(
            fetch('/api/transactions', { headers })
              .then((r) => r.json())
              .then((d) => {
                if (!active) return;
                if (d?.ok && Array.isArray(d.transactions) && d.transactions.length > 0) {
                  setTransactions(d.transactions);
                }
              })
              .catch(() => { })
          );
        }

        await Promise.allSettled(reqs);
      } catch { } finally {
        if (active) setIsLoading(false);
      }
    };
    loadAll();
    return () => { active = false; };

    try {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get('compose') === '1') {
        setShowComposer(true);
        if (sp.get('merchant')) setDraftPlace(sp.get('merchant'));
        if (sp.get('items')) setDraftMenu(sp.get('items'));
        if (sp.get('total')) {
          const num = Math.max(0, Number(sp.get('total')) || 0);
          if (num > 0) setDraftPrice(formatRupiahInput(num));
        }
        if (sp.get('category')) setDraftCat(mapReceiptCategoryToSocial(sp.get('category')));
        if (sp.get('location')) setDraftLoc(sp.get('location'));
      }
      if (sp.get('user')) setSelectedAuthor(sp.get('user'));
    } catch { }
  }, []);

  const saveUserPosts = (next) => {
    setUserPosts(next);
    try {
      localStorage.setItem(SOCIAL_POSTS_KEY, JSON.stringify(next));
    } catch { }
  };

  const handleSelectDraftPhotos = async (e) => {
    const files = Array.from(e.target.files || []).filter((f) => f.type?.startsWith('image/'));
    e.target.value = '';
    if (files.length === 0) return;
    const remaining = Math.max(0, 3 - draftPhotos.length);
    const toProcess = files.slice(0, remaining);
    const compressed = (await Promise.all(toProcess.map((f) => compressSocialPhoto(f)))).filter(Boolean);
    setDraftPhotos((prev) => [...prev, ...compressed].slice(0, 3));
  };

  const handlePublishReview = (e) => {
    e.preventDefault();
    if (!draftPlace.trim()) return;
    const meta = getCatMeta(draftCat);
    const priceNum = Math.max(0, parseInt(String(draftPrice).replace(/[^\d]/g, ''), 10) || 0);
    const parsedTags = draftTags
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => (s.startsWith('#') ? s : `#${s}`))
      .slice(0, 4);

    const fallbackSvg = createFoodPreviewSvg(meta.icon, draftPlace.trim().slice(0, 24), meta.bg1, meta.bg2);
    const finalPhotos = draftPhotos.length > 0 ? draftPhotos.slice(0, 3) : [fallbackSvg];

    const newPost = {
      id: `user_post_${Date.now()}`,
      username: currentUsername,
      resto: draftPlace.trim(),
      menu: draftMenu.trim() || meta.labelEn,
      cat: draftCat,
      price: priceNum,
      rating: Number(draftRating) || 5,
      location: draftLoc.trim() || locText.trim() || 'Indonesia',
      photo: finalPhotos[0],
      photos: finalPhotos,
      note: draftNote.trim() || (lang === 'en' ? 'Shared from my receipt experience!' : 'Dibagikan dari pengalaman kunjungan saya!'),
      tags: parsedTags,
      isUserPost: true,
      createdAt: Date.now(),
    };

    saveUserPosts([newPost, ...userPosts]);
    try {
      const authRaw = localStorage.getItem('catatstruk_auth_v1');
      const auth = authRaw ? JSON.parse(authRaw) : null;
      fetch('/api/social-journal', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(auth?.token ? { Authorization: `Bearer ${auth.token}` } : {}),
        },
        body: JSON.stringify({ post: newPost }),
      }).catch(() => { });
    } catch { }
    setDraftPlace('');
    setDraftMenu('');
    setDraftPrice('');
    setDraftLoc('');
    setDraftNote('');
    setDraftTags('');
    setDraftPhotos([]);
    setDraftRating(5);
    setShowComposer(false);
    setCat('all');
    setSelectedAuthor('');
    setPostToast(lang === 'en' ? 'Your review is now live in Social Journal!' : 'Ulasan Anda berhasil dibagikan ke Social Journal!');
    setTimeout(() => setPostToast(''), 3000);
  };

  const handleDeleteUserPost = (postId) => {
    saveUserPosts(userPosts.filter((p) => p.id !== postId));
    fetch(`/api/social-journal?id=${encodeURIComponent(postId)}`, { method: 'DELETE' }).catch(() => { });
  };

  const allowedAuthors = useMemo(() => {
    const set = new Set([String(currentUsername || '').toLowerCase()]);
    friendUsernames.forEach((f) => set.add(String(f).toLowerCase()));
    return set;
  }, [currentUsername, friendUsernames]);

  const allCombinedPosts = useMemo(() => {
    const combined = [];
    const seenIds = new Set();

    userPosts.forEach((p) => {
      if (seenIds.has(p.id)) return;
      const author = String(p.username || currentUsername).toLowerCase();
      if (!allowedAuthors.has(author)) return;
      seenIds.add(p.id);
      combined.push({
        ...p,
        username: p.username || currentUsername,
        distanceKm: null,
        mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.resto} ${p.location || ''}`.trim())}`,
      });
    });

    SAMPLE_COMMUNITY_POSTS.forEach((s) => {
      if (seenIds.has(s.id)) return;
      const author = String(s.username || '').toLowerCase();
      if (!allowedAuthors.has(author)) return;
      seenIds.add(s.id);
      combined.push({
        ...s,
        mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${s.resto} ${s.location || ''}`.trim())}`,
      });
    });

    return combined;
  }, [userPosts, currentUsername, allowedAuthors]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const locQ = locText.trim().toLowerCase();
    const list = [];

    allCombinedPosts.forEach((p) => {
      const matchAuthor = !selectedAuthor || (p.username || '').toLowerCase() === selectedAuthor.toLowerCase();
      const matchCat = cat === 'all' || p.cat === cat;
      const matchQ =
        !q ||
        (p.resto || '').toLowerCase().includes(q) ||
        (p.menu || '').toLowerCase().includes(q) ||
        (p.note || '').toLowerCase().includes(q) ||
        (p.username || '').toLowerCase().includes(q) ||
        (p.tags || []).some((tg) => tg.toLowerCase().includes(q));
      const matchLoc = !locQ || coords || (p.location || '').toLowerCase().includes(locQ);
      if (matchAuthor && matchCat && matchQ && matchLoc) {
        list.push(p);
      }
    });

    if (q && !selectedAuthor) {
      transactions.forEach((tx) => {
        if (tx.status === 'outstanding') return;
        const matchedItem = (tx.items || []).find((it) => (it.name || '').toLowerCase().includes(q));
        const merchantMatch = (tx.merchant || '').toLowerCase().includes(q);
        if (!matchedItem && !merchantMatch) return;
        const txCoords = parseLatLng(tx.location);
        const dist = coords && txCoords ? calcDistanceKm(coords, txCoords) : null;
        const mappedCat = mapReceiptCategoryToSocial(tx.category);
        if (cat !== 'all' && mappedCat !== cat) return;
        list.push({
          id: `tx_${tx.id}`,
          username: currentUsername,
          resto: tx.merchant,
          menu: matchedItem ? matchedItem.name : tx.merchant,
          cat: mappedCat,
          price: matchedItem ? Math.max(0, Number(matchedItem.price) || Number(tx.total) || 0) : Math.max(0, Number(tx.total) || 0),
          rating: 4.9,
          distanceKm: dist,
          location: tx.location || 'Indonesia',
          photo: tx.thumb || createFoodPreviewSvg('🧾', tx.merchant, '#0f766e', '#115e59'),
          note: tx.notes || (lang === 'en' ? 'From your recorded receipt.' : 'Dari catatan struk kunjungan Anda.'),
          tags: ['#catatstruk'],
          createdAt: Number(tx.createdAt) || 0,
          mapsUrl: tx.location && tx.location.startsWith('http')
            ? tx.location
            : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${tx.merchant} ${locText}`.trim())}`,
        });
      });
    }

    list.sort((a, b) => {
      if (sortBy === 'newest') return (b.createdAt || 0) - (a.createdAt || 0);
      if (sortBy === 'price-asc') return (a.price || 999999999) - (b.price || 999999999);
      if (sortBy === 'price-desc') return (b.price || 0) - (a.price || 0);
      return (b.rating || 0) - (a.rating || 0) || (b.createdAt || 0) - (a.createdAt || 0);
    });

    return list;
  }, [allCombinedPosts, transactions, cat, query, locText, coords, sortBy, selectedAuthor, currentUsername, lang]);

  const uniqueAuthors = useMemo(() => {
    const map = new Map();
    allCombinedPosts.forEach((p) => {
      const u = p.username || 'user';
      map.set(u, (map.get(u) || 0) + 1);
    });
    return Array.from(map.entries()).map(([username, count]) => ({ username, count }));
  }, [allCombinedPosts]);

  const handleUseGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      const c = {
        lat: Number(pos.coords.latitude.toFixed(6)),
        lng: Number(pos.coords.longitude.toFixed(6)),
      };
      setCoords(c);
      setLocText(`${c.lat}, ${c.lng}`);
    });
  };

  const buildCaption = (items) => {
    const lines = items.map((r, i) => `${i + 1}. ${r.resto} — ${r.menu} (${r.price > 0 ? formatRupiah(r.price) : 'Harga bervariasi'}, ⭐ ${Number(r.rating || 5).toFixed(1)})`);
    return `${lang === 'en' ? 'Recommendations on CatatStruk' : 'Rekomendasi dari CatatStruk'}:\n${lines.join('\n')}\n\n#CatatStruk #SocialJournal`;
  };

  const handleCopy = async (text, id = 'all') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(''), 2200);
    } catch { }
  };

  const fullCaption = buildCaption(results.slice(0, 3));

  const composerCategoryOptions = SOCIAL_CATEGORIES.map((c) => ({
    value: c.value,
    label: `${c.icon} ${lang === 'en' ? c.labelEn : c.labelId}`,
  }));

  const ui = {
    en: { postBtn: '+ Post Review', closeBtn: '✕ Close', allUsers: 'All Friends', searchPh: 'Search @friend, place, menu, tag...', locPh: '📍 Filter city / area...', allCat: 'All', newest: '🆕 Newest', showAll: 'Show All', postsCount: 'posts in Social Journal', privacyGuide: '🔒 Friends-Only Journal: You can only see posts from yourself and users in your Friend List. Tap any @username to see all their posts.' },
    id: { postBtn: '+ Buat Post', closeBtn: '✕ Tutup', allUsers: 'Semua Teman', searchPh: 'Cari @teman, tempat, menu, tag...', locPh: '📍 Filter kota / area...', allCat: 'Semua', newest: '🆕 Terbaru', showAll: 'Lihat Semua', postsCount: 'postingan di Social Journal', privacyGuide: '🔒 Khusus Friend List: Anda hanya bisa melihat postingan milik Anda dan teman di Friend List. Klik @username untuk melihat semua postingannya.' },
    ja: { postBtn: '+ 投稿する', closeBtn: '✕ 閉じる', allUsers: 'すべての友達', searchPh: '@友達、お店、メニュー、タグを検索...', locPh: '📍 都市・エリアで絞り込み...', allCat: 'すべて', newest: '🆕 新着順', showAll: 'すべて表示', postsCount: '件の投稿', privacyGuide: '🔒 フレンド限定ジャーナル：あなたとフレンドリスト内の友達の投稿のみ表示されます。@username をタップすると過去の投稿を一覧できます。' },
    es: { postBtn: '+ Publicar', closeBtn: '✕ Cerrar', allUsers: 'Todos', searchPh: 'Buscar @amigo, lugar, menú, etiqueta...', locPh: '📍 Filtrar ciudad / zona...', allCat: 'Todos', newest: '🆕 Más recientes', showAll: 'Ver Todo', postsCount: 'publicaciones en Diario Social', privacyGuide: '🔒 Solo Lista de Amigos: Solo puedes ver publicaciones tuyas y de tus amigos agregados. Toca cualquier @usuario para ver todo su historial.' },
    ko: { postBtn: '+ 리뷰 작성', closeBtn: '✕ 닫기', allUsers: '모든 친구', searchPh: '@친구, 장소, 메뉴, 태그 검색...', locPh: '📍 도시/지역 필터...', allCat: '전체', newest: '🆕 최신순', showAll: '전체 보기', postsCount: '개의 게시물', privacyGuide: '🔒 친구 전용 저널: 본인과 친구 목록에 있는 사용자의 게시물만 볼 수 있습니다. @username을 클릭해 전체 게시물을 확인하세요.' },
    zh: { postBtn: '+ 发布动态', closeBtn: '✕ 关闭', allUsers: '全部好友', searchPh: '搜索 @好友、地点、菜单或标签...', locPh: '📍 筛选城市 / 区域...', allCat: '全部', newest: '🆕 最新发布', showAll: '查看全部', postsCount: '条社交日志', privacyGuide: '🔒 仅限好友可见：你只能查看自己和好友列表中的动态。点击任意 @用户名 即可查看 TA 的所有分享。' },
  }[lang] || { postBtn: '+ Post Review', closeBtn: '✕ Close', allUsers: 'All Friends', searchPh: 'Search @friend, place, menu, tag...', locPh: '📍 Filter city / area...', allCat: 'All', newest: '🆕 Newest', showAll: 'Show All', postsCount: 'posts in Social Journal', privacyGuide: '🔒 Friends-Only Journal: You can only see posts from yourself and users in your Friend List.' };

  if (!authReady) {
    return (
      <LoadingOverlay
        visible={true}
        text={t.navLoading || 'Memeriksa sesi…'}
        ariaLabel={t.navLoading || 'Memeriksa sesi'}
      />
    );
  }

  return (
    <div className="app-shell">
      <AppNavigation />

      <div className="route-page-head">
        <div>
          <span className="auth-badge">{t.socialBadge}</span>
          <h2>{t.socialHeading}</h2>
        </div>
        <div className="social-head-btns">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowComposer((prev) => !prev)}
          >
            {showComposer ? ui.closeBtn : ui.postBtn}
          </button>
          <Link href={isDemoSession() ? '/demo' : '/'} className="btn btn-secondary route-back-desktop-only">{t.backDashboard}</Link>
        </div>
      </div>

      <InfoCallout variant="info" title={lang === 'id' ? 'Panduan Privasi' : 'Privacy Guide'}>
        {ui.privacyGuide}
      </InfoCallout>

      {postToast && (
        <div className="card" style={{ padding: '12px 16px', background: 'rgba(15, 118, 110, 0.1)', borderColor: 'var(--primary)', color: 'var(--primary)', fontWeight: 700, fontSize: '0.88rem' }}>
          ✓ {postToast}
        </div>
      )}

      {/* Composer Form untuk User Bagikan Ulasan Tempat */}
      {showComposer && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px', border: '1.5px solid var(--primary)' }}>
          <div className="card-header" style={{ marginBottom: 0 }}>
            <h3>✍️ {lang === 'en' ? 'Share Your Place Review' : 'Bagikan Ulasan Tempat Anda'}</h3>
          </div>
          <form onSubmit={handlePublishReview} className="form-grid">
            <div className="field">
              <label>{lang === 'en' ? 'Place / Venue Name *' : 'Nama Tempat / Toko *'}</label>
              <input
                type="text"
                required
                value={draftPlace}
                onChange={(e) => setDraftPlace(e.target.value)}
                placeholder={lang === 'en' ? 'e.g. Kopi Tuku Cipete' : 'cth. Kopi Tuku Cipete'}
              />
            </div>
            <div className="field">
              <label>{lang === 'en' ? 'Category' : 'Kategori'}</label>
              <CustomSelect
                value={draftCat}
                onChange={(val) => setDraftCat(val)}
                options={composerCategoryOptions}
              />
            </div>
            <div className="field">
              <label>{lang === 'en' ? 'Highlight Menu / Activity' : 'Menu / Aktivitas Andalan'}</label>
              <input
                type="text"
                value={draftMenu}
                onChange={(e) => setDraftMenu(e.target.value)}
                placeholder={lang === 'en' ? 'e.g. Es Kopi Susu Tetangga' : 'cth. Es Kopi Susu Tetangga'}
              />
            </div>
            <div className="field">
              <label>{lang === 'en' ? 'Spend / Price (Rp)' : 'Perkiraan Harga (Rp)'}</label>
              <div className="currency-input">
                <span className="currency-prefix">Rp</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={draftPrice}
                  onChange={(e) => setDraftPrice(formatRupiahInput(e.target.value))}
                  placeholder="35.000"
                />
              </div>
            </div>
            <div className="field">
              <label>{lang === 'en' ? 'City / Area' : 'Kota / Lokasi'}</label>
              <input
                type="text"
                value={draftLoc}
                onChange={(e) => setDraftLoc(e.target.value)}
                placeholder={lang === 'en' ? 'e.g. Jakarta Selatan' : 'cth. Jakarta Selatan'}
              />
            </div>
            <div className="field">
              <label>{lang === 'en' ? 'Rating' : 'Penilaian'}</label>
              <div style={{ display: 'flex', gap: '6px', paddingTop: '4px', flexWrap: 'wrap' }}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    className={`btn ${draftRating >= star ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ padding: '7px 11px', fontSize: '0.88rem' }}
                    onClick={() => setDraftRating(star)}
                  >
                    ★ {star}
                  </button>
                ))}
              </div>
            </div>
            <div className="field full" style={{ gridColumn: '1 / -1' }}>
              <label>{lang === 'en' ? 'Your Review / Tips' : 'Ulasan & Pengalaman Anda'}</label>
              <textarea
                rows={2}
                value={draftNote}
                onChange={(e) => setDraftNote(e.target.value)}
                placeholder={lang === 'en' ? 'What did you love? Ambience, taste, price, parking...' : 'Ceritakan rasa, suasana, harga, atau tips berkunjung...'}
              />
            </div>
            <div className="field full" style={{ gridColumn: '1 / -1' }}>
              <label>{lang === 'en' ? 'Hashtags (optional)' : 'Tagar (opsional)'}</label>
              <input
                type="text"
                value={draftTags}
                onChange={(e) => setDraftTags(e.target.value)}
                placeholder="#wfc #murah #recommended"
              />
            </div>
            <div className="field full" style={{ gridColumn: '1 / -1' }}>
              <label>{lang === 'en' ? `Photos (Max 3 • ${draftPhotos.length}/3)` : `Foto Tempat / Menu (Maks. 3 • ${draftPhotos.length}/3)`}</label>
              <div className="ig-photo-upload-row">
                {draftPhotos.map((src, idx) => (
                  <div key={idx} className="ig-photo-thumb">
                    <img src={src} alt={`Preview ${idx + 1}`} />
                    <button
                      type="button"
                      className="ig-photo-remove"
                      onClick={() => setDraftPhotos((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Hapus foto"
                    >
                      &times;
                    </button>
                  </div>
                ))}
                {draftPhotos.length < 3 && (
                  <label className="ig-photo-add-btn">
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={handleSelectDraftPhotos}
                    />
                    <span>+ {lang === 'en' ? 'Add Photo' : 'Tambah Foto'}</span>
                  </label>
                )}
              </div>
            </div>
            <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setShowComposer(false)}>
                {lang === 'en' ? 'Cancel' : 'Batal'}
              </button>
              <button type="submit" className="btn btn-primary">
                🚀 {lang === 'en' ? 'Publish' : 'Terbitkan'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Instagram-style Stories/Authors History Bar */}
      <section className="ig-stories-strip" aria-label="Postingan Berdasarkan User">
        <button
          type="button"
          className={`ig-story-pill${selectedAuthor === '' ? ' active' : ''}`}
          onClick={() => setSelectedAuthor('')}
        >
          <span className="ig-story-ring">🌐</span>
          <span className="ig-story-name">{ui.allUsers}</span>
        </button>
        {uniqueAuthors.map((a) => (
          <button
            key={a.username}
            type="button"
            className={`ig-story-pill${selectedAuthor === a.username ? ' active' : ''}`}
            onClick={() => setSelectedAuthor(selectedAuthor === a.username ? '' : a.username)}
            title={`Lihat semua postingan @${a.username}`}
          >
            <span className="ig-story-ring">{a.username.slice(0, 1).toUpperCase()}</span>
            <span className="ig-story-name">@{a.username}</span>
            <small className="ig-story-count">{a.count}</small>
          </button>
        ))}
      </section>

      {/* Compact Instagram-Style Search & Filter Bar */}
      <section className="card ig-filter-compact">
        <div className="ig-search-line">
          <div className="search-box" style={{ flex: 1, minWidth: 0 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={ui.searchPh}
            />
          </div>
          <div className="ig-sort-compact">
            <CustomSelect
              compact
              value={sortBy}
              onChange={(val) => setSortBy(val)}
              ariaLabel={t.socialSortLbl}
              options={[
                { value: 'newest', label: ui.newest },
                { value: 'rating-desc', label: t.socialSortRating },
                { value: 'price-asc', label: t.socialSortCheap },
                { value: 'price-desc', label: t.socialSortExpensive },
              ]}
            />
          </div>
        </div>

        <div className="ig-loc-compact">
          <input
            type="text"
            value={locText}
            onChange={(e) => { setCoords(null); setLocText(e.target.value); }}
            placeholder={ui.locPh}
          />
          <button type="button" className="btn btn-secondary" onClick={handleUseGps} style={{ whiteSpace: 'nowrap', padding: '0 10px', height: '38px' }}>
            GPS
          </button>
          <a className="btn btn-primary" href={`https://wa.me/?text=${encodeURIComponent(fullCaption)}`} target="_blank" rel="noopener noreferrer" style={{ whiteSpace: 'nowrap', padding: '0 12px', height: '38px' }}>
            WA
          </a>
        </div>

        {/* Horizontal Scrollable Category Pills */}
        <div className="ig-cat-pills">
          <button
            type="button"
            className={`merchant-chip${cat === 'all' ? ' active' : ''}`}
            onClick={() => setCat('all')}
          >
            🌐 {ui.allCat}
          </button>
          {SOCIAL_CATEGORIES.map((c) => (
            <button
              key={c.value}
              type="button"
              className={`merchant-chip${cat === c.value ? ' active' : ''}`}
              onClick={() => setCat(cat === c.value ? 'all' : c.value)}
            >
              {c.icon} {lang === 'en' ? c.labelEn : c.labelId}
            </button>
          ))}
        </div>
      </section>

      {/* Active Author Profile Banner */}
      {selectedAuthor && (
        <div className="card ig-author-banner">
          <div className="ig-author-banner-left">
            <span className="ig-avatar-lg">{selectedAuthor.slice(0, 1).toUpperCase()}</span>
            <div>
              <strong>@{selectedAuthor}</strong>
              <small className="muted" style={{ display: 'block' }}>
                {results.length} {ui.postsCount}
              </small>
            </div>
          </div>
          <button type="button" className="btn btn-secondary" onClick={() => setSelectedAuthor('')}>
            ✕ {ui.showAll}
          </button>
        </div>
      )}

      {/* Instagram-Style Feed Cards */}
      <section className="ig-feed-grid" aria-label="Feed Social Journal">
        {results.length === 0 ? (
          <div className="card" style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '28px 16px' }}>
            <p className="muted" style={{ marginBottom: '10px' }}>
              {lang === 'en' ? 'No posts match your filter yet.' : 'Belum ada postingan yang cocok dengan filter ini.'}
            </p>
            <button type="button" className="btn btn-primary" onClick={() => setShowComposer(true)}>
              + {lang === 'en' ? 'Be the first to post' : 'Jadilah yang pertama posting'}
            </button>
          </div>
        ) : (
          results.map((r) => {
            const catMeta = getCatMeta(r.cat);
            const authorName = r.username || 'user';
            const postPhotos = Array.isArray(r.photos) && r.photos.length > 0 ? r.photos.slice(0, 3) : [r.photo];
            const activeSlide = Math.min(postPhotos.length - 1, Math.max(0, slideById[r.id] || 0));
            return (
              <article key={r.id} className="ig-post-card">
                {/* Instagram Header: Avatar + @username + Location */}
                <div className="ig-post-header">
                  <button
                    type="button"
                    className="ig-author-btn"
                    onClick={() => setSelectedAuthor(selectedAuthor === authorName ? '' : authorName)}
                    title={lang === 'en' ? `View all posts by @${authorName}` : `Lihat semua postingan @${authorName}`}
                  >
                    <span className="ig-avatar-sm">{authorName.slice(0, 1).toUpperCase()}</span>
                    <div className="ig-author-meta">
                      <strong>@{authorName}</strong>
                      <small>{r.location || 'Indonesia'}</small>
                    </div>
                  </button>
                  <span className="ig-cat-badge">{catMeta.icon} {lang === 'en' ? catMeta.labelEn : catMeta.labelId}</span>
                </div>

                {/* Visual Media (Carousel if > 1 photo) */}
                <div className="ig-media-wrap">
                  <img src={postPhotos[activeSlide]} alt={`${r.resto} - ${r.menu}`} className="ig-media-img" loading="lazy" />
                  <span className="tumblr-rating-pill">⭐ {Number(r.rating || 5).toFixed(1)}</span>
                  {r.distanceKm !== null && r.distanceKm !== undefined && (
                    <span className="tumblr-dist-pill">📍 {r.distanceKm} km</span>
                  )}
                  {postPhotos.length > 1 && (
                    <>
                      <button
                        type="button"
                        className="ig-carousel-btn prev"
                        onClick={() => setSlideById((prev) => ({ ...prev, [r.id]: (activeSlide - 1 + postPhotos.length) % postPhotos.length }))}
                        aria-label="Previous photo"
                      >
                        ‹
                      </button>
                      <button
                        type="button"
                        className="ig-carousel-btn next"
                        onClick={() => setSlideById((prev) => ({ ...prev, [r.id]: (activeSlide + 1) % postPhotos.length }))}
                        aria-label="Next photo"
                      >
                        ›
                      </button>
                      <div className="ig-carousel-dots">
                        {postPhotos.map((_, idx) => (
                          <span key={idx} className={`ig-carousel-dot${idx === activeSlide ? ' active' : ''}`} />
                        ))}
                      </div>
                    </>
                  )}
                </div>

                {/* Instagram Action Row */}
                <div className="ig-action-bar">
                  <div className="ig-action-left">
                    <button
                      type="button"
                      className="ig-icon-action"
                      onClick={() => handleCopy(buildCaption([r]), r.id)}
                      title={t.socialCopyCard}
                    >
                      {copiedId === r.id ? '✓' : '📋'}
                    </button>
                    <a
                      href={r.mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ig-icon-action"
                      title={t.socialViewLoc}
                    >
                      🗺️
                    </a>
                    {r.isUserPost && (
                      <button
                        type="button"
                        className="ig-icon-action app-icon-btn is-delete"
                        onClick={() => handleDeleteUserPost(r.id)}
                        title={lang === 'en' ? 'Delete' : 'Hapus'}
                      >
                        <TrashIcon size={16} />
                      </button>
                    )}
                  </div>
                  <span className="ig-price-pill">
                    {r.price > 0 ? formatRupiah(r.price) : (lang === 'en' ? 'Varies' : 'Bervariasi')}
                  </span>
                </div>

                {/* Caption & Tags */}
                <div className="ig-caption-body">
                  <div className="ig-place-title">{r.resto} • <span>{r.menu}</span></div>
                  <p className="ig-caption-text">
                    <button
                      type="button"
                      className="ig-inline-user"
                      onClick={() => setSelectedAuthor(authorName)}
                    >
                      @{authorName}
                    </button>{' '}
                    {r.note}
                  </p>
                  {(r.tags || []).length > 0 && (
                    <div className="ig-tags-inline">
                      {r.tags.slice(0, 3).map((tg) => (
                        <button
                          key={tg}
                          type="button"
                          className="ig-tag-link"
                          onClick={() => setQuery(tg.replace(/^#/, ''))}
                        >
                          {tg}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            );
          })
        )}
      </section>
      <LoadingOverlay
        visible={isLoading}
        text={t.navLoading || 'Memuat…'}
        ariaLabel={t.navLoading || 'Memuat'}
      />
    </div>
  );
}
