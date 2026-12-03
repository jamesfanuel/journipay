'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import AppNavigation from '@/components/AppNavigation';
import CustomSelect from '@/components/CustomSelect';
import CustomDatePicker from '@/components/CustomDatePicker';
import ConfirmModal from '@/components/ConfirmModal';
import LoadingOverlay from '@/components/LoadingOverlay';
import { TrashIcon } from '@/components/AppIcons';
import { I18N, getSavedLang } from '@/lib/i18n';
import {
  ITINERARY_CURRENCIES,
  getCurrencyMeta,
  resolvePlanCurrency,
  formatItineraryMoney,
  computeConfirmedAgendaActual,
  parseItineraryDateRange,
  isItineraryExpired,
} from '@/lib/itinerary-currency';
import {
  isDemoSession,
  DEMO_ITINERARIES,
  DEMO_GROUPS,
  DEMO_FRIENDS,
  DEMO_TRANSACTIONS,
  startVisitorImpressionTracker,
} from '@/lib/demo-data';

function getStorageKey() {
  try {
    const authRaw = localStorage.getItem('catatstruk_auth_v1');
    const auth = authRaw ? JSON.parse(authRaw) : null;
    const uname = auth?.user?.username;
    return uname ? `catatstruk_itineraries_v1_${uname}` : 'catatstruk_itineraries_v1';
  } catch {
    return 'catatstruk_itineraries_v1';
  }
}

