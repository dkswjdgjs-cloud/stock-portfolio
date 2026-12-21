// ===== GLOW 디자인 토큰 (CSS 변수 참조) =====
export const C = {
  bgGrouped: "var(--glow-bg-grouped)",
  bgSidebar: "var(--glow-bg-sidebar)",
  card: "var(--glow-card)",
  label: "var(--glow-label)",
  sec: "var(--glow-sec)",
  ter: "var(--glow-ter)",
  sep: "var(--glow-sep)",
  fill: "var(--glow-fill)",
  search: "var(--glow-search)",
  red: "var(--glow-red)",
  blue: "var(--glow-blue)",
  green: "var(--glow-green)",
  gray: "var(--glow-gray)",
  orange: "var(--glow-orange)",
  box: "var(--glow-box)",
  line: "var(--glow-line)",
  accent: "var(--glow-accent)",
  accentBg: "var(--glow-accent-bg)",
  chipOn: "var(--glow-chip-on)",
  chipOnText: "var(--glow-chip-on-text)",
};

// 네이버 증권과 비슷한 Pretendard (app/layout.tsx에서 불러옴)
export const FONT = '"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';
export const NUM: React.CSSProperties = { fontVariantNumeric: "tabular-nums" };
export const IOS_EASE = "cubic-bezier(.32,.72,.25,1)";
// 투자 비중 막대·도넛 색 (네이버 증권 투자 비중 막대와 비슷한 톤)
export const CHART_PALETTE = ["#4CC96A", "#5B8DEF", "#E8C14D", "#8650E6", "#E06B4C", "#45C2B6", "#F08FB0", "#8C9AAE"];
export const SECTOR_COLOR: Record<string, string> = { "반도체": "#5B8DEF", "채권혼합": "#E8C14D", "지수": "#8650E6", "2차전지": "#45C2B6", "IT": "#E06B4C", "현금": "#4CC96A" };
export const COUNTRY_COLOR: Record<string, string> = { "한국": "#5B8DEF", "미국": "#8650E6", "현금": "#4CC96A" };
