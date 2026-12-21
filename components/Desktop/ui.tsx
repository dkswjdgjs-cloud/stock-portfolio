"use client";
import { useEffect, useRef, useState } from "react";
import { C, FONT, NUM } from "@/lib/glow-theme";

// ===== 등락률 배지 =====
export function Badge({ pct, size = 15 }: { pct: number; size?: number }) {
  const bg = pct > 0 ? C.red : pct < 0 ? C.blue : C.gray;
  const txt = pct > 0 ? `+${pct.toFixed(2)}%` : pct < 0 ? `${pct.toFixed(2)}%` : "0.00%";
  return (
    <span
      style={{
        ...NUM, display: "inline-block", minWidth: 78, textAlign: "right", padding: "3px 8px",
        borderRadius: 7, fontSize: size, fontWeight: 600, color: "#fff", background: bg,
      }}>
      {txt}
    </span>
  );
}

// ===== 세그먼트 (회색 바탕 + 선택 항목 흰색) =====
export function Segment({
  items, value, onChange, compact,
}: {
  items: string[];
  value: string;
  onChange: (v: string) => void;
  compact?: boolean;
}) {
  return (
    <div style={{ display: "inline-flex", background: C.fill, borderRadius: 8, padding: 2 }}>
      {items.map((it) => (
        <button key={it} onClick={() => onChange(it)}
          style={{
            border: "none", padding: compact ? "5px 12px" : "6px 18px", borderRadius: 6, fontSize: 13,
            fontFamily: FONT, fontWeight: value === it ? 700 : 500, cursor: "pointer",
            background: value === it ? C.card : "transparent",
            boxShadow: value === it ? "0 1px 2px rgba(0,0,0,0.10)" : "none",
            color: value === it ? C.label : C.sec, transition: "all .15s", whiteSpace: "nowrap",
          }}>
          {it}
        </button>
      ))}
    </div>
  );
}

// ===== 드롭다운 (버튼을 누르면 목록이 펼쳐지는 간단한 선택 상자) =====
export function Dropdown({
  items, value, onChange, label,
}: {
  items: string[];
  value: string;
  onChange: (v: string) => void;
  label?: (v: string) => string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  const show = label ?? ((v: string) => v);
  return (
    <div ref={ref} style={{ position: "relative", display: "inline-block" }}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        style={{
          display: "inline-flex", alignItems: "center", gap: 6, height: 32, padding: "0 10px 0 12px",
          border: `1px solid ${open ? C.label : C.line}`, borderRadius: 8, background: C.card,
          color: C.label, fontFamily: FONT, fontSize: 13, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap",
        }}>
        {show(value)}
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden
          style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform .15s" }}>
          <path d="M1.5 3.5 5 7l3.5-3.5" fill="none" stroke={C.sec} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div role="listbox" style={{
          position: "absolute", top: "calc(100% + 4px)", right: 0, zIndex: 50, minWidth: "100%",
          background: C.card, border: `1px solid ${C.line}`, borderRadius: 10, padding: 4,
          boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
        }}>
          {items.map((it) => (
            <button key={it} type="button" role="option" aria-selected={it === value}
              onClick={() => { onChange(it); setOpen(false); }}
              style={{
                display: "block", width: "100%", textAlign: "left", border: "none", borderRadius: 6,
                padding: "7px 12px", fontFamily: FONT, fontSize: 13, whiteSpace: "nowrap", cursor: "pointer",
                fontWeight: it === value ? 700 : 500, color: it === value ? C.label : C.sec,
                background: it === value ? C.fill : "transparent",
              }}>
              {show(it)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ===== 칩 버튼 (네이버 증권 스타일: 선택은 검은 바탕) =====
export function Chips({
  items, value, onChange,
}: {
  items: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
      {items.map((it) => {
        const on = value === it;
        return (
          <button key={it} onClick={() => onChange(it)}
            style={{
              border: "none", padding: "6px 13px", borderRadius: 16, fontSize: 13,
              fontFamily: FONT, fontWeight: on ? 700 : 600, cursor: "pointer", whiteSpace: "nowrap",
              background: on ? C.chipOn : C.fill, color: on ? C.chipOnText : C.sec,
              transition: "background .15s, color .15s",
            }}>
            {it}
          </button>
        );
      })}
    </div>
  );
}

// ===== 종목 로고 자리 (색 원 + 이름 앞글자) =====
export function StockLogo({ name, color, size = 34 }: { name: string; color: string; size?: number }) {
  const latin = name.match(/^[A-Za-z]+/)?.[0];
  const text = latin ? latin.slice(0, 2).toUpperCase() : name.replace(/\s/g, "").slice(0, 2);
  return (
    <div style={{
      width: size, height: size, borderRadius: "50%", background: color, color: "#fff",
      display: "grid", placeItems: "center", flexShrink: 0,
      fontSize: Math.round(size * 0.32), fontWeight: 700, letterSpacing: "-0.04em",
    }}>{text}</div>
  );
}

// ===== 즐겨찾기 별 버튼 =====
export function StarButton({ active, onClick, size = 22 }: { active: boolean; onClick: () => void; size?: number }) {
  return (
    <button onClick={(e) => { e.stopPropagation(); onClick(); }}
      title={active ? "즐겨찾기 해제" : "즐겨찾기 추가"}
      style={{
        border: "none", background: "transparent", cursor: "pointer", padding: 4,
        display: "grid", placeItems: "center", flexShrink: 0, lineHeight: 0,
      }}>
      <svg width={size} height={size} viewBox="0 0 24 24"
        fill={active ? C.orange : "none"} stroke={active ? C.orange : C.ter}
        strokeWidth="1.8" strokeLinejoin="round">
        <path d="M12 2.5l2.9 6.1 6.6.9-4.8 4.7 1.2 6.6L12 18.6 6 20.8l1.1-6.6L2.4 9.5l6.6-.9z" />
      </svg>
    </button>
  );
}

