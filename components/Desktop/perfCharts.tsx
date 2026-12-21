"use client";
import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";
import { C, NUM } from "@/lib/glow-theme";
import type { PerfPoint, ProfitBar } from "@/lib/tabletV2Helpers";

// ===== 공통 헬퍼 =====

/** 그래프 위에 겹쳐 쓰는 숫자가 선과 섞이지 않도록 흰 테두리 */
const HALO: CSSProperties = { paintOrder: "stroke", stroke: "var(--glow-card)", strokeWidth: 3, strokeLinejoin: "round" };
const PILL_W = 64; // 현재값 라벨 폭

function scrollParentOf(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if (oy === "auto" || oy === "scroll") return p;
  }
  return null;
}

/**
 * 화면 배율(PC는 시안 1440px 화면을 통째로 확대·축소한다).
 * 마우스 좌표·getBoundingClientRect 값은 배율이 곱해진 값이라 이걸로 나눠 CSS px로 바꾼다.
 */
function zoomOf(el: Element | null): number {
  const root = el?.closest(".glow-v2");
  if (!(root instanceof HTMLElement) || !root.offsetWidth) return 1;
  const z = root.getBoundingClientRect().width / root.offsetWidth;
  return z > 0 && Number.isFinite(z) ? z : 1;
}

/**
 * 차트 박스의 실제 폭과 높이(px).
 * 폭은 부모를 따라가고, PC(768px 이상)에서 fill이면 차트 카드 아래 끝을
 * 왼쪽 사이드바 종목 목록(현금성 자산 칸) 아래 끝보다 종목 한 칸만큼 더 아래에 맞춘다. 목록이 없으면 화면 바닥 근처까지.
 */
function useChartSize(fill: boolean): [React.RefObject<HTMLDivElement | null>, number, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 290]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const CARD_PAD = 0; // 차트 박스 안쪽 여백 없음 (페이지 좌우 여백만 쓴다)
    // 스크롤과 무관한 위치(스크롤 영역 맨 위 기준)
    const staticTop = (node: HTMLElement, edge: "top" | "bottom") => {
      const sp = scrollParentOf(node);
      return node.getBoundingClientRect()[edge] / zoomOf(node) + (sp ? sp.scrollTop : window.scrollY);
    };
    const update = () => {
      const w = el.offsetWidth;
      let h = w < 520 ? 230 : 290;
      if (fill && window.innerWidth >= 768) {
        const list = document.querySelector<HTMLElement>("[data-glow-list]");
        const top = staticTop(el, "top");
        if (list && list.offsetParent) {
          // 목록 아래 끝 + 종목 두 칸 높이만큼 더 (그래프를 크게)
          const row = list.firstElementChild as HTMLElement | null;
          const rowH = row ? row.offsetHeight : 0;
          h = staticTop(list, "bottom") + rowH * 2 - top - CARD_PAD;
        } else {
          const sp = scrollParentOf(el);
          const spH = sp ? sp.clientHeight : window.innerHeight / zoomOf(el);
          const spTop = sp ? sp.getBoundingClientRect().top / zoomOf(sp) : 0;
          h = spH + spTop - top - CARD_PAD - 44;
        }
        h = Math.round(Math.max(290, Math.min(1400, h)));
      }
      setSize((s) => (s[0] === w && s[1] === h ? s : [w, h]));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    // 사이드바 목록이 데이터 로딩 등으로 길이가 바뀌면 다시 맞춘다
    const list = document.querySelector<HTMLElement>("[data-glow-list]");
    if (list) ro.observe(list);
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
      const x = (e.clientX - r.left) / zoomOf(el);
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
    const z = zoomOf(e.currentTarget);
    const [lo0, hi0] = live.current.view;
    let moved = false;
    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - x0) / z;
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
// 스타일: 네이버 증권 선 차트처럼 꺾은선 + 오른쪽 축 + 세로 눈금선 + 최고/최저 표시 + 현재값 라벨
type SeriesKey = "value" | "invested" | "profit";
/** 라인 차트 색: 평가액은 글자색(라이트 검정 / 다크 흰색), 수익금은 오렌지 */
const COL = { value: C.label, invested: "#B0B5BD", profit: "#F08C2E" };
const GRID_OPACITY = 0.55;
const SERIES: { key: SeriesKey; label: string; color: string; width: number; dash?: string }[] = [
  { key: "value", label: "평가액", color: COL.value, width: 2.6 },
  { key: "invested", label: "투자금", color: COL.invested, width: 1.6, dash: "3 4" },
  { key: "profit", label: "수익금", color: COL.profit, width: 2.2 },
];

