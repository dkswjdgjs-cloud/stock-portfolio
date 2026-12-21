"use client";
// 네이버 증권 스타일 화면 틀: 위쪽 헤더(로고·검색), 밑줄 탭, 왼쪽 계좌 메뉴, 오른쪽 아이콘 바
import { C, FONT, NUM } from "@/lib/glow-theme";
import { ACCT_LIST } from "@/lib/tabletV2Helpers";

export type ThemeMode = "auto" | "light" | "dark";

/** PC 화면 기준 폭. 화면을 이 폭 기준으로 모니터에 맞춰 확대·축소한다 (1440→1520으로 글자를 약 5% 작게) */
export const MAX_W = 1520;
// 헤더·탭의 좌우 여백: 화면이 MAX_W보다 넓으면 본문과 같은 위치에서 시작하도록 늘린다
const SIDE_PAD = `max(24px, calc((100% - ${MAX_W}px) / 2 + 24px))`;

const ICON_BTN: React.CSSProperties = {
  width: 34, height: 34, borderRadius: "50%", border: `1px solid ${C.line}`, background: C.card,
  display: "grid", placeItems: "center", cursor: "pointer", flexShrink: 0, padding: 0,
};

// ===== 위쪽 헤더 =====
export function TopBar({
  query, onQuery, rtConnected, theme, onTheme, onRefresh, onHome, compact,
}: {
  query: string;
  onQuery: (q: string) => void;
  rtConnected: boolean;
  theme: ThemeMode;
  onTheme: () => void;
  onRefresh: () => void;
  onHome: () => void;
  compact?: boolean;
}) {
  return (
    <header style={{
      height: compact ? 56 : 64, flexShrink: 0, display: "flex", alignItems: "center",
      gap: compact ? 12 : 22, padding: compact ? "0 14px" : `0 ${SIDE_PAD}`,
      borderBottom: `1px solid ${C.line}`, background: C.bgGrouped,
    }}>
      <button onClick={onHome}
        style={{ border: "none", background: "transparent", padding: 0, cursor: "pointer", color: C.label, fontSize: compact ? 21 : 24, fontWeight: 800, letterSpacing: "-0.04em", flexShrink: 0 }}>
        GLOW<span style={{ color: C.accent }}>.</span>
      </button>

      <div style={{
        flex: compact ? 1 : "0 1 320px", minWidth: 0, height: 40, borderRadius: 20, background: C.search,
        display: "flex", alignItems: "center", gap: 8, padding: "0 14px",
      }}>
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke={C.sec} strokeWidth="2.2" strokeLinecap="round" style={{ flexShrink: 0 }}>
          <circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" />
        </svg>
        <input value={query} onChange={(e) => onQuery(e.target.value)} placeholder="종목명·코드 검색"
          style={{ flex: 1, minWidth: 0, border: "none", outline: "none", background: "transparent", fontSize: 15, fontWeight: 500, color: C.label, fontFamily: FONT }} />
        {query && (
          <button onClick={() => onQuery("")} title="지우기"
            style={{ border: "none", background: C.ter, color: "#fff", width: 18, height: 18, borderRadius: "50%", fontSize: 11, lineHeight: 1, cursor: "pointer", display: "grid", placeItems: "center", flexShrink: 0, padding: 0 }}>✕</button>
        )}
      </div>

      <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: compact ? 8 : 14 }}>
        {!compact && (
          <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 500, color: C.sec }}
            title={rtConnected ? "실시간 연결됨" : "실시간 연결 안 됨"}>
            <span style={{ width: 7, height: 7, borderRadius: "50%", background: rtConnected ? C.accent : C.red }} />
            KIS 실시간 시세
          </span>
        )}
        <button onClick={onTheme} style={ICON_BTN}
          title={theme === "auto" ? "시스템 테마" : theme === "dark" ? "다크 모드" : "라이트 모드"}>
          {theme === "dark" ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill={C.label}><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" /></svg>
          ) : theme === "light" ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={C.label} strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="4.5" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5" fill="none" stroke={C.label} strokeWidth="2" /><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill={C.label} /></svg>
          )}
        </button>
        <button onClick={onRefresh} style={ICON_BTN} title="새로고침">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={C.label} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5" /></svg>
        </button>
      </div>
    </header>
  );
}

// ===== 밑줄 탭 =====
export function PageTabs({ items, value, onChange, note }: { items: string[]; value: number; onChange: (i: number) => void; note?: string }) {
  return (
    <nav style={{ height: 54, flexShrink: 0, display: "flex", alignItems: "stretch", gap: 34, padding: `0 ${SIDE_PAD}`, borderBottom: `1px solid ${C.line}`, background: C.bgGrouped }}>
      {items.map((label, i) => {
        const on = value === i;
        return (
          <button key={label} onClick={() => onChange(i)}
            style={{
              border: "none", background: "transparent", padding: 0, cursor: "pointer",
              fontSize: 18, fontWeight: on ? 700 : 600, color: on ? C.label : C.sec,
              borderBottom: `3px solid ${on ? C.label : "transparent"}`, marginBottom: -1,
            }}>{label}</button>
        );
      })}
      {note && <span style={{ marginLeft: "auto", alignSelf: "center", fontSize: 13, fontWeight: 500, color: C.ter }}>{note}</span>}
    </nav>
  );
}

