"use client";
import { useMemo, useState } from "react";
import { C, CHART_PALETTE, COUNTRY_COLOR, NUM, SECTOR_COLOR } from "@/lib/glow-theme";
import { type PortfolioSummary, type PortfolioView } from "@/lib/tabletV2Helpers";
import NewsSection from "./NewsSection";
import { Chips } from "./ui";
import type { NewsTarget } from "@/lib/useStockNews";

const won = (n: number) => Math.round(n).toLocaleString("ko-KR") + "원";
const signedWon = (n: number) => (n >= 0 ? "+" : "-") + Math.round(Math.abs(n)).toLocaleString("ko-KR") + "원";
const signedPct = (n: number) => (n >= 0 ? "+" : "") + n.toFixed(2) + "%";
const plColor = (n: number) => (n > 0 ? C.red : n < 0 ? C.blue : C.label);

const TH: React.CSSProperties = { fontSize: 12.5, fontWeight: 600, color: C.ter, textAlign: "right", padding: "9px 0", borderBottom: `1px solid ${C.line}`, whiteSpace: "nowrap" };
const TD: React.CSSProperties = { ...NUM, fontSize: 14, fontWeight: 600, textAlign: "right", padding: "10px 0 10px 6px", whiteSpace: "nowrap" };
const CARD: React.CSSProperties = { background: C.card, borderRadius: 14, padding: "20px 20px 12px", minWidth: 0 };

interface WeightRow { key: string; label: string; value: number; pl: number | null; plPct: number | null; color: string }

