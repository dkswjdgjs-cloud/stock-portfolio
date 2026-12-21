"use client";
import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";
import { C, NUM } from "@/lib/glow-theme";
import type { PerfPoint, ProfitBar } from "@/lib/tabletV2Helpers";

// ===== 공통 헬퍼 =====

/** 부모 요소의 실제 폭(px)을 따라가는 훅. 차트를 실제 픽셀로 그려서 글자 크기가 화면에 따라 줄지 않게 한다. */
function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setW(Math.round(el.getBoundingClientRect().width));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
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

/** 날짜 라벨(YYYY-MM-DD)들에서 겹치지 않는 X축 눈금 위치를 고른다. */
function pickXTicks(labels: string[], xOf: (i: number) => number, minGap: number): { i: number; text: string }[] {
  const n = labels.length;
  if (n === 0) return [];
  const first = new Date(labels[0]), last = new Date(labels[n - 1]);
  const spanDays = (last.getTime() - first.getTime()) / 86400000;
  // 기간이 길면 연/월 경계에, 짧으면 고르게 눈금
  const mode: "year" | "month" | "day" = isNaN(spanDays) ? "day" : spanDays > 365 * 2.5 ? "year" : spanDays > 75 ? "month" : "day";
  const fmt = (s: string) =>
    mode === "year" ? s.slice(0, 4) + "년"
    : mode === "month" ? `${s.slice(2, 4)}.${s.slice(5, 7)}`
    : `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}`;

  let cands: number[];
  if (mode === "day") {
    const want = Math.max(2, Math.floor((xOf(n - 1) - xOf(0)) / minGap) + 1);
    const step = Math.max(1, Math.ceil((n - 1) / (want - 1)));
    cands = [];
    for (let i = 0; i < n; i += step) cands.push(i);
  } else {
    const key = (s: string) => (mode === "year" ? s.slice(0, 4) : s.slice(0, 7));
    cands = labels.map((s, i) => (i > 0 && key(s) !== key(labels[i - 1]) ? i : -1)).filter((i) => i >= 0);
    if (cands.length === 0) cands = [0];
  }
  const out: { i: number; text: string }[] = [];
  let lastX = -Infinity;
  for (const i of cands) {
    const x = xOf(i);
    if (x - lastX < minGap) continue;
    out.push({ i, text: fmt(labels[i]) });
    lastX = x;
  }
  return out;
}

const TIP_STYLE: CSSProperties = {
  position: "absolute", top: 8, pointerEvents: "none", zIndex: 2,
  background: C.card, border: `1px solid ${C.sep}`, borderRadius: 10,
  boxShadow: "0 4px 16px rgba(0,0,0,0.12)", padding: "9px 12px",
  fontSize: 12, lineHeight: 1.55, whiteSpace: "nowrap", ...NUM,
};

const AXIS_FONT = 11;

// ===== 누적 추이 라인 차트 (평가액 / 투자금 / 수익금) =====
type SeriesKey = "value" | "invested" | "profit";
const SERIES: { key: SeriesKey; label: string; color: string; width: number; dash?: string }[] = [
  { key: "value", label: "평가액", color: C.blue, width: 2.4 },
  { key: "invested", label: "투자금", color: C.gray, width: 1.6, dash: "2 4" },
  { key: "profit", label: "수익금", color: C.green, width: 2 },
];

