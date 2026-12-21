"use client";
import { useEffect, useRef, useState } from "react";
import { C, NUM } from "@/lib/glow-theme";
import type { AcctPerf } from "@/lib/tabletV2Helpers";

export interface DonutItem {
  key: string;
  label: string;
  value: number;
  color: string;
}

// ===== 도넛 차트 =====
export function Donut({
  items, active, onPick, size = 210,
}: {
  items: DonutItem[];
  active: string | null;
  onPick?: (key: string) => void;
  size?: number;
}) {
  const total = items.reduce((s, it) => s + it.value, 0) || 1;
  let offset = 25;
  return (
    <svg viewBox="0 0 42 42" width={size} height={size} style={{ display: "block", overflow: "visible" }}>
      {items.map((it) => {
        const w = (it.value / total) * 100;
        const o = offset;
        offset -= w;
        const dim = active && active !== it.key;
        return (
          <circle key={it.key} cx="21" cy="21" r="15.9155" fill="none"
            stroke={it.color} strokeWidth={active === it.key ? 9 : 8}
            strokeDasharray={`${w} ${100 - w}`} strokeDashoffset={o}
            opacity={dim ? 0.25 : 1}
            style={{ cursor: onPick ? "pointer" : "default", transition: "opacity .25s" }}
            onClick={() => onPick && onPick(it.key)} />
        );
      })}
    </svg>
  );
}

// ===== 주가 라인 차트 (실데이터) =====
export interface ChartPoint { date: string; close: number; open?: number; high?: number; low?: number; volume?: number; }

export function PriceChart({ data, currency }: { data: ChartPoint[]; currency: string }) {
  const W = 560, H = 220, PAD = 8;
  if (!data.length) return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block" }}>
      <text x={W / 2} y={H / 2} textAnchor="middle" fill={C.sec} fontSize="14">차트 데이터 없음</text>
    </svg>
  );
  const closes = data.map((d) => d.close);
  const n = closes.length;
  const min = Math.min(...closes), max = Math.max(...closes);
  const up = closes[n - 1] >= closes[0];
  const col = up ? C.red : C.blue;
  const xy = (v: number, i: number): [number, number] => [
    PAD + (i / (n - 1)) * (W - PAD * 2),
    H - PAD - ((v - min) / (max - min || 1)) * (H - PAD * 2),
  ];
  const path = closes.map((v, i) => { const [x, y] = xy(v, i); return `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`; }).join(" ");
  const [lx, ly] = xy(closes[n - 1], n - 1);
  const gid = `pc-${n}`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block" }}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={col} stopOpacity="0.22" />
          <stop offset="100%" stopColor={col} stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1={PAD} x2={W - PAD} y1={H * f} y2={H * f} stroke={C.sep} strokeWidth="0.5" strokeDasharray="3 4" />
      ))}
      <path d={`${path} L${(W - PAD).toFixed(1)},${H - PAD} L${PAD},${H - PAD} Z`} fill={`url(#${gid})`} />
      <path d={path} fill="none" stroke={col} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r="3.5" fill={col} />
    </svg>
  );
}

// ===== 계좌별 성과 바 =====
export function AcctBar({ a, max, delay }: { a: AcctPerf; max: number; delay: number }) {
  const [w, setW] = useState(0);
  const isPos = a.pct >= 0;
  const accent = isPos ? C.red : C.blue;
  const didAnimate = useRef(false);
  useEffect(() => {
    const target = (Math.abs(a.pct) / max) * 100;
    if (didAnimate.current) { setW(target); return; }
    didAnimate.current = true;
    const t = setTimeout(() => setW(target), 200 + delay);
    return () => clearTimeout(t);
  }, [a.pct, max, delay]);
  return (
    <div style={{ padding: "13px 0", borderTop: "none" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <span style={{ fontSize: 17, fontWeight: 600 }}>{a.name}</span>
        <span style={{ display: "flex", gap: 10, alignItems: "baseline" }}>
          <span style={{ ...NUM, fontSize: 14, color: C.sec }}>{a.val}</span>
          <span style={{ ...NUM, fontSize: 17, fontWeight: 700, color: accent }}>{isPos ? "+" : ""}{a.pct.toFixed(2)}%</span>
        </span>
      </div>
      <div style={{ height: 5, borderRadius: 3, background: C.fill, margin: "9px 0 7px", overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${w}%`, borderRadius: 3, background: accent, transition: "width .8s cubic-bezier(.25,.8,.3,1)" }} />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <span style={{ ...NUM, fontSize: 13, color: C.sec }}>투입 {a.inv}</span>
        <span style={{ ...NUM, fontSize: 13, fontWeight: 600, color: accent }}>{a.gain}</span>
      </div>
    </div>
  );
}