export default function PortfolioPage({
  view, acctSel, summary, liveValue, totalLiveValue, heldStocks, favStocks, onSelectStock,
}: {
  view: PortfolioView;
  acctSel: string;
  summary: PortfolioSummary;
  liveValue: number;
  totalLiveValue?: number;
  heldStocks: NewsTarget[];
  favStocks: NewsTarget[];
  onSelectStock: (id: string) => void;
}) {
  const [weightMode, setWeightMode] = useState("종목별");

  // 수익금은 항상 전체 포트폴리오 기준으로 계산 (실시간 시세 변화분 delta 반영)
  const delta = (totalLiveValue ?? liveValue) - summary.currValue;
  const periods = [
    { label: "누적", amt: summary.cumulativeProfit + delta, base: summary.totalInvested },
    { label: "올해", amt: summary.annualProfit + delta, base: summary.annualBase },
    { label: "이번 달", amt: summary.monthlyProfit + delta, base: summary.monthlyBase },
    { label: "오늘", amt: summary.dailyProfit + delta, base: summary.dailyBase },
  ].map((p) => ({ ...p, pct: p.base > 0 ? (p.amt / p.base) * 100 : 0 }));
  const cum = periods[0];
  const isAll = acctSel === "전체";

  // 투자 비중 (종목별 / 섹터별 / 국가별)
  const weights = useMemo<WeightRow[]>(() => {
    if (weightMode === "종목별") {
      const rows: WeightRow[] = view.rows.map((r, i) => ({
        key: r.stock.id, label: r.stock.name, value: r.h.value, pl: r.h.pl, plPct: r.h.plPct,
        color: CHART_PALETTE[i % CHART_PALETTE.length],
      }));
      if (view.cash > 0) rows.push({ key: "CASH", label: "현금성 자산", value: view.cash, pl: null, plPct: null, color: C.gray });
      return rows;
    }
    const field = weightMode === "섹터별" ? "sector" : "country";
    const colors = weightMode === "섹터별" ? SECTOR_COLOR : COUNTRY_COLOR;
    const map = new Map<string, { value: number; pl: number; invested: number }>();
    for (const r of view.rows) {
      const g = r.stock[field];
      const cur = map.get(g) ?? { value: 0, pl: 0, invested: 0 };
      cur.value += r.h.value; cur.pl += r.h.pl; cur.invested += r.h.invested;
      map.set(g, cur);
    }
    const rows: WeightRow[] = Array.from(map.entries())
      .sort((a, b) => b[1].value - a[1].value)
      .map(([g, v], i) => ({
        key: g, label: g, value: v.value, pl: v.pl, plPct: v.invested > 0 ? (v.pl / v.invested) * 100 : 0,
        color: colors[g] || CHART_PALETTE[i % CHART_PALETTE.length],
      }));
    if (view.cash > 0) rows.push({ key: "현금", label: "현금", value: view.cash, pl: null, plPct: null, color: colors["현금"] || C.gray });
    return rows;
  }, [view, weightMode]);
  const weightTotal = weights.reduce((s, w) => s + w.value, 0) || 1;

  return (
    <main data-m="pad" style={{ height: "100%", overflowY: "auto", padding: "22px 28px 40px", boxSizing: "border-box" }}>
      <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, display: "flex", alignItems: "baseline", gap: 8 }}>
        포트폴리오
        <span style={{ fontSize: 13, fontWeight: 500, color: C.ter }}>{isAll ? "전체 계좌" : acctSel}</span>
      </h1>

      <div data-m="stack" style={{
        marginTop: 16, background: C.box, borderRadius: 18, padding: 8,
        display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(360px, 100%), 1fr))", gap: 8,
      }}>
        {/* 총 평가금액 + 기간별 수익 */}
        <section style={CARD}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 700 }}>총 평가금액</div>
              <div style={{ ...NUM, fontSize: 13, fontWeight: 500, color: C.ter, marginTop: 6 }}>
                {isAll ? `투자원금 ${won(summary.totalInvested)}` : `${acctSel} · 보유 ${view.rows.length}종목`}
              </div>
            </div>
            <div style={{ textAlign: "right", marginLeft: "auto" }}>
              <div style={{ ...NUM, fontSize: 28, fontWeight: 700, letterSpacing: "-0.03em" }}>{won(liveValue)}</div>
              {isAll ? (
                <div style={{ ...NUM, fontSize: 15, fontWeight: 600, marginTop: 4, color: plColor(cum.amt) }}>
                  누적 {signedWon(cum.amt)} ({signedPct(cum.pct)})
                </div>
              ) : (
                <div style={{ ...NUM, fontSize: 15, fontWeight: 600, marginTop: 4, color: plColor(view.totalPl) }}>
                  평가손익 {signedWon(view.totalPl)} ({signedPct(view.totalPlPct)})
                </div>
              )}
            </div>
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 14 }}>
            <thead>
              <tr>
                <th style={{ ...TH, textAlign: "left" }}>기간{isAll ? "" : " (전체 계좌 기준)"}</th>
                <th style={TH}>수익금</th>
                <th style={TH}>수익률</th>
              </tr>
            </thead>
            <tbody>
              {periods.map((p) => (
                <tr key={p.label}>
                  <td style={{ ...TD, textAlign: "left" }}>{p.label}</td>
                  <td style={{ ...TD, color: plColor(p.amt) }}>{signedWon(p.amt)}</td>
                  <td style={{ ...TD, color: plColor(p.amt) }}>{signedPct(p.pct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* 투자 비중 */}
        <section style={{ ...CARD, display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <div style={{ fontSize: 16, fontWeight: 700 }}>투자 비중</div>
            <Chips items={["종목별", "섹터별", "국가별"]} value={weightMode} onChange={setWeightMode} />
          </div>
          <div style={{ display: "flex", height: 12, borderRadius: 6, overflow: "hidden", gap: 2, margin: "16px 0 6px" }}>
            {weights.map((w) => (
              <div key={w.key} title={`${w.label} ${((w.value / weightTotal) * 100).toFixed(2)}%`}
                style={{ flex: w.value, minWidth: 2, background: w.color }} />
            ))}
          </div>
          <div style={{ maxHeight: 232, overflowY: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={{ ...TH, textAlign: "left" }}>투자 {weightMode === "종목별" ? "종목" : weightMode === "섹터별" ? "섹터" : "국가"}</th>
                  <th data-m="hidecol" style={TH}>평가금액</th>
                  <th style={TH}>비중</th>
                  <th style={TH}>손익률</th>
                </tr>
              </thead>
              <tbody>
                {weights.map((w) => (
                  <tr key={w.key}>
                    <td style={{ ...TD, textAlign: "left", paddingLeft: 0, maxWidth: 118, overflow: "hidden", textOverflow: "ellipsis" }}>
                      <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", background: w.color, marginRight: 9, verticalAlign: 1 }} />
                      {w.label}
                    </td>
                    <td data-m="hidecol" style={TD}>{won(w.value)}</td>
                    <td style={TD}>{((w.value / weightTotal) * 100).toFixed(2)}%</td>
                    <td style={{ ...TD, color: w.plPct == null ? C.ter : plColor(w.plPct) }}>
                      {w.plPct == null ? "-" : signedPct(w.plPct)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <div style={{ marginTop: 32 }}>
        <NewsSection heldStocks={heldStocks} favStocks={favStocks} onSelectStock={onSelectStock} />
      </div>
    </main>
  );
}
