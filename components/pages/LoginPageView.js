'use client';

import { useEffect, useRef, useState } from 'react';
import PasswordInput from '@/components/PasswordInput';
import LoadingOverlay from '@/components/LoadingOverlay';
import { getSavedLang, setSavedLang } from '@/lib/i18n';
import { trackDemoClick, trackLoginVisitOnce } from '@/lib/demo-data';

const LANG_OPTIONS = [
  { value: 'en', label: '🇬🇧 English (EN)', short: '🇬🇧 EN' },
  { value: 'id', label: '🇮🇩 Indonesia (ID)', short: '🇮🇩 ID' },
  { value: 'ja', label: '🇯🇵 日本語 (JP)', short: '🇯🇵 JP' },
  { value: 'es', label: '🇪🇸 Español (ES)', short: '🇪🇸 ES' },
  { value: 'ko', label: '🇰🇷 한국어 (KO)', short: '🇰🇷 KO' },
  { value: 'zh', label: '🇨🇳 中文 (ZH)', short: '🇨🇳 ZH' },
];

const MAX_ATTEMPTS = 5;

const LOGIN_I18N = {
  en: {
    brandSub: 'Snap Receipt • Track Easily',
    signIn: 'Sign In',
    signUp: 'Sign Up',
    signInTitle: 'Sign In to JourniPay',
    signUpTitle: 'Create JourniPay Account',
    signInDesc: 'Sign in with your account to view and record receipts.',
    signUpDesc: 'Register your account with email OTP verification.',
    usernameOrEmail: 'Email',
    usernamePlaceholder: 'name@email.com',
    phoneLabel: 'Phone Number (WhatsApp)',
    phonePlaceholder: 'e.g. 081234567890',
    errPhoneRequired: 'WhatsApp phone number is required (9-15 digits).',
    emailOtp: 'Email (OTP)',
    password: 'Password',
    passwordPlaceholder: 'Enter password',
    confirmPassword: 'Confirm Password',
    confirmPlaceholder: 'Repeat password',
    sheetLink: 'Google Sheet Link (Optional)',
    otpLabel: 'Email OTP Code (6 Digits)',
    otpPlaceholder: 'Enter 6-digit OTP',
    otpHint: 'Check your inbox or spam folder.',
    resend: 'Resend',
    sendOtpContinue: 'Send OTP & Continue',
    verifyOtpSignUp: 'Verify OTP & Sign Up',
    toSignUp: "Don't have an account? Sign Up",
    toSignIn: 'Already have an account? Sign In',
    sendUnlockOtp: 'Send Email OTP to Unlock',
    verifyOtpUnlock: 'Verify OTP & Unlock',
    creatingAccount: 'Creating account…',
    signingIn: 'Signing in…',
    errRequired: 'Username/email and password are required.',
    errEmailRequired: 'Email is required for OTP verification.',
    errConfirmMismatch: 'Password confirmation does not match.',
    errOtpRequired: 'Please enter the 6-digit OTP code.',
    errLoginFailed: 'Login failed.',
    errNetwork: 'Network error. Please try again.',
    errSendOtp: 'Failed to send OTP.',
    infoOtpSent: 'OTP code sent to your email!',
    errSendUnlockOtp: 'Failed to send unlock OTP.',
    infoUnlockOtpSent: 'OTP sent to your registered email.',
    errInvalidOtp: 'Invalid OTP code.',
    infoUnlocked: 'Email verified! Account unlocked. Please enter your password.',
    errVerifyOtp: 'OTP verification failed.',
    lockedMsg: (a, m) => `Account locked (${a}/${m} failed password attempts). Verify your email with an OTP code to unlock.`,
    attemptsMsg: (a, m, cd) => `Wrong password attempts: ${a}/${m} (max ${m}x; wait starts at 5s and doubles 2x each attempt).${cd > 0 ? ` Wait ${cd}s before next try.` : ''}`,
    waitBtn: (cd) => `Wait ${cd}s…`,
  },
  id: {
    brandSub: 'Foto & Catat Struk',
    signIn: 'Masuk',
    signUp: 'Daftar',
    signInTitle: 'Masuk ke JourniPay',
    signUpTitle: 'Daftar Akun JourniPay',
    signInDesc: 'Masuk dengan akun Anda untuk melihat dan mencatat struk.',
    signUpDesc: 'Daftar akun baru dengan verifikasi OTP email.',
    usernameOrEmail: 'Email',
    usernamePlaceholder: 'name@email.com',
    phoneLabel: 'No. Handphone (WhatsApp)',
    phonePlaceholder: 'cth: 081234567890',
    errPhoneRequired: 'No. Handphone (WhatsApp) wajib diisi (9-15 digit).',
    emailOtp: 'Email (OTP)',
    password: 'Password',
    passwordPlaceholder: 'Masukkan password',
    confirmPassword: 'Konfirmasi Password',
    confirmPlaceholder: 'Ulangi password',
    sheetLink: 'Link Google Sheet (Opsional)',
    otpLabel: 'Kode OTP Email (6 Digit)',
    otpPlaceholder: 'Masukkan 6 digit OTP',
    otpHint: 'Cek inbox atau folder spam email Anda.',
    resend: 'Kirim Ulang',
    sendOtpContinue: 'Kirim OTP & Lanjut',
    verifyOtpSignUp: 'Verifikasi OTP & Daftar',
    toSignUp: 'Belum punya akun? Daftar',
    toSignIn: 'Sudah punya akun? Masuk',
    sendUnlockOtp: 'Kirim Kode OTP ke Email',
    verifyOtpUnlock: 'Verifikasi OTP & Buka Kunci',
    creatingAccount: 'Membuat akun baru…',
    signingIn: 'Memverifikasi akun…',
    errRequired: 'Username/email dan password wajib diisi.',
    errEmailRequired: 'Email wajib diisi untuk verifikasi OTP.',
    errConfirmMismatch: 'Konfirmasi password tidak cocok.',
    errOtpRequired: 'Masukkan kode OTP 6 digit.',
    errLoginFailed: 'Login gagal.',
    errNetwork: 'Gagal terhubung ke server. Silakan coba lagi.',
    errSendOtp: 'Gagal mengirim OTP.',
    infoOtpSent: 'Kode OTP dikirim ke email Anda!',
    errSendUnlockOtp: 'Gagal mengirim OTP pembuka kunci.',
    infoUnlockOtpSent: 'Kode OTP dikirim ke email terdaftar Anda.',
    errInvalidOtp: 'Kode OTP tidak valid.',
    infoUnlocked: 'Verifikasi email berhasil! Akun dibuka, silakan masukkan password Anda.',
    errVerifyOtp: 'Verifikasi OTP gagal.',
    lockedMsg: (a, m) => `Akun terkunci (${a}/${m}x salah password). Verifikasi email dengan kode OTP untuk membuka kunci.`,
    attemptsMsg: (a, m, cd) => `Percobaan password salah: ${a}/${m} (maks ${m}x; jeda mulai 5 detik dan berlipat 2x tiap salah).${cd > 0 ? ` Tunggu ${cd} detik untuk input berikutnya.` : ''}`,
    waitBtn: (cd) => `Tunggu ${cd} dtk…`,
  },
  ja: {
    brandSub: 'レシートを撮って・簡単記録',
    signIn: 'ログイン',
    signUp: '新規登録',
    signInTitle: 'JourniPayにログイン',
    signUpTitle: 'JourniPayアカウント作成',
    signInDesc: 'アカウントでログインしてレシートを確認・記録します。',
    signUpDesc: 'メールOTP認証で新規アカウントを登録します。',
    usernameOrEmail: 'メール',
    usernamePlaceholder: 'name@email.com',
    phoneLabel: '電話番号 (WhatsApp)',
    phonePlaceholder: '081234567890',
    errPhoneRequired: 'WhatsApp電話番号は必須です。',
    emailOtp: 'メール (OTP)',
    password: 'パスワード',
    passwordPlaceholder: 'パスワードを入力',
    confirmPassword: 'パスワード確認',
    confirmPlaceholder: 'パスワードを再入力',
    sheetLink: 'Googleスプレッドシートリンク（任意）',
    otpLabel: 'メールOTPコード（6桁）',
    otpPlaceholder: '6桁のOTPを入力',
    otpHint: '受信トレイまたは迷惑メールフォルダをご確認ください。',
    resend: '再送信',
    sendOtpContinue: 'OTPを送信して続行',
    verifyOtpSignUp: 'OTP確認して登録',
    toSignUp: 'アカウントをお持ちでないですか？ 新規登録',
    toSignIn: 'すでにアカウントをお持ちですか？ ログイン',
    sendUnlockOtp: 'ロック解除用OTPを送信',
    verifyOtpUnlock: 'OTP確認してロック解除',
    creatingAccount: 'アカウント作成中…',
    signingIn: 'ログイン中…',
    errRequired: 'ユーザー名/メールとパスワードは必須です。',
    errEmailRequired: 'OTP認証のためメールアドレスが必要です。',
    errConfirmMismatch: '確認用パスワードが一致しません。',
    errOtpRequired: '6桁のOTPコードを入力してください。',
    errLoginFailed: 'ログインに失敗しました。',
    errNetwork: '通信エラーが発生しました。もう一度お試しください。',
    errSendOtp: 'OTPの送信に失敗しました。',
    infoOtpSent: 'メールにOTPコードを送信しました！',
    errSendUnlockOtp: 'ロック解除用OTPの送信に失敗しました。',
    infoUnlockOtpSent: '登録済みメールにOTPを送信しました。',
    errInvalidOtp: 'OTPコードが無効です。',
    infoUnlocked: 'メール認証が完了しました！ロックが解除されました。パスワードを入力してください。',
    errVerifyOtp: 'OTP認証に失敗しました。',
    lockedMsg: (a, m) => `アカウントがロックされました（パスワード誤り ${a}/${m}回）。メールOTP認証でロックを解除してください。`,
    attemptsMsg: (a, m, cd) => `パスワード誤り: ${a}/${m}回（最大${m}回・待機時間は5秒から毎回2倍）。${cd > 0 ? ` ${cd}秒お待ちください。` : ''}`,
    waitBtn: (cd) => `${cd}秒待機…`,
  },
  es: {
    brandSub: 'Foto y Registro Fácil',
    signIn: 'Iniciar sesión',
    signUp: 'Registrarse',
    signInTitle: 'Iniciar sesión en JourniPay',
    signUpTitle: 'Crear cuenta en JourniPay',
    signInDesc: 'Inicia sesión con tu cuenta para ver y registrar recibos.',
    signUpDesc: 'Registra tu cuenta con verificación OTP por correo.',
    usernameOrEmail: 'Correo electrónico',
    usernamePlaceholder: 'name@email.com',
    phoneLabel: 'Número de WhatsApp',
    phonePlaceholder: '081234567890',
    errPhoneRequired: 'El número de WhatsApp es obligatorio.',
    emailOtp: 'Correo (OTP)',
    password: 'Contraseña',
    passwordPlaceholder: 'Ingresa tu contraseña',
    confirmPassword: 'Confirmar contraseña',
    confirmPlaceholder: 'Repite la contraseña',
    sheetLink: 'Enlace de Google Sheet (Opcional)',
    otpLabel: 'Código OTP de correo (6 dígitos)',
    otpPlaceholder: 'Ingresa OTP de 6 dígitos',
    otpHint: 'Revisa tu bandeja de entrada o carpeta de spam.',
    resend: 'Reenviar',
    sendOtpContinue: 'Enviar OTP y continuar',
    verifyOtpSignUp: 'Verificar OTP y registrarse',
    toSignUp: '¿No tienes cuenta? Regístrate',
    toSignIn: '¿Ya tienes cuenta? Inicia sesión',
    sendUnlockOtp: 'Enviar OTP para desbloquear',
    verifyOtpUnlock: 'Verificar OTP y desbloquear',
    creatingAccount: 'Creando cuenta…',
    signingIn: 'Iniciando sesión…',
    errRequired: 'El usuario/correo y la contraseña son obligatorios.',
    errEmailRequired: 'El correo es obligatorio para la verificación OTP.',
    errConfirmMismatch: 'La confirmación de contraseña no coincide.',
    errOtpRequired: 'Ingresa el código OTP de 6 dígitos.',
    errLoginFailed: 'Error al iniciar sesión.',
    errNetwork: 'Error de red. Inténtalo de nuevo.',
    errSendOtp: 'Error al enviar el OTP.',
    infoOtpSent: '¡Código OTP enviado a tu correo!',
    errSendUnlockOtp: 'Error al enviar el OTP de desbloqueo.',
    infoUnlockOtpSent: 'OTP enviado a tu correo registrado.',
    errInvalidOtp: 'Código OTP inválido.',
    infoUnlocked: '¡Correo verificado! Cuenta desbloqueada. Ingresa tu contraseña.',
    errVerifyOtp: 'Falló la verificación OTP.',
    lockedMsg: (a, m) => `Cuenta bloqueada (${a}/${m} intentos fallidos). Verifica tu correo con un código OTP para desbloquear.`,
    attemptsMsg: (a, m, cd) => `Intentos fallidos: ${a}/${m} (máx. ${m}; espera inicia en 5s y se duplica 2x cada vez).${cd > 0 ? ` Espera ${cd}s.` : ''}`,
    waitBtn: (cd) => `Espera ${cd}s…`,
  },
  ko: {
    brandSub: '영수증 촬영 • 간편 기록',
    signIn: '로그인',
    signUp: '회원가입',
    signInTitle: 'JourniPay 로그인',
    signUpTitle: 'JourniPay 계정 만들기',
    signInDesc: '계정으로 로그인하여 영수증을 확인하고 기록하세요.',
    signUpDesc: '이메일 OTP 인증으로 새 계정을 등록하세요.',
    usernameOrEmail: '이메일',
    usernamePlaceholder: 'name@email.com',
    phoneLabel: '휴대폰 번호 (WhatsApp)',
    phonePlaceholder: '081234567890',
    errPhoneRequired: 'WhatsApp 번호는 필수입니다.',
    emailOtp: '이메일 (OTP)',
    password: '비밀번호',
    passwordPlaceholder: '비밀번호 입력',
    confirmPassword: '비밀번호 확인',
    confirmPlaceholder: '비밀번호 재입력',
    sheetLink: 'Google 시트 링크 (선택)',
    otpLabel: '이메일 OTP 코드 (6자리)',
    otpPlaceholder: '6자리 OTP 입력',
    otpHint: '받은편지함 또는 스팸함을 확인하세요.',
    resend: '재전송',
    sendOtpContinue: 'OTP 전송 및 계속',
    verifyOtpSignUp: 'OTP 확인 및 가입',
    toSignUp: '계정이 없으신가요? 회원가입',
    toSignIn: '이미 계정이 있으신가요? 로그인',
    sendUnlockOtp: '잠금 해제 OTP 전송',
    verifyOtpUnlock: 'OTP 확인 및 잠금 해제',
    creatingAccount: '계정 생성 중…',
    signingIn: '로그인 중…',
    errRequired: '아이디/이메일과 비밀번호는 필수입니다.',
    errEmailRequired: 'OTP 인증을 위해 이메일이 필요합니다.',
    errConfirmMismatch: '비밀번호 확인이 일치하지 않습니다.',
    errOtpRequired: '6자리 OTP 코드를 입력하세요.',
    errLoginFailed: '로그인에 실패했습니다.',
    errNetwork: '네트워크 오류입니다. 다시 시도하세요.',
    errSendOtp: 'OTP 전송에 실패했습니다.',
    infoOtpSent: '이메일로 OTP 코드가 전송되었습니다!',
    errSendUnlockOtp: '잠금 해제 OTP 전송에 실패했습니다.',
    infoUnlockOtpSent: '등록된 이메일로 OTP가 전송되었습니다.',
    errInvalidOtp: '유효하지 않은 OTP 코드입니다.',
    infoUnlocked: '이메일 인증 완료! 잠금이 해제되었습니다. 비밀번호를 입력하세요.',
    errVerifyOtp: 'OTP 인증에 실패했습니다.',
    lockedMsg: (a, m) => `계정이 잠겼습니다 (비밀번호 오류 ${a}/${m}회). 이메일 OTP 인증으로 잠금을 해제하세요.`,
    attemptsMsg: (a, m, cd) => `비밀번호 오류: ${a}/${m}회 (최대 ${m}회, 대기 시간 5초부터 매회 2배).${cd > 0 ? ` ${cd}초 후 다시 시도하세요.` : ''}`,
    waitBtn: (cd) => `${cd}초 대기…`,
  },
  zh: {
    brandSub: '拍小票 • 轻松记账',
    signIn: '登录',
    signUp: '注册',
    signInTitle: '登录 JourniPay',
    signUpTitle: '注册 JourniPay 账号',
    signInDesc: '使用您的账号登录以查看和记录小票。',
    signUpDesc: '通过邮箱 OTP 验证注册新账号。',
    usernameOrEmail: '邮箱',
    usernamePlaceholder: 'name@email.com',
    phoneLabel: '手机号 (WhatsApp)',
    phonePlaceholder: '081234567890',
    errPhoneRequired: '请填写有效的 WhatsApp 手机号。',
    emailOtp: '邮箱 (OTP)',
    password: '密码',
    passwordPlaceholder: '输入密码',
    confirmPassword: '确认密码',
    confirmPlaceholder: '再次输入密码',
    sheetLink: 'Google 表格链接（可选）',
    otpLabel: '邮箱 OTP 验证码（6位）',
    otpPlaceholder: '输入6位 OTP',
    otpHint: '请检查收件箱或垃圾邮件文件夹。',
    resend: '重新发送',
    sendOtpContinue: '发送 OTP 并继续',
    verifyOtpSignUp: '验证 OTP 并注册',
    toSignUp: '还没有账号？立即注册',
    toSignIn: '已有账号？立即登录',
    sendUnlockOtp: '发送邮箱 OTP 解锁',
    verifyOtpUnlock: '验证 OTP 并解锁',
    creatingAccount: '正在创建账号…',
    signingIn: '正在登录…',
    errRequired: '用户名/邮箱和密码为必填项。',
    errEmailRequired: '需要填写邮箱以进行 OTP 验证。',
    errConfirmMismatch: '两次输入的密码不一致。',
    errOtpRequired: '请输入6位 OTP 验证码。',
    errLoginFailed: '登录失败。',
    errNetwork: '网络错误，请重试。',
    errSendOtp: '发送 OTP 失败。',
    infoOtpSent: 'OTP 验证码已发送至您的邮箱！',
    errSendUnlockOtp: '发送解锁 OTP 失败。',
    infoUnlockOtpSent: 'OTP 已发送至您的注册邮箱。',
    errInvalidOtp: 'OTP 验证码无效。',
    infoUnlocked: '邮箱验证成功！账号已解锁，请输入密码。',
    errVerifyOtp: 'OTP 验证失败。',
    lockedMsg: (a, m) => `账号已锁定（密码错误 ${a}/${m} 次）。请通过邮箱 OTP 验证解锁。`,
    attemptsMsg: (a, m, cd) => `密码错误次数：${a}/${m}（最多 ${m} 次；等待时间从5秒起每次翻倍）。${cd > 0 ? ` 请等待 ${cd} 秒后再试。` : ''}`,
    waitBtn: (cd) => `请等待 ${cd}秒…`,
  },
};

