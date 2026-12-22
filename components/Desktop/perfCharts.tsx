"use client";
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode, type PointerEvent as RPointerEvent } from "react";
import { C, NUM } from "@/lib/glow-theme";
import type { PerfPoint, ProfitBar } from "@/lib/tabletV2Helpers";

// ===== 공통 헬퍼 =====

/** 그래프 위에 겹쳐 쓰는 숫자가 선과 섞이지 않도록 흰 테두리 */
const HALO: CSSProperties = { paintOrder: "stroke", stroke: "var(--glow-card)", strokeWidth: 3, strokeLinejoin: "round" };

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
          // 목록 아래 끝 + 종목 한 칸 높이만큼 더
          const row = list.firstElementChild as HTMLElement | null;
          const rowH = row ? row.offsetHeight : 0;
          h = staticTop(list, "bottom") + rowH - top - CARD_PAD;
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
  const setRange = (lo: number, hi: number) => setView(clamp(lo, hi));
  return { view, setRange, dragging, startDrag, reset, zoomed };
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

// ===== 누적 추이 라인 차트 (평가액 + 투자금) =====
// 위의 큰 숫자가 곧 범례이자 설명 상자다. 평가액은 선 하나, 투자금은 회색 바닥으로 그려
// 선이 바닥 위로 뜬 만큼이 수익으로 읽힌다. 아래 미니맵으로 보는 구간을 바꾼다.
const GRID_OPACITY = 0.55;
const NAV_H = 40;   // 미니맵 높이
const NAV_GAP = 12; // 그래프와 미니맵 사이

function linePath(pts: [number, number][]): string {
  return pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
}

/** 1억 7,822만 / 1,200만 */
function fmtEokMan(v: number): string {
  const m = Math.round(Math.abs(v) / 1e4);
  const eok = Math.floor(m / 1e4), rest = m % 1e4;
  if (!eok) return `${m.toLocaleString("ko-KR")}만`;
  return `${eok.toLocaleString("ko-KR")}억${rest ? ` ${rest.toLocaleString("ko-KR")}만` : ""}`;
}

/** 투자금이 바뀐 날 표시. 큰 금액부터 자리를 잡고, 너무 가까운 작은 변동은 생략한다. */
function pickDeposits(points: PerfPoint[], i0: number, i1: number, sx: (i: number) => number, left: number, right: number) {
  const minAmt = Math.max(1e5, (points[points.length - 1]?.invested ?? 0) * 0.01);
  const all: { i: number; x: number; amt: number }[] = [];
  for (let i = Math.max(1, i0); i <= i1; i++) {
    const amt = points[i].invested - points[i - 1].invested;
    const x = sx(i);
    if (Math.abs(amt) >= minAmt && x >= left + 8 && x <= right - 8) all.push({ i, x, amt });
  }
  all.sort((a, b) => Math.abs(b.amt) - Math.abs(a.amt));
  const out: { i: number; x: number; amt: number; label: boolean }[] = [];
  for (const d of all) {
    if (out.some((o) => Math.abs(o.x - d.x) < 26)) continue;
    const label = d.x > left + 28 && d.x < right - 28 && !out.some((o) => o.label && Math.abs(o.x - d.x) < 62);
    out.push({ ...d, label });
  }
  return out;
}

