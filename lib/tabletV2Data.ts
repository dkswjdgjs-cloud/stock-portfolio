// =============================================================
// GLOW 실데이터 fetch hook (/Desktop)
// /api/transactions, /api/cash-balance, /api/snapshot, /api/stock 호출 후
// tabletV2Helpers의 타입에 맞게 변환해 반환.
// =============================================================

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { calcHoldings } from "./calcHoldings";
import {
  ACCT_LIST_EX_ALL,
  FX,
  buildAgg,
  type AcctPerf,
  type AggUnit,
  type MockStock,
  type PerfPoint,
  type PortfolioSummary,
} from "./tabletV2Helpers";

// ===== 종목 로고 원 색 팔레트 (흰 글씨가 잘 보이는 진한 톤) =====
const PALETTE = [
  "#E4312B", "#C8743A", "#3D4BD8", "#1B3C9C",
  "#D9A520", "#2A2A48", "#0F9D8A", "#7B3FD6",
  "#D2496E", "#4A6FA5", "#2E8B57", "#8A5A44",
];
function colorFor(key: string): string {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = ((h << 5) - h + key.charCodeAt(i)) | 0;
  return PALETTE[Math.abs(h) % PALETTE.length];
}

// ===== 시장 라벨 =====
function marketOf(ticker: string, currency: "KRW" | "USD"): string {
  if (currency === "USD") return "해외";
  // 6자리 숫자 ticker: KOSPI/KOSDAQ — 정확한 구분 없이 단순 "국내"로 표시
  return /^\d+$/.test(ticker) ? "국내" : "국내 ETF";
}

// ===== hook 반환 타입 =====
export interface TabletV2DataResult {
  stocks: MockStock[];
  cash: Record<string, number>;
  perfDays: PerfPoint[];
  agg: Record<AggUnit, () => PerfPoint[]>;
  accounts: AcctPerf[];
  acctInvested: Record<string, number>;
  allTrades: import("./tabletV2Helpers").TradeRow[];
  summary: PortfolioSummary;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

// 임의 raw transaction 타입 (types/index.ts 동기화 부담 줄이려고 any 친화적으로)
interface RawTx {
  id: number;
  trade_date: string;
  account: string;
  ticker?: string | null;
  stock_name?: string | null;
  trade_type?: "매수" | "매도" | null;
  account_transfer?: "입금" | "출금" | null;
  transfer_amount?: number | null;
  quantity?: number | null;
  buy_price?: number | null;
  sell_price?: number | null;
}

interface RawCashBalance {
  account: string;
  balance: number;
}

interface RawSnapshot {
  snapshot_date: string;
  total_valuation?: number | null;
  total_invested?: number | null;
  total_profit?: number | null;
}

interface RawCashIncome {
  id?: number;
  income_date: string;
  account?: string;
  income_type?: string;
  amount: number;
  ticker?: string;
  stock_name?: string;
}

// ===== 원본 데이터 + 시세 =====
interface Quote {
  price: number;
  dailyChange: number;
  prevClose: number;
  exchangeRate: number;
}

interface RawData {
  transactions: RawTx[];
  cashBalances: RawCashBalance[];
  snapshots: RawSnapshot[];
  cashIncomes: RawCashIncome[];
  prices: Record<string, Quote>; // "KR:005930" / "US:AAPL"
}

interface Computed {
  stocks: MockStock[];
  cash: Record<string, number>;
  perfDays: PerfPoint[];
  accounts: AcctPerf[];
  acctInvested: Record<string, number>;
  allTrades: import("./tabletV2Helpers").TradeRow[];
  summary: PortfolioSummary;
}

function quoteKey(s: { code: string; currency: "KRW" | "USD" }): string {
  return `${s.currency === "USD" ? "US" : "KR"}:${s.code}`;
}

// ===== 마지막으로 받은 데이터를 브라우저에 저장 → 다음 접속 때 화면을 즉시 표시 =====
const CACHE_KEY = "glow-data-cache-v1";

function readCache(): RawData | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as RawData;
    if (!Array.isArray(d.transactions) || !d.prices) return null;
    return d;
  } catch {
    return null;
  }
}

function writeCache(d: RawData) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(d));
  } catch {}
}

async function getJsonArray<T>(url: string, label: string): Promise<T[]> {
  const res = await fetch(url);
  const data = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(data)) {
    const reason = data && typeof data === "object" && "error" in data ? String(data.error) : `HTTP ${res.status}`;
    throw new Error(`${label}을(를) 불러오지 못했습니다 (${reason})`);
  }
  return data as T[];
}

