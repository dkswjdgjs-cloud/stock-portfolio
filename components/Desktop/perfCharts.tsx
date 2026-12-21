"use client";
import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";
import { C, NUM } from "@/lib/glow-theme";
import type { PerfPoint, ProfitBar } from "@/lib/tabletV2Helpers";

// ===== 공통 헬퍼 =====

function scrollParentOf(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if (oy === "auto" || oy === "scroll") return p;
  }
  return null;
}

/**
 * 차트 박스의 실제 폭과 높이(px).
 * 폭은 부모를 따라가고, PC(768px 이상)에서 fill이면 높이를 스크롤 영역 바닥 근처까지 늘린다.
 */
function useChartSize(fill: boolean): [React.RefObject<HTMLDivElement | null>, number, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 290]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const w = Math.round(el.getBoundingClientRect().width);
      let h = w < 520 ? 230 : 290;
      if (fill && window.innerWidth >= 768) {
        const sp = scrollParentOf(el);
        const spTop = sp ? sp.getBoundingClientRect().top : 0;
        const spH = sp ? sp.clientHeight : window.innerHeight;
        // 스크롤 영역 맨 위 기준 박스 위치 (현재 스크롤과 무관)
        const top = el.getBoundingClientRect().top - spTop + (sp ? sp.scrollTop : window.scrollY);
        // 카드 아래 여백 22px + 화면 바닥과의 간격 44px
        h = Math.max(290, Math.min(900, spH - top - 22 - 44));
      }
      setSize((s) => (s[0] === w && s[1] === h ? s : [w, h]));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener("resize", update);
    return () => { ro.disconnect(); window.removeEventListener("resize", update); };
  }, [fill]);
  return [ref, size[0], size[1]];
}

function niceStep(range: number, count: number): number {
  const rough = range / count;
  if (!isFinite(rough) || rough <= 0) return 1;
  const mag = Math.pow(10, Math.floor(Math.log10(rough)));
  const norm = rough / mag;
  const nice = norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10;
  return nice * mag;
}

/** [lo, hi]를 보기 좋은 눈금 간격에 맞춰 넓히고 눈금 목록을 돌려준다. */
function niceScale(lo: number, hi: number, count: number) {
  if (lo === hi) { lo -= Math.abs(lo) * 0.1 || 1; hi += Math.abs(hi) * 0.1 || 1; }
  const step = niceStep(hi - lo, count);
  const min = Math.floor(lo / step) * step;
  const max = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let v = min; v <= max + step * 0.01; v += step) ticks.push(Math.abs(v) < step * 1e-6 ? 0 : v);
  return { min, max, ticks };
}

/** 축 라벨용 한국식 금액: 1.5억, 3,000만, -500만 */
export function fmtKShort(v: number): string {
  const sign = v < 0 ? "-" : "";
  const a = Math.abs(v);
  if (a >= 1e8) {
    const eok = a / 1e8;
    return sign + (eok >= 10 ? Math.round(eok).toLocaleString("ko-KR") : String(Math.round(eok * 10) / 10)) + "억";
  }
  if (a >= 1e4) return sign + Math.round(a / 1e4).toLocaleString("ko-KR") + "만";
  return a === 0 ? "0" : sign + Math.round(a).toLocaleString("ko-KR");
}

const won = (v: number) => Math.round(v).toLocaleString("ko-KR") + "원";
const signedWon = (v: number) => (v > 0 ? "+" : v < 0 ? "-" : "") + Math.round(Math.abs(v)).toLocaleString("ko-KR") + "원";

