"use client";
import { useMemo, useState } from "react";
import { C, CHART_PALETTE, COUNTRY_COLOR, NUM, SECTOR_COLOR } from "@/lib/glow-theme";
import {
  type AcctPerf, type PortfolioView, type TradeRow,
} from "@/lib/tabletV2Helpers";
import { Donut, type DonutItem } from "./charts";
import { Chips } from "./ui";

const ACCOUNTS = ['ISA', 'IRP', '연금저축', 'DC형 연금', '일반직투1', '일반직투2'];

const INIT_FORM = () => ({
  trade_date: new Date().toISOString().split('T')[0],
  account: 'ISA', account_transfer: '', transfer_amount: '',
  ticker: '', stock_name: '', sector: '', trade_type: '',
  quantity: '', buy_price: '', sell_price: '', currency: 'KRW', memo: '',
});

const INCOME_TYPES = ['배당금', '이자', '기타'];
const INIT_INCOME = () => ({
  income_date: new Date().toISOString().split('T')[0],
  account: 'ISA', income_type: '배당금', amount: '', ticker: '', stock_name: '', memo: '',
});

const fmtWon = (n: number) => Math.round(n).toLocaleString("ko-KR") + "원";
const TH: React.CSSProperties = { fontSize: 12.5, fontWeight: 600, color: C.ter, textAlign: "right", padding: "9px 0", borderBottom: `1px solid ${C.line}`, whiteSpace: "nowrap" };
const TD: React.CSSProperties = { ...NUM, fontSize: 14.5, fontWeight: 600, textAlign: "right", padding: "10px 0 10px 8px", whiteSpace: "nowrap" };

const LBL: React.CSSProperties = { fontSize: 13, fontWeight: 600, color: C.sec, marginBottom: 5, display: 'block' };
const INP: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box', padding: '9px 12px', borderRadius: 10,
  border: `1px solid ${C.sep}`, background: C.bgGrouped, color: C.label,
  fontSize: 15, fontFamily: 'inherit', outline: 'none',
};