async function fetchQuotes(stocks: MockStock[]): Promise<Record<string, Quote | null>> {
  if (!stocks.length) return {};
  try {
    const res = await fetch("/api/stock/batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: stocks.map((s) => ({ ticker: s.code, market: s.currency === "USD" ? "US" : "KR" })) }),
    });
    if (!res.ok) return {};
    const d = await res.json();
    return (d?.quotes ?? {}) as Record<string, Quote | null>;
  } catch {
    return {};
  }
}

function compute(raw: RawData): Computed {
      const { transactions, cashBalances, snapshots, cashIncomes, prices } = raw;
      // 1. 계좌별 calcHoldings로 종목별 보유 추출 (같은 ticker는 holdings에 계좌 키로 누적)
      const stocksMap = new Map<string, MockStock>();
      for (const acct of ACCT_LIST_EX_ALL) {
        const hs = calcHoldings(transactions as any, acct);
        for (const h of hs as any[]) {
          if (!h.quantity || h.quantity <= 0) continue;
          let s = stocksMap.get(h.ticker);
          if (!s) {
            s = {
              id: h.ticker,
              code: h.ticker,
              name: h.stock_name,
              market: marketOf(h.ticker, h.currency),
              currency: h.currency,
              price: 0,
              dayPct: 0,
              dailyChangeKRW: 0,
              sector: h.sector || "기타",
              country: h.currency === "USD" ? "미국" : "한국",
              color: colorFor(h.ticker),
              holdings: {},
              stats: {},
              trades: [],
            };
            stocksMap.set(h.ticker, s);
          }
          s.holdings[acct] = { qty: h.quantity, avg: h.avg_price };
        }
      }

      const stocksArr = Array.from(stocksMap.values());


      // 2. 시세 적용 (조회 실패한 종목은 마지막으로 알던 가격 유지, 아예 없으면 0)
      for (const s of stocksArr) {
        const q = prices[quoteKey(s)];
        if (!q) continue;
        const price = Number(q.price) || 0;
        const dayChg = Number(q.dailyChange) || 0;
        s.price = price;
        if (s.currency === "USD") {
          // 해외 종목: 전일종가(prevClose)로 현재가 - 전일종가 직접 계산
          const prevClose = Number(q.prevClose) || 0;
          s.dayPct = prevClose > 0 ? ((price - prevClose) / prevClose) * 100 : 0;
          if (q.exchangeRate) s.exchangeRate = Number(q.exchangeRate);
        } else {
          const prev = price - dayChg;
          s.dayPct = prev > 0 ? (dayChg / prev) * 100 : 0;
        }
        const rate = s.exchangeRate || FX;
        s.dailyChangeKRW = s.currency === "USD" ? dayChg * rate : dayChg;
      }

      // 3. transactions에서 종목별 거래 내역 채우기 (날짜 내림차순)
      for (const t of transactions) {
        if (!t.ticker || !t.trade_type) continue;
        const s = stocksMap.get(t.ticker);
        if (!s) continue;
        const unitPrice = t.trade_type === "매수" ? t.buy_price : t.sell_price;
        const unit =
          s.currency === "USD"
            ? `$${(unitPrice ?? 0).toFixed(2)}`
            : `${Math.round(unitPrice ?? 0).toLocaleString("ko-KR")}원`;
        s.trades.push({
          date: t.trade_date,
          acct: t.account,
          type: t.trade_type,
          qty: t.quantity ?? 0,
          unit,
        });
      }
      for (const s of stocksArr) {
        s.trades.sort((a, b) => b.date.localeCompare(a.date));
      }

      // 4. 계좌별 예수금 맵 (cash_income은 등록 시 cash_balance에 이미 반영됨)
      const cashMap: Record<string, number> = {};
      for (const b of cashBalances) cashMap[b.account] = b.balance;

      // 5. snapshots → PerfPoint[] (날짜 오름차순)
      const sortedSnaps = [...snapshots].sort((a, b) => a.snapshot_date.localeCompare(b.snapshot_date));
      const perf: PerfPoint[] = sortedSnaps.map((s) => ({
        date: new Date(s.snapshot_date),
        label: s.snapshot_date,
        invested: s.total_invested || 0,
        value: s.total_valuation || 0,
        profit: s.total_profit || 0,
      }));

      // 6. 계좌별 성과 (현재 가격 기준 평가액 + 예수금 - 누적 투입금)
      const accts: AcctPerf[] = ACCT_LIST_EX_ALL.map((acct) => {
        let val = 0;
        for (const s of stocksArr) {
          const h = s.holdings[acct];
          if (!h) continue;
          val += s.currency === "USD" ? h.qty * s.price * (s.exchangeRate || FX) : h.qty * s.price;
        }
        val += cashMap[acct] || 0;
        const invested = transactions
          .filter((t) => t.account === acct && t.account_transfer)
          .reduce(
            (sum, t) =>
              t.account_transfer === "입금"
                ? sum + (t.transfer_amount || 0)
                : sum - (t.transfer_amount || 0),
            0,
          );
        const gain = val - invested;
        const pct = invested > 0 ? (gain / invested) * 100 : 0;
        return {
          name: acct,
          val: "₩" + Math.round(val).toLocaleString("ko-KR"),
          inv: "₩" + Math.round(invested).toLocaleString("ko-KR"),
          gain: (gain >= 0 ? "+" : "-") + "₩" + Math.round(Math.abs(gain)).toLocaleString("ko-KR"),
          pct,
        };
      })
        // 평가액 0원 계좌는 숨김 (한 번도 안 쓴 계좌)
        .filter((a) => {
          const n = Number(a.val.replace(/[^\d-]/g, ""));
          return n > 0;
        })
        // 수익률 내림차순
        .sort((a, b) => b.pct - a.pct);

      // 7. 정확한 수익금 계산 (snapshot 기반)
      const totalCash = Object.values(cashMap).reduce((a, b) => a + b, 0);
      let totalVal = 0;
      let totalDailyProfit = 0;
      for (const st of stocksArr) {
        const totalQty = Object.values(st.holdings).reduce((sum, h) => sum + h.qty, 0);
        const priceKRW = st.currency === "USD" ? st.price * (st.exchangeRate || FX) : st.price;
        totalVal += priceKRW * totalQty;
        totalDailyProfit += st.dailyChangeKRW * totalQty;
      }
      const currValue = totalVal + totalCash;
      const totalInvested = transactions
        .filter((t) => t.account_transfer)
        .reduce((sum, t) => t.account_transfer === "입금" ? sum + (t.transfer_amount || 0) : sum - (t.transfer_amount || 0), 0);
      const cumulativeProfit = currValue - totalInvested;
      const cumulativeReturn = totalInvested > 0 ? (cumulativeProfit / totalInvested) * 100 : 0;

      // 연/월 수익: snapshot 기반
      const thisYear = new Date().getFullYear();
      const thisMonth = new Date().getMonth() + 1;
      const prevYearSnap = [...sortedSnaps].filter((sp) => sp.snapshot_date.startsWith(`${thisYear - 1}`)).pop();
      const prevMonthStr = thisMonth === 1 ? `${thisYear - 1}-12` : `${thisYear}-${String(thisMonth - 1).padStart(2, "0")}`;
      const prevMonthSnap = [...sortedSnaps].filter((sp) => sp.snapshot_date.startsWith(prevMonthStr)).pop();

      const prevYearVal = prevYearSnap?.total_valuation || 0;
      const prevYearInv = prevYearSnap?.total_invested || 0;
      const prevMonthVal = prevMonthSnap?.total_valuation || 0;
      const prevMonthInv = prevMonthSnap?.total_invested || 0;

      const annualProfit = currValue - prevYearVal - (totalInvested - prevYearInv);
      const annualBase = prevYearVal + (totalInvested - prevYearInv);
      const annualReturn = annualBase > 0 ? (annualProfit / annualBase) * 100 : 0;
      const monthlyProfit = currValue - prevMonthVal - (totalInvested - prevMonthInv);
      const monthlyBase = prevMonthVal + (totalInvested - prevMonthInv);
      const monthlyReturn = monthlyBase > 0 ? (monthlyProfit / monthlyBase) * 100 : 0;
      const dailyReturn = currValue > 0 ? (totalDailyProfit / (currValue - totalDailyProfit)) * 100 : 0;

      const dailyBase = currValue - totalDailyProfit;
      const summary: PortfolioSummary = {
        currValue, totalInvested,
        cumulativeProfit, cumulativeReturn,
        annualProfit, annualReturn, annualBase,
        monthlyProfit, monthlyReturn, monthlyBase,
        dailyProfit: totalDailyProfit, dailyReturn, dailyBase,
      };

      // 8. 전체 거래 내역 (매수/매도/입금/출금 모두 포함)
      const trades: import("./tabletV2Helpers").TradeRow[] = [];
      for (const t of transactions) {
        if (t.trade_type && t.ticker) {
          const st = stocksMap.get(t.ticker);
          const cur = st?.currency || "KRW";
          const up = t.trade_type === "매수" ? t.buy_price : t.sell_price;
          const unit = cur === "USD" ? "$" + (up ?? 0).toFixed(2) : Math.round(up ?? 0).toLocaleString("ko-KR") + "원";
          trades.push({ id: t.id, date: t.trade_date, acct: t.account, type: t.trade_type as "매수"|"매도", stockName: t.stock_name || t.ticker, ticker: t.ticker || undefined, qty: t.quantity ?? 0, unit, buyPrice: t.buy_price || undefined, sellPrice: t.sell_price || undefined, profitLoss: (t as any).profit_loss || undefined, profitRate: (t as any).profit_rate || undefined });
        } else if (t.account_transfer) {
          trades.push({ id: t.id, date: t.trade_date, acct: t.account, type: t.account_transfer as "입금"|"출금", stockName: "-", qty: 0, unit: Math.round(t.transfer_amount ?? 0).toLocaleString("ko-KR") + "원", transferAmount: t.transfer_amount || undefined });
        }
      }
      for (const c of cashIncomes) {
        trades.push({ id: c.id, date: c.income_date, acct: c.account || "", type: "현금소득", stockName: c.stock_name || c.income_type || "현금소득", ticker: c.ticker || undefined, qty: 0, unit: Math.round(c.amount).toLocaleString("ko-KR") + "원", transferAmount: c.amount, incomeType: c.income_type });
      }
      trades.sort((a, b) => b.date.localeCompare(a.date));


      // 계좌별 누적 투입금
      const investedMap: Record<string, number> = {};
      for (const acct of ACCT_LIST_EX_ALL) {
        investedMap[acct] = transactions
          .filter((t) => t.account === acct && t.account_transfer)
          .reduce((sum, t) => t.account_transfer === "입금" ? sum + (t.transfer_amount || 0) : sum - (t.transfer_amount || 0), 0);
      }







      return { stocks: stocksArr, cash: cashMap, perfDays: perf, accounts: accts, acctInvested: investedMap, allTrades: trades, summary };
}

