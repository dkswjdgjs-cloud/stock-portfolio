"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { C, NUM } from "@/lib/glow-theme";
import { dailyChangeColor, fmtAvg, fmtDailyChangeFull, fmtN, fmtPlFull, fmtPrice, fmtW, holdingOf, type MockStock, type PortfolioView } from "@/lib/tabletV2Helpers";
import { type FavEntry } from "@/lib/tabletV2Favorites";
import { Segment, StarButton, StockLogo } from "./ui";

// 오른쪽 종목 패널 (네이버 증권 오른쪽 '보유 종목' 패널 스타일)
// 보유 종목 / 즐겨찾기 / 검색 결과를 보여준다. 계좌 선택과 검색창은 화면 틀(Chrome.tsx)로 옮김.

export default function Sidebar({
  open, view, tab, onTab, acctSel, selected, onPick,
  query, listMode, onListMode, favs, onToggleFav, favStocks, onCashEdit, fullWidth = false,
}: {
  open: boolean;
  view: PortfolioView;
  tab: string;
  onTab: (t: string) => void;
  acctSel: string;
  selected: string | null;
  onPick: (id: string) => void;
  query: string;
  listMode: string;
  onListMode: (m: string) => void;
  favs: FavEntry[];
  onToggleFav: (s: MockStock) => void;
  favStocks: MockStock[];
  onCashEdit?: (acct: string, current: number) => void;
  /** 휴대폰: 화면 전체 너비로 표시 */
  fullWidth?: boolean;
}) {
  const isSearching = query.trim().length > 0;
  const [apiResults, setApiResults] = useState<{ticker:string;name:string;market:string}[]>([]);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const doSearch = useCallback((q: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!q.trim()) { setApiResults([]); return; }
    debounceRef.current = setTimeout(async () => {
      try {
        const r = await fetch("/api/stock-search?q=" + encodeURIComponent(q.trim()));
        setApiResults(await r.json());
      } catch { setApiResults([]); }
    }, 250);
  }, []);

  useEffect(() => { doSearch(query); }, [query, doSearch]);

  // 검색: 보유 종목 + 즐겨찾기 종목 합산 후 필터
  const allStocks = [...view.rows.map((r) => r.stock), ...favStocks.filter((fs) => !view.rows.some((r) => r.stock.id === fs.id))];
  const searchResults = isSearching ? (() => {
    const localMatch = allStocks.filter((s) =>
      s.name.toLowerCase().includes(query.trim().toLowerCase()) ||
      s.code.toLowerCase().includes(query.trim().toLowerCase())
    );
    const localTickers = new Set(localMatch.map((s) => s.code));
    const apiExtra = apiResults
      .filter((sr) => !localTickers.has(sr.ticker))
      .map((sr): MockStock => ({
        id: sr.ticker, code: sr.ticker, name: sr.name,
        market: sr.market === "US" ? "해외" : "국내",
        currency: sr.market === "US" ? "USD" : "KRW",
        price: 0, dayPct: 0, dailyChangeKRW: 0,
        sector: "기타", country: sr.market === "US" ? "미국" : "한국",
        color: "#8E8E93", holdings: {}, stats: {}, trades: [],
      }));
    return [...localMatch, ...apiExtra];
  })() : [];

  const isFav = (ticker: string) => favs.some((f) => f.ticker === ticker);

  // 종목 행 렌더
  const renderRow = (s: MockStock, idx: number, opts: { showStar?: boolean; subType?: "holding" | "quote" } = {}) => {
    const h = holdingOf(s, acctSel);
    return (
      <div key={s.id} onClick={() => onPick(s.id)}
        style={{
          display: "flex", alignItems: "center", gap: 10, padding: "10px 8px", cursor: "pointer", borderRadius: 10,
          background: selected === s.id ? "var(--glow-selected)" : "transparent",
          transition: "background .15s",
        }}>
        {opts.showStar && <StarButton active={isFav(s.code)} onClick={() => onToggleFav(s)} size={18} />}
        <StockLogo name={s.name} color={s.color} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: 15, fontWeight: 650, lineHeight: 1.3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.name}</p>
          <p style={{ ...NUM, margin: "1px 0 0", fontSize: 12, fontWeight: 500, color: C.ter, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {opts.subType === "holding" && h
              ? (tab === "시세" ? `평균 ${fmtAvg(s, h.avg)}` : `${fmtN(h.qty)}주 보유`)
              : `${s.code} · ${s.market}`}
          </p>
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          {s.price > 0 ? (
            <p style={{ ...NUM, margin: 0, fontSize: 15, fontWeight: 700, lineHeight: 1.3 }}>
              {opts.subType === "holding" && h && tab === "평가" ? fmtW(h.value) : fmtPrice(s)}
            </p>
          ) : (
            <p style={{ ...NUM, margin: 0, fontSize: 13, color: C.ter }}>시세 조회</p>
          )}
          {opts.subType === "holding" && h && tab === "평가" ? (
            <p style={{ ...NUM, margin: "1px 0 0", fontSize: 12.5, fontWeight: 600, color: h.pl >= 0 ? C.red : C.blue }}>
              {fmtPlFull(h.pl, h.plPct)}
            </p>
          ) : s.price > 0 ? (
            <p style={{ ...NUM, margin: "1px 0 0", fontSize: 12.5, fontWeight: 600, color: dailyChangeColor(s) }}>
              {fmtDailyChangeFull(s)}
            </p>
          ) : null}
        </div>
      </div>
    );
  };

  // 리스트 본문
  let listBody: React.ReactNode;
  if (isSearching) {
    listBody = searchResults.length ? (
      searchResults.map((s, i) => renderRow(s, i, { showStar: true, subType: holdingOf(s, acctSel) ? "holding" : "quote" }))
    ) : (
      <div style={{ padding: "28px 16px", textAlign: "center" }}>
        <p style={{ margin: 0, fontSize: 15, color: C.sec }}>'{query}'에 대한 결과가 없어요</p>
        <p style={{ margin: "4px 0 0", fontSize: 13, color: C.ter }}>종목명 또는 코드로 검색해 보세요</p>
      </div>
    );
  } else if (listMode === "즐겨찾기") {
    const favList = allStocks.filter((s) => isFav(s.code));
    listBody = favList.length ? (
      favList.map((s, i) => renderRow(s, i, { showStar: true, subType: holdingOf(s, acctSel) ? "holding" : "quote" }))
    ) : (
      <div style={{ padding: "28px 16px", textAlign: "center" }}>
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke={C.ter} strokeWidth="1.6" strokeLinejoin="round" style={{ margin: "0 auto 8px", display: "block" }}>
          <path d="M12 2.5l2.9 6.1 6.6.9-4.8 4.7 1.2 6.6L12 18.6 6 20.8l1.1-6.6L2.4 9.5l6.6-.9z" />
        </svg>
        <p style={{ margin: 0, fontSize: 15, color: C.sec }}>즐겨찾기한 종목이 없어요</p>
        <p style={{ margin: "4px 0 0", fontSize: 13, color: C.ter }}>검색 후 ☆를 눌러 추가하세요</p>
      </div>
    );
  } else {
    // 보유 종목 + 현금
    listBody = (
      <>
        {view.rows.map(({ stock: s }, i) => renderRow(s, i, { subType: "holding" }))}
        {(view.cash > 0 || acctSel !== "전체") && (
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 8px 10px", marginTop: 6, borderTop: `1px solid ${C.line}` }}>
            <div style={{ width: 34, height: 34, borderRadius: "50%", background: C.accent, color: "#fff", display: "grid", placeItems: "center", fontSize: 14, fontWeight: 800, flexShrink: 0 }}>₩</div>
            <div style={{ flex: 1 }}>
              <p style={{ margin: 0, fontSize: 15, fontWeight: 650 }}>현금성 자산</p>
              <p style={{ margin: "1px 0 0", fontSize: 12, fontWeight: 500, color: C.ter }}>예수금</p>
            </div>
            <div style={{ textAlign: "right", display: "flex", alignItems: "center", gap: 8 }}>
              <p style={{ ...NUM, margin: 0, fontSize: 15, fontWeight: 700 }}>{Math.round(view.cash).toLocaleString("ko-KR")}원</p>
              {acctSel !== "전체" && onCashEdit && (
                <button
                  onClick={() => onCashEdit(acctSel, view.cash)}
                  style={{ fontSize: 12, fontWeight: 600, padding: "4px 9px", borderRadius: 8, border: `1px solid ${C.line}`, background: C.card, color: C.sec, cursor: "pointer", flexShrink: 0 }}>
                  수정
                </button>
              )}
            </div>
          </div>
        )}
      </>
    );
  }

  const favCount = allStocks.filter((s) => isFav(s.code)).length;
  const countLabel = isSearching ? `${searchResults.length}개`
    : listMode === "즐겨찾기" ? `${favCount}종목`
    : `${view.rows.length}종목`;

  return (
    <aside
      style={{
        width: open ? (fullWidth ? "100%" : 340) : 0, flexShrink: 0, overflow: "hidden",
        background: C.bgSidebar, borderLeft: open && !fullWidth ? `1px solid ${C.line}` : "none",
        transition: fullWidth ? "none" : "width .3s cubic-bezier(.32,.72,.25,1)",
      }}>
      <div style={{ width: fullWidth ? "100%" : 340, height: "100%", overflowY: "auto", padding: "20px 14px 24px", boxSizing: "border-box" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "0 4px" }}>
          {isSearching ? (
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>검색 결과</h2>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              {["보유", "즐겨찾기"].map((m) => (
                <button key={m} onClick={() => { onListMode(m); onPick(""); }}
                  style={{
                    border: "none", background: "transparent", padding: 0, cursor: "pointer",
                    fontSize: 18, fontWeight: listMode === m ? 700 : 600, color: listMode === m ? C.label : C.ter,
                  }}>
                  {m === "보유" ? "보유 종목" : "즐겨찾기"}
                </button>
              ))}
            </div>
          )}
          {!isSearching && listMode === "보유" && <Segment compact items={["시세", "평가"]} value={tab} onChange={onTab} />}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, fontWeight: 500, color: C.sec, margin: "14px 4px 6px" }}>
          <span>{isSearching ? `'${query.trim()}'` : listMode === "보유" ? "평가금 순" : "추가한 순"}{acctSel !== "전체" && !isSearching && listMode === "보유" ? ` · ${acctSel}` : ""}</span>
          <span style={{ color: C.ter }}>{countLabel}</span>
        </div>

        <div data-glow-list>
          {listBody}
        </div>
      </div>
    </aside>
  );
}