export function PerfLineChart({ points }: { points: PerfPoint[] }) {
  const [boxRef, W] = useWidth<HTMLDivElement>();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hidden, setHidden] = useState<Record<SeriesKey, boolean>>({ value: false, invested: false, profit: false });
  const gid = useId().replace(/:/g, "");

  const H = W && W < 520 ? 230 : 290;
  const PT = 12, PB = 26, PR = 12;
  const n = points.length;
  const shown = SERIES.filter((s) => !hidden[s.key]);

  // Y축: 보이는 계열에 맞춰 자동 맞춤
  const vals = points.flatMap((p) => shown.map((s) => p[s.key]));
  const rawLo = vals.length ? Math.min(...vals) : 0;
  const rawHi = vals.length ? Math.max(...vals) : 1;
  const pad = (rawHi - rawLo) * 0.06;
  // 바닥이 0 근처면 0부터 시작해야 크기 비교가 자연스럽다
  const lo = rawLo >= 0 && rawLo < (rawHi - rawLo) * 0.5 ? 0 : rawLo - pad;
  const { min: yMin, max: yMax, ticks } = niceScale(lo, rawHi + pad, W < 520 ? 4 : 5);
  const PL = Math.max(...ticks.map((t) => fmtKShort(t).length)) * 6.6 + 12;

  const sx = (i: number) => (n <= 1 ? (PL + W - PR) / 2 : PL + (i / (n - 1)) * (W - PL - PR));
  const sy = (v: number) => H - PB - ((v - yMin) / (yMax - yMin || 1)) * (H - PB - PT);

  const xTicks = W ? pickXTicks(points.map((p) => p.label), sx, W < 520 ? 56 : 72) : [];

  const onPointer = (e: RPointerEvent<SVGSVGElement>) => {
    if (!n) return;
    const r = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - r.left - PL) / (W - PL - PR)));
    setHoverIdx(n <= 1 ? 0 : Math.round(frac * (n - 1)));
  };

  const hp = hoverIdx !== null ? points[hoverIdx] : null;
  const prev = hoverIdx ? points[hoverIdx - 1] : null;
  const hx = hoverIdx !== null ? sx(hoverIdx) : 0;
  const tipLeft = hx > W * 0.55;

  return (
    <div>
      <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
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
      <div ref={boxRef} style={{ position: "relative", width: "100%", height: H }}>
        {W > 0 && (
          <svg width={W} height={H} style={{ display: "block", userSelect: "none", touchAction: "pan-y", cursor: "crosshair" }}
            onPointerMove={onPointer}
            onPointerDown={onPointer}
            onPointerLeave={(e) => { if (e.pointerType === "mouse") setHoverIdx(null); }}>
            <defs>
              <linearGradient id={`${gid}-v`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={C.blue} stopOpacity="0.16" />
                <stop offset="100%" stopColor={C.blue} stopOpacity="0" />
              </linearGradient>
            </defs>

            {ticks.map((v) => {
              const y = sy(v);
              return (
                <g key={v}>
                  <line x1={PL} x2={W - PR} y1={y} y2={y} stroke={C.sep} strokeWidth={v === 0 ? 1.2 : 1} />
                  <text x={PL - 8} y={y + 4} fontSize={AXIS_FONT} fill={C.sec} textAnchor="end" style={NUM}>{fmtKShort(v)}</text>
                </g>
              );
            })}
            {xTicks.map(({ i, text }) => (
              <text key={i} x={sx(i)} y={H - 7} fontSize={AXIS_FONT} fill={C.sec}
                textAnchor={sx(i) < PL + 20 ? "start" : sx(i) > W - PR - 20 ? "end" : "middle"} style={NUM}>{text}</text>
            ))}

            {!hidden.value && n > 1 && (
              <path d={`${smoothPath(points.map((p, i) => [sx(i), sy(p.value)]))} L${sx(n - 1).toFixed(1)},${H - PB} L${sx(0).toFixed(1)},${H - PB} Z`}
                fill={`url(#${gid}-v)`} />
            )}
            {shown.map((s) => (
              <path key={s.key} d={smoothPath(points.map((p, i) => [sx(i), sy(p[s.key])]))} fill="none"
                stroke={s.color} strokeWidth={s.width} strokeDasharray={s.dash || "none"}
                strokeLinejoin="round" strokeLinecap="round" />
            ))}
            {n > 0 && shown.filter((s) => !s.dash).map((s) => (
              <g key={s.key}>
                <circle cx={sx(n - 1)} cy={sy(points[n - 1][s.key])} r="7" fill={s.color} opacity="0.16" />
                <circle cx={sx(n - 1)} cy={sy(points[n - 1][s.key])} r="3.4" fill={s.color} stroke={C.card} strokeWidth="1.5" />
              </g>
            ))}

            {hp && (
              <g pointerEvents="none">
                <line x1={hx} x2={hx} y1={PT} y2={H - PB} stroke={C.sec} strokeWidth="1" strokeDasharray="3 3" />
                {shown.map((s) => (
                  <circle key={s.key} cx={hx} cy={sy(hp[s.key])} r="4" fill={s.color} stroke={C.card} strokeWidth="1.5" />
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
export function ProfitBarChart({ bars }: { bars: ProfitBar[] }) {
  const [boxRef, W] = useWidth<HTMLDivElement>();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const H = W && W < 520 ? 230 : 290;
  const PT = 12, PB = 26, PR = 12;
  const n = bars.length;

  const vals = bars.map((b) => b.value);
  const { min: yMin, max: yMax, ticks } = niceScale(Math.min(0, ...vals), Math.max(0, ...vals), W < 520 ? 4 : 5);
  const PL = Math.max(...ticks.map((t) => fmtKShort(t).length)) * 6.6 + 12;

  const slot = n ? (W - PL - PR) / n : 0;
  const barW = Math.max(1, Math.min(40, slot * 0.68));
  const cx = (i: number) => PL + slot * (i + 0.5);
  const sy = (v: number) => H - PB - ((v - yMin) / (yMax - yMin || 1)) * (H - PB - PT);

  // 라벨: full(YYYY-MM-DD)이 있으면 날짜 눈금 규칙, 아니면 막대 라벨 그대로
  const isDaily = n > 0 && (bars[0].full ?? "").length >= 10;
  const xTicks = !W ? [] : isDaily
    ? pickXTicks(bars.map((b) => b.full ?? ""), cx, W < 520 ? 56 : 72)
    : (() => {
        const out: { i: number; text: string }[] = [];
        let lastX = -Infinity;
        bars.forEach((b, i) => {
          if (cx(i) - lastX < 40) return;
          out.push({ i, text: b.label });
          lastX = cx(i);
        });
        return out;
      })();

  const onPointer = (e: RPointerEvent<SVGSVGElement>) => {
    if (!n) return;
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.floor((e.clientX - r.left - PL) / slot);
    setHoverIdx(Math.max(0, Math.min(n - 1, i)));
  };

  const hb = hoverIdx !== null ? bars[hoverIdx] : null;
  const hx = hoverIdx !== null ? cx(hoverIdx) : 0;
  const tipLeft = hx > W * 0.55;
  const y0 = sy(0);

  return (
    <div ref={boxRef} style={{ position: "relative", width: "100%", height: H }}>
      {W > 0 && (
        <svg width={W} height={H} style={{ display: "block", userSelect: "none", touchAction: "pan-y", cursor: "crosshair" }}
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={(e) => { if (e.pointerType === "mouse") setHoverIdx(null); }}>
          {ticks.map((v) => {
            const y = sy(v);
            return (
              <g key={v}>
                <line x1={PL} x2={W - PR} y1={y} y2={y} stroke={C.sep} strokeWidth="1" />
                <text x={PL - 8} y={y + 4} fontSize={AXIS_FONT} fill={C.sec} textAnchor="end" style={NUM}>{fmtKShort(v)}</text>
              </g>
            );
          })}
          {hb && <rect x={hx - slot / 2} y={PT} width={slot} height={H - PB - PT} fill={C.fill} />}
          {bars.map((b, i) => {
            const yv = sy(b.value);
            const top = Math.min(yv, y0);
            const h = Math.max(1, Math.abs(y0 - yv));
            return (
              <rect key={i} x={cx(i) - barW / 2} y={top} width={barW} height={h}
                rx={Math.min(4, barW / 3)} fill={b.value >= 0 ? C.red : C.blue}
                opacity={hoverIdx === null || hoverIdx === i ? 0.85 : 0.45} />
            );
          })}
          <line x1={PL} x2={W - PR} y1={y0} y2={y0} stroke={C.sec} strokeWidth="1" />
          {xTicks.map(({ i, text }) => (
            <text key={i} x={cx(i)} y={H - 7} fontSize={AXIS_FONT} fill={C.sec}
              textAnchor={cx(i) < PL + 20 ? "start" : cx(i) > W - PR - 20 ? "end" : "middle"} style={NUM}>{text}</text>
          ))}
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