function getGuardKey(id) {
  const clean = String(id || '').trim().toLowerCase();
  return clean ? `catatstruk_pw_guard_${clean}` : '';
}

function readLocalGuard(id) {
  try {
    const key = getGuardKey(id);
    if (!key) return { attempts: 0, cooldownUntil: 0, locked: false };
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : null;
    return {
      attempts: Number(parsed?.attempts) || 0,
      cooldownUntil: Number(parsed?.cooldownUntil) || 0,
      locked: Boolean(parsed?.locked),
    };
  } catch {
    return { attempts: 0, cooldownUntil: 0, locked: false };
  }
}

function writeLocalGuard(id, guard) {
  try {
    const key = getGuardKey(id);
    if (!key) return;
    if (!guard || (guard.attempts === 0 && !guard.locked && !guard.cooldownUntil)) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(guard));
    }
  } catch { }
}

export default function LoginPageView() {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [lang, setLang] = useState('en');
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const langWrapRef = useRef(null);
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [otpToken, setOtpToken] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [demoSpotlight, setDemoSpotlight] = useState(false);

  // 5x password attempt guard + 30s cooldown + email OTP unlock
  const [attempts, setAttempts] = useState(0);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [accountLocked, setAccountLocked] = useState(false);
  const [showAttemptsNotice, setShowAttemptsNotice] = useState(false);
  const [unlockOtp, setUnlockOtp] = useState('');
  const [unlockOtpToken, setUnlockOtpToken] = useState('');
  const [unlockMaskedEmail, setUnlockMaskedEmail] = useState('');

  useEffect(() => {
    trackLoginVisitOnce();
    let spotlightTimer = null;
    try {
      if (!sessionStorage.getItem('catatstruk_demo_spotlight_seen')) {
        spotlightTimer = setTimeout(() => {
          setDemoSpotlight(true);
          try { sessionStorage.setItem('catatstruk_demo_spotlight_seen', '1'); } catch { }
        }, 420);
      }
    } catch { }
    return () => {
      if (spotlightTimer) clearTimeout(spotlightTimer);
    };
  }, []);

  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem('catatstruk_theme_v1') || 'light';
      document.documentElement.setAttribute('data-theme', savedTheme === 'dark' ? 'dark' : 'light');
      setLang(getSavedLang());

      // Auto-download Android APK only on Android browsers (skip iOS/Safari and native APK)
      const ua = navigator.userAgent || '';
      const isInNativeApk = /CatatStrukApp/i.test(ua);
      const isIosOrSafari = /iPhone|iPad|iPod/i.test(ua)
        || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)
        || (/Safari/i.test(ua) && !/Chrome|Chromium|CriOS|Android/i.test(ua));
      const isAndroidBrowser = !isInNativeApk && !isIosOrSafari && /Android/i.test(ua);
      if (isAndroidBrowser && !sessionStorage.getItem('catatstruk_apk_autodl')) {
        sessionStorage.setItem('catatstruk_apk_autodl', '1');
        const a = document.createElement('a');
        a.href = '/downloads/CatatStruk.apk';
        a.download = 'CatatStruk.apk';
        document.body.appendChild(a);
        a.click();
        a.remove();
      }

      const raw = localStorage.getItem('catatstruk_auth_v1');
      const auth = raw ? JSON.parse(raw) : null;
      if (auth?.token && auth?.user?.username) {
        setSavedLang(lang);
        window.location.replace('/');
        return;
      }

      const params = new URLSearchParams(window.location.search);
      const oauthToken = params.get('oauth_token');
      const oauthErr = params.get('oauth_error');
      if (oauthErr) {
        const errMap = {
          google_not_configured: 'Google Sign-In belum dikonfigurasi (isi GOOGLE_OAUTH_CLIENT_ID & GOOGLE_OAUTH_CLIENT_SECRET di .env).',
          apple_not_configured: 'Apple Sign-In belum dikonfigurasi (isi APPLE_CLIENT_ID di .env).',
          email_not_verified: 'Email dari akun Google/Apple belum terverifikasi.',
          oauth_failed: 'Login OAuth gagal atau dibatalkan.',
        };
        setError(errMap[oauthErr] || errMap.oauth_failed);
        window.history.replaceState({}, '', '/login');
      } else if (oauthToken) {
        setBusy(true);
        fetch('/api/auth/verify', {
          method: 'POST',
          headers: { Authorization: `Bearer ${oauthToken}` },
        })
          .then((r) => r.json())
          .then((d) => {
            if (d?.ok && d?.user) {
              localStorage.setItem('catatstruk_auth_v1', JSON.stringify({ user: d.user, token: oauthToken }));
              if (d.user.sheet_url) localStorage.setItem('catatstruk_sheet_session_v1', d.user.sheet_url);
              sessionStorage.setItem('catatstruk_unlocked_path', '/');
              localStorage.setItem('catatstruk_last_activity_v1', String(Date.now()));
              window.location.replace('/');
            } else {
              setError('Sesi OAuth tidak valid.');
              setBusy(false);
            }
          })
          .catch(() => {
            setError('Gagal memverifikasi sesi OAuth.');
            setBusy(false);
          });
      }
    } catch { }
  }, []);

  useEffect(() => {
    if (mode !== 'login') return;
    const g = readLocalGuard(email);
    const rem = g.locked ? 0 : Math.max(0, Math.ceil((g.cooldownUntil - Date.now()) / 1000));
    setAttempts(g.attempts);
    setAccountLocked(g.locked);
    setCooldownSeconds(rem);
    setShowAttemptsNotice(rem > 0);
  }, [email, mode]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (langWrapRef.current && !langWrapRef.current.contains(e.target)) {
        setLangMenuOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setLangMenuOpen(false);
        setDemoSpotlight(false);
      }
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const lt = LOGIN_I18N[lang] || LOGIN_I18N.en;

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError('');
    setInfo('');
    setOtp('');
    setOtpToken('');
  };

  const requestRegisterOtp = async () => {
    setError('');
    setInfo('');
    const res = await fetch('/api/auth/send-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      setError(data.error || lt.errSendOtp);
      return false;
    }
    setOtpToken(data.otpToken || '');
    setInfo(data.message || lt.infoOtpSent);
    return true;
  };

  const handleSendUnlockOtp = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || busy) return;
    setBusy(true);
    setError('');
    setInfo('');
    try {
      const res = await fetch('/api/auth/unlock-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send', identifier: cleanEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(data.error || lt.errSendUnlockOtp);
        return;
      }
      setUnlockOtpToken(data.otpToken || '');
      setUnlockMaskedEmail(data.maskedEmail || '');
      setInfo(data.message || lt.infoUnlockOtpSent);
    } catch {
      setError(lt.errSendUnlockOtp);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyUnlockOtp = async (e) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !unlockOtp.trim() || !unlockOtpToken || busy) return;
    setBusy(true);
    setError('');
    setInfo('');
    try {
      const res = await fetch('/api/auth/unlock-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify',
          identifier: cleanEmail,
          otp: unlockOtp.trim(),
          otpToken: unlockOtpToken,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(data.error || lt.errInvalidOtp);
        return;
      }
      writeLocalGuard(cleanEmail, null);
      setAttempts(0);
      setAccountLocked(false);
      setCooldownSeconds(0);
      setUnlockOtp('');
      setUnlockOtpToken('');
      setUnlockMaskedEmail('');
      setPassword('');
      setInfo(data.message || lt.infoUnlocked);
    } catch {
      setError(lt.errVerifyOtp);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (mode === 'login' && (accountLocked || cooldownSeconds > 0)) return;
    setError('');
    setInfo('');

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@') || !password) {
      setError(lt.errEmailRequired);
      return;
    }

    if (mode === 'register') {
      const phoneDigits = phone.replace(/\D/g, '');
      if (!phoneDigits || phoneDigits.length < 9 || phoneDigits.length > 15) {
        setError(lt.errPhoneRequired || 'No. Handphone (WhatsApp) wajib diisi.');
        return;
      }
      if (password !== confirmPassword) {
        setError(lt.errConfirmMismatch);
        return;
      }
      if (!otpToken) {
        setBusy(true);
        try {
          await requestRegisterOtp();
        } catch {
          setError(lt.errNetwork);
        } finally {
          setBusy(false);
        }
        return;
      }
      if (!otp.trim()) {
        setError(lt.errOtpRequired);
        return;
      }
    }

    setBusy(true);
    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: cleanEmail,
          email: cleanEmail,
          phone: mode === 'register' ? phone.trim() : '',
          password,
          otp: mode === 'register' ? otp.trim() : '',
          otpToken: mode === 'register' ? otpToken : '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (mode === 'login' && data.notRegistered) {
          switchMode('register');
        }
        if (mode === 'login' && typeof data.attempts === 'number') {
          const nextAttempts = data.attempts;
          const isLocked = Boolean(data.locked) || nextAttempts >= MAX_ATTEMPTS;
          const cd = isLocked ? 0 : Math.max(0, Number(data.cooldownRemaining) || 0);
          setAttempts(nextAttempts);
          setAccountLocked(isLocked);
          setCooldownSeconds(cd);
          setShowAttemptsNotice(true);
          writeLocalGuard(cleanEmail, {
            attempts: nextAttempts,
            locked: isLocked,
            cooldownUntil: cd > 0 ? Date.now() + cd * 1000 : 0,
          });
          setError('');
        } else {
          setError(data.error || lt.errLoginFailed);
        }
        setBusy(false);
        return;
      }

      writeLocalGuard(cleanEmail, null);
      try {
        localStorage.setItem('catatstruk_auth_v1', JSON.stringify({ user: data.user, token: data.token }));
        localStorage.removeItem('catatstruk_transactions_v1');
        localStorage.removeItem('catatstruk_groups_v1');
        if (data.user?.sheet_url) {
          localStorage.setItem('catatstruk_sheet_session_v1', data.user.sheet_url);
        } else {
          localStorage.removeItem('catatstruk_sheet_session_v1');
        }
        sessionStorage.setItem('catatstruk_unlocked_path', '/');
        localStorage.setItem('catatstruk_last_activity_v1', String(Date.now()));
      } catch { }

      setSavedLang(lang);
      window.location.replace('/');
    } catch {
      setError(lt.errNetwork);
      setBusy(false);
    }
  };

  return (
    <div className="login-page-root">
      <div className="login-bg-showcase" aria-hidden="true">
        <div className="bg-mock-card bg-mock-left">
          <div className="bg-mock-emerald">
            <span className="bg-mock-pill">November 2026</span>
            <p className="bg-mock-lbl">Monthly Expenses</p>
            <strong className="bg-mock-amt">Rp 1.450.000</strong>
            <span className="bg-mock-trend">▼▼ -24%</span>
            <div className="bg-mock-bar"><span style={{ width: '48%' }}></span></div>
          </div>
          <div className="bg-mock-row">
            <span>🍜 Makanan &amp; Minuman</span>
            <strong>Rp 620.000</strong>
          </div>
          <div className="bg-mock-row">
            <span>🛒 Belanja Harian</span>
            <strong>Rp 480.000</strong>
          </div>
          <div className="bg-mock-row">
            <span>🚗 Transportasi</span>
            <strong>Rp 350.000</strong>
          </div>
        </div>

        <div className="bg-mock-card bg-mock-right">
          <div className="bg-mock-head">
            <span className="bg-mock-dot"></span>
            <strong>✨ AI Receipt Scan</strong>
          </div>
          <div className="bg-mock-scan-photo">
            <div className="bg-mock-scan-paper">
              <div className="bg-mock-scan-line"></div>
              <span>RECEIPT #042</span>
              <small>Kopi Kenangan • 27 Nov</small>
            </div>
          </div>
          <div className="bg-mock-receipt">
            <div className="bg-mock-r-top">
              <strong>Kopi Kenangan</strong>
              <span>27 Nov 2026</span>
            </div>
            <div className="bg-mock-r-line"><span>Kopi Susu Gula Aren</span><span>Rp 28.000</span></div>
            <div className="bg-mock-r-line"><span>Service 2% + Tax 10%</span><span>Rp 3.416</span></div>
            <div className="bg-mock-r-total">
              <span>Total</span>
              <strong>Rp 31.416</strong>
            </div>
          </div>
          <div className="bg-mock-sheet-pill">📊 Google Sheet Synced ✓</div>
        </div>

        <div className="bg-mock-card bg-mock-bottom-left">
          <div className="bg-mock-head">
            <span className="bg-mock-dot"></span>
            <strong>🗺️ Itinerary Planner</strong>
          </div>
          <div className="bg-mock-itin-hero">
            <strong>Trip Bali • 3 Hari 2 Malam</strong>
            <span>Estimasi: Rp 2.850.000 • 3 Orang</span>
          </div>
          <div className="bg-mock-row"><span>Day 1 • Seminyak &amp; Sunset</span><strong>Rp 920.000</strong></div>
          <div className="bg-mock-row"><span>Day 2 • Ubud &amp; Kintamani</span><strong>Rp 1.150.000</strong></div>
          <div className="bg-mock-row"><span>Day 3 • Oleh-oleh &amp; Bandara</span><strong>Rp 780.000</strong></div>
        </div>

        <div className="bg-mock-card bg-mock-bottom-right">
          <div className="bg-mock-head">
            <span className="bg-mock-dot"></span>
            <strong>📔 Social Journal</strong>
          </div>
          <div className="bg-mock-post">
            <div className="bg-mock-post-top">
              <span className="bg-mock-av">D</span>
              <div><strong>dera</strong><small>Hari ini • Jakarta</small></div>
            </div>
            <p className="bg-mock-post-txt">Dinner bareng tim, langsung auto split bill dari struk! 🍜✨</p>
            <div className="bg-mock-post-meta"><span>🧾 Rp 245.000</span><span>❤️ 14 • 💬 3</span></div>
          </div>
          <div className="bg-mock-post" style={{ marginTop: '8px' }}>
            <div className="bg-mock-post-top">
              <span className="bg-mock-av">J</span>
              <div><strong>james</strong><small>Kemarin • Bandung</small></div>
            </div>
            <p className="bg-mock-post-txt">Ngopi santai sore, scan struk 3 detik beres ☕</p>
          </div>
        </div>
      </div>

      <div className={`login-page-shell${demoSpotlight ? ' has-demo-spotlight' : ''}`}>
        {demoSpotlight && (
          <div
            className="demo-spotlight-backdrop"
            onClick={() => setDemoSpotlight(false)}
            aria-hidden="true"
          />
        )}
        <div className="login-page-topbar">
          <div className="brand">
            <div className="brand-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" />
                <path d="M8 7h8M8 11h8M8 15h5" />
              </svg>
            </div>
            <div>
              <h1>JourniPay</h1>
              <span className="brand-sub">{lt.brandSub}</span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div className={`demo-btn-spotlight-wrap${demoSpotlight ? ' is-active' : ''}`}>
              <a
                href="/demo"
                className={`btn demo-highlight-btn${demoSpotlight ? ' is-spotlight' : ''}`}
                onClick={() => {
                  setDemoSpotlight(false);
                  trackDemoClick();
                }}
              >
                <span className="demo-btn-sparkle" aria-hidden="true">✨</span>
                <span>{lang === 'id' ? 'Live Demo' : lang === 'ja' ? 'ライブデモ' : 'Live Demo'}</span>
              </a>
              {demoSpotlight && (
                <div className="demo-spotlight-callout" role="status">
                  <button
                    type="button"
                    className="demo-spotlight-close"
                    onClick={() => setDemoSpotlight(false)}
                    aria-label="Close highlight"
                  >
                    &times;
                  </button>
                  <p>
                    {lang === 'id'
                      ? 'Coba aplikasi langsung tanpa daftar!'
                      : lang === 'ja'
                        ? '登録なしで今すぐデモを体験！'
                        : 'Try the full app without signing up!'}
                  </p>
                </div>
              )}
            </div>
            <div ref={langWrapRef} className={`lang-dropdown-wrap${langMenuOpen ? ' open' : ''}`}>
            <button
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
                  onClick={() => {
                    setLang(setSavedLang(opt.value));
                    setLangMenuOpen(false);
                  }}
                >
                  <span className="custom-option-text">
                    <strong>{opt.label}</strong>
                  </span>
                  <span className="custom-option-check" aria-hidden="true">✓</span>
                </button>
              ))}
            </div>
            </div>
          </div>
        </div>

        <div className="login-page-card card">
          <div className="auth-header" style={{ marginBottom: '10px' }}>
            <div className="view-tabs view-tabs-inline" role="tablist" style={{ marginBottom: '12px' }}>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                className={`view-tab${mode === 'login' ? ' active' : ''}`}
                onClick={() => switchMode('login')}
                disabled={busy}
              >
                {lt.signIn}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                className={`view-tab${mode === 'register' ? ' active' : ''}`}
                onClick={() => switchMode('register')}
                disabled={busy}
              >
                {lt.signUp}
              </button>
            </div>
            <h2 style={{ margin: '6px 0 4px', fontSize: '1.35rem', fontWeight: 800 }}>
              {mode === 'register' ? lt.signUpTitle : lt.signInTitle}
            </h2>
            <p className="muted">
              {mode === 'register' ? lt.signUpDesc : lt.signInDesc}
            </p>
          </div>

          {mode === 'login' && accountLocked ? (
            <form onSubmit={handleVerifyUnlockOtp} className="modal-body" style={{ padding: 0 }}>
              <p className="form-error">
                {lt.lockedMsg(attempts, MAX_ATTEMPTS)}
              </p>
              <div className="field">
                <label htmlFor="unlock-username">{lt.usernameOrEmail}</label>
                <input
                  type="email"
                  id="unlock-username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              {!unlockOtpToken ? (
                <button type="button" className="btn btn-primary btn-full" onClick={handleSendUnlockOtp} disabled={busy}>
                  {lt.sendUnlockOtp}
                </button>
              ) : (
                <>
                  <div className="field">
                    <label htmlFor="unlock-otp">
                      {`OTP (${unlockMaskedEmail || 'Email'})`}
                    </label>
                    <div className="input-with-btn">
                      <input
                        type="text"
                        id="unlock-otp"
                        inputMode="numeric"
                        maxLength={6}
                        placeholder={lt.otpPlaceholder}
                        value={unlockOtp}
                        onChange={(e) => setUnlockOtp(e.target.value)}
                        required
                      />
                      <button type="button" className="btn btn-secondary" onClick={handleSendUnlockOtp} disabled={busy}>
                        {lt.resend}
                      </button>
                    </div>
                  </div>
                  <button type="submit" className="btn btn-primary btn-full" disabled={busy}>
                    {lt.verifyOtpUnlock}
                  </button>
                </>
              )}
              {info && <p className="muted" style={{ color: 'var(--primary)', fontWeight: 600 }}>{info}</p>}
              {error && <p className="form-error">{error}</p>}
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="login-form-body" noValidate>
              <div className="field">
                <label htmlFor="login-page-email">
                  {lt.usernameOrEmail} <span className="req-star" aria-hidden="true">*</span>
                </label>
                <input
                  type="email"
                  id="login-page-email"
                  required
                  autoComplete="email"
                  placeholder={lt.usernamePlaceholder}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              {mode === 'register' && (
                <div className="field">
                  <label htmlFor="login-page-phone">
                    {lt.phoneLabel || 'No. Handphone (WhatsApp)'} <span className="req-star" aria-hidden="true">*</span>
                  </label>
                  <input
                    type="tel"
                    id="login-page-phone"
                    required
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder={lt.phonePlaceholder || '081234567890'}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
              )}

              <div className="field">
                <label htmlFor="login-page-password">
                  {lt.password} <span className="req-star" aria-hidden="true">*</span>
                </label>
                <PasswordInput
                  id="login-page-password"
                  required
                  disabled={mode === 'login' && cooldownSeconds > 0}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  placeholder={lt.passwordPlaceholder}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              {mode === 'login' && !accountLocked && (showAttemptsNotice || cooldownSeconds > 0) && attempts > 0 && (
                <p className="form-error">
                  {lt.attemptsMsg(attempts, MAX_ATTEMPTS, cooldownSeconds)}
                </p>
              )}

              {mode === 'register' && (
                <>
                  <div className="field">
                    <label htmlFor="login-page-confirm">
                      {lt.confirmPassword} <span className="req-star" aria-hidden="true">*</span>
                    </label>
                    <PasswordInput
                      id="login-page-confirm"
                      required
                      autoComplete="new-password"
                      placeholder={lt.confirmPlaceholder}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                  </div>

                  {otpToken && (
                    <div className="field">
                      <label htmlFor="login-page-otp">
                        {lt.otpLabel}
                      </label>
                      <div className="input-with-btn">
                        <input
                          type="text"
                          id="login-page-otp"
                          inputMode="numeric"
                          maxLength={6}
                          placeholder={lt.otpPlaceholder}
                          autoComplete="one-time-code"
                          value={otp}
                          onChange={(e) => setOtp(e.target.value)}
                        />
                        <button type="button" className="btn btn-secondary" onClick={requestRegisterOtp} disabled={busy}>
                          {lt.resend}
                        </button>
                      </div>
                      <small className="muted">
                        {lt.otpHint}
                      </small>
                    </div>
                  )}
                </>
              )}

              {info && (
                <p className="muted" style={{ color: 'var(--primary)', fontWeight: 600 }}>
                  {info}
                </p>
              )}
              {error && <p className="form-error">{error}</p>}

              <div className="modal-footer auth-footer-center" style={{ padding: '8px 0 0', border: 'none', overflow: 'visible', flexDirection: 'column', gap: '8px' }}>
                <button
                  type="submit"
                  className="btn btn-primary btn-full"
                  disabled={busy || (mode === 'login' && cooldownSeconds > 0)}
                >
                  {mode === 'register'
                    ? otpToken
                      ? lt.verifyOtpSignUp
                      : lt.sendOtpContinue
                    : cooldownSeconds > 0
                      ? lt.waitBtn(cooldownSeconds)
                      : lt.signIn}
                </button>
              </div>

            </form>
          )}
        </div>

        <LoadingOverlay
          visible={busy}
          text={mode === 'register' ? lt.creatingAccount : lt.signingIn}
          ariaLabel="Authenticating"
        />
      </div>
    </div>
  );
}
