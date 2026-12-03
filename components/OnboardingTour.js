'use client';

import { useEffect, useState } from 'react';

export const TOUR_STORAGE_KEY = 'catatstruk_tour_done_v1';

const TOUR_STEPS = {
  en: [
    {
      icon: '🚀',
      title: 'What is JourniPay?',
      desc: 'JourniPay maps your complete financial journey — past, present, and future. Scan receipts with AI, split bills with friends, track office reimbursements, and plan your long-term wealth in one place.',
    },
    {
      icon: '📊',
      title: 'Dashboard & Unified Overview',
      desc: 'Monitor monthly spending against your Max Budget (auto-synced from Needs + Installments + Self Reward), earn quarterly 4/4 streak badges, and view live summaries of Digital Wallets, Financial Path, and Itineraries.',
    },
    {
      icon: '⛰️',
      title: 'Financial Path & Future State',
      desc: 'Track your salary climb from your first job to today (THP + side income), inspect monthly Debit/Credit cash journals, monitor live stock/gold assets, and calculate the salary needed for your dream house, car, wedding, or custom goals.',
    },
    {
      icon: '👛',
      title: 'Digital Wallets & Installments',
      desc: 'Split income into stacked digital wallet cards where spending auto-syncs to Dashboard expenses, and manage your Installments Tracker with payoff dates and monthly payment to-do checklists.',
    },
    {
      icon: '🗓️',
      title: 'Itinerary Planner & Savings Target',
      desc: 'Organize multi-currency trips with departure-date savings targets where pre-paid tickets are automatically deducted from your remaining monthly savings goal.',
    },
    {
      icon: '🔐',
      title: 'Security Lock, Sheets Sync & 6 Languages',
      desc: 'Your account auto-locks after 15 minutes idle, syncs with your personal Google Sheet, and automatically adapts to your region across EN, ID, JP, ES, KO, and ZH.',
    },
  ],
  id: [
    {
      icon: '🚀',
      title: 'Apa itu JourniPay?',
      desc: 'JourniPay menggambarkan perjalanan finansial Anda — dulu, sekarang, dan masa depan. Scan struk dengan AI, patungan (split bill), klaim reimbursement kantor, hingga rencanakan keuangan & aset dalam satu aplikasi.',
    },
    {
      icon: '📊',
      title: 'Beranda & Ringkasan Terpadu',
      desc: 'Pantau pengeluaran terhadap Max Budget otomatis (Kebutuhan + Cicilan + Self Reward), raih Badge Streak 0/4–4/4 per tahun, serta lihat langsung ringkasan Dompet Digital, Jalur Keuangan, dan Itinerary.',
    },
    {
      icon: '⛰️',
      title: 'Jalur Keuangan & Target Masa Depan',
      desc: 'Catat perjalanan gaji pertama hingga sekarang (THP + freelance/sampingan), jurnal kas Debet/Kredit bulanan, aset saham & emas live, serta hitung gaji yang dibutuhkan untuk rumah, mobil, wedding, dan target lainnya.',
    },
    {
      icon: '👛',
      title: 'Dompet Digital & Catatan Cicilan',
      desc: 'Bagi gaji ke kartu Dompet Digital (pemakaian saldo otomatis masuk ke pengeluaran Beranda), serta pantau Catatan Cicilan lengkap dengan estimasi tanggal lunas dan to-do checklist bayar bulanan.',
    },
    {
      icon: '🗓️',
      title: 'Rencana Perjalanan & Target Tabungan',
      desc: 'Susun itinerary multi-mata uang yang otomatis menghitung kebutuhan nabung sebelum tanggal keberangkatan, dengan pengurangan otomatis untuk tiket yang sudah dibayar.',
    },
    {
      icon: '🔐',
      title: 'Keamanan, Google Sheets & 6 Bahasa',
      desc: 'Layar otomatis terkunci setelah 15 menit tidak aktif, terhubung ke Google Sheet pribadi, dan otomatis mendeteksi bahasa region Anda (ID, EN, JP, ES, KO, ZH).',
    },
  ],
  ja: [
    {
      icon: '🚀',
      title: 'JourniPayとは？',
      desc: 'JourniPayは過去・現在・未来のあなたの金融の旅を描くアプリです。AIレシート記録、割り勘、経費精算から将来の資産計画まで一元管理できます。',
    },
    {
      icon: '📊',
      title: 'ダッシュボード＆統合サマリー',
      desc: '自動連携された月間予算上限や四半期バッジに加え、デジタル財布・資産ステップアップ・旅程の要約を一目で確認できます。',
    },
    {
      icon: '⛰️',
      title: '資産ステップアップ＆将来計画',
      desc: '初任給から現在までの推移、借方/貸方の月次履歴、株・金のリアルタイム評価額、住宅・車・結婚資金の必要年収を計算できます。',
    },
    {
      icon: '👛',
      title: 'デジタル財布＆分割払い管理',
      desc: '目的別カードで予算を分け、支出を自動でダッシュボードへ反映。分割払いの完済予定日と毎月の支払いチェックリストも管理できます。',
    },
    {
      icon: '🗓️',
      title: '旅程プランナー＆ソーシャル日記',
      desc: '出発日までの毎月積立額を自動計算する多通貨の旅程管理と、フレンド限定のプライベートレビュー共有が使えます。',
    },
    {
      icon: '🔐',
      title: 'セキュリティ＆6言語対応',
      desc: '15分間無操作で自動ロック、Googleスプレッドシート連携、6言語（EN/ID/JP/ES/KO/ZH）の自動判定に対応しています。',
    },
  ],
  es: [
    {
      icon: '🚀',
      title: '¿Qué es JourniPay?',
      desc: 'JourniPay traza tu viaje financiero: pasado, presente y futuro. Escanea recibos con IA, divide cuentas, controla reembolsos y planifica tu patrimonio en un solo lugar.',
    },
    {
      icon: '📊',
      title: 'Inicio y Resumen Integral',
      desc: 'Controla tus gastos frente al presupuesto máximo automático, gana insignias de racha y consulta resúmenes en vivo de Billeteras, Ascenso Financiero e Itinerarios.',
    },
    {
      icon: '⛰️',
      title: 'Ascenso Financiero y Futuro',
      desc: 'Registra tu evolución salarial (sueldo + ingresos extra), diario mensual Débito/Crédito, activos en vivo y calcula el salario necesario para casa, auto o boda.',
    },
    {
      icon: '👛',
      title: 'Billeteras Digitales y Cuotas',
      desc: 'Divide tu presupuesto en tarjetas digitales sincronizadas con el Inicio y lleva el control de tus cuotas con fechas de finalización y lista de pagos.',
    },
    {
      icon: '🗓️',
      title: 'Itinerarios y Diario Social',
      desc: 'Planifica viajes multimoneda con cálculo automático de ahorro mensual hasta la fecha de salida y comparte reseñas privadas solo con tus amigos.',
    },
    {
      icon: '🔐',
      title: 'Seguridad, Google Sheets y 6 Idiomas',
      desc: 'Bloqueo automático tras 15 minutos inactivos, sincronización con Google Sheets y detección automática en 6 idiomas.',
    },
  ],
  ko: [
    {
      icon: '🚀',
      title: 'JourniPay란?',
      desc: 'JourniPay는 과거, 현재, 미래의 금융 여정을 한눈에 담는 앱입니다. AI 영수증 기록, 더치페이, 경비 청구부터 장기 재무 계획까지 통합 관리합니다.',
    },
    {
      icon: '📊',
      title: '대시보드 통합 요약',
      desc: '자동 연동된 월 최대 예산과 분기 배지를 확인하고 디지털 지갑, 재무 성장 여정, 여행 일정 요약을 한 화면에서 살펴보세요.',
    },
    {
      icon: '⛰️',
      title: '재무 성장 여정 & 미래 목표',
      desc: '첫 월급부터 현재까지의 성장 기록(기본급+부수입), 차변/대변 월간 장부, 실시간 자산 및 내 집·자동차·결혼 자금 목표 급여를 계산하세요.',
    },
    {
      icon: '👛',
      title: '디지털 지갑 & 할부 관리',
      desc: '카드형 디지털 지갑 지출을 대시보드에 자동 반영하고, 할부 만기일과 매월 납부 체크리스트를 체계적으로 관리합니다.',
    },
    {
      icon: '🗓️',
      title: '여행 일정 & 소셜 저널',
      desc: '출발일 전까지 필요한 월 저축액을 자동 계산하는 다중 통화 일정표와 친구 전용 프라이빗 리뷰 저널을 제공합니다.',
    },
    {
      icon: '🔐',
      title: '보안 잠금 & 6개 언어 지원',
      desc: '15분 미사용 시 자동 잠금, Google 시트 연동 및 6개 언어(EN, ID, JP, ES, KO, ZH) 자동 감지를 지원합니다.',
    },
  ],
  zh: [
    {
      icon: '🚀',
      title: '什么是 JourniPay？',
      desc: 'JourniPay 描绘您过去、现在与未来的财务旅程。集 AI 小票记账、AA 分账、公司报销与长期财务规划于一体。',
    },
    {
      icon: '📊',
      title: '首页总览',
      desc: '对照自动同步的月度预算上限追踪支出、赢取季度徽章，并在首页直接查看数字钱包、财务成长阶梯和行程摘要。',
    },
    {
      icon: '⛰️',
      title: '财务成长阶梯与未来规划',
      desc: '记录从第一份薪水至今的成长（主业+副业收入）、借贷记账流水、实时股票/黄金资产，并测算买房、买车、婚礼等目标所需月薪。',
    },
    {
      icon: '👛',
      title: '数字钱包与分期账单',
      desc: '按卡片分配预算且消费自动记入首页支出，同时通过分期账单页追踪结清日期与每月还款待办清单。',
    },
    {
      icon: '🗓️',
      title: '行程规划与社交日志',
      desc: '多币种行程自动计算出发前每月储蓄额（已付机票自动扣减），并在仅限好友可见的社交日志分享美食与旅行点评。',
    },
    {
      icon: '🔐',
      title: '安全锁屏、表格同步与 6 种语言',
      desc: '闲置 15 分钟自动锁屏，支持个人 Google Sheets 同步，并根据地区自动匹配 6 种语言。',
    },
  ],
};