export default function AssetPage({
  view, acctSel, sbOpen, allTrades, accounts, onRefresh,
}: {
  view: PortfolioView;
  acctSel: string;
  sbOpen: boolean;
  allTrades: TradeRow[];
  accounts: AcctPerf[];
  onRefresh: () => void;
}) {
  // ticker → 현재가 맵 (view.rows에서 추출)
  const priceMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of view.rows) m.set(r.stock.code, r.stock.price);
    return m;
  }, [view.rows]);
  const [pieMode, setPieMode] = useState("종목별");
  const [pieActive, setPieActive] = useState<string | null>(null);
  const [showTrades, setShowTrades] = useState(false);
  const [tradesOpen, setTradesOpen] = useState(false);
  const [tradeTap, setTradeTap] = useState<number | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [formTab, setFormTab] = useState<'trade' | 'income'>('trade');
  const [incomeForm, setIncomeForm] = useState(INIT_INCOME());
  const [incomeSaving, setIncomeSaving] = useState(false);
  const setIF = (k: string, v: string) => setIncomeForm(f => ({ ...f, [k]: v }));
  const [editId, setEditId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TradeRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [form, setForm] = useState(INIT_FORM());
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState('');
  const setF = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  const handleSave = async () => {
    setSaving(true); setSaveErr('');
    try {
      const body = {
        trade_date: form.trade_date, account: form.account,
        account_transfer: form.account_transfer || null,
        transfer_amount: form.transfer_amount ? parseFloat(form.transfer_amount) : null,
        ticker: form.ticker || null, stock_name: form.stock_name || null,
        sector: form.sector || null, trade_type: form.trade_type || null,
        quantity: form.quantity ? parseFloat(form.quantity) : null,
        buy_price: form.buy_price ? parseFloat(form.buy_price) : null,
        sell_price: form.sell_price ? parseFloat(form.sell_price) : null,
        currency: form.currency, memo: form.memo || null,
      };
      const res = await fetch('/api/transactions', {
        method: editId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editId ? { id: editId, ...body } : body),
      });
      if (!res.ok) throw new Error(await res.text());
      setShowAddForm(false); setEditId(null); setForm(INIT_FORM()); onRefresh();
    } catch (e: unknown) {
      setSaveErr(e instanceof Error ? e.message : '저장 실패');
    } finally { setSaving(false); }
  };

  const handleDelete = async (t: TradeRow) => {
    if (t.id == null) return;
    setDeleting(true);
    try {
      if (t.type === "현금소득") {
        // 1) cash_income 삭제
        const res = await fetch('/api/cash-income?id=' + t.id, { method: 'DELETE' });
        if (!res.ok) throw new Error(await res.text());
        // 2) 등록 시 더했던 금액만큼 현금성자산 잔액에서 차감
        const cbRes = await fetch('/api/cash-balance');
        const cbData: { account: string; balance: number }[] = await cbRes.json();
        const cur = cbData.find(b => b.account === t.acct);
        await fetch('/api/cash-balance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ account: t.acct, balance: (cur?.balance ?? 0) - (t.transferAmount ?? 0) }),
        });
      } else {
        const res = await fetch('/api/transactions?id=' + t.id, { method: 'DELETE' });
        if (!res.ok) throw new Error(await res.text());
      }
      setDeleteTarget(null); onRefresh();
    } catch (e) { console.error(e); }
    finally { setDeleting(false); }
  };

  const handleIncomeSave = async () => {
    setIncomeSaving(true); setSaveErr('');
    try {
      // 1) cash_income 저장
      const res = await fetch('/api/cash-income', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          income_date: incomeForm.income_date,
          account: incomeForm.account,
          income_type: incomeForm.income_type,
          amount: parseFloat(incomeForm.amount) || 0,
          ticker: incomeForm.ticker || null,
          stock_name: incomeForm.stock_name || null,
          memo: incomeForm.memo || null,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      // 2) 현금성자산 잔액 += amount
      const cbRes = await fetch('/api/cash-balance');
      const cbData: { account: string; balance: number }[] = await cbRes.json();
      const cur = cbData.find(b => b.account === incomeForm.account);
      await fetch('/api/cash-balance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account: incomeForm.account, balance: (cur?.balance ?? 0) + (parseFloat(incomeForm.amount) || 0) }),
      });
      setShowAddForm(false); setIncomeForm(INIT_INCOME()); onRefresh();
    } catch (e: unknown) {
      setSaveErr(e instanceof Error ? e.message : '저장 실패');
    } finally { setIncomeSaving(false); }
  };

  const openEdit = (t: TradeRow) => {
    setForm({
      trade_date: t.date,
      account: t.acct,
      account_transfer: (t.type === '입금' || t.type === '출금') ? t.type : '',
      transfer_amount: t.transferAmount ? String(t.transferAmount) : '',
      ticker: t.ticker || '',
      stock_name: t.stockName !== '-' ? t.stockName : '',
      sector: '', trade_type: (t.type === '매수' || t.type === '매도') ? t.type : '',
      quantity: t.qty ? String(t.qty) : '',
      buy_price: t.buyPrice ? String(t.buyPrice) : '',
      sell_price: t.sellPrice ? String(t.sellPrice) : '',
      currency: 'KRW', memo: '',
    });
    setEditId(t.id ?? null);
    setShowAddForm(true);
  };

  const pieItems: DonutItem[] = useMemo(() => {
    if (pieMode === "종목별") {
      return [
        ...view.rows.map((r, i) => ({ key: r.stock.id, label: r.stock.name, value: r.h.value, color: CHART_PALETTE[i % CHART_PALETTE.length] })),
        ...(view.cash ? [{ key: "CASH", label: "현금성 자산", value: view.cash, color: C.green }] : []),
      ];
    }
    const groupKey = pieMode === "섹터별" ? ("sector" as const) : ("country" as const);
    const colors = pieMode === "섹터별" ? SECTOR_COLOR : COUNTRY_COLOR;
    const map: Record<string, number> = {};
    view.rows.forEach((r) => {
      const g = r.stock[groupKey];
      map[g] = (map[g] || 0) + r.h.value;
    });
    if (view.cash) map["현금"] = (map["현금"] || 0) + view.cash;
    return Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .map(([g, v]) => ({ key: g, label: g, value: v, color: colors[g] || C.gray }));
  }, [view, pieMode]);

  const pieTotal = pieItems.reduce((s, it) => s + it.value, 0) || 1;

  const filteredTrades = useMemo(() => acctSel === "전체" ? allTrades : allTrades.filter((t) => t.acct === acctSel), [allTrades, acctSel]);

  const acctCards = acctSel === "전체" ? accounts : accounts.filter((a) => a.name === acctSel);
  const maxPct = acctCards.length ? Math.max(...acctCards.map((a) => Math.abs(a.pct)), 1) : 1;

  return (
    <>
      <main data-m="pad" style={{ height: "100%", overflowY: "auto", padding: "20px 28px 40px", boxSizing: "border-box" }}>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em", marginBottom: 14 }}>
          자산배분{acctSel !== "전체" ? ` · ${acctSel}` : ""}
        </h1>

        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          {/* 자산 배분: 도넛 + 표 */}
          <section>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>자산 배분</h2>
              <Chips items={["종목별", "섹터별", "국가별"]} value={pieMode} onChange={(m) => { setPieMode(m); setPieActive(null); }} />
            </div>
            <div style={{ background: C.box, borderRadius: 18, padding: 8 }}>
              <div data-m="col" style={{ background: C.card, borderRadius: 14, padding: "20px 22px", display: "flex", gap: 32, alignItems: "center" }}>
                <div data-m="donut" style={{ position: "relative", width: 240, height: 240, flexShrink: 0 }}>
                  <Donut items={pieItems} active={pieActive} size={240}
                    onPick={(key) => setPieActive((p) => (p === key ? null : key))} />
                  <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", textAlign: "center", pointerEvents: "none" }}>
                    <div style={{ maxWidth: 130 }}>
                      <p style={{ margin: 0, fontSize: 12, fontWeight: 600, color: C.ter, lineHeight: 1.3 }}>
                        {pieActive ? pieItems.find((it) => it.key === pieActive)?.label : "총 평가금액"}
                      </p>
                      <p style={{ ...NUM, margin: "3px 0 0", fontSize: 17, fontWeight: 700 }}>
                        {fmtWon(pieActive ? pieItems.find((it) => it.key === pieActive)?.value || 0 : view.totalValue)}
                      </p>
                    </div>
                  </div>
                </div>
                <div style={{ flex: 1, minWidth: 0, width: "100%", maxHeight: 240, overflowY: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
                    <thead>
                      <tr>
                        <th style={{ ...TH, textAlign: "left", width: "46%" }}>{pieMode === "종목별" ? "종목" : pieMode === "섹터별" ? "섹터" : "국가"}</th>
                        <th style={TH}>평가금액</th>
                        <th style={{ ...TH, width: "18%" }}>비중</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pieItems.map((it) => (
                        <tr key={it.key} onClick={() => setPieActive((p) => (p === it.key ? null : it.key))}
                          style={{ cursor: "pointer", opacity: pieActive && pieActive !== it.key ? 0.4 : 1, transition: "opacity .2s" }}>
                          <td style={{ ...TD, textAlign: "left", paddingLeft: 0, overflow: "hidden", textOverflow: "ellipsis" }}>
                            <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", background: it.color, marginRight: 9, verticalAlign: 1 }} />
                            {it.label}
                          </td>
                          <td style={TD}>{fmtWon(it.value)}</td>
                          <td style={TD}>{((it.value / pieTotal) * 100).toFixed(2)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>

          {/* 계좌별 성과: 표 */}
          <section>
            <h2 style={{ margin: "0 0 10px", fontSize: 17, fontWeight: 700, lineHeight: "30px" }}>계좌별 성과</h2>
            <div style={{ background: C.box, borderRadius: 18, padding: 8 }}>
              <div style={{ background: C.card, borderRadius: 14, padding: "8px 22px 10px", overflowX: "auto" }}>
                {acctCards.length === 0 ? (
                  <p style={{ padding: "20px 0", fontSize: 14, color: C.sec, textAlign: "center" }}>계좌 데이터가 없습니다.</p>
                ) : (
                  <table style={{ width: "100%", minWidth: 520, borderCollapse: "collapse" }}>
                    <thead>
                      <tr>
                        <th style={{ ...TH, textAlign: "left" }}>계좌</th>
                        <th style={TH}>평가금액</th>
                        <th style={TH}>투자원금</th>
                        <th style={TH}>평가손익</th>
                        <th style={TH}>수익률</th>
                      </tr>
                    </thead>
                    <tbody>
                      {acctCards.map((a) => {
                        const col = a.pct > 0 ? C.red : a.pct < 0 ? C.blue : C.label;
                        return (
                          <tr key={a.name}>
                            <td style={{ ...TD, textAlign: "left", paddingLeft: 0, fontWeight: 700 }}>{a.name}</td>
                            <td style={TD}>{a.val.replace("₩", "")}원</td>
                            <td style={{ ...TD, color: C.sec }}>{a.inv.replace("₩", "")}원</td>
                            <td style={{ ...TD, color: col }}>{a.gain.replace("₩", "")}원</td>
                            <td style={{ ...TD, color: col }}>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                                <span style={{ width: 54, height: 5, borderRadius: 3, background: C.fill, overflow: "hidden", display: "inline-block" }}>
                                  <span style={{ display: "block", height: "100%", width: `${Math.min(100, (Math.abs(a.pct) / maxPct) * 100)}%`, background: col }} />
                                </span>
                                {a.pct >= 0 ? "+" : ""}{a.pct.toFixed(2)}%
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </section>

          <button onClick={() => setShowTrades(true)}
            style={{ textAlign: "center", background: C.box, borderRadius: 12, padding: 14, fontSize: 15, fontWeight: 700, color: C.label, border: "none", cursor: "pointer", fontFamily: "inherit" }}>
            전체 거래 내역 보기 · {filteredTrades.length}건 ›
          </button>
        </div>
      </main>

      {/* 슬라이드업 거래 내역 시트 */}
      <div onClick={() => setShowTrades(false)}
        style={{
          position: "absolute", inset: 0, background: "rgba(0,0,0,0.25)", zIndex: 90,
          opacity: showTrades ? 1 : 0, pointerEvents: showTrades ? "auto" : "none", transition: "opacity .3s",
        }} />
      <div
        style={{
          position: "absolute", left: 16, right: 16, bottom: 0, zIndex: 100,
          height: "min(680px, calc(100% - 90px))",
          background: C.card, borderRadius: "18px 18px 0 0",
          boxShadow: "0 -10px 50px rgba(0,0,0,0.22)",
          transform: showTrades ? "translateY(0)" : "translateY(105%)",
          transition: "transform .42s cubic-bezier(.32,.72,.25,1)",
          display: "flex", flexDirection: "column",
        }}>
        <div style={{ width: 40, height: 5, borderRadius: 3, background: "rgba(60,60,67,0.25)", margin: "8px auto 0" }} />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 24px 10px" }}>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>전체 거래 내역{acctSel !== "전체" ? ` · ${acctSel}` : ""}</h2>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <button onClick={() => { setEditId(null); setForm(INIT_FORM()); setIncomeForm(INIT_INCOME()); setFormTab('trade'); setShowAddForm(true); }}
              style={{ display: "flex", alignItems: "center", gap: 5, padding: "7px 14px", borderRadius: 10, border: "none", background: C.accent, color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
              <span style={{ fontSize: 16, lineHeight: 1 }}>+</span> 거래 추가
            </button>
            <button onClick={() => setShowTrades(false)}
              style={{ width: 30, height: 30, borderRadius: "50%", border: "none", background: C.fill, color: C.sec, fontSize: 14, fontWeight: 700, cursor: "pointer" }}>✕</button>
          </div>
        </div>
        <div data-m="trow" style={{ display: "grid", gridTemplateColumns: "104px 1fr 110px 58px 64px 104px 60px", gap: 8, padding: "9px 24px", background: C.fill }}>
          {["날짜", "종목", "계좌", "구분", "수량", "단가", ""].map((h) => (
            <span key={h} style={{ fontSize: 12, fontWeight: 600, color: C.sec, textAlign: h === "수량" || h === "단가" ? "right" : "left" }}>{h}</span>
          ))}
        </div>
        <div data-m="tbody" style={{ flex: 1, overflowY: "auto", padding: "0 24px 20px" }}>
          {filteredTrades.map((t, i) => {
            // 매수: 현재가 기반 미실현 손익
            const currPrice = t.ticker ? priceMap.get(t.ticker) ?? 0 : 0;
            const unrealizedPL = t.type === "매수" && t.buyPrice && t.qty && currPrice > 0
              ? (currPrice - t.buyPrice) * t.qty : null;
            const unrealizedRate = unrealizedPL != null && t.buyPrice && t.qty
              ? (unrealizedPL / (t.buyPrice * t.qty)) * 100 : null;
            const isClickable = (t.type === "매도" && t.profitLoss != null) || (t.type === "매수" && unrealizedPL != null);
            return (
            <div key={i} onClick={() => isClickable ? setTradeTap(tradeTap === i ? null : i) : null}
              style={{ cursor: isClickable ? "pointer" : "default" }}>
              <div data-m="trow0" style={{ display: "grid", gridTemplateColumns: "104px 1fr 110px 58px 64px 104px 60px", gap: 8, alignItems: "center", padding: "12px 0", borderTop: i ? `0.5px solid ${C.sep}` : "none" }}>
              <span style={{ ...NUM, fontSize: 14 }}>{t.date}</span>
              <span style={{ fontSize: 14, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.stockName}</span>
              <span style={{ fontSize: 14 }}>{t.acct}</span>
              <span style={{ fontSize: 12, fontWeight: 600, textAlign: "center", padding: "2px 0", borderRadius: 5, color: t.type === "매수" ? C.red : t.type === "매도" ? C.blue : t.type === "입금" ? C.green : t.type === "현금소득" ? C.orange : C.sec, background: t.type === "매수" ? "rgba(255,59,48,0.10)" : t.type === "매도" ? "rgba(0,122,255,0.10)" : t.type === "입금" ? "rgba(52,199,89,0.10)" : t.type === "현금소득" ? "rgba(255,149,0,0.10)" : "rgba(142,142,147,0.10)" }}>{t.type === "현금소득" ? (t.incomeType || "현금소득") : t.type}</span>
              <span style={{ ...NUM, fontSize: 14, textAlign: "right" }}>{t.qty}주</span>
              <span style={{ ...NUM, fontSize: 14, textAlign: "right" }}>{t.unit}</span>
              <div style={{ display: "flex", gap: 4, justifyContent: "flex-end" }}>
                {t.type !== "현금소득" && <button onClick={(e) => { e.stopPropagation(); openEdit(t); }}
                  style={{ width: 26, height: 26, borderRadius: 6, border: "none", background: C.fill, color: C.sec, fontSize: 13, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                  title="수정">✎</button>}
                <button onClick={(e) => { e.stopPropagation(); setDeleteTarget(t); }}
                  style={{ width: 26, height: 26, borderRadius: 6, border: "none", background: "rgba(255,59,48,0.10)", color: C.red, fontSize: 13, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                  title="삭제">✕</button>
              </div>
              </div>
              {tradeTap === i && t.type === "매도" && t.profitLoss != null && (
                <div style={{ display: "flex", gap: 16, padding: "8px 14px 10px", background: C.fill, borderRadius: 8, margin: "4px 0 2px", alignItems: "center" }}>
                  <span style={{ fontSize: 12, color: C.sec }}>매도 손익</span>
                  <span style={{ ...NUM, fontSize: 14, fontWeight: 700, color: (t.profitLoss ?? 0) >= 0 ? C.red : C.blue }}>
                    {(t.profitLoss ?? 0) >= 0 ? "+" : ""}{"₩"}{Math.round(Math.abs(t.profitLoss ?? 0)).toLocaleString("ko-KR")}
                  </span>
                  {t.profitRate != null && (
                    <span style={{ ...NUM, fontSize: 13, fontWeight: 600, color: (t.profitRate ?? 0) >= 0 ? C.red : C.blue }}>
                      ({(t.profitRate ?? 0) >= 0 ? "+" : ""}{(t.profitRate ?? 0).toFixed(2)}%)
                    </span>
                  )}
                </div>
              )}
              {tradeTap === i && t.type === "매수" && unrealizedPL != null && (
                <div style={{ display: "flex", gap: 16, padding: "8px 14px 10px", background: C.fill, borderRadius: 8, margin: "4px 0 2px", alignItems: "center" }}>
                  <span style={{ fontSize: 12, color: C.sec }}>현재 손익</span>
                  <span style={{ ...NUM, fontSize: 14, fontWeight: 700, color: unrealizedPL >= 0 ? C.red : C.blue }}>
                    {unrealizedPL >= 0 ? "+" : ""}{"₩"}{Math.round(Math.abs(unrealizedPL)).toLocaleString("ko-KR")}
                  </span>
                  {unrealizedRate != null && (
                    <span style={{ ...NUM, fontSize: 13, fontWeight: 600, color: unrealizedRate >= 0 ? C.red : C.blue }}>
                      ({unrealizedRate >= 0 ? "+" : ""}{unrealizedRate.toFixed(2)}%)
                    </span>
                  )}
                  <span style={{ fontSize: 12, color: C.ter }}>현재가 ₩{Math.round(currPrice).toLocaleString("ko-KR")}</span>
                </div>
              )}
            </div>
            );
          })}
          {filteredTrades.length === 0 && <p style={{ padding: "18px 0", fontSize: 15, color: C.sec }}>거래 내역이 없습니다.</p>}
        </div>
      </div>

      {/* 삭제 확인 모달 */}
      {deleteTarget !== null && (
        <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center" }}
          onClick={(e) => { if (e.target === e.currentTarget) setDeleteTarget(null); }}>
          <div style={{ background: C.card, borderRadius: 18, padding: "28px 32px", minWidth: 300, boxShadow: "0 20px 60px rgba(0,0,0,0.3)", textAlign: "center" }}>
            <p style={{ margin: "0 0 6px", fontSize: 17, fontWeight: 700 }}>{deleteTarget.type === "현금소득" ? "현금소득 삭제" : "거래 내역 삭제"}</p>
            <p style={{ margin: "0 0 24px", fontSize: 14, color: C.sec }}>
              {deleteTarget.type === "현금소득"
                ? <>삭제하면 복구할 수 없고, {deleteTarget.acct} 예수금에서<br />{Math.round(deleteTarget.transferAmount ?? 0).toLocaleString("ko-KR")}원이 함께 차감됩니다.</>
                : "이 거래를 삭제하면 복구할 수 없습니다."}
            </p>
            <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
              <button onClick={() => setDeleteTarget(null)}
                style={{ padding: "9px 22px", borderRadius: 10, border: "none", background: C.fill, color: C.label, fontSize: 15, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>취소</button>
              <button onClick={() => handleDelete(deleteTarget)} disabled={deleting}
                style={{ padding: "9px 22px", borderRadius: 10, border: "none", background: C.red, color: "#fff", fontSize: 15, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", opacity: deleting ? 0.6 : 1 }}>
                {deleting ? "삭제 중..." : "삭제"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 거래 추가 모달 */}
      {showAddForm && (
        <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}
          onClick={(e) => { if (e.target === e.currentTarget) { setShowAddForm(false); setEditId(null); setForm(INIT_FORM()); setSaveErr(''); } }}>
          <div style={{ background: C.card, borderRadius: 18, width: "100%", maxWidth: 560, maxHeight: "90vh", overflowY: "auto", boxShadow: "0 20px 60px rgba(0,0,0,0.3)" }}>
            <div style={{ padding: "22px 24px 0", borderBottom: `1px solid ${C.sep}` }}>
              <h2 style={{ margin: "0 0 14px", fontSize: 20, fontWeight: 700 }}>{editId ? "거래 수정" : "거래 추가"}</h2>
              {!editId && (
                <div style={{ display: "flex", gap: 4 }}>
                  {([["trade","거래 내역"],["income","현금 소득"]] as const).map(([t,l]) => (
                    <button key={t} onClick={() => setFormTab(t)}
                      style={{ padding: "7px 18px", borderRadius: "8px 8px 0 0", border: "none", fontSize: 14, fontWeight: formTab === t ? 700 : 500,
                        background: formTab === t ? C.card : "transparent", color: formTab === t ? C.label : C.sec, cursor: "pointer", fontFamily: "inherit" }}>
                      {l}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {(formTab === "trade" || editId) ? (
              <div data-m="stack" style={{ padding: "20px 24px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px 20px" }}>
                <div>
                  <label style={LBL}>날짜</label>
                  <input type="date" value={form.trade_date} onChange={e => setF('trade_date', e.target.value)} style={INP} />
                </div>
                <div>
                  <label style={LBL}>계좌</label>
                  <select value={form.account} onChange={e => setF('account', e.target.value)} style={INP}>
                    {ACCOUNTS.map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                </div>
                <div>
                  <label style={LBL}>티커</label>
                  <input type="text" placeholder="예: AAPL" value={form.ticker} onChange={e => setF('ticker', e.target.value)} style={INP} />
                </div>
                <div>
                  <label style={LBL}>종목명</label>
                  <input type="text" placeholder="예: 애플" value={form.stock_name} onChange={e => setF('stock_name', e.target.value)} style={INP} />
                </div>
                <div>
                  <label style={LBL}>섹터</label>
                  <input type="text" placeholder="예: IT" value={form.sector} onChange={e => setF('sector', e.target.value)} style={INP} />
                </div>
                <div>
                  <label style={LBL}>매수/매도</label>
                  <select value={form.trade_type} onChange={e => setF('trade_type', e.target.value)} style={INP}>
                    <option value="">-</option>
                    <option value="매수">매수</option>
                    <option value="매도">매도</option>
                  </select>
                </div>
                <div>
                  <label style={LBL}>수량</label>
                  <input type="number" placeholder="0" value={form.quantity} onChange={e => setF('quantity', e.target.value)} style={INP} />
                </div>
                <div>
                  <label style={LBL}>매수단가</label>
                  <input type="number" placeholder="0" value={form.buy_price} onChange={e => setF('buy_price', e.target.value)} style={INP} />
                </div>
                <div>
                  <label style={LBL}>매도단가</label>
                  <input type="number" placeholder="0" value={form.sell_price} onChange={e => setF('sell_price', e.target.value)} style={INP} />
                </div>
                <div>
                  <label style={LBL}>입출금</label>
                  <select value={form.account_transfer} onChange={e => setF('account_transfer', e.target.value)} style={INP}>
                    <option value="">-</option>
                    <option value="입금">입금</option>
                    <option value="출금">출금</option>
                  </select>
                </div>
                <div>
                  <label style={LBL}>입출금 금액</label>
                  <input type="number" placeholder="0" value={form.transfer_amount} onChange={e => setF('transfer_amount', e.target.value)} style={INP} />
                </div>
                <div>
                  <label style={LBL}>통화</label>
                  <select value={form.currency} onChange={e => setF('currency', e.target.value)} style={INP}>
                    <option value="KRW">KRW</option>
                    <option value="USD">USD</option>
                  </select>
                </div>
                <div style={{ gridColumn: "1 / -1" }}>
                  <label style={LBL}>메모</label>
                  <input type="text" placeholder="메모 (선택)" value={form.memo} onChange={e => setF('memo', e.target.value)} style={INP} />
                </div>
              </div>
            ) : (
              <div data-m="stack" style={{ padding: "20px 24px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px 20px" }}>
                <div>
                  <label style={LBL}>날짜</label>
                  <input type="date" value={incomeForm.income_date} onChange={e => setIF('income_date', e.target.value)} style={INP} />
                </div>
                <div>
                  <label style={LBL}>금액</label>
                  <input type="number" placeholder="0" value={incomeForm.amount} onChange={e => setIF('amount', e.target.value)} style={INP} />
                </div>
                <div>
                  <label style={LBL}>티커 (선택)</label>
                  <input type="text" placeholder="예: AAPL" value={incomeForm.ticker} onChange={e => setIF('ticker', e.target.value)} style={INP} />
                </div>
                <div>
                  <label style={LBL}>종목명 (선택)</label>
                  <input type="text" placeholder="예: 애플" value={incomeForm.stock_name} onChange={e => setIF('stock_name', e.target.value)} style={INP} />
                </div>
                <div>
                  <label style={LBL}>메모 (선택)</label>
                  <input type="text" placeholder="메모" value={incomeForm.memo} onChange={e => setIF('memo', e.target.value)} style={INP} />
                </div>
                <div>
                  <label style={LBL}>계좌</label>
                  <select value={incomeForm.account} onChange={e => setIF('account', e.target.value)} style={INP}>
                    {ACCOUNTS.map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                </div>
                <div style={{ gridColumn: "1 / -1" }}>
                  <label style={LBL}>소득 종류</label>
                  <select value={incomeForm.income_type} onChange={e => setIF('income_type', e.target.value)} style={INP}>
                    {INCOME_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
              </div>
            )}
            {saveErr && (
              <div style={{ margin: "0 24px", padding: "10px 14px", background: "rgba(255,59,48,0.10)", borderRadius: 8, color: C.red, fontSize: 13, fontWeight: 600 }}>{saveErr}</div>
            )}
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", padding: "16px 24px 22px" }}>
              <button onClick={() => { setShowAddForm(false); setForm(INIT_FORM()); setIncomeForm(INIT_INCOME()); setSaveErr(''); setEditId(null); }}
                style={{ padding: "10px 22px", borderRadius: 10, border: "none", background: C.fill, color: C.label, fontSize: 15, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
                취소
              </button>
              <button onClick={formTab === "income" && !editId ? handleIncomeSave : handleSave} disabled={saving || incomeSaving}
                style={{ padding: "10px 22px", borderRadius: 10, border: "none", background: C.accent, color: "#fff", fontSize: 15, fontWeight: 600, cursor: (saving || incomeSaving) ? "not-allowed" : "pointer", opacity: (saving || incomeSaving) ? 0.6 : 1, fontFamily: "inherit" }}>
                {(saving || incomeSaving) ? "저장 중…" : "저장"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}