export function useTabletV2Data(): TabletV2DataResult {
  const [data, setData] = useState<Computed>({
    stocks: [], cash: {}, perfDays: [], accounts: [], acctInvested: {}, allTrades: [],
    summary: {
      currValue: 0, totalInvested: 0,
      cumulativeProfit: 0, cumulativeReturn: 0,
      annualProfit: 0, annualReturn: 0, annualBase: 0,
      monthlyProfit: 0, monthlyReturn: 0, monthlyBase: 0,
      dailyProfit: 0, dailyReturn: 0, dailyBase: 0,
    },
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const pricesRef = useRef<Record<string, Quote>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [transactions, cashBalances, snapshots, cashIncomes] = await Promise.all([
        getJsonArray<RawTx>("/api/transactions", "거래내역"),
        getJsonArray<RawCashBalance>("/api/cash-balance", "예수금"),
        getJsonArray<RawSnapshot>("/api/snapshot", "스냅샷"),
        getJsonArray<RawCashIncome>("/api/cash-income", "현금소득"),
      ]);

      // 1차: 최신 거래내역 + 마지막으로 알던 시세로 바로 표시
      // (시세를 한 번도 받은 적 없는 종목이 있으면 0원으로 보이지 않게 시세를 기다린다)
      const base = { transactions, cashBalances, snapshots, cashIncomes, prices: pricesRef.current };
      const first = compute(base);
      if (first.stocks.every((s) => pricesRef.current[quoteKey(s)])) setData(first);

      // 2차: 시세를 한 번에 받아서 갱신 (실패한 종목은 이전 시세 유지)
      const quotes = await fetchQuotes(first.stocks);
      const prices = { ...pricesRef.current };
      for (const [k, q] of Object.entries(quotes)) if (q) prices[k] = q;
      pricesRef.current = prices;

      const raw = { ...base, prices };
      setData(compute(raw));
      writeCache(raw);
      setLoading(false);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "데이터 로드 실패";
      setError(msg);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // 저장해 둔 데이터가 있으면 네트워크를 기다리지 않고 먼저 화면을 띄운다
    const cached = readCache();
    if (cached) {
      pricesRef.current = cached.prices;
      try {
        setData(compute(cached));
      } catch {}
    }
    load();
  }, [load]);

  return {
    ...data,
    agg: buildAgg(data.perfDays),
    loading,
    error,
    refresh: load,
  };
}