export default function OnboardingTour({ open, lang = 'en', onClose }) {
  const [stepIdx, setStepIdx] = useState(0);
  const steps = TOUR_STEPS[lang] || TOUR_STEPS.en;
  const current = steps[stepIdx] || steps[0];
  const isLast = stepIdx >= steps.length - 1;

  useEffect(() => {
    if (open) setStepIdx(0);
  }, [open]);

  if (!open) return null;

  const finishTour = () => {
    try {
      localStorage.setItem(TOUR_STORAGE_KEY, '1');
    } catch { }
    if (onClose) onClose();
  };

  return (
    <div className="tour-overlay" role="dialog" aria-modal="true" aria-labelledby="tour-step-title">
      <div className="tour-card">
        <div className="tour-top-bar">
          <span className="auth-badge">
            {lang === 'ja' ? 'アプリガイド' : lang === 'ko' ? '앱 가이드' : lang === 'zh' ? '应用导览' : lang === 'es' ? 'GUÍA DE LA APP' : lang === 'id' ? 'PANDUAN APLIKASI' : 'APP TOUR GUIDE'} • {stepIdx + 1}/{steps.length}
          </span>
          <button type="button" className="tour-skip-btn" onClick={finishTour}>
            {lang === 'ja' ? 'スキップ' : lang === 'ko' ? '건너뛰기' : lang === 'zh' ? '跳过' : lang === 'es' ? 'Omitir' : lang === 'id' ? 'Lewati' : 'Skip'}
          </button>
        </div>

        <div className="tour-body">
          <div className="tour-icon-badge" aria-hidden="true">{current.icon}</div>
          <h3 id="tour-step-title" className="tour-title">{current.title}</h3>
          <p className="tour-desc">{current.desc}</p>
        </div>

        <div className="tour-dots" aria-hidden="true">
          {steps.map((_, idx) => (
            <button
              key={idx}
              type="button"
              className={`tour-dot${idx === stepIdx ? ' active' : ''}`}
              onClick={() => setStepIdx(idx)}
              aria-label={`Step ${idx + 1}`}
            />
          ))}
        </div>

        <div className="tour-actions">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={stepIdx === 0}
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
          >
            {lang === 'ja' ? '戻る' : lang === 'ko' ? '이전' : lang === 'zh' ? '上一步' : lang === 'es' ? 'Atrás' : lang === 'id' ? 'Kembali' : 'Back'}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              if (isLast) finishTour();
              else setStepIdx((i) => Math.min(steps.length - 1, i + 1));
            }}
          >
            {isLast
              ? (lang === 'ja' ? 'はじめる' : lang === 'ko' ? '시작하기' : lang === 'zh' ? '开始使用' : lang === 'es' ? 'Empezar' : lang === 'id' ? 'Mulai Sekarang' : 'Get Started')
              : (lang === 'ja' ? '次へ →' : lang === 'ko' ? '다음 →' : lang === 'zh' ? '下一步 →' : lang === 'es' ? 'Siguiente →' : lang === 'id' ? 'Lanjut →' : 'Next →')}
          </button>
        </div>
      </div>
    </div>
  );
}