/** 전체 기간 미니맵. 손잡이를 끌면 구간이 바뀌고, 가운데를 끌면 구간이 통째로 움직인다. */
function MiniMap({ points, view, minSpan, W, left, right, onChange }: {
  points: PerfPoint[]; view: [number, number]; minSpan: number;
  W: number; left: number; right: number; onChange: (lo: number, hi: number) => void;
}) {
  const max = points.length - 1;
  const width = Math.max(1, right - left);
  const x = (i: number) => left + (i / max) * width;
  const top = Math.max(1, ...points.map((p) => p.value)) * 1.12;
  const y = (v: number) => NAV_H - (Math.max(0, v) / top) * NAV_H;
  const area = `${linePath(points.map((p, i) => [x(i), y(p.value)]))} L${right},${NAV_H} L${left},${NAV_H} Z`;
  const xl = x(view[0]), xr = x(view[1]);

  const onPointerDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    const svg = e.currentTarget;
    const z = zoomOf(svg);
    const at = (clientX: number) => (((clientX - svg.getBoundingClientRect().left) / z - left) / width) * max;
    const px = x(at(e.clientX));
    let [lo, hi] = view;
    const span = hi - lo;
    let part: "lo" | "hi" | "all" = "all";
    if (px < xl - 12 || px > xr + 12) {
      // 구간 밖을 누르면 그 자리로 옮긴다
      const c = Math.max(span / 2, Math.min(max - span / 2, at(e.clientX)));
      lo = c - span / 2; hi = c + span / 2;
      onChange(lo, hi);
    } else if (xr - xl < 30) {
      part = px < xl ? "lo" : px > xr ? "hi" : "all";
    } else if (Math.abs(px - xl) <= 12) part = "lo";
    else if (Math.abs(px - xr) <= 12) part = "hi";

    const from = at(e.clientX);
    const onMove = (ev: PointerEvent) => {
      const d = at(ev.clientX) - from;
      if (part === "lo") onChange(Math.max(0, Math.min(hi - minSpan, lo + d)), hi);
      else if (part === "hi") onChange(lo, Math.min(max, Math.max(lo + minSpan, hi + d)));
      else {
        const nl = Math.max(0, Math.min(max - span, lo + d));
        onChange(nl, nl + span);
      }
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const id = useId().replace(/:/g, "");
  return (
    <svg data-glow-minimap width={W} height={NAV_H} onPointerDown={onPointerDown}
      style={{ display: "block", marginTop: NAV_GAP, overflow: "visible", touchAction: "none", userSelect: "none", cursor: "grab" }}>
      <title>양쪽 손잡이를 끌어 보고 싶은 기간을 고르세요</title>
      <defs>
        <clipPath id={`${id}-a`}><rect x={left} width={width} height={NAV_H} rx={6} /></clipPath>
        <clipPath id={`${id}-w`}><rect x={xl} width={Math.max(0, xr - xl)} height={NAV_H} /></clipPath>
      </defs>
      <g clipPath={`url(#${id}-a)`}>
        <rect x={left} width={width} height={NAV_H} fill={C.box} />
        <path d={area} fill={C.ter} opacity={0.18} />
        <path d={area} fill={C.ter} opacity={0.32} clipPath={`url(#${id}-w)`} />
      </g>
      <rect x={xl} y={0.75} width={Math.max(0, xr - xl)} height={NAV_H - 1.5} rx={6} fill="none" stroke={C.gray} strokeWidth={1.5} />
      {[xl, xr].map((hx, k) => (
        <g key={k} style={{ cursor: "ew-resize" }}>
          <rect x={hx - 12} width={24} height={NAV_H} fill="transparent" />
          <rect x={hx - 5} y={NAV_H / 2 - 10} width={10} height={20} rx={4} fill={C.card} stroke={C.gray} strokeWidth={1.5} />
        </g>
      ))}
    </svg>
  );
}

export function PerfLineChart({
  points, start = 0, fill = false, controls,
}: {
  points: PerfPoint[];
  /** 처음 보여줄 시작 인덱스 (기간 버튼) */
  start?: number;
  /** PC에서 높이를 화면 아래까지 늘리기 */
  fill?: boolean;
  /** 큰 숫자 오른쪽에 놓을 버튼들 */
  controls?: ReactNode;
}) {
  const [boxRef, W, fullH] = useChartSize(fill);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [over, setOver] = useState(false); // 마우스가 그래프 위에 있을 때만 숫자 표시
  const gid = useId().replace(/:/g, "");

  const n = points.length;
  const showNav = n > 2;
  // PC에서는 미니맵까지 합쳐서 정해진 높이에 맞춘다
  const H = showNav && fullH > 290 ? Math.max(240, fullH - NAV_H - NAV_GAP) : fullH;

  const PT = 40, PB = 34, PL = 6, PR = 6;
  const plot = { left: PL, width: Math.max(1, W - PL - PR) };
  const plotH = H - PT - PB;
  const base = PT + plotH;
  const minSpan = Math.min(5, Math.max(0, n - 1));
  const { view, setRange, dragging, startDrag, reset, zoomed } = useXZoom(boxRef, n, start, plot, minSpan);
  const [lo, hi] = view;
  const i0 = Math.max(0, Math.floor(lo)), i1 = Math.min(n - 1, Math.ceil(hi));
  const vis = points.slice(i0, i1 + 1);

  const sx = (i: number) => (hi - lo <= 0 ? PL + plot.width / 2 : PL + ((i - lo) / (hi - lo)) * plot.width);

  // Y축: 보이는 구간에 맞춰 자동 맞춤
  const vals = vis.flatMap((p) => [p.value, p.invested]);
  const rLo = vals.length ? Math.min(...vals) : 0;
  const rHi = vals.length ? Math.max(...vals) : 1;
  const pad = (rHi - rLo) * 0.06;
  const yMin = rLo >= 0 && rLo < (rHi - rLo) * 0.5 ? 0 : rLo - (rHi - rLo) * 0.25;
  const yMax = rHi + pad || 1;
  const sy = (v: number) => base - ((v - yMin) / (yMax - yMin || 1)) * plotH;
  const ticks = niceScale(yMin, yMax, H > 400 ? 5 : 4).ticks.filter((v) => v > yMin && v <= yMax);

  const idxs = vis.map((_, k) => i0 + k);
  const xTicks = W ? pickXTicks(vis.map((p) => p.label), idxs, sx, W < 520 ? 56 : 80) : [];

  // 화면 밖 한 점씩 더 그려서 가장자리가 끊기지 않게
  const d0 = Math.max(0, i0 - 1), d1 = Math.min(n - 1, i1 + 1);
  const valuePts: [number, number][] = [];
  let invPath = "";
  for (let i = d0; i <= d1 && n > 0; i++) {
    const x = sx(i), yi = sy(points[i].invested).toFixed(1);
    valuePts.push([x, sy(points[i].value)]);
    invPath += i === d0 ? `M${x.toFixed(1)},${yi}` : `H${x.toFixed(1)}V${yi}`;
  }
  const valuePath = linePath(valuePts);

  const onPointerMove = (e: RPointerEvent<SVGSVGElement>) => {
    if (!n || dragging) return;
    const r = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, ((e.clientX - r.left) / zoomOf(e.currentTarget) - PL) / plot.width));
    setHoverIdx(Math.max(0, Math.min(n - 1, Math.round(lo + frac * (hi - lo)))));
  };
  const endTouch = (e: RPointerEvent<SVGSVGElement>) => { if (e.pointerType !== "mouse") setHoverIdx(null); };

  const hp = hoverIdx !== null && !dragging ? points[hoverIdx] : null;
  const hx = hoverIdx !== null ? sx(hoverIdx) : 0;
  const last = n ? points[n - 1] : null;
  const lineColor = last && last.profit < 0 ? C.blue : C.red;

  // 위쪽 큰 숫자: 평소엔 최신 값, 마우스를 올리면 그날 값
  const cur = hp ?? last;
  const prev = hp && hoverIdx ? points[hoverIdx - 1] : null;
  const dayDiff = hp && prev ? hp.value - prev.value : null;
  const invDiff = hp && prev ? hp.invested - prev.invested : 0;

  // 보이는 구간의 최고점
  const iMax = vis.reduce((m, p, k) => (p.value > points[m].value ? i0 + k : m), i0);
  const maxLabel = last && vis.length > 1
    ? `최고 ${fmtEokMan(points[iMax].value)}${iMax !== n - 1 && points[iMax].value ? ` (${((last.value / points[iMax].value - 1) * 100).toFixed(1)}%)` : ""}`
    : null;
  const maxW = maxLabel ? maxLabel.length * 7.4 + 20 : 0;
  const maxX = Math.max(PL + maxW / 2, Math.min(W - PR - maxW / 2, sx(iMax)));
  const dateX = Math.max(PL + 42, Math.min(W - PR - 42, hx));

  const deposits = W && n > 1 ? pickDeposits(points, i0, i1, sx, PL, W - PR) : [];
  const lastX = n ? sx(n - 1) : 0;

  return (
    <div>
      <div data-m="wrap" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 4 }}>
        {cur && (
          <div style={{ minWidth: 0, ...NUM }}>
            <div style={{ fontSize: 14, color: C.sec }}>
              {cur.label} 평가액
              {dayDiff !== null && (
                <span style={{ marginLeft: 8, color: dayDiff >= 0 ? C.red : C.blue }}>직전 대비 {signedWon(dayDiff)}</span>
              )}
            </div>
            <div style={{ fontSize: 30, fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1.25, margin: "1px 0 2px" }}>{won(cur.value)}</div>
            <div style={{ fontSize: 15, fontWeight: 600, color: cur.profit >= 0 ? C.red : C.blue }}>
              {signedWon(cur.profit)}
              {cur.invested > 0 && ` (${cur.profit >= 0 ? "+" : ""}${((cur.profit / cur.invested) * 100).toFixed(2)}%)`}
              <span style={{ marginLeft: 8, fontWeight: 500, color: C.sec }}>
                투자금 {won(cur.invested)}{invDiff !== 0 && ` (${signedWon(invDiff)})`}
              </span>
            </div>
          </div>
        )}
        {controls}
      </div>
      <div ref={boxRef} style={{ position: "relative", width: "100%", height: H }}>
        {zoomed && !over && <button type="button" style={{ ...RESET_STYLE, right: "auto", left: PL }} onClick={reset}>전체 보기</button>}
        {W > 0 && last && (
          <svg data-glow-chart width={W} height={H}
            style={{ display: "block", overflow: "visible", userSelect: "none", touchAction: "pan-y", cursor: dragging ? "grabbing" : "crosshair" }}
            onPointerMove={onPointerMove}
            onPointerDown={(e) => { if (startDrag(e)) setHoverIdx(null); else onPointerMove(e); }}
            onPointerUp={endTouch}
            onPointerCancel={endTouch}
            onPointerEnter={(e) => { if (e.pointerType === "mouse") setOver(true); }}
            onPointerLeave={(e) => { setHoverIdx(null); if (e.pointerType === "mouse") setOver(false); }}
            onDoubleClick={reset}>
            <defs>
              <clipPath id={`${gid}-c`}><rect x={PL} y={0} width={plot.width} height={base} /></clipPath>
              <clipPath id={`${gid}-h`}><rect x={PL} y={0} width={Math.max(0, (hp ? hx : W - PR) - PL)} height={base} /></clipPath>
            </defs>

            {/* 투자금: 회색 바닥 */}
            {n > 1 && <path clipPath={`url(#${gid}-c)`} d={`${invPath}V${base}H${sx(d0).toFixed(1)}Z`} fill={C.fill} />}

            {n > 1 && !over && !hp && base - sy(points[i1].invested) > 56 && (
              <text x={W - PR - 10} y={sy(points[i1].invested) + 20} fontSize={12} fontWeight={600} fill={C.sec} textAnchor="end" pointerEvents="none">투자금</text>
            )}

            {/* 금액 눈금은 마우스를 올렸을 때만 */}
            {(over || dragging) && ticks.map((v) => (
              <g key={v} pointerEvents="none">
                <line x1={PL} x2={W - PR} y1={sy(v)} y2={sy(v)} stroke={C.ter} strokeWidth="1" opacity={0.22} />
                <text x={W - PR - 4} y={sy(v) - 5} fontSize={AXIS_FONT} fill={C.sec} textAnchor="end" style={{ ...NUM, ...HALO }}>{fmtKShort(v)}</text>
              </g>
            ))}

            {/* 평가액: 마우스 오른쪽(이후) 구간은 흐리게 */}
            {n > 1 && hp && (
              <path clipPath={`url(#${gid}-c)`} d={valuePath} fill="none" stroke={C.ter} opacity={0.5} strokeWidth="2.2" strokeLinejoin="round" />
            )}
            {n > 1 && (
              <path clipPath={`url(#${gid}-h)`} d={valuePath} fill="none" stroke={lineColor} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
            )}

            {/* X축 라벨 */}
            {xTicks.map(({ i, text }) => (
              <text key={i} x={sx(i)} y={H - 4} fontSize={AXIS_FONT + 0.5} fill={C.sec}
                textAnchor={sx(i) < PL + 20 ? "start" : sx(i) > W - PR - 20 ? "end" : "middle"} style={NUM}>{text}</text>
            ))}

            {/* 투자금을 넣은 날(＋) / 뺀 날(－) */}
            {deposits.map((d) => (
              <g key={d.i} transform={`translate(${d.x.toFixed(1)},${base})`} opacity={hp && d.x > hx ? 0.35 : 1} pointerEvents="none">
                <circle r="7.5" fill={C.card} stroke={C.ter} strokeWidth="1.3" />
                <path d={d.amt > 0 ? "M-3,0H3M0,-3V3" : "M-3,0H3"} stroke={C.sec} strokeWidth="1.5" strokeLinecap="round" />
                {d.label && (
                  <text y={-13} fontSize={AXIS_FONT} fontWeight={600} fill={C.sec} textAnchor="middle" style={NUM}>
                    {d.amt < 0 ? "-" : ""}{fmtEokMan(d.amt)}
                  </text>
                )}
              </g>
            ))}

            {/* 최고점 */}
            {maxLabel && !hp && (
              <g pointerEvents="none">
                <rect x={maxX - maxW / 2} y={sy(points[iMax].value) - 34} width={maxW} height={24} rx={12} fill={C.chipOn} />
                <text x={maxX} y={sy(points[iMax].value) - 17.8} fontSize={12} fontWeight={600} fill={C.chipOnText} textAnchor="middle" style={NUM}>{maxLabel}</text>
              </g>
            )}

            {/* 현재 위치 점 */}
            {!hp && lastX <= W - PR + 1 && lastX >= PL && <Dot x={lastX} y={sy(last.value)} color={lineColor} />}
            {hp && (
              <g pointerEvents="none">
                <line x1={hx} x2={hx} y1={24} y2={base} stroke={C.ter} strokeWidth="1" />
                <rect x={dateX - 42} y={0} width={84} height={24} rx={12} fill={C.chipOn} />
                <text x={dateX} y={16.3} fontSize={12} fontWeight={600} fill={C.chipOnText} textAnchor="middle" style={NUM}>{hp.label}</text>
                <Dot x={hx} y={sy(hp.value)} color={lineColor} />
              </g>
            )}
          </svg>
        )}
      </div>
      {showNav && W > 0 && (
        <MiniMap points={points} view={view} minSpan={minSpan} W={W} left={PL} right={W - PR} onChange={setRange} />
      )}
    </div>
  );
}

function Dot({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <g pointerEvents="none">
      <circle cx={x} cy={y} r="10" fill={color} opacity="0.14" />
      <circle cx={x} cy={y} r="5" fill={color} stroke={C.card} strokeWidth="2" />
    </g>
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
