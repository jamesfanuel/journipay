'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { I18N, getSavedLang, setSavedLang, applyDomTranslations } from '@/lib/i18n';
import LoadingOverlay from '@/components/LoadingOverlay';
import PasswordInput from '@/components/PasswordInput';
import CustomSelect from '@/components/CustomSelect';
import CustomDatePicker from '@/components/CustomDatePicker';
import { DatePickerHelper } from '@/lib/date-picker';
import OnboardingTour, { TOUR_STORAGE_KEY } from '@/components/OnboardingTour';
import ConfirmModal from '@/components/ConfirmModal';
import { isDemoSession, DEMO_USER } from '@/lib/demo-data';

const LANG_OPTIONS = [
  { value: 'en', label: '🇬🇧 English (EN)', short: '🇬🇧 EN' },
  { value: 'id', label: '🇮🇩 Indonesia (ID)', short: '🇮🇩 ID' },
  { value: 'ja', label: '🇯🇵 日本語 (JP)', short: '🇯🇵 JP' },
  { value: 'es', label: '🇪🇸 Español (ES)', short: '🇪🇸 ES' },
  { value: 'ko', label: '🇰🇷 한국어 (KO)', short: '🇰🇷 KO' },
  { value: 'zh', label: '🇨🇳 中文 (ZH)', short: '🇨🇳 ZH' },
];

const IDLE_LOCK_MS = 15 * 60 * 1000;
const UNLOCKED_PATH_KEY = 'catatstruk_unlocked_path';
const LAST_ACTIVITY_KEY = 'catatstruk_last_activity_v1';

