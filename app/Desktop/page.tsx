"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import "./glow-tokens.css";
import { C, FONT } from "@/lib/glow-theme";
import { ACCT_LIST, buildView, buildLiveAccts, holdingOf, type MockStock } from "@/lib/tabletV2Helpers";
import { useTabletV2Data } from "@/lib/tabletV2Data";
import { useRealtimePrices, applyRealtimePrice } from "@/lib/useRealtimePrices";
import { loadFavorites, saveFavorites, toggleFav, type FavEntry } from "@/lib/tabletV2Favorites";
import Sidebar from "@/components/Desktop/Sidebar";
import PortfolioPage from "@/components/Desktop/PortfolioPage";
import AssetPage from "@/components/Desktop/AssetPage";
import PerfPage from "@/components/Desktop/PerfPage";
import StockDetail from "@/components/Desktop/StockDetail";
import { AcctNav, MAX_W, PageTabs, Rail, TopBar } from "@/components/Desktop/Chrome";

// 휴대폰 화면(폭 767px 이하)인지. 화면 회전·창 크기 변경에도 따라간다.
function useIsPhone(): boolean {
  const [isPhone, setIsPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setIsPhone(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return isPhone;
}

// PC 화면 배율: 시안(가로 1440px) 화면을 통째로 모니터 폭에 맞춰 확대·축소한다.
// 그래서 어떤 해상도에서도 시안과 같은 비율로 보인다. 휴대폰(767px 이하)은 1.
function usePageScale(): number {
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const update = () => {
      const w = document.documentElement.clientWidth || window.innerWidth;
      setScale(w >= 768 ? w / MAX_W : 1);
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return scale;
}

const MOBILE_TABS = [
  { label: "종목", view: "list" as const, page: -1 },
  { label: "포트폴리오", view: "main" as const, page: 0 },
  { label: "자산배분", view: "main" as const, page: 1 },
  { label: "성과 추이", view: "main" as const, page: 2 },
];
const MOBILE_BAR_H = 56;

export default function DesktopPage() {
  const isPhone = useIsPhone();
  const scale = usePageScale();
  // 휴대폰에서는 종목 목록과 본문을 한 번에 하나만 보여준다
  const [mView, setMView] = useState<"list" | "main">("list");
  const [tab, setTab] = useState("시세");
  const [acctSel, setAcctSel] = useState("전체");
  const [selected, setSelected] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [sbOpen, setSbOpen] = useState(true);

  // Safari safe area 배경색 맞추기
  useEffect(() => {
    const orig = document.body.style.background;
    const update = () => {
      const isDark = document.querySelector('.glow-v2')?.getAttribute('data-theme') === 'dark'
        || (!(document.querySelector('.glow-v2')?.getAttribute('data-theme')) && window.matchMedia('(prefers-color-scheme: dark)').matches);
      document.body.style.background = isDark ? '#111214' : '#FFFFFF';
    };
    update();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', update);
    const observer = new MutationObserver(update);
    observer.observe(document.querySelector('.glow-v2') || document.body, { attributes: true, attributeFilter: ['data-theme'] });
    return () => { document.body.style.background = orig; mq.removeEventListener('change', update); observer.disconnect(); };
  }, []);
  const [theme, setTheme] = useState<"auto"|"light"|"dark">("auto");

  // 다크모드 localStorage 저장/로드
  useEffect(() => {
    const saved = localStorage.getItem("glow-theme");
    if (saved === "light" || saved === "dark") setTheme(saved);
  }, []);
  const cycleTheme = () => {
    setTheme((t) => {
      const next = t === "auto" ? "dark" : t === "dark" ? "light" : "auto";
      if (next === "auto") localStorage.removeItem("glow-theme");
      else localStorage.setItem("glow-theme", next);
      return next;
    });
  };
  const themeAttr = theme === "auto" ? undefined : theme;

  // ===== 검색 + 즐겨찾기 =====
  const [query, setQuery] = useState("");
  const [listMode, setListMode] = useState("보유"); // 보유 | 즐겨찾기
  const [favs, setFavs] = useState<FavEntry[]>([]);
  const [favStocks, setFavStocks] = useState<MockStock[]>([]);

  // localStorage 로드
  useEffect(() => { setFavs(loadFavorites()); }, []);

  // favs 변경 시 저장
  useEffect(() => { if (favs.length > 0 || localStorage.getItem("glow-favorites")) saveFavorites(favs); }, [favs]);

  const handleToggleFav = useCallback((s: MockStock) => {
    const entry: FavEntry = { ticker: s.code, market: s.currency === "USD" ? "US" : "KR", name: s.name };
    setFavs((prev) => toggleFav(prev, entry));
  }, []);

  // ===== 실데이터 fetch =====
  const { stocks, cash, perfDays, agg, acctInvested, allTrades, summary, loading, error, refresh } = useTabletV2Data();

  // 즐겨찾기 중 미보유 종목 가격 fetch
  useEffect(() => {
    if (!favs.length || !stocks.length) { setFavStocks([]); return; }
    const heldTickers = new Set(stocks.map((s) => s.code));
    const missing = favs.filter((f) => !heldTickers.has(f.ticker));
    if (!missing.length) { setFavStocks([]); return; }

    Promise.all(missing.map(async (fav) => {
      try {
        const r = await fetch(`/api/stock?ticker=${fav.ticker}&market=${fav.market}`);
        const d = await r.json();
        const price = Number(d.price) || 0;
        const dayChg = Number(d.dailyChange) || 0;
        const prev = price - dayChg;
        return {
          id: fav.ticker, code: fav.ticker, name: fav.name,
          market: fav.market === "US" ? "해외" : "국내",
          currency: fav.market === "US" ? "USD" : "KRW",
          price, dayPct: prev > 0 ? (dayChg / prev) * 100 : 0,
          dailyChangeKRW: 0, sector: "기타", country: fav.market === "US" ? "미국" : "한국",
          color: "#8E8E93", holdings: {}, stats: {}, trades: [],
        } as MockStock;
      } catch { return null; }
    })).then((results) => setFavStocks(results.filter(Boolean) as MockStock[]));
  }, [favs, stocks]);

  // ===== KIS 실시간 시세 (국내 보유+즐겨찾기 상시구독 + 종목상세 동적구독) =====
  const alwaysTickers = useMemo(() => {
    const set = new Set<string>();
    for (const s of stocks) {
      if (s.currency === "KRW") set.add(s.code);
    }
    for (const f of favs) {
      if (f.market === "KR") set.add(f.ticker);
    }
    return Array.from(set);
  }, [stocks, favs]);

  const { prices: rtPrices, connected: rtConnected, watch: rtWatch } = useRealtimePrices(alwaysTickers);

  const liveStocks = useMemo(
    () => stocks.map((s) => applyRealtimePrice(s, rtPrices)),
    [stocks, rtPrices]
  );
  const liveAccounts = useMemo(
    () => buildLiveAccts(liveStocks, cash, acctInvested),
    [liveStocks, cash, acctInvested]
  );

  const liveFavStocks = useMemo(
    () => favStocks.map((s) => applyRealtimePrice(s, rtPrices)),
    [favStocks, rtPrices]
  );

  // ===== 계좌 필터 기준 파생 데이터 =====
  const view = useMemo(() => buildView(liveStocks, cash, acctSel), [liveStocks, cash, acctSel]);
  const totalView = useMemo(() => buildView(liveStocks, cash, "전체"), [liveStocks, cash]);
  // 왼쪽 계좌 메뉴에 표시할 계좌별 평가액
  const acctAmounts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const a of ACCT_LIST) m[a] = buildView(liveStocks, cash, a).totalValue;
    return m;
  }, [liveStocks, cash]);

  // ===== 관련 뉴스 대상 종목 (보유 종목 상위 5개 / 즐겨찾기 종목 상위 5개) =====
  const newsHeldStocks = useMemo(
    () => view.rows.slice(0, 5).map((r) => ({ id: r.stock.id, name: r.stock.name })),
    [view.rows]
  );
  const newsFavStocks = useMemo(
    () => favs.slice(0, 5).map((f) => ({ id: f.ticker, name: f.name })),
    [favs]
  );

  // 선택 종목: held + favStocks 합산에서 찾기 (실시간 가격 반영본)
  const allStocks = useMemo(() => [...liveStocks, ...liveFavStocks.filter((fs) => !liveStocks.some((s) => s.id === fs.id))], [liveStocks, liveFavStocks]);
  const sel = selected ? allStocks.find((s) => s.id === selected) ?? null : null;
  const selH = sel ? holdingOf(sel, acctSel) : null;

  // 종목상세에서 보고 있는 국내 종목을 실시간 동적 구독
  const selCode = sel?.code ?? null;
  const selCurrency = sel?.currency ?? null;
  useEffect(() => {
    if (selCode && selCurrency === "KRW") rtWatch(selCode);
    else rtWatch(null);
  }, [selCode, selCurrency, rtWatch]);

  // ===== 현금 편집 모달 =====
  const [cashModal, setCashModal] = useState<{ acct: string; value: string } | null>(null);
  const [cashSaving, setCashSaving] = useState(false);

  const openCashEdit = (acct: string, current: number) => {
    setCashModal({ acct, value: String(current) });
  };

  const handleCashSave = async () => {
    if (!cashModal) return;
    const balance = Number(cashModal.value.replace(/,/g, ""));
    if (isNaN(balance)) return;
    setCashSaving(true);
    try {
      await fetch("/api/cash-balance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account: cashModal.acct, balance }),
      });
      setCashModal(null);
      refresh();
    } finally {
      setCashSaving(false);
    }
  };

  const pick = (id: string) => {
    if (id === "CASH" || !id) return;
    setSelected((prev) => (prev === id ? null : id));
  };

  // 관련 뉴스 "더 보기" → 해당 종목 상세 화면으로 이동 (토글 아님, 항상 선택)
  const selectStock = (id: string) => {
    if (id) setSelected(id);
  };

  // 종목 목록 패널 열고 닫기는 오른쪽 아이콘 바(Rail)에서 한다
  const onRail = (m: string) => {
    if (m === "__close") { setSbOpen(false); return; }
    if (sbOpen && listMode === m) { setSbOpen(false); return; }
    setListMode(m); setSbOpen(true); setQuery("");
  };
  const goHome = () => { setSelected(null); setListMode("보유"); setQuery(""); if (isPhone) setMView("main"); };
  // 검색하면 오른쪽 패널을 펼쳐 결과를 보여준다
  const onQuery = (q: string) => { setQuery(q); if (q.trim()) { setSbOpen(true); if (isPhone) setMView("list"); } };
  const pageNote = (() => {
    const d = new Date();
    return `${d.getMonth() + 1}월 ${d.getDate()}일 ${["일", "월", "화", "수", "목", "금", "토"][d.getDay()]}요일 · 실시간`;
  })();

  // 즐겨찾기 모드 빈 상태
  const showFavEmpty = !sel && listMode === "즐겨찾기" && !query.trim();

  // ===== 로딩 / 에러 =====
  if (loading && stocks.length === 0) {
    return (
      <div className="glow-v2" style={{ height: "100dvh", display: "grid", placeItems: "center", fontFamily: FONT, background: C.bgGrouped, color: C.sec, letterSpacing: "-0.022em" }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 28, fontWeight: 700, color: C.label, marginBottom: 8 }}>GLOW</div>
          <div style={{ fontSize: 14 }}>실시간 시세 불러오는 중…</div>
        </div>
      </div>
    );
  }

  if (error && stocks.length === 0) {
    return (
      <div className="glow-v2" style={{ height: "100dvh", display: "grid", placeItems: "center", fontFamily: FONT, background: C.bgGrouped, color: C.sec, letterSpacing: "-0.022em", padding: 24 }}>
        <div style={{ textAlign: "center", maxWidth: 360 }}>
          <div style={{ fontSize: 22, fontWeight: 700, color: C.red, marginBottom: 8 }}>데이터 로드 실패</div>
          <div style={{ fontSize: 14, marginBottom: 20 }}>{error}</div>
          <button onClick={refresh}
            style={{ background: C.accent, color: "white", border: "none", borderRadius: 10, padding: "10px 22px", fontSize: 15, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
            다시 시도
          </button>
        </div>
      </div>
    );
  }

  const sidebar = (
    <Sidebar
      open={isPhone ? mView === "list" && !sel : sbOpen}
      fullWidth={isPhone}
      view={view}
      tab={tab}
      onTab={setTab}
      acctSel={acctSel}
      selected={selected}
      onPick={pick}
      query={query}
      listMode={listMode}
      onListMode={setListMode}
      favs={favs}
      onToggleFav={handleToggleFav}
      favStocks={liveFavStocks}
      onCashEdit={openCashEdit}
    />
  );

  return (
    <div
      className="glow-v2"
      data-theme={themeAttr}
      style={{
        height: scale === 1 ? "100dvh" : `calc(100dvh / ${scale})`, zoom: scale === 1 ? undefined : scale,
        display: "flex", flexDirection: "column", overflow: "hidden",
        fontFamily: FONT, background: C.bgGrouped, color: C.label, fontWeight: 500,
        letterSpacing: "-0.02em",
        paddingBottom: isPhone && !sel ? `calc(${MOBILE_BAR_H}px + env(safe-area-inset-bottom))` : 0,
      }}>
      <TopBar query={query} onQuery={onQuery} rtConnected={rtConnected} theme={theme} onTheme={cycleTheme}
        onRefresh={refresh} onHome={goHome} compact={isPhone} />
      {isPhone ? (
        <AcctNav horizontal value={acctSel} onChange={(a) => { setAcctSel(a); setSelected(null); }} amounts={acctAmounts} />
      ) : (
        <PageTabs items={["포트폴리오", "자산배분", "성과 추이"]} value={sel ? -1 : page}
          onChange={(p) => { setPage(p); setSelected(null); }} note={pageNote} />
      )}
      <div style={{ flex: 1, minHeight: 0, display: "flex", overflow: "hidden", width: "100%", maxWidth: MAX_W, margin: "0 auto" }}>
      {!isPhone && <AcctNav value={acctSel} onChange={(a) => { setAcctSel(a); setSelected(null); }} amounts={acctAmounts} />}
      {isPhone && sidebar}
      {isPhone && mView === "list" && !sel ? null : sel && selH ? (
        <div style={{ flex: 1, minWidth: 0, height: "100%", overflowY: "auto" }}>
          <StockDetail
            key={sel.id}
            stock={sel}
            holding={selH}
            acctSel={acctSel}
            totalValue={view.totalValue}
            topLeft={null}
            onBack={() => setSelected(null)}
          />
        </div>
      ) : sel && !selH ? (
        /* 미보유 즐겨찾기 종목 — 간단 시세 뷰 */
        <div style={{ flex: 1, minWidth: 0, height: "100%", overflowY: "auto" }}>
          <StockDetail
            key={sel.id}
            stock={sel}
            holding={null}
            acctSel={acctSel}
            totalValue={view.totalValue}
            topLeft={null}
            onBack={() => setSelected(null)}
          />
        </div>
      ) : showFavEmpty ? (
        <div style={{ flex: 1, minWidth: 0, height: "100%", display: "grid", placeItems: "center", padding: 40 }}>
          <div style={{ textAlign: "center", maxWidth: 360 }}>
            <div style={{ width: 72, height: 72, borderRadius: 20, background: C.fill, display: "grid", placeItems: "center", margin: "0 auto 18px" }}>
              <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke={C.orange} strokeWidth="1.6" strokeLinejoin="round">
                <path d="M12 2.5l2.9 6.1 6.6.9-4.8 4.7 1.2 6.6L12 18.6 6 20.8l1.1-6.6L2.4 9.5l6.6-.9z" />
              </svg>
            </div>
            <h2 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>관심 종목을 골라보세요</h2>
            <p style={{ margin: "8px 0 0", fontSize: 15, color: C.sec, lineHeight: 1.5 }}>
              왼쪽 즐겨찾기 목록에서 종목을 선택하면<br />여기에 실시간 시세와 차트가 표시됩니다.
            </p>
          </div>
        </div>
      ) : (
        <div style={{ flex: 1, minWidth: 0, height: "100%", display: "flex", flexDirection: "column", overflow: "hidden" }}>
          {page === 0 ? (
            <div style={{ flex: 1, position: "relative", overflow: "hidden" }}>
              <PortfolioPage
                view={view}
                acctSel={acctSel}
                summary={summary}
                liveValue={view.totalValue}
                totalLiveValue={totalView.totalValue}
                heldStocks={newsHeldStocks}
                favStocks={newsFavStocks}
                onSelectStock={selectStock}
              />
            </div>
          ) : page === 1 ? (
            <div style={{ flex: 1, position: "relative", overflow: "hidden" }}>
              <AssetPage
                view={view}
                acctSel={acctSel}
                sbOpen={sbOpen}
                accounts={liveAccounts}
                allTrades={allTrades}
                onRefresh={refresh}
              />
            </div>
          ) : (
            <div style={{ flex: 1, overflowY: "auto" }}>
              <PerfPage
                topLeft={null}
                perfDays={perfDays}
                agg={agg}
                totalInvested={summary.totalInvested}
                onRefresh={refresh}
              />
            </div>
          )}
        </div>
      )}
      {!isPhone && sidebar}
      {!isPhone && <Rail mode={listMode} open={sbOpen} onMode={onRail} />}
      </div>
      {isPhone && !sel && (
        <nav style={{
          position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 1000,
          height: `calc(${MOBILE_BAR_H}px + env(safe-area-inset-bottom))`,
          paddingBottom: "env(safe-area-inset-bottom)", boxSizing: "border-box",
          display: "flex", background: C.bgSidebar, borderTop: `0.5px solid ${C.sep}`,
        }}>
          {MOBILE_TABS.map((t) => {
            const active = t.view === "list" ? mView === "list" : mView === "main" && page === t.page;
            return (
              <button key={t.label}
                onClick={() => { setMView(t.view); if (t.page >= 0) setPage(t.page); }}
                style={{
                  flex: 1, border: "none", background: "transparent", cursor: "pointer",
                  fontFamily: "inherit", fontSize: 13, fontWeight: active ? 700 : 500,
                  color: active ? C.label : C.ter,
                }}>{t.label}</button>
            );
          })}
        </nav>
      )}
      {cashModal && (
        <div
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.35)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center" }}
          onClick={(e) => { if (e.target === e.currentTarget) setCashModal(null); }}>
          <div style={{ background: C.card, borderRadius: 20, padding: 28, width: 320, boxShadow: "0 8px 40px rgba(0,0,0,0.18)", fontFamily: FONT }}>
            <h3 style={{ margin: "0 0 6px", fontSize: 18, fontWeight: 700, color: C.label }}>현금성 자산 수정</h3>
            <p style={{ margin: "0 0 20px", fontSize: 13, color: C.sec }}>{cashModal.acct} · 예수금</p>
            <div style={{ fontSize: 13, fontWeight: 600, color: C.sec, marginBottom: 6 }}>금액 (원)</div>
            <input
              type="number"
              value={cashModal.value}
              onChange={(e) => setCashModal((m) => m ? { ...m, value: e.target.value } : null)}
              onKeyDown={(e) => { if (e.key === "Enter") handleCashSave(); if (e.key === "Escape") setCashModal(null); }}
              autoFocus
              style={{ width: "100%", padding: "10px 12px", fontSize: 15, borderRadius: 10, border: `1px solid ${C.sep}`, background: C.fill, color: C.label, boxSizing: "border-box", outline: "none", fontFamily: FONT }}
            />
            <div style={{ display: "flex", gap: 10, marginTop: 18 }}>
              <button onClick={() => setCashModal(null)}
                style={{ flex: 1, padding: "12px 0", borderRadius: 10, border: "none", background: C.fill, color: C.sec, fontSize: 15, fontWeight: 600, cursor: "pointer", fontFamily: FONT }}>
                취소
              </button>
              <button onClick={handleCashSave} disabled={cashSaving}
                style={{ flex: 2, padding: "12px 0", borderRadius: 10, border: "none", background: C.accent, color: "#fff", fontSize: 15, fontWeight: 700, cursor: cashSaving ? "not-allowed" : "pointer", opacity: cashSaving ? 0.7 : 1, fontFamily: FONT }}>
                {cashSaving ? "저장 중..." : "저장"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