function smoothPath(pts: [number, number][]): string {
  if (pts.length < 3) return pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  const t = 0.18;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(i - 1, 0)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(i + 2, pts.length - 1)];
    d += ` C${(p1[0] + (p2[0] - p0[0]) * t).toFixed(1)},${(p1[1] + (p2[1] - p0[1]) * t).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) * t).toFixed(1)},${(p2[1] - (p3[1] - p1[1]) * t).toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

/** 날짜 라벨(YYYY-MM-DD)들에서 겹치지 않는 X축 눈금 위치를 고른다. idx는 원래 인덱스. */
function pickXTicks(labels: string[], idx: number[], xOf: (i: number) => number, minGap: number): { i: number; text: string }[] {
  const n = labels.length;
  if (n === 0) return [];
  const first = new Date(labels[0]), last = new Date(labels[n - 1]);
  const spanDays = (last.getTime() - first.getTime()) / 86400000;
  const mode: "year" | "month" | "day" = isNaN(spanDays) ? "day" : spanDays > 365 * 2.5 ? "year" : spanDays > 75 ? "month" : "day";
  const fmt = (s: string) =>
    mode === "year" ? s.slice(0, 4) + "년"
    : mode === "month" ? `${s.slice(2, 4)}.${s.slice(5, 7)}`
    : `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}`;

  let cands: number[];
  if (mode === "day") {
    const want = Math.max(2, Math.floor(Math.abs(xOf(idx[n - 1]) - xOf(idx[0])) / minGap) + 1);
    const step = Math.max(1, Math.ceil((n - 1) / (want - 1)));
    cands = [];
    for (let k = 0; k < n; k += step) cands.push(k);
  } else {
    const key = (s: string) => (mode === "year" ? s.slice(0, 4) : s.slice(0, 7));
    cands = labels.map((s, k) => (k > 0 && key(s) !== key(labels[k - 1]) ? k : -1)).filter((k) => k >= 0);
    if (cands.length === 0) cands = [0];
  }
  const out: { i: number; text: string }[] = [];
  let lastX = -Infinity;
  for (const k of cands) {
    const x = xOf(idx[k]);
    if (x - lastX < minGap) continue;
    out.push({ i: idx[k], text: fmt(labels[k]) });
    lastX = x;
  }
  return out;
}

/**
 * X축 확대/이동 상태. view = [lo, hi] (인덱스 단위, 소수 허용).
 * - 휠: 커서 위치 기준 확대/축소 (페이지 스크롤 막음)
 * - 마우스 드래그: 좌우 이동
 * - 더블클릭: 처음 보기로 되돌리기
 */
function useXZoom(
  boxRef: React.RefObject<HTMLDivElement | null>,
  n: number, start: number, plot: { left: number; width: number },
  minSpan: number,
) {
  const init = (): [number, number] => [Math.min(Math.max(0, start), Math.max(0, n - 1)), Math.max(0, n - 1)];
  const [view, setView] = useState<[number, number]>(init);
  const [dragging, setDragging] = useState(false);
  const live = useRef({ view, n, plot, minSpan });
  useEffect(() => { live.current = { view, n, plot, minSpan }; });

  const clamp = (lo: number, hi: number): [number, number] => {
    const max = Math.max(0, live.current.n - 1);
    let span = Math.min(max, Math.max(live.current.minSpan, hi - lo));
    if (max === 0) span = 0;
    lo = Math.max(0, Math.min(max - span, lo));
    return [lo, lo + span];
  };

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const { view: [lo, hi], plot: p } = live.current;
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left;
      if (x < p.left || x > p.left + p.width) return;
      e.preventDefault();
      const frac = (x - p.left) / p.width;
      const pivot = lo + frac * (hi - lo);
      const f = e.deltaY < 0 ? 0.8 : 1.25;
      setView(clamp(pivot - (pivot - lo) * f, pivot + (hi - pivot) * f));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [boxRef]);

  const startDrag = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return false;
    const x0 = e.clientX;
    const [lo0, hi0] = live.current.view;
    let moved = false;
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - x0;
      if (!moved && Math.abs(dx) < 3) return;
      if (!moved) { moved = true; setDragging(true); }
      const d = -(dx / live.current.plot.width) * (hi0 - lo0);
      setView(clamp(lo0 + d, hi0 + d));
    };
    const onUp = () => {
      setDragging(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return true;
  };

  const reset = () => setView(init());
  const zoomed = view[0] > init()[0] + 0.01 || view[1] < n - 1 - 0.01;
  return { view, dragging, startDrag, reset, zoomed };
}

const TIP_STYLE: CSSProperties = {
  position: "absolute", top: 8, pointerEvents: "none", zIndex: 2,
  background: C.card, border: `1px solid ${C.sep}`, borderRadius: 10,
  boxShadow: "0 4px 16px rgba(0,0,0,0.12)", padding: "9px 12px",
  fontSize: 12, lineHeight: 1.55, whiteSpace: "nowrap", ...NUM,
};

const RESET_STYLE: CSSProperties = {
  position: "absolute", top: 6, right: 14, zIndex: 3, fontSize: 12, fontWeight: 600,
  color: C.blue, background: C.fill, border: "none", borderRadius: 14, padding: "4px 10px", cursor: "pointer",
};

const AXIS_FONT = 11;
const HINT = "휠: 확대/축소 · 드래그: 이동 · 더블클릭: 처음으로";

// ===== 누적 추이 라인 차트 (평가액 / 투자금 / 수익금) =====
type SeriesKey = "value" | "invested" | "profit";
/** 디자인 시안. A: 기본, B: 수익 구간 색칠, C: 미니멀, D: 위아래 2단 */
export type PerfLook = "A" | "B" | "C" | "D";

export function PerfLineChart({
  points, start = 0, look = "A", fill = false,
}: {
  points: PerfPoint[];
  /** 처음 보여줄 시작 인덱스 (기간 버튼) */
  start?: number;
  look?: PerfLook;
  /** PC에서 높이를 화면 아래까지 늘리기 */
  fill?: boolean;
}) {
  const [boxRef, W, H] = useChartSize(fill);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hidden, setHidden] = useState<Record<SeriesKey, boolean>>({ value: false, invested: false, profit: look === "B" });
  const gid = useId().replace(/:/g, "");

  const n = points.length;
  const SERIES: { key: SeriesKey; label: string; color: string; width: number; dash?: string }[] = [
    { key: "value", label: "평가액", color: C.blue, width: look === "C" ? 3 : 2.4 },
    { key: "invested", label: "투자금", color: C.gray, width: 1.6, dash: "2 4" },
    { key: "profit", label: "수익금", color: C.green, width: look === "C" ? 2.4 : 2 },
  ];
  const shown = SERIES.filter((s) => !hidden[s.key]);
  const split = look === "D"; // 수익금은 아래 칸에 따로
  const topSeries = split ? shown.filter((s) => s.key !== "profit") : shown;
  const showProfitPanel = split && !hidden.profit;

  const PT = 12, PB = 26;
  const PR = look === "C" ? 64 : 12;
  // 왼쪽 여백은 눈금 글자 길이로 정하는데 눈금이 뷰에 의존하므로 넉넉한 고정값 사용
  const PL = look === "C" ? 14 : 58;
  const plot = { left: PL, width: Math.max(1, W - PL - PR) };
  const { view, dragging, startDrag, reset, zoomed } = useXZoom(boxRef, n, start, plot, Math.min(5, Math.max(0, n - 1)));
  const [lo, hi] = view;
  const i0 = Math.max(0, Math.floor(lo)), i1 = Math.min(n - 1, Math.ceil(hi));
  const vis = points.slice(i0, i1 + 1);

  const sx = (i: number) => (hi - lo <= 0 ? PL + plot.width / 2 : PL + ((i - lo) / (hi - lo)) * plot.width);

  // 칸 나누기 (D: 위 68% / 아래 32%)
  const gap = 34;
  const fullH = H - PT - PB;
  const topH = showProfitPanel ? (fullH - gap) * 0.68 : fullH;
  const botTop = PT + topH + gap, botH = fullH - topH - gap;

  // 위 칸 Y축: 보이는 구간·계열에 맞춰 자동 맞춤
  const yFit = (keys: SeriesKey[], count: number, zeroFloor: boolean) => {
    const vals = vis.flatMap((p) => keys.map((k) => p[k]));
    const rLo = vals.length ? Math.min(...vals) : 0;
    const rHi = vals.length ? Math.max(...vals) : 1;
    const pad = (rHi - rLo) * 0.06;
    const l = zeroFloor && rLo >= 0 && rLo < (rHi - rLo) * 0.5 ? 0 : rLo - pad;
    return niceScale(l, rHi + pad, count);
  };
  const ty = yFit(topSeries.map((s) => s.key), H > 400 ? 6 : W < 520 ? 4 : 5, true);
  const syTop = (v: number) => PT + topH - ((v - ty.min) / (ty.max - ty.min || 1)) * topH;
  const by = showProfitPanel ? yFit(["profit"], 3, true) : null;
  const syBot = (v: number) => (by ? botTop + botH - ((v - by.min) / (by.max - by.min || 1)) * botH : 0);
  const syOf = (k: SeriesKey) => (split && k === "profit" ? syBot : syTop);

  const idxs = vis.map((_, k) => i0 + k);
  const xTicks = W ? pickXTicks(vis.map((p) => p.label), idxs, sx, W < 520 ? 56 : 72) : [];

  // 화면 밖 한 점씩 더 그려서 가장자리가 끊기지 않게
  const d0 = Math.max(0, i0 - 1), d1 = Math.min(n - 1, i1 + 1);
  const pathOf = (k: SeriesKey, from = d0, to = d1) => {
    const sy = syOf(k);
    const pts: [number, number][] = [];
    for (let i = from; i <= to; i++) pts.push([sx(i), sy(points[i][k])]);
    return smoothPath(pts);
  };
  const revPathOf = (k: SeriesKey) => {
    const sy = syOf(k);
    const pts: [number, number][] = [];
    for (let i = d1; i >= d0; i--) pts.push([sx(i), sy(points[i][k])]);
    return smoothPath(pts).replace(/^M/, "L");
  };

  const onPointerMove = (e: RPointerEvent<SVGSVGElement>) => {
    if (!n || dragging) return;
    const r = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - r.left - PL) / plot.width));
    setHoverIdx(Math.max(0, Math.min(n - 1, Math.round(lo + frac * (hi - lo)))));
  };

  const hp = hoverIdx !== null && !dragging ? points[hoverIdx] : null;
  const prev = hoverIdx ? points[hoverIdx - 1] : null;
  const hx = hoverIdx !== null ? sx(hoverIdx) : 0;
  const tipLeft = hx > W * 0.55;
  const last = points[n - 1];
  const lastVisible = n > 0 && i1 === n - 1;

  // C: 끝값 라벨과 겹치는 오른쪽 눈금 글자는 숨김
  const pillYs = look === "C" && lastVisible && last ? shown.map((s) => syTop(last[s.key])) : [];
  const yAxis = (scale: { ticks: number[] }, sy: (v: number) => number, top: number, h: number) =>
    scale.ticks.map((v) => {
      const y = sy(v);
      if (y < top - 0.5 || y > top + h + 0.5) return null;
      return (
        <g key={v}>
          <line x1={PL} x2={W - PR} y1={y} y2={y} stroke={C.sep}
            strokeWidth={v === 0 ? 1.2 : 1} strokeDasharray={look === "C" && v !== 0 ? "2 4" : undefined} />
          {look === "C" ? (pillYs.some((py) => Math.abs(py - y) < 14) ? null :
            <text x={W - PR + 8} y={y + 4} fontSize={AXIS_FONT} fill={C.sec} textAnchor="start" style={NUM}>{fmtKShort(v)}</text>
          ) : (
            <text x={PL - 8} y={y + 4} fontSize={AXIS_FONT} fill={C.sec} textAnchor="end" style={NUM}>{fmtKShort(v)}</text>
          )}
        </g>
      );
    });

  return (
    <div>
      <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap", alignItems: "center" }}>
        {SERIES.map((s) => {
          const off = hidden[s.key];
          return (
            <button key={s.key} type="button"
              onClick={() => setHidden((h) => ({ ...h, [s.key]: !h[s.key] }))}
              title={off ? "눌러서 보이기" : "눌러서 숨기기"}
              style={{
                display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600,
                color: off ? C.ter : s.color, background: C.fill, borderRadius: 20, padding: "4px 11px",
                border: "none", cursor: "pointer", opacity: off ? 0.6 : 1, textDecoration: off ? "line-through" : "none",
              }}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: off ? C.ter : s.color }} />
              {s.label}
            </button>
          );
        })}
        {look === "B" && (
          <span style={{ fontSize: 12, color: C.sec, marginLeft: 4 }}>
            <span style={{ color: C.red }}>■</span> 수익 구간 <span style={{ color: C.blue, marginLeft: 6 }}>■</span> 손실 구간
          </span>
        )}
      </div>
      <div ref={boxRef} style={{ position: "relative", width: "100%", height: H }} title={HINT}>
        {zoomed && <button type="button" style={RESET_STYLE} onClick={reset}>전체 보기</button>}
        {W > 0 && (
          <svg width={W} height={H}
            style={{ display: "block", userSelect: "none", touchAction: "pan-y", cursor: dragging ? "grabbing" : "crosshair" }}
            onPointerMove={onPointerMove}
            onPointerDown={(e) => { if (startDrag(e)) setHoverIdx(null); else onPointerMove(e); }}
            onPointerLeave={(e) => { if (e.pointerType === "mouse") setHoverIdx(null); }}
            onDoubleClick={reset}>
            <defs>
              <linearGradient id={`${gid}-v`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={C.blue} stopOpacity={look === "D" ? 0.26 : 0.16} />
                <stop offset="100%" stopColor={C.blue} stopOpacity="0" />
              </linearGradient>
              <clipPath id={`${gid}-top`}><rect x={PL} y={PT - 6} width={plot.width} height={topH + 12} /></clipPath>
              <clipPath id={`${gid}-bot`}><rect x={PL} y={botTop - 6} width={plot.width} height={botH + 12} /></clipPath>
              {look === "B" && n > 1 && (
                <>
                  <clipPath id={`${gid}-above`}>
                    <path d={`${pathOf("invested")} L${sx(d1)},${PT - 10} L${sx(d0)},${PT - 10} Z`} />
                  </clipPath>
                  <clipPath id={`${gid}-below`}>
                    <path d={`${pathOf("invested")} L${sx(d1)},${PT + topH + 10} L${sx(d0)},${PT + topH + 10} Z`} />
                  </clipPath>
                </>
              )}
              {showProfitPanel && (
                <>
                  <clipPath id={`${gid}-pos`}><rect x={PL} y={botTop - 6} width={plot.width} height={Math.max(0, syBot(0) - botTop + 6)} /></clipPath>
                  <clipPath id={`${gid}-neg`}><rect x={PL} y={syBot(0)} width={plot.width} height={Math.max(0, botTop + botH - syBot(0) + 6)} /></clipPath>
                </>
              )}
            </defs>

            {yAxis(ty, syTop, PT, topH)}
            {showProfitPanel && by && (
              <>
                {yAxis(by, syBot, botTop, botH)}
                <text x={PL} y={botTop - 14} fontSize={12} fontWeight={700} fill={C.sec}>수익금</text>
              </>
            )}
            {xTicks.map(({ i, text }) => (
              <text key={i} x={sx(i)} y={H - 7} fontSize={AXIS_FONT} fill={C.sec}
                textAnchor={sx(i) < PL + 20 ? "start" : sx(i) > W - PR - 20 ? "end" : "middle"} style={NUM}>{text}</text>
            ))}

            {n > 1 && (
              <g clipPath={`url(#${gid}-top)`}>
                {/* 면 채우기 */}
                {look === "B" && !hidden.value && !hidden.invested ? (
                  <>
                    <path d={`${pathOf("value")} ${revPathOf("invested")} Z`} fill={C.red} opacity="0.16" clipPath={`url(#${gid}-above)`} />
                    <path d={`${pathOf("value")} ${revPathOf("invested")} Z`} fill={C.blue} opacity="0.18" clipPath={`url(#${gid}-below)`} />
                  </>
                ) : look !== "C" && !hidden.value ? (
                  <path d={`${pathOf("value")} L${sx(d1).toFixed(1)},${PT + topH} L${sx(d0).toFixed(1)},${PT + topH} Z`} fill={`url(#${gid}-v)`} />
                ) : null}
                {topSeries.map((s) => (
                  <path key={s.key} d={pathOf(s.key)} fill="none" stroke={s.color} strokeWidth={s.width}
                    strokeDasharray={s.dash || "none"} strokeLinejoin="round" strokeLinecap="round" />
                ))}
              </g>
            )}

            {showProfitPanel && n > 1 && (
              <g clipPath={`url(#${gid}-bot)`}>
                <path d={`${pathOf("profit")} L${sx(d1).toFixed(1)},${syBot(0)} L${sx(d0).toFixed(1)},${syBot(0)} Z`}
                  fill={C.red} opacity="0.2" clipPath={`url(#${gid}-pos)`} />
                <path d={`${pathOf("profit")} L${sx(d1).toFixed(1)},${syBot(0)} L${sx(d0).toFixed(1)},${syBot(0)} Z`}
                  fill={C.blue} opacity="0.22" clipPath={`url(#${gid}-neg)`} />
                <path d={pathOf("profit")} fill="none" stroke={last && last.profit >= 0 ? C.red : C.blue} strokeWidth="1.8" strokeLinejoin="round" />
              </g>
            )}

            {/* 끝점 */}
            {lastVisible && last && shown.filter((s) => !s.dash).map((s) => {
              const cy = syOf(s.key)(last[s.key]);
              const col = split && s.key === "profit" ? (last.profit >= 0 ? C.red : C.blue) : s.color;
              return (
                <g key={s.key}>
                  <circle cx={sx(n - 1)} cy={cy} r="7" fill={col} opacity="0.16" />
                  <circle cx={sx(n - 1)} cy={cy} r="3.4" fill={col} stroke={C.card} strokeWidth="1.5" />
                </g>
              );
            })}
            {/* C: 끝값 라벨 */}
            {look === "C" && lastVisible && last && shown.map((s) => (
              <g key={s.key}>
                <rect x={W - PR + 4} y={syTop(last[s.key]) - 9} width={PR - 6} height={18} rx={9} fill={s.color} />
                <text x={W - PR + 4 + (PR - 6) / 2} y={syTop(last[s.key]) + 4} fontSize={11} fontWeight={700} fill="#fff" textAnchor="middle" style={NUM}>
                  {fmtKShort(last[s.key])}
                </text>
              </g>
            ))}

            {hp && hoverIdx !== null && (
              <g pointerEvents="none">
                <line x1={hx} x2={hx} y1={PT} y2={H - PB} stroke={C.sec} strokeWidth="1" strokeDasharray="3 3" />
                {shown.map((s) => (
                  <circle key={s.key} cx={hx} cy={syOf(s.key)(hp[s.key])} r="4"
                    fill={split && s.key === "profit" ? (hp.profit >= 0 ? C.red : C.blue) : s.color} stroke={C.card} strokeWidth="1.5" />
                ))}
              </g>
            )}
          </svg>
        )}
        {hp && (
          <div style={{ ...TIP_STYLE, ...(tipLeft ? { right: W - hx + 12 } : { left: hx + 12 }) }}>
            <div style={{ fontWeight: 700, color: C.label, marginBottom: 2 }}>{hp.label}</div>
            <div style={{ color: C.blue }}>평가액 <b>{won(hp.value)}</b>
              {prev && <span style={{ color: hp.value - prev.value >= 0 ? C.red : C.blue, marginLeft: 6 }}>({signedWon(hp.value - prev.value)})</span>}
            </div>
            <div style={{ color: C.sec }}>투자금 {won(hp.invested)}</div>
            <div style={{ color: hp.profit >= 0 ? C.red : C.blue }}>
              수익금 <b>{signedWon(hp.profit)}</b>
              {hp.invested > 0 && <span style={{ marginLeft: 6 }}>({hp.profit >= 0 ? "+" : ""}{((hp.profit / hp.invested) * 100).toFixed(1)}%)</span>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ===== 기간별 수익금 막대 차트 =====
export function ProfitBarChart({ bars, start = 0, fill = false }: { bars: ProfitBar[]; start?: number; fill?: boolean }) {
  const [boxRef, W, H] = useChartSize(fill);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const PT = 12, PB = 26, PR = 12, PL = 58;
  const n = bars.length;
  const plot = { left: PL, width: Math.max(1, W - PL - PR) };
  // 막대는 슬롯 단위: view [lo, hi]는 보이는 첫/마지막 막대 인덱스
  const { view, dragging, startDrag, reset, zoomed } = useXZoom(boxRef, n, start, plot, Math.min(4, Math.max(0, n - 1)));
  const [lo, hi] = view;
  const count = hi - lo + 1;
  const slot = plot.width / count;
  const barW = Math.max(1, Math.min(40, slot * 0.68));
  const cx = (i: number) => PL + slot * (i - lo + 0.5);
  const i0 = Math.max(0, Math.floor(lo)), i1 = Math.min(n - 1, Math.ceil(hi));
  const vis = bars.slice(i0, i1 + 1);

  const vals = vis.map((b) => b.value);
  const { min: yMin, max: yMax, ticks } = niceScale(Math.min(0, ...vals), Math.max(0, ...vals), H > 400 ? 6 : W < 520 ? 4 : 5);
  const sy = (v: number) => H - PB - ((v - yMin) / (yMax - yMin || 1)) * (H - PB - PT);

  const idxs = vis.map((_, k) => i0 + k);
  const isDaily = n > 0 && (bars[0].full ?? "").length >= 10;
  const xTicks = !W ? [] : isDaily
    ? pickXTicks(vis.map((b) => b.full ?? ""), idxs, cx, W < 520 ? 56 : 72)
    : (() => {
        const out: { i: number; text: string }[] = [];
        let lastX = -Infinity;
        idxs.forEach((i) => {
          if (cx(i) - lastX < 40) return;
          out.push({ i, text: bars[i].label });
          lastX = cx(i);
        });
        return out;
      })();

  const onPointerMove = (e: RPointerEvent<SVGSVGElement>) => {
    if (!n || dragging) return;
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(lo + (e.clientX - r.left - PL) / slot);
    setHoverIdx(Math.max(i0, Math.min(i1, i)));
  };

  const hb = hoverIdx !== null && !dragging ? bars[hoverIdx] : null;
  const hx = hoverIdx !== null ? cx(hoverIdx) : 0;
  const tipLeft = hx > W * 0.55;
  const y0 = sy(0);
  const cid = useId().replace(/:/g, "");

  return (
    <div ref={boxRef} style={{ position: "relative", width: "100%", height: H }} title={HINT}>
      {zoomed && <button type="button" style={RESET_STYLE} onClick={reset}>전체 보기</button>}
      {W > 0 && (
        <svg width={W} height={H}
          style={{ display: "block", userSelect: "none", touchAction: "pan-y", cursor: dragging ? "grabbing" : "crosshair" }}
          onPointerMove={onPointerMove}
          onPointerDown={(e) => { if (startDrag(e)) setHoverIdx(null); else onPointerMove(e); }}
          onPointerLeave={(e) => { if (e.pointerType === "mouse") setHoverIdx(null); }}
          onDoubleClick={reset}>
          <defs>
            <clipPath id={cid}><rect x={PL} y={PT} width={plot.width} height={H - PT - PB} /></clipPath>
          </defs>
          {ticks.map((v) => {
            const y = sy(v);
            return (
              <g key={v}>
                <line x1={PL} x2={W - PR} y1={y} y2={y} stroke={C.sep} strokeWidth="1" />
                <text x={PL - 8} y={y + 4} fontSize={AXIS_FONT} fill={C.sec} textAnchor="end" style={NUM}>{fmtKShort(v)}</text>
              </g>
            );
          })}
          <g clipPath={`url(#${cid})`}>
            {hb && <rect x={hx - slot / 2} y={PT} width={slot} height={H - PB - PT} fill={C.fill} />}
            {idxs.map((i) => {
              const b = bars[i];
              const yv = sy(b.value);
              const top = Math.min(yv, y0);
              const h = Math.max(1, Math.abs(y0 - yv));
              return (
                <rect key={i} x={cx(i) - barW / 2} y={top} width={barW} height={h}
                  rx={Math.min(4, barW / 3)} fill={b.value >= 0 ? C.red : C.blue}
                  opacity={hoverIdx === null || hoverIdx === i ? 0.85 : 0.45} />
              );
            })}
          </g>
          <line x1={PL} x2={W - PR} y1={y0} y2={y0} stroke={C.sec} strokeWidth="1" />
          {xTicks.map(({ i, text }) => {
            const x = cx(i);
            if (x < PL || x > W - PR) return null;
            return (
              <text key={i} x={x} y={H - 7} fontSize={AXIS_FONT} fill={C.sec}
                textAnchor={x < PL + 20 ? "start" : x > W - PR - 20 ? "end" : "middle"} style={NUM}>{text}</text>
            );
          })}
        </svg>
      )}
      {hb && (
        <div style={{ ...TIP_STYLE, ...(tipLeft ? { right: W - hx + slot / 2 + 8 } : { left: hx + slot / 2 + 8 }) }}>
          <div style={{ fontWeight: 700, color: C.label, marginBottom: 2 }}>{hb.full ?? hb.label}</div>
          <div style={{ color: hb.value >= 0 ? C.red : C.blue, fontWeight: 600 }}>{signedWon(hb.value)}</div>
        </div>
      )}
    </div>
  );
}