export default function AppNavigation({ showWhatsNew = true }) {
  const pathname = usePathname();
  const isDashboard = pathname === '/' || pathname === '/demo' || pathname.startsWith('/demo/');
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [navBirthDate, setNavBirthDate] = useState('');
  const [navGender, setNavGender] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const birthDateInputRef = useRef(null);
  const [userInfo, setUserInfo] = useState({ username: '', email: '', initial: 'U', avatar: '' });
  const [isDark, setIsDark] = useState(false);
  const [lang, setLang] = useState('en');
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const langWrapRef = useRef(null);
  const [tourOpen, setTourOpen] = useState(false);
  const [desktopNavOpen, setDesktopNavOpen] = useState(true);
  const [navLoading, setNavLoading] = useState(false);
  const [navFading, setNavFading] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifVersions, setNotifVersions] = useState([]);
  const [notifFetching, setNotifFetching] = useState(false);
  const [latestVersion, setLatestVersion] = useState('');
  const [screenLocked, setScreenLocked] = useState(false);
  const [lockReason, setLockReason] = useState('route');
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [unlockInfo, setUnlockInfo] = useState('');
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockAttempts, setUnlockAttempts] = useState(0);
  const [unlockCooldown, setUnlockCooldown] = useState(0);
  const [unlockLocked, setUnlockLocked] = useState(false);
  const [unlockOtp, setUnlockOtp] = useState('');
  const [unlockOtpToken, setUnlockOtpToken] = useState('');
  const [unlockMaskedEmail, setUnlockMaskedEmail] = useState('');
  const [friendReqCount, setFriendReqCount] = useState(0);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [friendsLoading, setFriendsLoading] = useState(false);
  const [friendsData, setFriendsData] = useState({ groups: ['Umum'], friends: [], incomingRequests: [], outgoingRequests: [] });
  const [newGroupName, setNewGroupName] = useState('');
  const [inviteGroupName, setInviteGroupName] = useState('Umum');
  const [inviteEmail, setInviteEmail] = useState('');
  const [friendsMsg, setFriendsMsg] = useState({ text: '', isErr: false });
  const [friendsBusy, setFriendsBusy] = useState(false);
  const [confirmRemoveFriend, setConfirmRemoveFriend] = useState('');

  useEffect(() => {
    fetch('/api/version', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d?.ok && Array.isArray(d.versions)) {
          setNotifVersions(d.versions);
          if (d.latestVersion) setLatestVersion(String(d.latestVersion));
          else if (d.versions[0]?.version) setLatestVersion(String(d.versions[0].version));
        }
      })
      .catch(() => { });
  }, []);

  useEffect(() => {
    const onFreq = (e) => setFriendReqCount(Number(e.detail) || 0);
    const onLogoutReset = () => {
      setFriendReqCount(0);
      setProfileOpen(false);
      setMenuOpen(false);
      setScreenLocked(false);
      setUserInfo({ username: '', email: '', initial: 'U', avatar: '' });
    };
    window.addEventListener('catatstruk-friend-requests', onFreq);
    window.addEventListener('catatstruk-logout', onLogoutReset);
    window.addEventListener('catatstruk-auth-cleared', onLogoutReset);
    try {
      const authRaw = localStorage.getItem('catatstruk_auth_v1');
      const auth = authRaw ? JSON.parse(authRaw) : null;
      if (auth?.token) {
        fetch('/api/friends', { headers: { Authorization: `Bearer ${auth.token}` } })
          .then((r) => r.json())
          .then((d) => {
            if (d?.ok && Array.isArray(d.incomingRequests)) {
              setFriendReqCount(d.incomingRequests.length);
            }
          })
          .catch(() => { });
      }
    } catch { }
    return () => {
      window.removeEventListener('catatstruk-friend-requests', onFreq);
      window.removeEventListener('catatstruk-logout', onLogoutReset);
      window.removeEventListener('catatstruk-auth-cleared', onLogoutReset);
    };
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('catatstruk_theme_v1') || 'light';
      const dark = saved === 'dark';
      document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
      setIsDark(dark);

      const initialLang = getSavedLang();
      setLang(initialLang);
      applyDomTranslations(initialLang);

      if (localStorage.getItem(TOUR_STORAGE_KEY) !== '1') {
        setTourOpen(true);
      }

      const demoMode = isDemoSession();
      const authRaw = localStorage.getItem('catatstruk_auth_v1');
      const auth = authRaw ? JSON.parse(authRaw) : null;
      if (!demoMode && (!auth?.token || !auth?.user?.username)) {
        if (pathname !== '/login') {
          window.location.replace('/login');
          return;
        }
      }
      const uname = demoMode ? DEMO_USER.username : (auth?.user?.username || '');
      const uemail = demoMode ? DEMO_USER.email : (auth?.user?.email || '');
      const avatar = uname ? (localStorage.getItem(`catatstruk_avatar_${uname}`) || '') : '';
      setUserInfo({
        username: uname || 'Guest',
        email: uemail || (initialLang === 'en' ? 'Not signed in' : 'Belum login'),
        initial: (uname || 'U').slice(0, 1).toUpperCase(),
        avatar,
        id: demoMode ? (DEMO_USER.id || '') : (auth?.user?.id || ''),
        createdAt: demoMode ? (DEMO_USER.created_at || '') : (auth?.user?.created_at || ''),
        premiumUntil: demoMode ? (DEMO_USER.is_premium_until || '') : (auth?.user?.is_premium_until || ''),
        sheetUrl: demoMode ? '' : String(auth?.user?.sheet_url || '').trim(),
      });
    } catch { }

    const onAuthUpdated = (e) => {
      const u = e?.detail;
      if (!u?.username) return;
      const avatar = localStorage.getItem(`catatstruk_avatar_${u.username}`) || '';
      setUserInfo({
        username: u.username,
        email: u.email || '',
        initial: u.username.slice(0, 1).toUpperCase(),
        avatar,
        id: u.id || '',
        createdAt: u.created_at || '',
        premiumUntil: u.is_premium_until || '',
        sheetUrl: String(u.sheet_url || '').trim(),
      });
    };
    const onStorage = (e) => {
      if (e.key === 'catatstruk_auth_v1' && !e.newValue && pathname !== '/login' && !isDemoSession()) {
        window.location.replace('/login');
      }
    };
    window.addEventListener('catatstruk-auth-updated', onAuthUpdated);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('catatstruk-auth-updated', onAuthUpdated);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // Tutup drawer & akhiri animasi transisi otomatis saat route baru termuat + cek Page Lock
  useEffect(() => {
    setMenuOpen(false);
    setProfileOpen(false);
    if (navLoading) {
      setNavFading(true);
      const t = setTimeout(() => {
        setNavLoading(false);
        setNavFading(false);
      }, 320);
      return () => clearTimeout(t);
    }
  }, [pathname]);

  // Security Lock: kunci setiap kali pindah halaman ATAU idle > 15 menit
  useEffect(() => {
    const checkLockState = () => {
      try {
        if (isDemoSession()) {
          setScreenLocked(false);
          return;
        }
        const authRaw = localStorage.getItem('catatstruk_auth_v1');
        const auth = authRaw ? JSON.parse(authRaw) : null;
        if (!auth?.token || !auth?.user?.username) {
          setScreenLocked(false);
          return;
        }
        const now = Date.now();
        const lastAct = Number(localStorage.getItem(LAST_ACTIVITY_KEY) || 0);
        if (lastAct > 0 && now - lastAct > IDLE_LOCK_MS) {
          sessionStorage.removeItem(UNLOCKED_PATH_KEY);
          setLockReason('idle');
          setScreenLocked(true);
          return;
        }
        const isUnlocked = Boolean(sessionStorage.getItem(UNLOCKED_PATH_KEY));
        // Unlock screen hanya wajib sekali di awal sesi saat membuka Dashboard ('/') atau jika idle > 15 menit
        if (pathname === '/' && !isUnlocked) {
          setLockReason('route');
          setScreenLocked(true);
        } else {
          if (!isUnlocked && pathname !== '/') {
            sessionStorage.setItem(UNLOCKED_PATH_KEY, 'unlocked');
          }
          if (!lastAct) localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
          setScreenLocked(false);
        }
      } catch { }
    };

    checkLockState();

    let lastWrite = 0;
    const markActivity = () => {
      try {
        const authRaw = localStorage.getItem('catatstruk_auth_v1');
        const auth = authRaw ? JSON.parse(authRaw) : null;
        if (!auth?.token) return;
        const now = Date.now();
        const prev = Number(localStorage.getItem(LAST_ACTIVITY_KEY) || 0);
        if (prev > 0 && now - prev > IDLE_LOCK_MS) {
          sessionStorage.removeItem(UNLOCKED_PATH_KEY);
          setLockReason('idle');
          setScreenLocked(true);
          return;
        }
        if (now - lastWrite > 5000) {
          lastWrite = now;
          localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
        }
      } catch { }
    };

    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, markActivity, { passive: true }));
    const onFocusOrVis = () => checkLockState();
    window.addEventListener('focus', onFocusOrVis);
    document.addEventListener('visibilitychange', onFocusOrVis);
    const interval = setInterval(checkLockState, 15000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, markActivity));
      window.removeEventListener('focus', onFocusOrVis);
      document.removeEventListener('visibilitychange', onFocusOrVis);
      clearInterval(interval);
    };
  }, [pathname]);

  useEffect(() => {
    if (unlockCooldown <= 0) return;
    const t = setInterval(() => {
      setUnlockCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [unlockCooldown]);

  const handleSendUnlockOtp = async () => {
    if (unlockBusy) return;
    setUnlockBusy(true);
    setUnlockError('');
    setUnlockInfo('');
    try {
      const authRaw = localStorage.getItem('catatstruk_auth_v1');
      const auth = authRaw ? JSON.parse(authRaw) : null;
      const res = await fetch('/api/auth/unlock-otp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(auth?.token ? { Authorization: `Bearer ${auth.token}` } : {}),
        },
        body: JSON.stringify({
          action: 'send',
          identifier: auth?.user?.username || userInfo.username,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setUnlockError(data.error || (lang === 'en' ? 'Failed to send OTP.' : 'Gagal mengirim OTP.'));
        setUnlockBusy(false);
        return;
      }
      setUnlockOtpToken(data.otpToken || '');
      setUnlockMaskedEmail(data.maskedEmail || '');
      setUnlockInfo(data.message || (lang === 'en' ? 'OTP sent to your email.' : 'Kode OTP dikirim ke email Anda.'));
    } catch {
      setUnlockError(lang === 'en' ? 'Failed to send OTP.' : 'Gagal mengirim OTP.');
    }
    setUnlockBusy(false);
  };

  const handleVerifyUnlockOtp = async (e) => {
    e.preventDefault();
    if (!unlockOtp.trim() || !unlockOtpToken || unlockBusy) return;
    setUnlockBusy(true);
    setUnlockError('');
    setUnlockInfo('');
    try {
      const authRaw = localStorage.getItem('catatstruk_auth_v1');
      const auth = authRaw ? JSON.parse(authRaw) : null;
      const res = await fetch('/api/auth/unlock-otp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(auth?.token ? { Authorization: `Bearer ${auth.token}` } : {}),
        },
        body: JSON.stringify({
          action: 'verify',
          identifier: auth?.user?.username || userInfo.username,
          otp: unlockOtp.trim(),
          otpToken: unlockOtpToken,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setUnlockError(data.error || (lang === 'en' ? 'Invalid OTP code.' : 'Kode OTP tidak valid.'));
        setUnlockBusy(false);
        return;
      }
      setUnlockAttempts(0);
      setUnlockLocked(false);
      setUnlockCooldown(0);
      setUnlockOtp('');
      setUnlockOtpToken('');
      setUnlockMaskedEmail('');
      setUnlockPassword('');
      setUnlockInfo(data.message || (lang === 'en' ? 'Email verified! Enter your password.' : 'Verifikasi email berhasil! Masukkan password Anda.'));
    } catch {
      setUnlockError(lang === 'en' ? 'OTP verification failed.' : 'Verifikasi OTP gagal.');
    }
    setUnlockBusy(false);
  };

  const handleUnlockSubmit = async (e) => {
    e.preventDefault();
    if (!unlockPassword || unlockBusy || unlockLocked || unlockCooldown > 0) return;
    setUnlockBusy(true);
    setUnlockError('');
    setUnlockInfo('');
    try {
      const authRaw = localStorage.getItem('catatstruk_auth_v1');
      const auth = authRaw ? JSON.parse(authRaw) : null;
      const res = await fetch('/api/auth/verify-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(auth?.token ? { Authorization: `Bearer ${auth.token}` } : {}),
        },
        body: JSON.stringify({
          username: auth?.user?.username || userInfo.username,
          password: unlockPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (typeof data.attempts === 'number') {
          setUnlockAttempts(data.attempts);
          setUnlockLocked(Boolean(data.locked) || data.attempts >= 5);
          setUnlockCooldown(data.locked ? 0 : Math.max(0, Number(data.cooldownRemaining) || 0));
        }
        setUnlockError(data.error || (lang === 'en' ? 'Incorrect password.' : 'Password salah.'));
        setUnlockBusy(false);
        return;
      }
      sessionStorage.setItem(UNLOCKED_PATH_KEY, 'unlocked');
      localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
      setUnlockPassword('');
      setUnlockError('');
      setUnlockAttempts(0);
      setUnlockCooldown(0);
      setUnlockLocked(false);
      setScreenLocked(false);
    } catch {
      setUnlockError(lang === 'en' ? 'Verification failed.' : 'Gagal memverifikasi password.');
    }
    setUnlockBusy(false);
  };

  // Tangkap klik ke route internal lain agar muncul animasi transisi yang sama dengan login
  useEffect(() => {
    let fallbackTimer = null;
    const onDocClick = (e) => {
      if (!(e.target instanceof Element)) return;
      const anchor = e.target.closest('a[href]');
      if (!anchor) return;
      const href = anchor.getAttribute('href') || '';
      if (!href.startsWith('/') || anchor.target === '_blank') return;
      const targetPath = href.split('?')[0];
      if (targetPath && targetPath !== pathname) {
        setMenuOpen(false);
        setNavFading(false);
        setNavLoading(true);
        if (fallbackTimer) clearTimeout(fallbackTimer);
        fallbackTimer = setTimeout(() => {
          setNavLoading(false);
          setNavFading(false);
        }, 6000);
      }
    };
    document.addEventListener('click', onDocClick, true);
    return () => {
      document.removeEventListener('click', onDocClick, true);
      if (fallbackTimer) clearTimeout(fallbackTimer);
    };
  }, [pathname]);

  const handleToggleTheme = () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem('catatstruk_theme_v1', next);
    } catch { }
    setIsDark(next === 'dark');
  };

  const handleSelectLang = (nextCode) => {
    setLang(setSavedLang(nextCode));
    setLangMenuOpen(false);
  };

  useEffect(() => {
    const onDocClick = (e) => {
      if (langWrapRef.current && !langWrapRef.current.contains(e.target)) {
        setLangMenuOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setLangMenuOpen(false);
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const t = I18N[lang] || I18N.id;

  const openInlineSettingsModal = (focusBirthDate = false) => {
    try {
      const finKey = `catatstruk_finplan_v1_${userInfo.username || 'guest'}`;
      const finRaw = localStorage.getItem(finKey);
      const fin = finRaw ? JSON.parse(finRaw) : {};
      setNavBirthDate(fin?.birthDate || '');
      setNavGender(fin?.gender || '');
    } catch { }
    setSettingsOpen(true);
    if (focusBirthDate) {
      setTimeout(() => birthDateInputRef.current?.focus(), 80);
    }
  };

  useEffect(() => {
    if (isDashboard) return;
    const onOpenSettingsEvt = (e) => {
      openInlineSettingsModal(Boolean(e?.detail?.focusBirthDate));
    };
    window.addEventListener('catatstruk-open-settings', onOpenSettingsEvt);
    return () => window.removeEventListener('catatstruk-open-settings', onOpenSettingsEvt);
  }, [isDashboard, userInfo.username]);

  const handleOpenSettings = () => {
    setProfileOpen(false);
    if (isDashboard) {
      window.dispatchEvent(new CustomEvent('catatstruk-open-settings'));
    } else {
      openInlineSettingsModal(false);
    }
  };

  const loadInlineFriends = async () => {
    setFriendsLoading(true);
    try {
      const authRaw = localStorage.getItem('catatstruk_auth_v1');
      const auth = authRaw ? JSON.parse(authRaw) : null;
      if (!auth?.token) {
        setFriendsLoading(false);
        return;
      }
      const res = await fetch('/api/friends', { headers: { Authorization: `Bearer ${auth.token}` } });
      const d = await res.json().catch(() => ({}));
      if (d?.ok) {
        const groups = Array.isArray(d.groups) && d.groups.length > 0 ? d.groups : ['Umum'];
        const friends = Array.isArray(d.friends) ? d.friends : [];
        const incomingRequests = Array.isArray(d.incomingRequests) ? d.incomingRequests : [];
        const outgoingRequests = Array.isArray(d.outgoingRequests) ? d.outgoingRequests : [];
        setFriendsData({ groups, friends, incomingRequests, outgoingRequests });
        setFriendReqCount(incomingRequests.length);
        if (!groups.includes(inviteGroupName)) setInviteGroupName(groups[0] || 'Umum');
        try {
          localStorage.setItem('catatstruk_groups_v1', JSON.stringify({ groups, friends }));
        } catch { }
      }
    } catch { } finally {
      setFriendsLoading(false);
    }
  };

  const handleInlineCreateGroup = async () => {
    const clean = newGroupName.trim();
    if (!clean || friendsBusy) return;
    setFriendsBusy(true);
    setFriendsMsg({ text: '', isErr: false });
    try {
      const auth = JSON.parse(localStorage.getItem('catatstruk_auth_v1') || '{}');
      const res = await fetch('/api/friends', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth?.token || ''}` },
        body: JSON.stringify({ action: 'create_group', groupName: clean }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d?.ok) throw new Error(d?.error || 'Gagal membuat grup.');
      setNewGroupName('');
      setInviteGroupName(d.groupName || clean);
      setFriendsMsg({ text: lang === 'en' ? `Group "${d.groupName || clean}" created!` : `Grup "${d.groupName || clean}" berhasil dibuat!`, isErr: false });
      await loadInlineFriends();
    } catch (err) {
      setFriendsMsg({ text: err?.message || 'Gagal membuat grup.', isErr: true });
    } finally {
      setFriendsBusy(false);
    }
  };

  const handleInlineInviteFriend = async () => {
    const email = inviteEmail.trim();
    if (!email || friendsBusy) return;
    setFriendsBusy(true);
    setFriendsMsg({ text: '', isErr: false });
    try {
      const auth = JSON.parse(localStorage.getItem('catatstruk_auth_v1') || '{}');
      const res = await fetch('/api/friends', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth?.token || ''}` },
        body: JSON.stringify({ email, groupName: inviteGroupName || 'Umum' }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d?.ok) throw new Error(d?.error || 'Gagal mengundang teman.');
      setInviteEmail('');
      setFriendsMsg({ text: lang === 'en' ? 'Invitation sent!' : 'Undangan berhasil dikirim!', isErr: false });
      await loadInlineFriends();
    } catch (err) {
      setFriendsMsg({ text: err?.message || 'Gagal mengundang teman.', isErr: true });
    } finally {
      setFriendsBusy(false);
    }
  };

  const handleInlineRespondRequest = async (requestId, action) => {
    if (friendsBusy) return;
    setFriendsBusy(true);
    try {
      const auth = JSON.parse(localStorage.getItem('catatstruk_auth_v1') || '{}');
      await fetch('/api/friends', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth?.token || ''}` },
        body: JSON.stringify({ action, requestId }),
      });
      await loadInlineFriends();
    } catch { } finally {
      setFriendsBusy(false);
    }
  };

  const handleInlineRemoveFriend = async (friendUsername) => {
    if (friendsBusy) return;
    setFriendsBusy(true);
    try {
      const auth = JSON.parse(localStorage.getItem('catatstruk_auth_v1') || '{}');
      await fetch('/api/friends', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth?.token || ''}` },
        body: JSON.stringify({ friendUsername }),
      });
      await loadInlineFriends();
    } catch { } finally {
      setFriendsBusy(false);
    }
  };

  const handleOpenFriends = () => {
    setProfileOpen(false);
    setMenuOpen(false);
    if (isDashboard) {
      window.dispatchEvent(new CustomEvent('catatstruk-open-friends'));
    } else {
      setFriendsMsg({ text: '', isErr: false });
      setFriendsOpen(true);
      loadInlineFriends();
    }
  };

  const handleOpenNotif = async () => {
    if (isDashboard) return; // Handled natively by app-client.js on Dashboard
    setMenuOpen(false);
    setProfileOpen(false);
    setNotifOpen(true);
    if (notifVersions.length > 0) return;
    setNotifFetching(true);
    try {
      const res = await fetch('/api/version');
      const data = await res.json();
      if (data?.ok && Array.isArray(data.versions)) {
        setNotifVersions(data.versions);
      }
    } catch { }
    setNotifFetching(false);
  };

  const handleOpenSheetGuide = () => {
    setMenuOpen(false);
    setProfileOpen(false);
    if (isDashboard) {
      window.dispatchEvent(new CustomEvent('catatstruk-open-sheet-guide'));
    } else {
      router.push('/?open=sheet-guide');
    }
  };

  const handleLogout = () => {
    setLoggingOut(true);
    setProfileOpen(false);
    setMenuOpen(false);
    setScreenLocked(false);
    setUnlockPassword('');
    setUnlockError('');
    setFriendReqCount(0);
    setUserInfo({ username: '', email: '', initial: 'U', avatar: '' });
    try {
      localStorage.removeItem('catatstruk_auth_v1');
      localStorage.removeItem('catatstruk_sheet_session_v1');
      localStorage.removeItem('catatstruk_transactions_v1');
      localStorage.removeItem('catatstruk_groups_v1');
      localStorage.removeItem(LAST_ACTIVITY_KEY);
      sessionStorage.removeItem(UNLOCKED_PATH_KEY);
      sessionStorage.removeItem('catatstruk_freq_toasted');
      sessionStorage.removeItem('catatstruk_demo_mode');
    } catch { }
    const goLogin = () => window.location.replace('/login');
    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => setTimeout(goLogin, 120));
    } else {
      setTimeout(goLogin, 120);
    }
  };

  return (
    <>
      <LoadingOverlay
        visible={loggingOut}
        text={t.signingOut || 'Sedang keluar…'}
        ariaLabel={t.signingOut || 'Sedang keluar'}
      />
      <header className="topbar">
        <div className="brand">
          <button
            type="button"
            id="btn-menu-toggle"
            className={`icon-btn hamburger-btn${menuOpen ? ' is-hidden' : ''}`}
            onClick={() => setMenuOpen((prev) => !prev)}
            title="Menu Navigasi"
            aria-label="Buka Menu Navigasi"
            aria-expanded={menuOpen}
          >
            <span className="hamburger-morph" aria-hidden="true">
              <span className="hamburger-line"></span>
              <span className="hamburger-line"></span>
              <span className="hamburger-line"></span>
            </span>
          </button>
          <Link href="/" className="brand-link">
            <div className="brand-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" />
                <path d="M8 7h8M8 11h8M8 15h5" />
              </svg>
            </div>
            <div>
              <h1>JourniPay</h1>
              <span className="brand-sub">{t.brandSub}</span>
            </div>
          </Link>
        </div>

        <div className="topbar-actions" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          {isDashboard && (
            <>
              <button
                type="button"
                className="btn btn-primary topbar-desktop-action"
                onClick={() => {
                  const inp = document.getElementById('input-gallery');
                  if (inp) inp.click();
                }}
              >
                {lang === 'ja' ? '↑ アップロード' : lang === 'ko' ? '↑ 업로드' : lang === 'zh' ? '↑ 上传' : lang === 'es' ? '↑ Subir' : lang === 'id' ? '↑ Unggah' : '↑ Upload'}
              </button>
              <button
                type="button"
                className="btn btn-secondary topbar-desktop-action"
                onClick={() => {
                  window.dispatchEvent(new CustomEvent('catatstruk-open-manual'));
                }}
              >
                {lang === 'ja' ? '+ 手入力' : lang === 'ko' ? '+ 직접 입력' : lang === 'zh' ? '+ 手动' : lang === 'es' ? '+ Manual' : '+ Manual'}
              </button>
            </>
          )}
          {showWhatsNew && (
            <button
              key="btn-whats-new"
              type="button"
              id="btn-whats-new"
              className="icon-btn whats-new-btn"
              onClick={handleOpenNotif}
              title={lang === 'en' ? 'Latest App Updates & Notifications' : 'Update Terbaru & Notifikasi'}
              aria-label="Update Terbaru Aplikasi"
            >
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
              </svg>
              <span id="whats-new-badge" className="whats-new-badge hidden" aria-hidden="true"></span>
            </button>
          )}
          <div ref={langWrapRef} className={`lang-dropdown-wrap${langMenuOpen ? ' open' : ''}`}>
            <button
              key="btn-lang"
              id="btn-lang"
              type="button"
              className="icon-btn lang-toggle-btn"
              onClick={(e) => {
                e.stopPropagation();
                setLangMenuOpen((prev) => !prev);
              }}
              aria-haspopup="listbox"
              aria-expanded={langMenuOpen}
              aria-label="Select Language"
            >
              <span>{(LANG_OPTIONS.find((o) => o.value === lang) || LANG_OPTIONS[0]).short}</span>
              <svg className="custom-select-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
            <div className="custom-select-menu lang-dropdown-menu" role="listbox" aria-hidden={!langMenuOpen}>
              {LANG_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={lang === opt.value}
                  className={`custom-select-option${lang === opt.value ? ' selected' : ''}`}
                  onClick={() => handleSelectLang(opt.value)}
                >
                  <span className="custom-option-text">
                    <strong>{opt.label}</strong>
                  </span>
                  <span className="custom-option-check" aria-hidden="true">✓</span>
                </button>
              ))}
            </div>
          </div>
          <button
            key="btn-theme"
            id="btn-theme"
            type="button"
            className="icon-btn"
            onClick={handleToggleTheme}
            title="Toggle Theme"
            aria-label="Toggle Theme"
          >
            <svg className={`icon-sun${isDark ? ' hidden' : ''}`} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
            </svg>
            <svg className={`icon-moon${isDark ? '' : ' hidden'}`} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
            </svg>
          </button>
          <div className="profile-menu-wrap">
            <button
              key="btn-profile-drawer"
              id="btn-profile-drawer"
              type="button"
              className="icon-btn profile-trigger-btn"
              onClick={() => {
                if (typeof window !== 'undefined' && window.innerWidth >= 900) return;
                setMenuOpen(false);
                setProfileOpen((prev) => !prev);
              }}
              title={lang === 'en' ? 'Profile & Account' : 'Profil & Akun'}
              aria-label="Profile Menu"
              aria-expanded={profileOpen}
            >
              {userInfo.avatar ? (
                <img src={userInfo.avatar} alt={userInfo.username} className="profile-trigger-img" />
              ) : (
                <span className="profile-trigger-initial">{userInfo.initial}</span>
              )}
              {friendReqCount > 0 && (
                <span className="badge" style={{ top: '-4px', right: '-4px', zIndex: 2 }}>{friendReqCount}</span>
              )}
            </button>

            {/* Desktop Hover Dropdown (No Sidebar on Web) */}
            <div className="profile-hover-dropdown" role="menu" aria-label="Menu Profil">
              <div className="profile-hover-panel">
                <div className="profile-hover-head">
                  <span className="profile-hover-avatar">{userInfo.initial}</span>
                  <div className="profile-hover-meta">
                    <div className="profile-hover-name-row">
                      <strong>{userInfo.username}</strong>
                      {userInfo.id ? (
                        <span className="profile-hover-member-badge">#{userInfo.id}</span>
                      ) : null}
                    </div>
                    <small>{userInfo.email}</small>
                  </div>
                </div>

                <div className="profile-hover-list">
                  <button type="button" role="menuitem" className="profile-hover-item" onClick={handleOpenFriends}>
                    <span>👥</span>
                    <span className="profile-hover-item-text">{t.navGroups}</span>
                    {friendReqCount > 0 && <span className="tab-badge">{friendReqCount}</span>}
                  </button>

                  <button type="button" role="menuitem" className="profile-hover-item" onClick={handleOpenSettings}>
                    <span>⚙️</span>
                    <span className="profile-hover-item-text">{t.navSettings}</span>
                  </button>

                  <div className="profile-hover-divider" />

                  <button type="button" role="menuitem" className="profile-hover-item is-danger" onClick={handleLogout}>
                    <span>🚪</span>
                    <span className="profile-hover-item-text">{t.navLogout}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      {isDemoSession() && (
        <div className="demo-mode-banner" role="region" aria-label="Demo Mode">
          <span>
            👀 <strong>{lang === 'en' ? 'Demo Mode' : 'Mode Demo'}</strong> —{' '}
            {lang === 'en'
              ? 'Exploring sample data without login (changes are not saved).'
              : 'Melihat tampilan aplikasi dengan data contoh (tanpa login).'}
          </span>
          <a href="/login" className="btn btn-primary" style={{ padding: '5px 12px', fontSize: '0.78rem', textDecoration: 'none' }}>
            {lang === 'en' ? 'Sign In / Sign Up' : 'Masuk / Daftar'}
          </a>
        </div>
      )}

      {/* Sidebar / Mobile Slide-out Drawer */}
      {/* Supabase-style Full-Height Icon Rail (Hover to Expand on Desktop/Web) */}
      <aside className="desktop-nav-panel" aria-label="Menu Navigasi Desktop">
        <div className="desktop-nav-card">
          <div className="desktop-nav-brand">
            <span className="desktop-nav-brand-ico" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" />
                <path d="M8 7h8M8 11h8M8 15h5" />
              </svg>
            </span>
            <span className="desktop-nav-label desktop-nav-brand-name">JourniPay</span>
          </div>

          <nav className="desktop-nav-list">
            <Link href="/" className={`desktop-nav-item${isDashboard ? ' active' : ''}`} title={t.navDashboard}>
              <span className="desktop-nav-ico" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 9.5L12 3l9 6.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1V9.5Z" />
                </svg>
              </span>
              <span className="desktop-nav-label">{t.navDashboard}</span>
            </Link>

            <Link href="/financial-planner" className={`desktop-nav-item${pathname === '/financial-planner' ? ' active' : ''}`} title={t.navFinancial}>
              <span className="desktop-nav-ico" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
                  <polyline points="16 7 22 7 22 13" />
                </svg>
              </span>
              <span className="desktop-nav-label">{t.navFinancial}</span>
            </Link>

            <Link href="/wallets" className={`desktop-nav-item${pathname === '/wallets' ? ' active' : ''}`} title={t.navWallets}>
              <span className="desktop-nav-ico" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="5" width="20" height="14" rx="2.5" />
                  <path d="M16 12h4" />
                  <circle cx="16" cy="12" r="1" fill="currentColor" />
                </svg>
              </span>
              <span className="desktop-nav-label">{t.navWallets}</span>
            </Link>

            <Link href="/itinerary" className={`desktop-nav-item${pathname === '/itinerary' ? ' active' : ''}`} title={t.navItinerary}>
              <span className="desktop-nav-ico" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
              </span>
              <span className="desktop-nav-label">{t.navItinerary}</span>
            </Link>

            <Link href="/installments" className={`desktop-nav-item${pathname === '/installments' ? ' active' : ''}`} title={t.navInstallments || 'Catatan Cicilan'}>
              <span className="desktop-nav-ico" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" />
                  <path d="M8 8h8M8 12h8M8 16h5" />
                </svg>
              </span>
              <span className="desktop-nav-label">{t.navInstallments || 'Catatan Cicilan'}</span>
            </Link>

            <div className="desktop-nav-bottom">
              <div className="desktop-nav-divider" />
              <button
                type="button"
                className="desktop-nav-item"
                onClick={() => window.dispatchEvent(new CustomEvent('journipay-open-payrekap'))}
                title={`PayRekap ${new Date().getFullYear()}`}
              >
                <span className="desktop-nav-ico" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                  </svg>
                </span>
                <span className="desktop-nav-label">PayRekap {new Date().getFullYear()}</span>
              </button>
              <button
                type="button"
                className="desktop-nav-item"
                onClick={() => setTourOpen(true)}
                title={t.navTour || (lang === 'en' ? 'App Guide' : 'Panduan Aplikasi')}
              >
                <span className="desktop-nav-ico" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9" />
                    <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
                  </svg>
                </span>
                <span className="desktop-nav-label">{t.navTour || (lang === 'en' ? 'App Guide' : 'Panduan Aplikasi')}</span>
              </button>
            </div>
          </nav>
        </div>
      </aside>

      <div className={`app-drawer-backdrop${menuOpen ? ' open' : ''}`} onClick={() => setMenuOpen(false)} aria-hidden={!menuOpen} />
      <aside className={`app-sidebar${menuOpen ? ' open' : ''}`} aria-label="Menu Sidebar">
        <div className="sidebar-header">
          <div className="sidebar-brand">
            <span className="sidebar-logo-dot">🧾</span>
            <div>
              <strong>JourniPay</strong>
              <small>{latestVersion ? `${latestVersion} Financial Suite` : 'Financial Suite'}</small>
            </div>
          </div>
          <button type="button" className="sidebar-close-btn" onClick={() => setMenuOpen(false)} aria-label="Tutup Menu">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <nav className="sidebar-nav">
          <Link href="/" className={`sidebar-nav-item${isDashboard ? ' active' : ''}`}>
            <span className="sidebar-nav-icon">📊</span>
            <div>
              <strong>{t.navDashboard}</strong>
              <small>{t.navDashboardSub}</small>
            </div>
          </Link>

          <Link href="/financial-planner" className={`sidebar-nav-item${pathname === '/financial-planner' ? ' active' : ''}`}>
            <span className="sidebar-nav-icon">💼</span>
            <div>
              <strong>{t.navFinancial}</strong>
              <small>{t.navFinancialSub}</small>
            </div>
          </Link>

          <Link href="/wallets" className={`sidebar-nav-item${pathname === '/wallets' ? ' active' : ''}`}>
            <span className="sidebar-nav-icon">👛</span>
            <div>
              <strong>{t.navWallets}</strong>
              <small>{t.navWalletsSub}</small>
            </div>
          </Link>

          <Link href="/itinerary" className={`sidebar-nav-item${pathname === '/itinerary' ? ' active' : ''}`}>
            <span className="sidebar-nav-icon">🗓️</span>
            <div>
              <strong>{t.navItinerary}</strong>
              <small>{t.navItinerarySub}</small>
            </div>
          </Link>

          <Link href="/installments" className={`sidebar-nav-item${pathname === '/installments' ? ' active' : ''}`}>
            <span className="sidebar-nav-icon">🧾</span>
            <div>
              <strong>{t.navInstallments || 'Catatan Cicilan'}</strong>
              <small>{t.navInstallmentsSub || 'Daftar cicilan, jatuh tempo & to-do bayar'}</small>
            </div>
          </Link>

          <div className="sidebar-divider" />

          <button
            type="button"
            className="sidebar-nav-item"
            onClick={() => {
              setMenuOpen(false);
              setTourOpen(true);
            }}
          >
            <span className="sidebar-nav-icon">🎯</span>
            <div>
              <strong>
                {lang === 'ja'
                  ? 'アプリガイド'
                  : lang === 'es'
                    ? 'Guía de la App'
                    : lang === 'id'
                      ? 'Panduan Aplikasi'
                      : 'App Tour Guide'}
              </strong>
              <small>
                {lang === 'ja'
                  ? '主な機能をもう一度見る'
                  : lang === 'es'
                    ? 'Ver resumen de funciones'
                    : lang === 'id'
                      ? 'Lihat ringkasan fitur aplikasi'
                      : 'Replay quick feature walkthrough'}
              </small>
            </div>
          </button>
        </nav>

        <div className="sidebar-footer">
          <small className="muted">{t.navFooter}</small>
        </div>
      </aside>

      {/* Right Profile Sidebar Drawer (Berlawanan arah dengan Hamburger Sidebar) */}
      <div className={`app-drawer-backdrop${profileOpen ? ' open' : ''}`} onClick={() => setProfileOpen(false)} aria-hidden={!profileOpen} />
      <aside className={`app-sidebar app-sidebar-right${profileOpen ? ' open' : ''}`} aria-label="Profile Sidebar">
        <div className="sidebar-header">
          <div className="sidebar-brand">
            <span className="sidebar-logo-dot">{userInfo.initial}</span>
            <div>
              <strong>{userInfo.username}</strong>
              <small>{userInfo.email}</small>
            </div>
          </div>
          <button type="button" className="sidebar-close-btn" onClick={() => setProfileOpen(false)} aria-label="Tutup Profil">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <nav className="sidebar-nav">
          <button type="button" className="sidebar-nav-item" onClick={handleOpenFriends}>
            <span className="sidebar-nav-icon">👥</span>
            <div style={{ flex: 1 }}>
              <strong>{t.navGroups}</strong>
              <small>{t.navGroupsSub}</small>
            </div>
            {friendReqCount > 0 && <span className="tab-badge">{friendReqCount}</span>}
          </button>

          <button type="button" className="sidebar-nav-item" onClick={handleOpenSettings}>
            <span className="sidebar-nav-icon">⚙️</span>
            <div>
              <strong>{t.navSettings}</strong>
              <small>{t.navSettingsSub}</small>
            </div>
          </button>

          <div className="sidebar-divider sidebar-mobile-only" />

          <div className="sidebar-lang-box sidebar-mobile-only">
            <label className="sidebar-lang-label">
              🌐 {lang === 'ja' ? '言語' : lang === 'es' ? 'Idioma' : lang === 'id' ? 'Bahasa' : 'Language'}
            </label>
            <CustomSelect
              value={lang}
              onChange={(val) => handleSelectLang(val)}
              ariaLabel="Select Language"
              options={LANG_OPTIONS}
            />
          </div>

          <button type="button" className="sidebar-nav-item sidebar-mobile-only" onClick={handleToggleTheme}>
            <span className="sidebar-nav-icon">{isDark ? '☀️' : '🌙'}</span>
            <div>
              <strong>
                {isDark
                  ? (lang === 'ja' ? 'ライトモード' : lang === 'es' ? 'Modo Claro' : lang === 'id' ? 'Mode Terang' : 'Light Mode')
                  : (lang === 'ja' ? 'ダークモード' : lang === 'es' ? 'Modo Oscuro' : lang === 'id' ? 'Mode Gelap' : 'Dark Mode')}
              </strong>
              <small>
                {lang === 'ja'
                  ? '表示テーマを切り替え'
                  : lang === 'es'
                    ? 'Cambiar tema visual'
                    : lang === 'id'
                      ? 'Ganti tema tampilan'
                      : 'Switch appearance theme'}
              </small>
            </div>
          </button>

          <div className="sidebar-divider" />

          <button type="button" className="sidebar-nav-item sidebar-danger-item" onClick={handleLogout}>
            <span className="sidebar-nav-icon">🚪</span>
            <div>
              <strong>{t.navLogout}</strong>
              <small>{t.navLogoutSub}</small>
            </div>
          </button>
        </nav>

        <div className="sidebar-footer">
          <small className="muted">{t.navFooter}</small>
        </div>
      </aside>

      {/* Modal What's New (Simple WhatsApp-style) untuk halaman non-dashboard */}
      {notifOpen && pathname !== '/' && (
        <div className="modal modal-center" role="dialog" aria-modal="true" aria-labelledby="nav-notif-title">
          <div className="modal-backdrop" onClick={() => setNotifOpen(false)}></div>
          <div className="modal-sheet whats-new-sheet whats-new-wa-sheet">
            <button type="button" className="whats-new-wa-close" onClick={() => setNotifOpen(false)} aria-label="Close">
              &times;
            </button>
            <div className="whats-new-wa-body">
              <div className="whats-new-wa-hero">
                <div className="whats-new-wa-logo" aria-hidden="true">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" />
                    <path d="M8 7h8M8 11h8M8 15h5" />
                  </svg>
                </div>
                <div style={{ flex: 1 }}>
                  <h3 id="nav-notif-title" className="whats-new-wa-title">
                    {lang === 'en' ? 'Fresh Improvements in JourniPay' : 'Fitur Baru di JourniPay'}
                  </h3>
                  <p className="whats-new-cs-sub">
                    {lang === 'en'
                      ? 'Financial Path, Digital Wallets, Installments Tracker & Live Assets.'
                      : 'Jalur Keuangan, Dompet Digital, Catatan Cicilan & Aset Realtime.'}
                  </p>
                </div>
              </div>

              <div className="whats-new-wa-list">
                <div className="whats-new-wa-row">
                  <span className="whats-new-wa-icon" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17" /><polyline points="16 7 22 7 22 13" /></svg>
                  </span>
                  <div>
                    <strong className="whats-new-cs-item-title">{lang === 'en' ? 'Financial Path & Future Targets' : 'Jalur Keuangan & Target Masa Depan'}</strong>
                    <p className="whats-new-wa-text">
                      {lang === 'en'
                        ? 'Track first-to-current salary + side income, Debit/Credit journal, live Stocks/Gold/Bitcoin assets, and house/car/wedding calculators.'
                        : 'Catat histori gaji pertama hingga sekarang + sampingan, jurnal Debet/Kredit, aset Saham/Emas/Bitcoin live, dan kalkulator rumah/mobil/wedding.'}
                    </p>
                  </div>
                </div>
                <div className="whats-new-wa-row">
                  <span className="whats-new-wa-icon" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="20" height="14" rx="2" /><line x1="2" y1="10" x2="22" y2="10" /></svg>
                  </span>
                  <div>
                    <strong className="whats-new-cs-item-title">{lang === 'en' ? 'Digital Wallets & Auto Sync' : 'Dompet Digital & Sinkron Beranda'}</strong>
                    <p className="whats-new-wa-text">
                      {lang === 'en'
                        ? 'Stacked wallet cards with bounce & glow effects, distinct Allocated vs Used colors, and auto-sync to Dashboard expenses.'
                        : 'Kartu dompet bertumpuk dengan animasi bounce & cahaya, pembeda warna Alokasi vs Terpakai, serta pemakaian otomatis masuk Beranda.'}
                    </p>
                  </div>
                </div>
                <div className="whats-new-wa-row">
                  <span className="whats-new-wa-icon" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 11 12 14 22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>
                  </span>
                  <div>
                    <strong className="whats-new-cs-item-title">{lang === 'en' ? 'Per-Tab Installments Tracker' : 'Catatan Cicilan per Tab & To-Do'}</strong>
                    <p className="whats-new-wa-text">
                      {lang === 'en'
                        ? 'Separate tab per installment with total loan, Fixed/Floating rate tracking, and monthly payment checklists synced to Dashboard.'
                        : 'Tab terpisah per cicilan lengkap dengan total pinjaman, bunga Fixed/Floating, dan checklist bayar bulanan otomatis masuk Beranda.'}
                    </p>
                  </div>
                </div>
                <div className="whats-new-wa-row">
                  <span className="whats-new-wa-icon" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>
                  </span>
                  <div>
                    <strong className="whats-new-cs-item-title">{lang === 'en' ? 'Smart Itinerary & Global Categories' : 'Tabungan Itinerary & Kategori Global'}</strong>
                    <p className="whats-new-wa-text">
                      {lang === 'en'
                        ? 'Departure-date savings planner with pre-paid ticket deductions, auto-hidden past trips, and one unified global category list.'
                        : 'Target nabung sebelum tanggal berangkat (tiket terbayar otomatis dikurangi), trip lewat otomatis hilang, dan 1 kategori global.'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="whats-new-wa-actions">
                <button type="button" className="btn btn-primary whats-new-wa-btn" onClick={() => setNotifOpen(false)}>
                  {lang === 'en' ? "Got it, let's explore" : 'Sip, Mulai Jelajahi'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {screenLocked && (
        <div className="screen-lock-overlay" role="dialog" aria-modal="true" aria-labelledby="screen-lock-title">
          <div className="screen-lock-card">
            <div className="screen-lock-head">
              <div className="screen-lock-badge" aria-hidden="true">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
              </div>
              <h3 id="screen-lock-title">
                {lang === 'en' ? 'Security Lock Active' : 'Kunci Keamanan Aktif'}
              </h3>
              <p>
                {lockReason === 'idle'
                  ? (lang === 'en'
                    ? `Session locked after 15 minutes of inactivity. Enter password for @${userInfo.username || 'user'} to continue.`
                    : `Sesi terkunci otomatis karena tidak aktif lebih dari 15 menit. Masukkan password @${userInfo.username || 'user'} untuk lanjut.`)
                  : (lang === 'en'
                    ? `For your security, re-enter password for @${userInfo.username || 'user'} to access this page.`
                    : `Demi keamanan, masukkan ulang password @${userInfo.username || 'user'} untuk membuka halaman ini.`)}
              </p>
            </div>
            {unlockLocked ? (
              <form onSubmit={handleVerifyUnlockOtp} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <p className="form-error">
                  {lang === 'en'
                    ? `Locked (${unlockAttempts}/5 failed attempts). Verify email with OTP to unlock.`
                    : `Terkunci (${unlockAttempts}/5x salah password). Verifikasi email dengan OTP untuk membuka kunci.`}
                </p>
                {!unlockOtpToken ? (
                  <button type="button" className="btn btn-primary btn-full" onClick={handleSendUnlockOtp} disabled={unlockBusy}>
                    {lang === 'en' ? 'Send Email OTP' : 'Kirim Kode OTP ke Email'}
                  </button>
                ) : (
                  <>
                    <div className="field">
                      <label htmlFor="lock-screen-otp">
                        {lang === 'en' ? `OTP (${unlockMaskedEmail || 'Email'})` : `Kode OTP (${unlockMaskedEmail || 'Email'})`}
                      </label>
                      <div className="input-with-btn">
                        <input
                          type="text"
                          id="lock-screen-otp"
                          inputMode="numeric"
                          maxLength={6}
                          value={unlockOtp}
                          onChange={(e) => setUnlockOtp(e.target.value)}
                          placeholder={lang === 'en' ? '6-digit OTP' : '6 digit OTP'}
                          required
                        />
                        <button type="button" className="btn btn-secondary" onClick={handleSendUnlockOtp} disabled={unlockBusy}>
                          {lang === 'en' ? 'Resend' : 'Kirim Ulang'}
                        </button>
                      </div>
                    </div>
                    <button type="submit" className="btn btn-primary btn-full" disabled={unlockBusy}>
                      {lang === 'en' ? 'Verify OTP & Unlock' : 'Verifikasi OTP'}
                    </button>
                  </>
                )}
                {unlockInfo && <p className="muted" style={{ color: 'var(--primary)', fontWeight: 600 }}>{unlockInfo}</p>}
                {unlockError && <p className="form-error">{unlockError}</p>}
                <button
                  type="button"
                  className="btn btn-ghost btn-full"
                  onClick={() => {
                    try {
                      sessionStorage.removeItem(UNLOCKED_PATH_KEY);
                      localStorage.removeItem(LAST_ACTIVITY_KEY);
                    } catch { }
                    setScreenLocked(false);
                    handleLogout();
                  }}
                >
                  {lang === 'en' ? 'Sign Out' : 'Keluar Akun'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleUnlockSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div className="field">
                  <label htmlFor="lock-screen-password">Password</label>
                  <PasswordInput
                    id="lock-screen-password"
                    value={unlockPassword}
                    onChange={(e) => setUnlockPassword(e.target.value)}
                    disabled={unlockCooldown > 0}
                    required
                    autoComplete="current-password"
                    placeholder={lang === 'en' ? 'Enter your password' : 'Masukkan password Anda'}
                  />
                </div>
                {unlockAttempts > 0 && (
                  <p className="muted" style={{ color: '#b45309', fontWeight: 600 }}>
                    {lang === 'en'
                      ? `Failed attempts: ${unlockAttempts}/5 (max 5x; wait starts at 5s and doubles 2x each attempt).${unlockCooldown > 0 ? ` Wait ${unlockCooldown}s.` : ''}`
                      : `Salah password: ${unlockAttempts}/5 (maks 5x; jeda mulai 5 detik dan berlipat 2x tiap salah).${unlockCooldown > 0 ? ` Tunggu ${unlockCooldown} detik.` : ''}`}
                  </p>
                )}
                {unlockInfo && <p className="muted" style={{ color: 'var(--primary)', fontWeight: 600 }}>{unlockInfo}</p>}
                {unlockError && <p className="form-error">{unlockError}</p>}
                <button type="submit" className="btn btn-primary btn-full" disabled={unlockBusy || unlockCooldown > 0}>
                  {unlockBusy
                    ? (lang === 'en' ? 'Verifying...' : 'Memverifikasi...')
                    : unlockCooldown > 0
                      ? (lang === 'en' ? `Wait ${unlockCooldown}s…` : `Tunggu ${unlockCooldown} dtk…`)
                      : (lang === 'en' ? 'Unlock Page' : 'Buka Kunci')}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-full"
                  onClick={() => {
                    try {
                      sessionStorage.removeItem(UNLOCKED_PATH_KEY);
                      localStorage.removeItem(LAST_ACTIVITY_KEY);
                    } catch { }
                    setScreenLocked(false);
                    handleLogout();
                  }}
                >
                  {lang === 'en' ? 'Sign Out' : 'Keluar Akun'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {settingsOpen && !isDashboard && (
        <div className="modal modal-center" role="dialog" aria-modal="true" aria-label="Account Settings">
          <div className="modal-backdrop" onClick={() => setSettingsOpen(false)} />
          <div className="modal-sheet">
            <div className="modal-header">
              <h3>{lang === 'en' ? 'Account Settings' : 'Pengaturan Akun'}</h3>
              <button type="button" className="icon-btn" onClick={() => setSettingsOpen(false)} aria-label="Close">&times;</button>
            </div>
            <div className="modal-body" style={{ display: 'grid', gap: '14px' }}>
              {(() => {
                const isEnLang = lang === 'en';
                const until = userInfo.premiumUntil ? String(userInfo.premiumUntil).slice(0, 10) : '';
                let tierText = isEnLang ? 'Free User (Demo Mode)' : 'Free User (Mode Demo)';
                let tierClass = 'account-badge regular';
                if (until === '9999-01-01') {
                  tierText = 'Lifetime Premium';
                  tierClass = 'account-badge';
                } else if (until) {
                  const todayIso = new Date().toISOString().slice(0, 10);
                  const diffDays = Math.floor((Date.parse(`${until}T00:00:00Z`) - Date.parse(`${todayIso}T00:00:00Z`)) / 86400000);
                  if (diffDays >= 0) {
                    tierText = diffDays <= 7
                      ? `Premium • ${diffDays} ${isEnLang ? 'days left' : 'hari lagi'}`
                      : 'Premium • Active';
                    tierClass = diffDays <= 7 ? 'account-badge warn' : 'account-badge';
                  }
                }
                const joinedPart = String(userInfo.createdAt || '').slice(0, 10);
                const joinedLabel = joinedPart
                  ? new Date(`${joinedPart}T00:00:00`).toLocaleDateString(isEnLang ? 'en-US' : 'id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
                  : '';
                return (
                  <div className="account-profile-card">
                    <div className="account-card-head">
                      <span className="account-card-kicker">ACCOUNT PROFILE</span>
                      {userInfo.id ? (
                        <span className="account-user-num">MEMBER #{userInfo.id}</span>
                      ) : null}
                    </div>
                    <div className="account-card-body">
                      {userInfo.avatar ? (
                        <img className="account-avatar-img" src={userInfo.avatar} alt="Profile" />
                      ) : (
                        <div className="account-avatar">{userInfo.initial || 'U'}</div>
                      )}
                      <div className="account-meta">
                        <div className="account-name">{userInfo.username || '-'}</div>
                        <div className="account-email">{userInfo.email || '-'}</div>
                        <span className={tierClass}>{tierText}</span>
                        {joinedLabel ? (
                          <small className="account-joined">{isEnLang ? `Joined ${joinedLabel}` : `Bergabung ${joinedLabel}`}</small>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="field">
                <label htmlFor="nav-account-birthdate">
                  {lang === 'en' ? 'Date of Birth / Tanggal Lahir' : 'Tanggal Lahir (Untuk Hitung Umur)'}
                </label>
                <CustomDatePicker
                  id="nav-account-birthdate"
                  value={navBirthDate}
                  maxDate={DatePickerHelper.getTodayISO()}
                  placeholder={lang === 'en' ? 'Select birth date' : 'Pilih tanggal lahir'}
                  ariaLabel={lang === 'en' ? 'Date of Birth' : 'Tanggal Lahir'}
                  onChange={(val) => {
                    setNavBirthDate(val);
                    try {
                      const finKey = `catatstruk_finplan_v1_${userInfo.username || 'guest'}`;
                      const curRaw = localStorage.getItem(finKey);
                      const cur = curRaw ? JSON.parse(curRaw) : {};
                      cur.birthDate = val;
                      localStorage.setItem(finKey, JSON.stringify(cur));
                      window.dispatchEvent(new CustomEvent('catatstruk-birthdate-updated', { detail: val }));
                    } catch { }
                  }}
                />
                <small className="muted" style={{ display: 'block', marginTop: '4px' }}>
                  {lang === 'en'
                    ? 'Automatically synced with Financial Planner.'
                    : 'Otomatis tersinkron ke Financial Planner.'}
                </small>
              </div>

              <div className="field">
                <label>{lang === 'en' ? 'Gender' : 'Jenis Kelamin (Gender)'}</label>
                <CustomSelect
                  value={navGender}
                  onChange={(val) => {
                    setNavGender(val);
                    try {
                      const finKey = `catatstruk_finplan_v1_${userInfo.username || 'guest'}`;
                      const curRaw = localStorage.getItem(finKey);
                      const cur = curRaw ? JSON.parse(curRaw) : {};
                      cur.gender = val;
                      localStorage.setItem(finKey, JSON.stringify(cur));
                      window.dispatchEvent(new CustomEvent('catatstruk-gender-updated', { detail: val }));
                    } catch { }
                  }}
                  options={[
                    { value: '', label: lang === 'en' ? '— Select Gender —' : '— Pilih Gender —' },
                    { value: 'male', label: lang === 'en' ? 'Male (Laki-laki)' : 'Laki-laki (Male)' },
                    { value: 'female', label: lang === 'en' ? 'Female (Perempuan)' : 'Perempuan (Female)' },
                  ]}
                />
              </div>

              <div
                style={{
                  display: 'grid',
                  gap: '8px',
                  padding: '12px',
                  borderRadius: '12px',
                  background: 'var(--surface-alt)',
                  border: '1px solid var(--border)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '0.86rem' }}>📊 Google Sheets Sync</strong>
                  <span
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '999px',
                      background: userInfo.sheetUrl ? 'rgba(16, 185, 129, 0.14)' : 'rgba(239, 68, 68, 0.12)',
                      color: userInfo.sheetUrl ? '#047857' : '#b91c1c',
                    }}
                  >
                    {userInfo.sheetUrl
                      ? (lang === 'en' ? 'Connected' : 'Terhubung')
                      : (lang === 'en' ? 'Not Connected' : 'Belum Terhubung')}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ flex: '1 1 140px' }}
                    onClick={() => {
                      setSettingsOpen(false);
                      handleOpenSheetGuide();
                    }}
                  >
                    🔄 {lang === 'en' ? 'Sync Google Sheet' : 'Sync Google Sheet'}
                  </button>
                  {userInfo.sheetUrl && /docs\.google\.com\/spreadsheets/i.test(userInfo.sheetUrl) ? (
                    <a
                      href={userInfo.sheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-primary"
                      style={{ flex: '1 1 140px', textAlign: 'center', textDecoration: 'none' }}
                    >
                      {lang === 'en' ? 'Open My Google Sheet ↗' : 'Buka Google Sheet Saya ↗'}
                    </a>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="link-btn"
                  style={{ justifySelf: 'start', fontSize: '0.78rem' }}
                  onClick={() => {
                    setSettingsOpen(false);
                    router.push('/?open=settings');
                  }}
                >
                  ⚙️ {lang === 'en' ? 'Full settings (email OTP, profile photo) →' : 'Pengaturan lengkap (email OTP, foto profil) →'}
                </button>
              </div>

              <div className="modal-footer auth-footer-center">
                <button type="button" className="btn btn-primary btn-full" onClick={() => setSettingsOpen(false)}>
                  {lang === 'en' ? 'Done' : 'Selesai'}
                </button>
                <button type="button" className="btn btn-danger-outline btn-full" onClick={handleLogout}>
                  {t.navLogout || 'Sign Out'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Groups & Invite langsung di halaman manapun (tanpa balik ke Dashboard) */}
      {friendsOpen && !isDashboard && (
        <div className="modal modal-center" role="dialog" aria-modal="true" aria-labelledby="nav-friends-title">
          <div className="modal-backdrop" onClick={() => setFriendsOpen(false)}></div>
          <div className="modal-sheet" style={{ maxWidth: '520px' }}>
            <div className="modal-header">
              <div>
                <span className="auth-badge" style={{ marginBottom: '4px' }}>
                  {lang === 'en' ? 'EXCLUSIVE • MAX 50 MEMBERS' : 'EKSKLUSIF • MAKS. 50 ANGGOTA'}
                </span>
                <h3 id="nav-friends-title" style={{ margin: 0 }}>
                  {lang === 'en' ? 'Groups & Invite' : 'Grup & Teman'}
                </h3>
              </div>
              <button type="button" className="icon-btn" onClick={() => setFriendsOpen(false)} aria-label="Tutup">
                &times;
              </button>
            </div>

            <div className="modal-body" style={{ display: 'grid', gap: '14px' }}>
              {friendsMsg.text && (
                <div
                  style={{
                    padding: '9px 12px',
                    borderRadius: '10px',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    background: friendsMsg.isErr ? '#fef2f2' : '#ecfdf5',
                    border: `1px solid ${friendsMsg.isErr ? '#fca5a5' : '#6ee7b7'}`,
                    color: friendsMsg.isErr ? '#b91c1c' : '#065f46',
                  }}
                >
                  {friendsMsg.text}
                </div>
              )}

              {/* 1. Buat Grup Baru */}
              <div className="field" style={{ margin: 0 }}>
                <label>{lang === 'en' ? '1. Create New Group *' : '1. Buat Grup Baru *'}</label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input
                    type="text"
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    placeholder={lang === 'en' ? 'e.g. Bali Trip, Office Team, Family' : 'cth: Trip Bali, Tim Kantor, Keluarga'}
                    style={{ flex: 1 }}
                  />
                  <button type="button" className="btn btn-secondary" disabled={friendsBusy} onClick={handleInlineCreateGroup}>
                    + {lang === 'en' ? 'Create' : 'Buat Grup'}
                  </button>
                </div>
              </div>

              {/* 2. Pilih Grup & Invite Anggota */}
              <div className="field" style={{ margin: 0, display: 'grid', gap: '8px' }}>
                <label>{lang === 'en' ? '2. Select Group & Invite Member (Registered Email)' : '2. Pilih Grup & Invite Anggota (Email Terdaftar)'}</label>
                <CustomSelect
                  value={inviteGroupName}
                  onChange={(val) => setInviteGroupName(val)}
                  ariaLabel="Pilih Grup"
                  options={(friendsData.groups || ['Umum']).map((g) => ({ value: g, label: g }))}
                />
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input
                    type="email"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="friend@gmail.com"
                    style={{ flex: 1 }}
                  />
                  <button type="button" className="btn btn-primary" disabled={friendsBusy} onClick={handleInlineInviteFriend}>
                    Invite
                  </button>
                </div>
              </div>

              {/* Permintaan Masuk */}
              {friendsData.incomingRequests.length > 0 && (
                <div style={{ display: 'grid', gap: '8px', padding: '10px 12px', borderRadius: '12px', background: 'rgba(13, 148, 136, 0.08)', border: '1px solid rgba(13, 148, 136, 0.25)' }}>
                  <strong style={{ fontSize: '0.84rem' }}>
                    📩 {lang === 'en' ? 'Incoming Requests' : 'Permintaan Masuk'} ({friendsData.incomingRequests.length})
                  </strong>
                  {friendsData.incomingRequests.map((req) => (
                    <div key={req.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '0.82rem' }}>
                      <span><strong>@{req.fromUsername || req.from_username}</strong> ({req.groupName || req.group_name || 'Umum'})</span>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button type="button" className="btn btn-primary" style={{ padding: '4px 10px', fontSize: '0.74rem' }} onClick={() => handleInlineRespondRequest(req.id, 'accept_request')}>
                          {lang === 'en' ? 'Accept' : 'Terima'}
                        </button>
                        <button type="button" className="btn btn-danger-outline" style={{ padding: '4px 10px', fontSize: '0.74rem' }} onClick={() => handleInlineRespondRequest(req.id, 'reject_request')}>
                          {lang === 'en' ? 'Decline' : 'Tolak'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* 3. Daftar Grup & Anggota */}
              <div style={{ display: 'grid', gap: '8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: '0.88rem' }}>{lang === 'en' ? '3. Groups & Members' : '3. Daftar Grup & Anggota'}</strong>
                  <span className="merchant-visit-badge">{friendsData.friends.length} / 50 {lang === 'en' ? 'Members' : 'Anggota'}</span>
                </div>
                {friendsLoading ? (
                  <p className="muted" style={{ fontSize: '0.82rem', margin: 0 }}>{lang === 'en' ? 'Loading...' : 'Memuat...'}</p>
                ) : friendsData.friends.length === 0 ? (
                  <p className="muted" style={{ fontSize: '0.82rem', margin: 0 }}>
                    {lang === 'en' ? 'No friends added yet. Create a group and invite above.' : 'Belum ada teman terdaftar. Buat grup & undang teman di atas.'}
                  </p>
                ) : (
                  <div style={{ display: 'grid', gap: '6px', maxHeight: '220px', overflowY: 'auto' }}>
                    {friendsData.friends.map((f) => (
                      <div key={f.username} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', padding: '8px 10px', borderRadius: '10px', background: 'var(--surface-alt)', border: '1px solid var(--border)' }}>
                        <div>
                          <strong style={{ fontSize: '0.84rem', display: 'block' }}>@{f.username}</strong>
                          <small className="muted" style={{ fontSize: '0.72rem' }}>{f.groupName || 'Umum'}{f.email ? ` • ${f.email}` : ''}</small>
                        </div>
                        <button
                          type="button"
                          className="btn btn-danger-outline"
                          style={{ padding: '4px 9px', fontSize: '0.72rem' }}
                          disabled={friendsBusy}
                          onClick={() => setConfirmRemoveFriend(f.username)}
                        >
                          {lang === 'en' ? 'Remove' : 'Hapus'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmRemoveFriend)}
        title={lang === 'en' ? 'Remove Friend?' : 'Hapus Teman?'}
        message={
          lang === 'en'
            ? `Are you sure you want to remove @${confirmRemoveFriend} from your friends list?`
            : `Apakah Anda yakin ingin menghapus @${confirmRemoveFriend} dari daftar teman?`
        }
        confirmLabel={lang === 'en' ? 'Yes, Remove' : 'Ya, Hapus'}
        cancelLabel={lang === 'en' ? 'Cancel' : 'Batal'}
        onConfirm={() => {
          const target = confirmRemoveFriend;
          setConfirmRemoveFriend('');
          if (target) handleInlineRemoveFriend(target);
        }}
        onCancel={() => setConfirmRemoveFriend('')}
      />

      <OnboardingTour
        open={tourOpen && !screenLocked}
        lang={lang}
        onClose={() => setTourOpen(false)}
      />

      <LoadingOverlay
        visible={navLoading}
        fading={navFading}
        text={t.navLoading}
        ariaLabel={t.navLoading}
      />
    </>
  );
}
