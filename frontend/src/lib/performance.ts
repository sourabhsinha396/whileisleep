/** What GET /workspaces/{id}/ai/performance returns (apps/agent/performance_apis.py). */
export interface Shortfall {
  conversation_id: number;
  message_id: number | null;
  question: string;
  detail: string;
  created_at: string;
}

export interface PerformanceDay {
  day: string;
  ai_alone: number;
  handed_off: number;
  no_reply: number;
}

export interface Performance {
  days: number;
  conversations: number;
  ai_alone: number;
  handed_off: number;
  no_reply: number;
  helpful: number;
  not_helpful: number;
  cost: string;
  daily: PerformanceDay[];
  unhelpful: Shortfall[];
  handoffs: Shortfall[];
}

/** "62%", or "—" when there is nothing to divide. */
export function share(part: number, whole: number): string {
  return whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—";
}

/** Dollars, with more digits when the amount is small: $12.40, $0.42, $0.0031. */
export function dollars(amount: number): string {
  if (amount === 0) return "$0";
  if (amount >= 1) return `$${amount.toFixed(2)}`;
  return `$${Number(amount.toPrecision(2))}`;
}

/** The top of the chart's scale: the busiest day rounded up to a readable number. */
export function niceMax(value: number): number {
  if (value <= 5) return 5;
  const step = 10 ** Math.floor(Math.log10(value));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * step >= value) return m * step;
  return 10 * step;
}

/** "Mon, 8 Dec" for a day the server sent as 2026-12-08. */
export function dayName(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}