/** 금액을 1억 이상이면 억, 아니면 만 단위로 짧게 */
function shortWon(n: number): string {
  if (!n) return "-";
  if (n >= 1e8) return (n / 1e8).toFixed(2) + "억";
  return Math.round(n / 1e4).toLocaleString("ko-KR") + "만";
}

// ===== 왼쪽 계좌 메뉴 (휴대폰에서는 가로 칩) =====
export function AcctNav({ value, onChange, amounts, horizontal }: {
  value: string;
  onChange: (a: string) => void;
  amounts: Record<string, number>;
  horizontal?: boolean;
}) {
  if (horizontal) {
    return (
      <div style={{ display: "flex", gap: 6, overflowX: "auto", padding: "10px 14px", flexShrink: 0, borderBottom: `1px solid ${C.line}`, background: C.bgGrouped }}>
        {ACCT_LIST.map((a) => {
          const on = value === a;
          return (
            <button key={a} onClick={() => onChange(a)}
              style={{
                border: "none", borderRadius: 16, padding: "6px 12px", fontSize: 13, whiteSpace: "nowrap", cursor: "pointer",
                fontWeight: on ? 700 : 600, background: on ? C.accentBg : C.fill, color: on ? C.accent : C.sec,
              }}>{a}</button>
          );
        })}
      </div>
    );
  }
  return (
    <aside style={{ width: 248, flexShrink: 0, padding: "22px 10px", overflowY: "auto", background: C.bgGrouped }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 12px", marginBottom: 10, fontSize: 15, fontWeight: 700 }}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill={C.label}><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="8" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /><rect x="13" y="13" width="8" height="8" rx="1.5" /></svg>
        내 계좌
      </div>
      {ACCT_LIST.map((a) => {
        const on = value === a;
        return (
          <button key={a} onClick={() => onChange(a)}
            style={{
              width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center",
              border: "none", borderRadius: 8, padding: "10px 14px", marginBottom: 2, cursor: "pointer", textAlign: "left",
              background: on ? C.accentBg : "transparent", color: on ? C.accent : C.label,
              fontSize: 15, fontWeight: on ? 700 : 600,
            }}>
            <span>{a}</span>
            <span style={{ ...NUM, fontSize: 12, fontWeight: on ? 700 : 500, color: on ? C.accent : C.ter }}>{shortWon(amounts[a] || 0)}</span>
          </button>
        );
      })}
    </aside>
  );
}

// ===== 오른쪽 아이콘 바 =====
export function Rail({ mode, open, onMode }: { mode: string; open: boolean; onMode: (m: string) => void }) {
  const items = [
    {
      key: "보유", label: "보유 종목",
      icon: (c: string) => <svg width="20" height="20" viewBox="0 0 24 24" fill={c}><path d="M11 2.05A10 10 0 1 0 21.95 13H11z" /><path d="M13 2.05V11h8.95A10 10 0 0 0 13 2.05z" /></svg>,
    },
    {
      key: "즐겨찾기", label: "즐겨찾기",
      icon: (c: string) => <svg width="20" height="20" viewBox="0 0 24 24" fill={c}><path d="M12 2.5l2.9 6.1 6.6.9-4.8 4.7 1.2 6.6L12 18.6 6 20.8l1.1-6.6L2.4 9.5l6.6-.9z" /></svg>,
    },
  ];
  return (
    <div style={{ width: 62, flexShrink: 0, borderLeft: `1px solid ${C.line}`, display: "flex", flexDirection: "column", alignItems: "center", padding: "12px 0", gap: 6, background: C.bgGrouped }}>
      <button onClick={() => onMode(open ? "__close" : mode)} title={open ? "패널 접기" : "패널 펼치기"}
        style={{ width: 40, height: 34, border: "none", background: "transparent", cursor: "pointer", color: C.sec, display: "grid", placeItems: "center", marginBottom: 4 }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={C.sec} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          {open ? <path d="M6 5l7 7-7 7M12 5l7 7-7 7" /> : <path d="M18 5l-7 7 7 7M12 5l-7 7 7 7" />}
        </svg>
      </button>
      {items.map((it) => {
        const on = open && mode === it.key;
        return (
          <button key={it.key} onClick={() => onMode(it.key)}
            style={{
              width: 52, padding: "9px 0 7px", border: "none", borderRadius: 10, cursor: "pointer",
              background: on ? C.fill : "transparent", color: on ? C.label : C.sec,
              fontSize: 11, fontWeight: on ? 700 : 500, display: "flex", flexDirection: "column", alignItems: "center", gap: 4,
            }}>
            {it.icon(on ? C.label : C.sec)}
            {it.label}
          </button>
        );
      })}
    </div>
  );
}