export default function ItineraryPage() {
  const [plans, setPlans] = useState([]);
  const [activeId, setActiveId] = useState('');
  const [transactions, setTransactions] = useState([]);
  const [groupsData, setGroupsData] = useState({ groups: [], friends: [] });
  const [day, setDay] = useState(1);
  const [time, setTime] = useState('09:00');
  const [activity, setActivity] = useState('');
  const [costText, setCostText] = useState('');
  const [payMode, setPayMode] = useState('personal'); // 'personal' | 'split'
  const [selectedDay, setSelectedDay] = useState('all');
  const [lang, setLang] = useState('en');
  const [isLoading, setIsLoading] = useState(true);
  const [authReady, setAuthReady] = useState(false);
  const [editingActualId, setEditingActualId] = useState('');
  const [editingActualName, setEditingActualName] = useState('');
  const [editingActualText, setEditingActualText] = useState('');
  const [activeTab, setActiveTab] = useState('upcoming'); // 'upcoming' | 'past'
  const [addingDayNum, setAddingDayNum] = useState(null); // null or day number currently adding inline
  const [extraDaysByPlan, setExtraDaysByPlan] = useState({}); // { [planId]: [3, 4] }
  const [confirmState, setConfirmState] = useState(null); // { title, message, onConfirm }

  useEffect(() => {
    setLang(getSavedLang());
    const onLang = (e) => setLang(e.detail || getSavedLang());
    window.addEventListener('catatstruk-lang-change', onLang);
    return () => window.removeEventListener('catatstruk-lang-change', onLang);
  }, []);

  const t = I18N[lang] || I18N.id;

  useEffect(() => {
    let active = true;
    const loadAll = async () => {
      try {
        const raw = localStorage.getItem(getStorageKey());
        const parsed = raw ? JSON.parse(raw) : [];
        const cachedList = Array.isArray(parsed) && parsed.length > 0 ? parsed : [];
        if (cachedList.length > 0) {
          setPlans(cachedList);
          setActiveId(cachedList[0].id);
        }

        const txRaw = localStorage.getItem('catatstruk_transactions_v1');
        const txs = txRaw ? JSON.parse(txRaw) : [];
        if (Array.isArray(txs)) setTransactions(txs);

        const grpRaw = localStorage.getItem('catatstruk_groups_v1');
        const grp = grpRaw ? JSON.parse(grpRaw) : null;
        if (grp && Array.isArray(grp.groups)) {
          setGroupsData({ groups: grp.groups, friends: Array.isArray(grp.friends) ? grp.friends : [] });
        }

        const demoMode = isDemoSession();
        const authRaw = localStorage.getItem('catatstruk_auth_v1');
        const auth = authRaw ? JSON.parse(authRaw) : null;
        if (!demoMode && (!auth?.token || !auth?.user?.username)) {
          window.location.replace('/login');
          return;
        }
        if (active) setAuthReady(true);

        if (demoMode) {
          const demoPlans = cachedList.length > 0 ? cachedList : DEMO_ITINERARIES.map((p) => ({ ...p, items: [...(p.items || [])] }));
          if (active) {
            setPlans(demoPlans);
            setActiveId(demoPlans[0]?.id || '');
            setGroupsData({ groups: [...DEMO_GROUPS], friends: DEMO_FRIENDS.map((f) => ({ ...f })) });
            setTransactions(DEMO_TRANSACTIONS.map((t) => ({ ...t })));
          }
          startVisitorImpressionTracker({
            isDemo: true,
            path: window.location.pathname || '/itinerary',
            visitorLabel: 'Demo Guest',
          });
          return;
        }

        const headers = { Authorization: `Bearer ${auth.token}` };

        const reqs = [
          fetch('/api/itineraries', { headers })
            .then((r) => r.json())
            .then((d) => {
              if (!active) return;
              if (d?.ok && Array.isArray(d.itineraries) && d.itineraries.length > 0) {
                setPlans(d.itineraries);
                setActiveId(d.itineraries[0].id);
                localStorage.setItem(getStorageKey(), JSON.stringify(d.itineraries));
              } else if (cachedList.length === 0) {
                const fallback = [
                  {
                    id: 'itin_dev_bali',
                    title: 'Trip Bali Squad (3H2M)',
                    limit: 3000000,
                    groupName: 'Trip Bali Squad',
                    items: [
                      { id: 'it_b1', day: 1, time: '08:00', activity: 'Tiket Pesawat PP (Bayar Sendiri)', cost: 1450000, payMode: 'personal' },
                      { id: 'it_b2', day: 1, time: '14:00', activity: 'Villa Seminyak (Split Bill Grup)', cost: 1800000, payMode: 'split' },
                      { id: 'it_b3', day: 1, time: '19:30', activity: 'Makan Malam Bebek Tepi Sawah', cost: 600000, payMode: 'split' },
                      { id: 'it_b4', day: 2, time: '10:00', activity: 'Sewa Motor & Bensin', cost: 150000, payMode: 'personal' },
                    ],
                  },
                ];
                setPlans(fallback);
                setActiveId(fallback[0].id);
              }
            })
            .catch(() => { }),
          fetch('/api/friends', { headers })
            .then((r) => r.json())
            .then((d) => {
              if (!active) return;
              if (d?.ok) {
                const nextGrp = { groups: d.groups || [], friends: d.friends || [] };
                setGroupsData(nextGrp);
                localStorage.setItem('catatstruk_groups_v1', JSON.stringify(nextGrp));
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
  }, []);

  const persistPlans = (next) => {
    setPlans(next);
    try {
      localStorage.setItem(getStorageKey(), JSON.stringify(next));
      const authRaw = localStorage.getItem('catatstruk_auth_v1');
      const auth = authRaw ? JSON.parse(authRaw) : null;
      const headers = {
        'Content-Type': 'application/json',
        ...(auth?.token ? { Authorization: `Bearer ${auth.token}` } : {}),
      };
      fetch('/api/itineraries', {
        method: 'PUT',
        headers,
        body: JSON.stringify({ itineraries: next }),
      }).catch(() => { });
    } catch { }
  };

  const upcomingPlans = plans.filter((p) => !isItineraryExpired(p));
  const pastPlans = plans.filter((p) => isItineraryExpired(p));
  const currentTabPlans = activeTab === 'past' ? pastPlans : upcomingPlans;
  const isReadOnly = activeTab === 'past';
  const activePlan = currentTabPlans.find((p) => p.id === activeId) || currentTabPlans[0] || null;

  const handleNewPlan = () => {
    const nextPlan = {
      id: `itin_${Date.now()}`,
      title: `Rencana #${plans.length + 1}`,
      limit: 2000000,
      items: [],
    };
    const next = [...plans, nextPlan];
    persistPlans(next);
    setActiveTab('upcoming');
    setActiveId(nextPlan.id);
  };

  const handleDeletePlan = () => {
    if (!activePlan) return;
    setConfirmState({
      title: lang === 'en' ? 'Delete Itinerary?' : 'Hapus Rencana Perjalanan?',
      message: lang === 'en'
        ? `Are you sure you want to delete "${activePlan.title || 'this plan'}" and all its agenda items?`
        : `Apakah Anda yakin ingin menghapus "${activePlan.title || 'rencana ini'}" beserta seluruh agendanya?`,
      onConfirm: () => {
        const next = plans.filter((p) => p.id !== activePlan.id);
        persistPlans(next);
        const remainingInTab = next.filter((p) => (activeTab === 'past' ? isItineraryExpired(p) : !isItineraryExpired(p)));
        setActiveId(remainingInTab[0]?.id || '');
        setConfirmState(null);
      },
    });
  };

  const updateActivePlan = (patch) => {
    if (!activePlan) return;
    persistPlans(plans.map((p) => (p.id === activePlan.id ? { ...p, ...patch } : p)));
  };

  const getNextSuggestedTime = (dayItems = []) => {
    const times = (Array.isArray(dayItems) ? dayItems : [])
      .map((x) => String(x?.time || '').trim())
      .filter((t) => /^\d{2}:\d{2}$/.test(t))
      .sort();
    if (times.length === 0) return '09:00';
    const last = times[times.length - 1];
    const [h, m] = last.split(':').map((n) => parseInt(n, 10) || 0);
    if (h >= 23) return '23:59';
    return `${String(h + 1).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };

  const handleAddAgenda = (e) => {
    e.preventDefault();
    if (!activePlan || !activity.trim()) return;
    const cost = Math.max(0, parseInt(String(costText).replace(/[^\d]/g, ''), 10) || 0);
    const newItem = {
      id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      day: Math.max(1, Number(day) || 1),
      time: time || '09:00',
      activity: activity.trim(),
      cost,
      payMode: payMode === 'split' ? 'split' : 'personal',
    };
    updateActivePlan({ items: [...(activePlan.items || []), newItem] });
    setActivity('');
    setCostText('');
    setAddingDayNum(null);
  };

  const handleDeleteItem = (itemId) => {
    if (!activePlan) return;
    const targetItem = (activePlan.items || []).find((i) => i.id === itemId);
    setConfirmState({
      title: lang === 'en' ? 'Delete Agenda Item?' : 'Hapus Agenda?',
      message: lang === 'en'
        ? `Are you sure you want to delete "${targetItem?.activity || 'this agenda'}"?`
        : `Apakah Anda yakin ingin menghapus agenda "${targetItem?.activity || 'ini'}"?`,
      onConfirm: () => {
        updateActivePlan({ items: (activePlan.items || []).filter((i) => i.id !== itemId) });
        setConfirmState(null);
      },
    });
  };

  const handleConfirmMatch = (itemId) => {
    if (!activePlan) return;
    const nextItems = (activePlan.items || []).map((it) => {
      if (it.id !== itemId) return it;
      if (it.confirmed === 'match') {
        const { confirmed, actualCost, ...rest } = it;
        return rest;
      }
      return { ...it, confirmed: 'match', actualCost: Number(it.cost) || 0 };
    });
    updateActivePlan({ items: nextItems });
    if (editingActualId === itemId) setEditingActualId('');
  };

  const handleSaveActual = (itemId) => {
    if (!activePlan) return;
    const val = Math.max(0, parseInt(String(editingActualText).replace(/[^\d]/g, ''), 10) || 0);
    const nextName = String(editingActualName || '').trim();
    const nextItems = (activePlan.items || []).map((it) =>
      it.id === itemId
        ? { ...it, activity: nextName || it.activity, confirmed: 'edited', actualCost: val }
        : it
    );
    updateActivePlan({ items: nextItems });
    setEditingActualId('');
    setEditingActualName('');
    setEditingActualText('');
  };

  const planCurrency = resolvePlanCurrency(activePlan);
  const curMeta = getCurrencyMeta(planCurrency);
  const fmtMoney = (n) => formatItineraryMoney(n, planCurrency);

  const limit = Math.max(0, Number(activePlan?.limit) || 0);
  const allItems = activePlan?.items || [];
  const plannedTotal = allItems.reduce((s, it) => s + (Number(it.cost) || 0), 0);
  const personalPlanned = allItems.filter((it) => it.payMode !== 'split').reduce((s, it) => s + (Number(it.cost) || 0), 0);
  const splitPlanned = allItems.filter((it) => it.payMode === 'split').reduce((s, it) => s + (Number(it.cost) || 0), 0);
  const groupMembersCount = activePlan?.groupName
    ? groupsData.friends.filter((f) => (f.groupName || 'Umum') === activePlan.groupName).length + 1
    : 1;
  const splitPerPerson = groupMembersCount > 1 ? Math.round(splitPlanned / groupMembersCount) : splitPlanned;
  const linkedTxs = activePlan
    ? transactions.filter((t) => t.status !== 'outstanding' && t.itineraryId === activePlan.id)
    : [];
  const linkedOutstandingTxs = activePlan
    ? transactions.filter((t) => t.status === 'outstanding' && t.itineraryId === activePlan.id)
    : [];
  const linkedReceiptsTotal = linkedTxs.reduce((s, t) => s + (Number(t.total) || 0), 0);
  const incomingSplitTotal = linkedOutstandingTxs.reduce((s, t) => s + (Number(t.total) || 0), 0);
  const personalConfirmedActual = computeConfirmedAgendaActual(allItems.filter((it) => it.payMode !== 'split'));
  const splitConfirmedActual = computeConfirmedAgendaActual(allItems.filter((it) => it.payMode === 'split'));
  const confirmedAgendaTotal = personalConfirmedActual + splitConfirmedActual;
  const actualSpent = linkedReceiptsTotal + confirmedAgendaTotal;
  const remaining = limit > 0 ? limit - actualSpent : 0;
  const effectiveUsed = actualSpent;
  const pct = limit > 0 ? Math.round((effectiveUsed / limit) * 100) : 0;

  const handleOutstandingAction = async (txId, action) => {
    try {
      const authRaw = localStorage.getItem('catatstruk_auth_v1');
      const auth = authRaw ? JSON.parse(authRaw) : null;
      if (!auth?.token) return;
      const method = action === 'accept' ? 'PATCH' : 'DELETE';
      const url = action === 'accept' ? '/api/transactions' : `/api/transactions?id=${encodeURIComponent(txId)}`;
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` },
        body: action === 'accept' ? JSON.stringify({ id: txId, action: 'accept_outstanding' }) : undefined,
      });
      if (res.ok) {
        setTransactions((prev) =>
          action === 'accept'
            ? prev.map((t) => (t.id === txId ? { ...t, status: 'expense' } : t))
            : prev.filter((t) => t.id !== txId)
        );
      }
    } catch { }
  };

  // Group agenda per hari
  const dayMap = new Map();
  (activePlan?.items || []).forEach((it) => {
    const d = Math.max(1, Number(it.day) || 1);
    if (!dayMap.has(d)) dayMap.set(d, []);
    dayMap.get(d).push(it);
  });
  const sortedDays = Array.from(dayMap.keys()).sort((a, b) => a - b);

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
          <span className="auth-badge">{t.itinBadge}</span>
          <h2>{t.itinHeading}</h2>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ minWidth: '185px' }}>
            <CustomSelect
              value={activeTab}
              onChange={(val) => {
                setActiveTab(val);
                setSelectedDay('all');
                setEditingActualId('');
                setAddingDayNum(null);
                const list = val === 'past' ? pastPlans : upcomingPlans;
                if (list[0]) setActiveId(list[0].id);
              }}
              ariaLabel={lang === 'en' ? 'Itinerary Filter' : 'Filter Rencana Perjalanan'}
              options={[
                { value: 'upcoming', label: `🗓️ ${t.itinTabUpcoming || 'Upcoming'} (${upcomingPlans.length})` },
                { value: 'past', label: `📁 ${t.itinTabPast || 'Past'} (${pastPlans.length})` },
              ]}
            />
          </div>
          <button type="button" className="btn btn-primary" onClick={handleNewPlan}>{t.itinNewPlan}</button>
        </div>
      </div>

      {!activePlan ? (
        <section className="card" style={{ textAlign: 'center', padding: '28px 18px' }}>
          <p className="muted" style={{ margin: '0 0 12px', fontSize: '0.88rem' }}>
            {isReadOnly ? (t.itinEmptyPast || 'No past trips yet.') : (t.itinEmptyUpcoming || 'No upcoming trips planned yet.')}
          </p>
          {!isReadOnly && (
            <button type="button" className="btn btn-primary" onClick={handleNewPlan}>
              {t.itinNewPlan}
            </button>
          )}
        </section>
      ) : (
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="itinerary-plan-bar" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'nowrap' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <CustomSelect
                value={activePlan.id}
                onChange={(val) => { setActiveId(val); setSelectedDay('all'); setEditingActualId(''); setAddingDayNum(null); }}
                ariaLabel="Pilih Rencana"
                options={currentTabPlans.map((p) => ({
                  value: p.id,
                  label: p.title || 'Plan',
                }))}
              />
            </div>
            {!isReadOnly && (
              <button
                type="button"
                className="btn btn-danger-outline"
                onClick={handleDeletePlan}
                title={t.itinDelete || 'Hapus Rencana'}
                aria-label={t.itinDelete || 'Hapus Rencana'}
                style={{
                  width: '40px',
                  height: '40px',
                  padding: 0,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  color: '#dc2626',
                  borderColor: 'rgba(220, 38, 38, 0.35)',
                  background: 'rgba(239, 68, 68, 0.08)',
                }}
              >
                <TrashIcon size={17} />
              </button>
            )}
          </div>

          {isReadOnly && (
            <div
              role="note"
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px',
                padding: '9px 12px',
                borderRadius: '10px',
                background: '#fffbeb',
                border: '1px solid #fcd34d',
                color: '#92400e',
                fontSize: '0.8rem',
                lineHeight: 1.45,
              }}
            >
              <span aria-hidden="true">🔒</span>
              <span>{t.itinPastReadOnly}</span>
            </div>
          )}

          {!isReadOnly && pastPlans.length > 0 && (
            <div
              role="note"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 12px',
                borderRadius: '10px',
                background: '#fffbeb',
                border: '1px solid #fcd34d',
                color: '#92400e',
                fontSize: '0.78rem',
                lineHeight: 1.4,
              }}
            >
              <span aria-hidden="true">⚠️</span>
              <span><strong>{pastPlans.length}</strong> {t.itinExpiredNotice}</span>
            </div>
          )}

          <div className="form-grid" style={isReadOnly ? { pointerEvents: 'none', opacity: 0.78 } : undefined}>
            <div className="field" style={{ gridColumn: '1 / -1' }}>
              <label>{t.itinNameLbl}</label>
              <input
                type="text"
                value={activePlan?.title || ''}
                onChange={(e) => updateActivePlan({ title: e.target.value })}
                placeholder="e.g. Bandung Trip / Bali"
              />
            </div>
            {(() => {
              const parsedDates = parseItineraryDateRange(activePlan);
              return (
                <>
                  <div className="field">
                    <label>{lang === 'en' ? 'Start Date' : 'Tanggal Mulai'}</label>
                    <CustomDatePicker
                      id="itin-start-date"
                      value={activePlan?.startDate || parsedDates.startDate}
                      placeholder={lang === 'en' ? 'Start date' : 'Pilih tgl mulai'}
                      ariaLabel={lang === 'en' ? 'Start Date' : 'Tanggal Mulai'}
                      onChange={(val) => {
                        const nextEnd = activePlan?.endDate && val && activePlan.endDate < val ? val : (activePlan?.endDate || parsedDates.endDate || val);
                        updateActivePlan({ startDate: val, endDate: nextEnd });
                      }}
                    />
                  </div>
                  <div className="field">
                    <label>{lang === 'en' ? 'End Date' : 'Tanggal Selesai'}</label>
                    <CustomDatePicker
                      id="itin-end-date"
                      value={activePlan?.endDate || parsedDates.endDate}
                      minDate={activePlan?.startDate || parsedDates.startDate || undefined}
                      placeholder={lang === 'en' ? 'End date' : 'Pilih tgl selesai'}
                      ariaLabel={lang === 'en' ? 'End Date' : 'Tanggal Selesai'}
                      onChange={(val) => updateActivePlan({ endDate: val })}
                    />
                  </div>
                </>
              );
            })()}
            <div className="field" style={{ gridColumn: '1 / -1' }}>
              <label>{lang === 'en' ? `Budget Limit (${planCurrency})` : `Batas Anggaran (${planCurrency})`}</label>
              <div className="currency-input">
                <span className="currency-prefix">{curMeta.symbol.trim()}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={limit > 0 ? limit.toLocaleString(curMeta.locale) : ''}
                  onChange={(e) => {
                    const num = Math.max(0, parseInt(e.target.value.replace(/[^\d]/g, ''), 10) || 0);
                    updateActivePlan({ limit: num });
                  }}
                  placeholder="2.000.000"
                />
              </div>
            </div>
            <div className="field" style={{ gridColumn: '1 / -1' }}>
              <label>💱 {lang === 'en' ? 'Destination Currency' : 'Mata Uang Negara Tujuan'}</label>
              <CustomSelect
                value={planCurrency}
                onChange={(val) => {
                  const nextItems = (activePlan?.items || []).map((it) => ({ ...it, currency: val }));
                  updateActivePlan({ currency: val, items: nextItems });
                }}
                options={ITINERARY_CURRENCIES.map((c) => ({ value: c.code, label: c.label }))}
              />
            </div>
            {groupsData.groups.length > 0 && (
              <div className="field full" style={{ gridColumn: '1 / -1' }}>
                <label>👥 {lang === 'en' ? 'Linked Group (Optional)' : 'Terkait Grup (Opsional)'}</label>
                <CustomSelect
                  value={activePlan?.groupName || ''}
                  onChange={(val) => updateActivePlan({ groupName: val })}
                  options={[
                    { value: '', label: `— ${lang === 'en' ? 'Personal / No Group' : 'Pribadi / Tanpa Grup'} —` },
                    ...groupsData.groups.map((g) => ({ value: g, label: g })),
                  ]}
                />
                {activePlan?.groupName && (
                  <small className="muted" style={{ display: 'block', marginTop: '4px' }}>
                    {lang === 'en' ? 'Members:' : 'Anggota:'}{' '}
                    {groupsData.friends
                      .filter((f) => (f.groupName || 'Umum') === activePlan.groupName)
                      .map((f) => `@${f.username}`)
                      .join(', ') || '-'}
                  </small>
                )}
              </div>
            )}
          </div>

          <div className="itinerary-budget-box">
            <div className="itinerary-stats-row">
              <div className="itin-stat-cell">
                <span>{t.itinMaxBudget}</span>
                <strong>{limit > 0 ? fmtMoney(limit) : '-'}</strong>
              </div>
              <div className="itin-stat-cell">
                <span>{t.itinUsedReceipts}</span>
                <strong>{fmtMoney(actualSpent)}</strong>
              </div>
              <div className="itin-stat-cell">
                <span>{t.itinRemaining}</span>
                <strong className={limit > 0 && remaining < 0 ? 'over-limit' : ''}>
                  {limit > 0 ? `${remaining < 0 ? '-' : ''}${fmtMoney(Math.abs(remaining))}` : '-'}
                </strong>
              </div>
            </div>
            <div className="itinerary-budget-top">
              <span>{t.itinPlannedTotal}</span>
              <strong>{limit > 0 ? `${fmtMoney(plannedTotal)} / ${fmtMoney(limit)}` : fmtMoney(plannedTotal)}</strong>
            </div>
            <div className="itin-split-summary-row">
              <div className="itin-split-pill personal">
                <span>👤 {lang === 'en' ? 'Personal Pay' : 'Bayar Sendiri'}</span>
                <strong>{fmtMoney(personalConfirmedActual > 0 ? personalConfirmedActual : personalPlanned)}</strong>
                <small className="muted" style={{ fontSize: '0.7rem' }}>
                  {lang === 'en' ? `Plan: ${fmtMoney(personalPlanned)}` : `Plan: ${fmtMoney(personalPlanned)} • Aktual: ${fmtMoney(personalConfirmedActual)}`}
                </small>
              </div>
              <div className="itin-split-pill split">
                <span>👥 {lang === 'en' ? 'Split Bill' : 'Split Bill'}{groupMembersCount > 1 ? ` (${groupMembersCount} org)` : ''}</span>
                <strong>{fmtMoney(splitConfirmedActual + incomingSplitTotal)}</strong>
                <small className="muted" style={{ fontSize: '0.7rem' }}>
                  {splitConfirmedActual + incomingSplitTotal > 0
                    ? (lang === 'en'
                      ? `${groupMembersCount > 1 ? `${fmtMoney(Math.round((splitConfirmedActual + incomingSplitTotal) / groupMembersCount))}/person • ` : ''}Bills: ${fmtMoney(incomingSplitTotal)}`
                      : `${groupMembersCount > 1 ? `${fmtMoney(Math.round((splitConfirmedActual + incomingSplitTotal) / groupMembersCount))}/org • ` : ''}Tagihan Masuk: ${fmtMoney(incomingSplitTotal)}`)
                    : (lang === 'en' ? 'Waiting for split bill (0)' : 'Belum ada tagihan masuk (0)')}
                </small>
              </div>
            </div>
            <div className="itinerary-progress-track">
              <div
                className={`itinerary-progress-fill${limit > 0 && effectiveUsed > limit ? ' danger' : limit > 0 && pct >= 80 ? ' warn' : ''}`}
                style={{ width: `${Math.min(100, pct)}%` }}
              />
            </div>
            {limit > 0 && effectiveUsed > limit && (
              <div className="itinerary-limit-warning danger">
                🚨 Melebihi Limit! Pengeluaran aktual melewati batas sebesar {fmtMoney(effectiveUsed - limit)} ({pct}%).
              </div>
            )}
            {limit > 0 && effectiveUsed <= limit && pct >= 80 && (
              <div className="itinerary-limit-warning warn">
                ⚠️ Mendekati Limit! Sudah mencapai {pct}% dari batas (sisa {fmtMoney(limit - effectiveUsed)}).
              </div>
            )}
          </div>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div className="card-header" style={{ marginBottom: 0 }}>
            <h3>{t.itinTimelineHeading}</h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="muted" style={{ fontSize: '0.8rem' }}>{(activePlan?.items || []).length} items</span>
              {!isReadOnly && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '4px 10px', fontSize: '0.76rem' }}
                  onClick={() => {
                    const existingExtra = extraDaysByPlan[activePlan.id] || [];
                    const allDayNums = [...sortedDays, ...existingExtra];
                    const nextDay = allDayNums.length > 0 ? Math.max(...allDayNums) + 1 : 1;
                    setExtraDaysByPlan((prev) => ({
                      ...prev,
                      [activePlan.id]: Array.from(new Set([...(prev[activePlan.id] || []), nextDay])),
                    }));
                    setDay(nextDay);
                    setAddingDayNum(nextDay);
                    setSelectedDay('all');
                  }}
                >
                  + {lang === 'en' ? 'Add Day' : 'Tambah Hari'}
                </button>
              )}
            </div>
          </div>

          {(() => {
            const extraForPlan = extraDaysByPlan[activePlan.id] || [];
            const displayDays = Array.from(new Set([...sortedDays, ...extraForPlan])).sort((a, b) => a - b);
            if (displayDays.length === 0) {
              return (
                <div className="itinerary-empty" style={{ display: 'grid', gap: '10px', justifyItems: 'center' }}>
                  <span>{t.itinEmpty}</span>
                  {!isReadOnly && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ fontSize: '0.8rem', padding: '7px 14px' }}
                      onClick={() => {
                        setExtraDaysByPlan((prev) => ({ ...prev, [activePlan.id]: [1] }));
                        setDay(1);
                        setAddingDayNum(1);
                      }}
                    >
                      + {lang === 'en' ? 'Add Day 1 Agenda' : 'Tambah Agenda Hari 1'}
                    </button>
                  )}
                </div>
              );
            }
            return (
            <>
              <div className="dash-itin-day-tabs" role="tablist">
                <button
                  type="button"
                  className={`dash-itin-day-tab${selectedDay === 'all' ? ' active' : ''}`}
                  onClick={() => setSelectedDay('all')}
                >
                  {lang === 'en' ? 'All Days' : 'Semua Hari'}
                </button>
                {displayDays.map((dNum) => (
                  <button
                    key={dNum}
                    type="button"
                    className={`dash-itin-day-tab${selectedDay === dNum ? ' active' : ''}`}
                    onClick={() => setSelectedDay(dNum)}
                  >
                    {lang === 'en' ? `Day ${dNum}` : `Hari ${dNum}`}
                  </button>
                ))}
              </div>
              <div className="itinerary-timeline">
                {(selectedDay === 'all' ? displayDays : displayDays.filter((d) => d === selectedDay)).map((dNum) => {
                  const items = (dayMap.get(dNum) || []).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
                  const sub = items.reduce((s, it) => s + (Number(it.cost) || 0), 0);
                  const isAddingThisDay = !isReadOnly && addingDayNum === dNum;
                  return (
                    <div key={dNum} className="itin-day-group">
                      <div className="itin-day-header">
                        <span className="itin-day-pill">{lang === 'en' ? `Day ${dNum}` : `Hari ${dNum}`}</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span className="itin-day-subtotal">Subtotal: <strong>{fmtMoney(sub)}</strong></span>
                          {!isReadOnly && (
                            <button
                              type="button"
                              className="btn btn-primary"
                              style={{ padding: '3px 9px', fontSize: '0.76rem', borderRadius: '8px', lineHeight: 1.2 }}
                              title={lang === 'en' ? `Add agenda to Day ${dNum}` : `Tambah agenda ke Hari ${dNum}`}
                              onClick={() => {
                                if (addingDayNum === dNum) {
                                  setAddingDayNum(null);
                                } else {
                                  setDay(dNum);
                                  setTime(getNextSuggestedTime(items));
                                  setActivity('');
                                  setCostText('');
                                  setPayMode('personal');
                                  setAddingDayNum(dNum);
                                }
                              }}
                            >
                              {isAddingThisDay ? '×' : '+'}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="itin-day-rows">
                        {items.length === 0 && !isAddingThisDay && (
                          <p className="muted" style={{ fontSize: '0.78rem', margin: '4px 0' }}>
                            {lang === 'en' ? 'No agenda yet. Click "+" above to add.' : 'Belum ada agenda. Klik tombol "+" di kanan atas untuk menambah.'}
                          </p>
                        )}
                        {items.map((it) => {
                          const isEditing = editingActualId === it.id;
                          const matchedBills = [...linkedOutstandingTxs, ...linkedTxs].filter((tx) => {
                            if (tx.itineraryItemId && tx.itineraryItemId === it.id) return true;
                            const act = String(it.activity || '').trim().toLowerCase();
                            const hay = `${tx.merchant || ''} ${tx.notes || ''}`.toLowerCase();
                            return act.length >= 4 && hay.includes(act);
                          });
                          const matchedBillsTotal = matchedBills.reduce((s, tx) => s + (Number(tx.total) || 0), 0);
                          const actualVal = it.confirmed === 'edited'
                            ? Number(it.actualCost) || 0
                            : (it.confirmed === 'match' ? Number(it.cost) || 0 : (matchedBillsTotal > 0 ? matchedBillsTotal : null));
                          const displayPlanAmt = Number(it.cost) || 0;
                          return (
                            <div key={it.id} className="itin-row">
                              <div className="itin-time-col">
                                <span className="itin-time-badge">{it.time || '00:00'}</span>
                                <span className="itin-dot" aria-hidden="true" />
                              </div>
                              <div className="itin-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '8px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                                  <div className="itin-card-info">
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                      <strong>{it.activity}</strong>
                                      <span className={`itin-mode-tag ${it.payMode === 'split' ? 'split' : 'personal'}`}>
                                        {it.payMode === 'split'
                                          ? `👥 Split Bill${groupMembersCount > 1 && it.cost > 0 ? ` (${fmtMoney(Math.round(it.cost / groupMembersCount))}/org)` : ''}`
                                          : `👤 ${lang === 'en' ? 'Personal' : 'Bayar Sendiri'}`}
                                      </span>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '2px' }}>
                                      <span className="itin-cost">
                                        {it.payMode === 'split' && displayPlanAmt === 0 && matchedBillsTotal === 0
                                          ? (lang === 'en' ? 'No amount yet (0)' : 'Belum ada nominal (0)')
                                          : `Plan: ${fmtMoney(displayPlanAmt)}`}
                                      </span>
                                      {actualVal !== null && (
                                        <span className={`itin-actual-badge ${it.confirmed === 'edited' || matchedBillsTotal > 0 ? 'is-edited' : 'is-match'}`}>
                                          {it.confirmed === 'match'
                                            ? `✓ ${lang === 'en' ? 'Matches Plan' : 'Sesuai Plan'}`
                                            : matchedBillsTotal > 0 && !it.confirmed
                                              ? `👥 ${lang === 'en' ? 'Split Bill' : 'Tagihan Masuk'}: ${fmtMoney(matchedBillsTotal)}`
                                              : `✓ ${lang === 'en' ? 'Actual' : 'Aktual'}: ${fmtMoney(actualVal)}`}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  {!isReadOnly && (
                                  <button type="button" className="btn-del-itin-item app-icon-btn is-delete" onClick={() => handleDeleteItem(it.id)} title="Hapus agenda">
                                    <TrashIcon size={15} />
                                  </button>
                                  )}
                                </div>
                                {!isReadOnly && (isEditing ? (
                                  <div className="itin-actual-edit-row" style={{ flexWrap: 'wrap' }}>
                                    <input
                                      type="text"
                                      style={{ flex: '1 1 200px' }}
                                      value={editingActualName}
                                      onChange={(e) => setEditingActualName(e.target.value)}
                                      placeholder={lang === 'en' ? 'Activity / item name...' : 'Nama agenda / item...'}
                                    />
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      style={{ flex: '1 1 130px' }}
                                      value={editingActualText}
                                      onChange={(e) => {
                                        const n = Math.max(0, parseInt(e.target.value.replace(/[^\d]/g, ''), 10) || 0);
                                        setEditingActualText(formatItineraryMoney(n, planCurrency));
                                      }}
                                      placeholder={fmtMoney(it.cost || 0)}
                                      autoFocus
                                    />
                                    <button type="button" className="btn btn-primary" style={{ padding: '6px 12px', fontSize: '0.78rem' }} onClick={() => handleSaveActual(it.id)}>
                                      {lang === 'en' ? 'Save' : 'Simpan'}
                                    </button>
                                    <button type="button" className="btn btn-secondary" style={{ padding: '6px 10px', fontSize: '0.78rem' }} onClick={() => setEditingActualId('')}>
                                      {lang === 'en' ? 'Cancel' : 'Batal'}
                                    </button>
                                  </div>
                                ) : (
                                  <div className="itin-confirm-actions">
                                    <button
                                      type="button"
                                      className={`itin-confirm-btn${it.confirmed === 'match' ? ' active' : ''}`}
                                      onClick={() => handleConfirmMatch(it.id)}
                                    >
                                      ✓ {lang === 'en' ? 'Matches Plan' : 'Sesuai Plan'}
                                    </button>
                                    <button
                                      type="button"
                                      className={`itin-confirm-btn edit${it.confirmed === 'edited' ? ' active' : ''}`}
                                      onClick={() => {
                                        setEditingActualId(it.id);
                                        setEditingActualName(it.activity || '');
                                        const seedVal = it.confirmed === 'edited' ? Number(it.actualCost) || 0 : Number(it.cost) || 0;
                                        setEditingActualText(formatItineraryMoney(seedVal, planCurrency));
                                      }}
                                    >
                                      ✎ {lang === 'en' ? 'Edit Actual' : 'Ubah Aktual'}
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })}

                        {/* Inline Add Row di paling bawah hari ini — tampil menyatu seperti item agenda */}
                        {isAddingThisDay && (
                          <form
                            className="itin-row"
                            onSubmit={(e) => {
                              setDay(dNum);
                              handleAddAgenda(e);
                            }}
                          >
                            <div className="itin-time-col" style={{ minWidth: '112px' }}>
                              <input
                                type="time"
                                value={time}
                                onChange={(e) => setTime(e.target.value)}
                                required
                                aria-label={t.itinTimeLbl}
                                style={{
                                  width: '100px',
                                  padding: '4px 6px',
                                  fontSize: '0.78rem',
                                  fontWeight: 700,
                                  borderRadius: '8px',
                                  border: '1px solid var(--primary)',
                                  background: 'var(--surface)',
                                  color: 'var(--primary)',
                                }}
                              />
                              <span className="itin-dot" aria-hidden="true" style={{ background: 'var(--primary)' }} />
                            </div>
                            <div
                              className="itin-card"
                              style={{
                                flexDirection: 'column',
                                alignItems: 'stretch',
                                gap: '8px',
                                borderColor: 'rgba(13, 148, 136, 0.45)',
                                background: 'rgba(13, 148, 136, 0.04)',
                              }}
                            >
                              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                                <input
                                  type="text"
                                  value={activity}
                                  onChange={(e) => setActivity(e.target.value)}
                                  placeholder={lang === 'en' ? 'Activity / place name...' : 'Nama aktivitas / lokasi...'}
                                  required
                                  autoFocus
                                  style={{
                                    flex: '1 1 180px',
                                    padding: '7px 10px',
                                    fontSize: '0.86rem',
                                    fontWeight: 600,
                                    borderRadius: '9px',
                                    border: '1px solid var(--border)',
                                    background: 'var(--surface)',
                                  }}
                                />
                                <div style={{ minWidth: '160px' }}>
                                  <CustomSelect
                                    value={payMode}
                                    onChange={(val) => setPayMode(val)}
                                    ariaLabel={lang === 'en' ? 'Payment Mode' : 'Tipe Pembayaran'}
                                    options={[
                                      { value: 'personal', label: `👤 ${lang === 'en' ? 'Personal' : 'Bayar Sendiri'}` },
                                      { value: 'split', label: '👥 Split Bill' },
                                    ]}
                                  />
                                </div>
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                  <span className="muted" style={{ fontSize: '0.78rem', fontWeight: 600 }}>Plan:</span>
                                  <div className="currency-input" style={{ width: '150px' }}>
                                    <span className="currency-prefix">{curMeta.symbol.trim()}</span>
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      value={costText}
                                      onChange={(e) => {
                                        const num = Math.max(0, parseInt(e.target.value.replace(/[^\d]/g, ''), 10) || 0);
                                        setCostText(num > 0 ? num.toLocaleString(curMeta.locale) : '');
                                      }}
                                      placeholder="0"
                                      style={{ padding: '5px 8px 5px 28px', fontSize: '0.82rem' }}
                                    />
                                  </div>
                                </div>
                                <div style={{ display: 'flex', gap: '6px' }}>
                                  <button type="button" className="btn btn-ghost" style={{ padding: '5px 10px', fontSize: '0.76rem' }} onClick={() => setAddingDayNum(null)}>
                                    {lang === 'en' ? 'Cancel' : 'Batal'}
                                  </button>
                                  <button type="submit" className="btn btn-primary" style={{ padding: '5px 12px', fontSize: '0.76rem' }}>
                                    ✓ {lang === 'en' ? 'Save' : 'Simpan'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          </form>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
            );
          })()}

          {linkedOutstandingTxs.length > 0 && (
            <div className="itinerary-linked-txs" style={{ borderColor: 'rgba(245, 158, 11, 0.45)', background: 'rgba(245, 158, 11, 0.06)' }}>
              <div className="itin-linked-head">
                <strong>👥 {lang === 'en' ? `Incoming Split Bills (${linkedOutstandingTxs.length})` : `Tagihan Split Bill Masuk (${linkedOutstandingTxs.length})`}</strong>
                <span>{fmtMoney(incomingSplitTotal)}</span>
              </div>
              <ul className="itin-linked-list">
                {linkedOutstandingTxs.map((tx) => {
                  const sender = String(tx.sharedBy || 'Friend').replace(/^@+/, '');
                  return (
                    <li key={tx.id} style={{ flexDirection: 'column', alignItems: 'stretch', gap: '6px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                        <span>{tx.merchant} ({tx.date}) • @{sender}</span>
                        <strong>{fmtMoney(tx.total)}</strong>
                      </div>
                      <div className="itin-confirm-actions">
                        <button type="button" className="btn btn-primary" style={{ padding: '4px 10px', fontSize: '0.74rem' }} onClick={() => handleOutstandingAction(tx.id, 'accept')}>
                          {lang === 'en' ? 'Accept & Move to Expense' : 'Terima & Masuk Pengeluaran'}
                        </button>
                        <button type="button" className="btn btn-danger-outline" style={{ padding: '4px 10px', fontSize: '0.74rem' }} onClick={() => handleOutstandingAction(tx.id, 'reject')}>
                          {lang === 'en' ? 'Decline' : 'Tolak'}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {linkedTxs.length > 0 && (
            <div className="itinerary-linked-txs">
              <div className="itin-linked-head">
                <strong>🧾 Struk Terhubung ({linkedTxs.length})</strong>
                <span>-{fmtMoney(linkedReceiptsTotal)}</span>
              </div>
              <ul className="itin-linked-list">
                {linkedTxs.map((t) => (
                  <li key={t.id}>
                    <span>{t.merchant} ({t.date})</span>
                    <strong>{fmtMoney(t.total)}</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
          </div>
        </section>
      )}
      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.title}
        message={confirmState?.message}
        confirmLabel={lang === 'en' ? 'Yes, Delete' : 'Ya, Hapus'}
        cancelLabel={lang === 'en' ? 'Cancel' : 'Batal'}
        onConfirm={confirmState?.onConfirm}
        onCancel={() => setConfirmState(null)}
      />
      <LoadingOverlay
        visible={isLoading}
        text={t.navLoading || 'Memuat…'}
        ariaLabel={t.navLoading || 'Memuat'}
      />
    </div>
  );
}