function linePath(pts: [number, number][]): string {
  return pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
}

/** 오른쪽 축의 현재값 라벨이 겹치지 않게 위아래로 밀어낸다. */
function spreadLabels(ys: number[], minGap: number, top: number, bottom: number): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < order.length; k++) order[k].y = Math.max(order[k].y, order[k - 1].y + minGap);
  const over = order.length ? order[order.length - 1].y - bottom : 0;
  if (over > 0) order.forEach((o) => (o.y -= over));
  if (order.length && order[0].y < top) { const d = top - order[0].y; order.forEach((o) => (o.y += d)); }
  const out: number[] = [];
  order.forEach((o) => (out[o.i] = o.y));
  return out;
}

export function PerfLineChart({
  points, start = 0, fill = false,
}: {
  points: PerfPoint[];
  /** 처음 보여줄 시작 인덱스 (기간 버튼) */
  start?: number;
  /** PC에서 높이를 화면 아래까지 늘리기 */
  fill?: boolean;
}) {
  const [boxRef, W, H] = useChartSize(fill);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [over, setOver] = useState(false); // 마우스가 그래프 위에 있을 때만 숫자 표시
  const [hidden, setHidden] = useState<Record<SeriesKey, boolean>>({ value: false, invested: false, profit: false });
  const gid = useId().replace(/:/g, "");

  const n = points.length;
  const shown = SERIES.filter((s) => !hidden[s.key]);

  const PT = 30, PB = 26, PL = 6, PR = 6; // 그래프를 오른쪽 끝까지 쓴다 (숫자는 마우스를 올렸을 때만 안쪽에 표시)
  const plot = { left: PL, width: Math.max(1, W - PL - PR) };
  const plotH = H - PT - PB;
  const { view, dragging, startDrag, reset, zoomed } = useXZoom(boxRef, n, start, plot, Math.min(5, Math.max(0, n - 1)));
  const [lo, hi] = view;
  const i0 = Math.max(0, Math.floor(lo)), i1 = Math.min(n - 1, Math.ceil(hi));
  const vis = points.slice(i0, i1 + 1);

  const sx = (i: number) => (hi - lo <= 0 ? PL + plot.width / 2 : PL + ((i - lo) / (hi - lo)) * plot.width);

  // Y축: 보이는 구간·계열에 맞춰 자동 맞춤
  const vals = vis.flatMap((p) => shown.map((s) => p[s.key]));
  const rLo = vals.length ? Math.min(...vals) : 0;
  const rHi = vals.length ? Math.max(...vals) : 1;
  const pad = (rHi - rLo) * 0.06;
  const yLo = rLo >= 0 && rLo < (rHi - rLo) * 0.5 ? 0 : rLo - pad;
  const ty = niceScale(yLo, rHi + pad, H > 400 ? 6 : W < 520 ? 4 : 5);
  const sy = (v: number) => PT + plotH - ((v - ty.min) / (ty.max - ty.min || 1)) * plotH;

  const idxs = vis.map((_, k) => i0 + k);
  const xTicks = W ? pickXTicks(vis.map((p) => p.label), idxs, sx, W < 520 ? 56 : 80) : [];

  // 화면 밖 한 점씩 더 그려서 가장자리가 끊기지 않게
  const d0 = Math.max(0, i0 - 1), d1 = Math.min(n - 1, i1 + 1);
  const pathOf = (k: SeriesKey) => {
    const pts: [number, number][] = [];
    for (let i = d0; i <= d1; i++) pts.push([sx(i), sy(points[i][k])]);
    return linePath(pts);
  };

  const onPointerMove = (e: RPointerEvent<SVGSVGElement>) => {
    if (!n || dragging) return;
    const r = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, ((e.clientX - r.left) / zoomOf(e.currentTarget) - PL) / plot.width));
    setHoverIdx(Math.max(0, Math.min(n - 1, Math.round(lo + frac * (hi - lo)))));
  };

  const hp = hoverIdx !== null && !dragging ? points[hoverIdx] : null;
  const showNums = over || dragging;
  const prev = hoverIdx ? points[hoverIdx - 1] : null;
  const hx = hoverIdx !== null ? sx(hoverIdx) : 0;
  const tipLeft = hx > W * 0.55;
  const last = n ? points[n - 1] : null;

  // 보이는 구간의 평가액 최고/최저 (현재값 대비 %)
  const hiLo = (() => {
    if (!last || hidden.value || vis.length < 2) return null;
    let iMax = i0, iMin = i0;
    for (let i = i0; i <= i1; i++) {
      if (points[i].value > points[iMax].value) iMax = i;
      if (points[i].value < points[iMin].value) iMin = i;
    }
    const pct = (base: number) => (base ? ((last.value - base) / base) * 100 : 0);
    return { iMax, iMin, maxPct: pct(points[iMax].value), minPct: pct(points[iMin].value) };
  })();
  const fmtPct = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;

  // 오른쪽 축의 현재값 라벨
  const pillVals = last ? shown.map((s) => ({ s, v: last[s.key] })) : [];
  const pillYs = spreadLabels(pillVals.map((p) => sy(p.v)), 20, PT, PT + plotH);

  const hiLoLabel = (i: number, text: string, above: boolean) => {
    const x = sx(i), y = sy(points[i].value);
    if (x < PL - 1 || x > W - PR + 1) return null;
    const w = text.length * 6.4 + 8;
    const anchorX = Math.max(PL + w / 2, Math.min(W - PR - w / 2, x));
    const ty2 = above ? y - 12 : y + 20;
    return (
      <g pointerEvents="none">
        <path d={above ? `M${x - 4},${y - 8} L${x + 4},${y - 8} L${x},${y - 3} Z` : `M${x - 4},${y + 8} L${x + 4},${y + 8} L${x},${y + 3} Z`} fill={C.label} />
        <text x={anchorX} y={ty2} fontSize={12} fill={C.label} textAnchor="middle" style={NUM}>{text}</text>
      </g>
    );
  };

  return (
    <div>
      <div style={{ display: "flex", gap: 8, marginBottom: 6, flexWrap: "wrap", alignItems: "center" }}>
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
      </div>
      <div ref={boxRef} style={{ position: "relative", width: "100%", height: H }} title={HINT}>
        {zoomed && <button type="button" style={{ ...RESET_STYLE, right: PR + 6 }} onClick={reset}>전체 보기</button>}
        {W > 0 && (
          <svg width={W} height={H}
            style={{ display: "block", userSelect: "none", touchAction: "pan-y", cursor: dragging ? "grabbing" : "crosshair" }}
            onPointerMove={onPointerMove}
            onPointerDown={(e) => { if (startDrag(e)) setHoverIdx(null); else onPointerMove(e); }}
            onPointerEnter={(e) => { if (e.pointerType === "mouse") setOver(true); }}
            onPointerLeave={(e) => { if (e.pointerType === "mouse") { setHoverIdx(null); setOver(false); } }}
            onDoubleClick={reset}>
            <defs>
              <linearGradient id={`${gid}-v`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={COL.value} stopOpacity="0.12" />
                <stop offset="100%" stopColor={COL.value} stopOpacity="0" />
              </linearGradient>
              <clipPath id={`${gid}-c`}><rect x={PL} y={PT - 4} width={plot.width} height={plotH + 8} /></clipPath>
            </defs>

            {/* 세로 눈금선 + X축 라벨 */}
            {xTicks.map(({ i, text }) => (
              <g key={i}>
                <line x1={sx(i)} x2={sx(i)} y1={PT} y2={PT + plotH} stroke={C.sep} strokeWidth="1" opacity={GRID_OPACITY} />
                <text x={sx(i)} y={H - 7} fontSize={AXIS_FONT} fill={C.sec}
                  textAnchor={sx(i) < PL + 20 ? "start" : sx(i) > W - PR - 20 ? "end" : "middle"} style={NUM}>{text}</text>
              </g>
            ))}
            {/* 가로 눈금선 + 오른쪽 Y축 라벨 (현재값 라벨과 겹치면 숨김) */}
            {ty.ticks.map((v) => {
              const y = sy(v);
              if (y < PT - 0.5 || y > PT + plotH + 0.5) return null;
              return (
                <g key={v}>
                  <line x1={PL} x2={W - PR} y1={y} y2={y} stroke={C.sep} strokeWidth={v === 0 ? 1.2 : 1} opacity={v === 0 ? 1 : GRID_OPACITY} />
                  {showNums && !pillYs.some((py) => Math.abs(py - y) < 14) && (
                    <text x={W - PR - 4} y={y - 4} fontSize={AXIS_FONT} fill={C.sec} textAnchor="end" style={{ ...NUM, ...HALO }}>{fmtKShort(v)}</text>
                  )}
                </g>
              );
            })}
            {/* 오른쪽 축선 / 아래 축선 */}
            <line x1={W - PR} x2={W - PR} y1={PT} y2={PT + plotH} stroke={C.sep} strokeWidth="1" />
            <line x1={PL} x2={W - PR} y1={PT + plotH} y2={PT + plotH} stroke={C.sep} strokeWidth="1" />

            {n > 1 && (
              <g clipPath={`url(#${gid}-c)`}>
                {!hidden.value && (
                  <path d={`${pathOf("value")} L${sx(d1).toFixed(1)},${PT + plotH} L${sx(d0).toFixed(1)},${PT + plotH} Z`} fill={`url(#${gid}-v)`} />
                )}
                {[...shown].reverse().map((s) => (
                  <path key={s.key} d={pathOf(s.key)} fill="none" stroke={s.color} strokeWidth={s.width}
                    strokeDasharray={s.dash || "none"} strokeLinejoin="round" strokeLinecap="round" />
                ))}
              </g>
            )}

            {/* 최고 / 최저 */}
            {hiLo && hiLoLabel(hiLo.iMax, `최고 ${won(points[hiLo.iMax].value)} (${fmtPct(hiLo.maxPct)})`, true)}
            {hiLo && hiLo.iMin !== hiLo.iMax && hiLoLabel(hiLo.iMin, `최저 ${won(points[hiLo.iMin].value)} (${fmtPct(hiLo.minPct)})`, false)}

            {/* 현재값 라벨 (오른쪽 축) */}
            {showNums && pillVals.map(({ s, v }, k) => {
              const ly = pillYs[k];
              const R = W - PR, L = R - PILL_W;
              return (
                <g key={s.key} pointerEvents="none">
                  <path d={`M${L},${ly} L${L + 6},${ly - 9} L${R},${ly - 9} L${R},${ly + 9} L${L + 6},${ly + 9} Z`} fill={s.color} />
                  <text x={L + 3 + PILL_W / 2} y={ly + 4} fontSize={11.5} fontWeight={700} fill={s.key === "value" ? C.card : "#fff"} textAnchor="middle" style={NUM}>
                    {fmtKShort(v)}
                  </text>
                </g>
              );
            })}

            {hp && hoverIdx !== null && (
              <g pointerEvents="none">
                <line x1={hx} x2={hx} y1={PT} y2={PT + plotH} stroke={C.sec} strokeWidth="1" strokeDasharray="3 3" />
                {shown.map((s) => (
                  <circle key={s.key} cx={hx} cy={sy(hp[s.key])} r="4" fill={s.color} stroke={C.card} strokeWidth="1.5" />
                ))}
              </g>
            )}
          </svg>
        )}
        {hp && (
          <div style={{ ...TIP_STYLE, top: PT + 4, ...(tipLeft ? { right: W - hx + 12 } : { left: hx + 12 }) }}>
            <div style={{ fontWeight: 700, color: C.label, marginBottom: 2 }}>{hp.label}</div>
            <div style={{ color: COL.value }}>평가액 <b>{won(hp.value)}</b>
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
  const [over, setOver] = useState(false); // 마우스가 그래프 위에 있을 때만 숫자 표시

  const PT = 12, PB = 26, PR = 6, PL = 6;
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
    const i = Math.floor(lo + ((e.clientX - r.left) / zoomOf(e.currentTarget) - PL) / slot);
    setHoverIdx(Math.max(i0, Math.min(i1, i)));
  };

  const hb = hoverIdx !== null && !dragging ? bars[hoverIdx] : null;
  const hx = hoverIdx !== null ? cx(hoverIdx) : 0;
  const tipLeft = hx > W * 0.55;
  const y0 = sy(0);
  const cid = useId().replace(/:/g, "");

  return (
    <div ref={boxRef} style={{ position: "relative", width: "100%", height: H }} title={HINT}>
      {zoomed && <button type="button" style={{ ...RESET_STYLE, right: PR + 6 }} onClick={reset}>전체 보기</button>}
      {W > 0 && (
        <svg width={W} height={H}
          style={{ display: "block", userSelect: "none", touchAction: "pan-y", cursor: dragging ? "grabbing" : "crosshair" }}
          onPointerMove={onPointerMove}
          onPointerDown={(e) => { if (startDrag(e)) setHoverIdx(null); else onPointerMove(e); }}
          onPointerEnter={(e) => { if (e.pointerType === "mouse") setOver(true); }}
            onPointerLeave={(e) => { if (e.pointerType === "mouse") { setHoverIdx(null); setOver(false); } }}
          onDoubleClick={reset}>
          <defs>
            <clipPath id={cid}><rect x={PL} y={PT} width={plot.width} height={H - PT - PB} /></clipPath>
          </defs>
          {ticks.map((v) => {
            const y = sy(v);
            return (
              <g key={v}>
                <line x1={PL} x2={W - PR} y1={y} y2={y} stroke={C.sep} strokeWidth="1" opacity={GRID_OPACITY} />
                {(over || dragging) && (
                  <text x={W - PR - 4} y={y - 4} fontSize={AXIS_FONT} fill={C.sec} textAnchor="end" style={{ ...NUM, ...HALO }}>{fmtKShort(v)}</text>
                )}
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
          <line x1={W - PR} x2={W - PR} y1={PT} y2={H - PB} stroke={C.sep} strokeWidth="1" />
          {xTicks.map(({ i, text }) => {
            const x = cx(i);
            if (x < PL || x > W - PR) return null;
            return (
              <g key={i}>
              <line x1={x} x2={x} y1={PT} y2={H - PB} stroke={C.sep} strokeWidth="1" opacity={GRID_OPACITY} />
              <text x={x} y={H - 7} fontSize={AXIS_FONT} fill={C.sec}
                textAnchor={x < PL + 20 ? "start" : x > W - PR - 20 ? "end" : "middle"} style={NUM}>{text}</text>
              </g>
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
