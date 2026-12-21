"use client";
import { C, NUM } from "@/lib/glow-theme";
import { useStockNews, type NewsTarget } from "@/lib/useStockNews";
import type { NewsItem } from "@/lib/news";

const PREVIEW_SIZE = 4;

function NewsCard({ item }: { item: NewsItem }) {
  return (
    <a
      data-card
      href={item.link}
      target="_blank"
      rel="noopener noreferrer"
      style={{ display: "block", textDecoration: "none", color: "inherit", borderRadius: 14, padding: "14px 16px", background: C.card, minWidth: 0 }}
    >
      <p style={{ ...NUM, margin: 0, fontSize: 12, fontWeight: 500, color: C.ter, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
        {item.source} · {item.timeAgo}
      </p>
      <p
        style={{
          margin: "6px 0 0", fontSize: 15.5, fontWeight: 700, lineHeight: 1.4, color: C.label,
          display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden",
        }}
      >
        {item.title}
      </p>
      {item.description && (
        <p
          style={{
            margin: "5px 0 0", fontSize: 13.5, fontWeight: 500, lineHeight: 1.45, color: C.sec,
            display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden",
          }}
        >
          {item.description}
        </p>
      )}
    </a>
  );
}

/**
 * 한 종목에 대한 관련 뉴스를 2x2 그리드로 표시.
 * - onMore가 없으면 (종목 상세 "관련뉴스" 탭): 가져온 뉴스를 전부 펼쳐서 표시, 더 보기 없음
 * - onMore가 있으면 (포트폴리오 탭 미리보기): 최대 4개만 표시, "더 보기" 클릭 시 onMore() 호출 (종목 상세로 이동)
 */
export default function StockNewsGrid({
  target, fetchCount = 20, onMore,
}: {
  target: NewsTarget;
  fetchCount?: number;
  onMore?: () => void;
}) {
  const { groups, loading, apiUnavailable } = useStockNews([target], fetchCount);
  const items = groups[0]?.items ?? [];

  if (loading && items.length === 0) {
    return <p style={{ margin: 0, fontSize: 13, color: C.ter }}>뉴스를 불러오는 중…</p>;
  }
  if (apiUnavailable) {
    return <p style={{ margin: 0, fontSize: 13, color: C.ter }}>뉴스 API가 아직 설정되지 않았습니다.</p>;
  }
  if (items.length === 0) {
    return <p style={{ margin: 0, fontSize: 13, color: C.ter }}>관련 뉴스가 없습니다.</p>;
  }

  const shown = onMore ? items.slice(0, PREVIEW_SIZE) : items;

  return (
    <>
      <div data-m="stack" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        {shown.map((item, ii) => (
          <NewsCard key={ii} item={item} />
        ))}
      </div>
      {onMore && (
        <button
          onClick={onMore}
          style={{
            display: "block", marginTop: 12, padding: 0,
            background: "none", border: "none", color: C.sec,
            fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit",
          }}
        >
          더 보기 ›
        </button>
      )}
    </>
  );
}
