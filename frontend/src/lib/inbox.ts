import type { ConversationDetail, ConversationRow, Message } from "./api";

export type Filter = "open" | "resolved" | "spam" | "all";

/** The inbox list after a live `conversation` event: the row replaced or added, or dropped
 * when it no longer matches the filter, newest activity first. Search results only update
 * the rows they hold: whether a changed chat matches is the server's call. */
export function applyConversation(
  rows: ConversationRow[] | null,
  row: ConversationRow,
  filter: Filter,
  searching = false,
): ConversationRow[] | null {
  if (rows === null) return rows;
  if (searching) return rows.map((r) => (r.id === row.id ? { ...row, match: r.match } : r));
  const others = rows.filter((r) => r.id !== row.id);
  // Spam only shows in its own list.
  const matches = filter === "all" ? row.status !== "spam" : row.status === filter;
  const next = matches ? [...others, row] : others;
  return next.sort((a, b) => b.last_message_at.localeCompare(a.last_message_at));
}

/** A conversation with a live message added, unless it already has it. */
export function addMessage(detail: ConversationDetail | null, message: Message): ConversationDetail | null {
  if (!detail || detail.messages.some((m) => m.id === message.id)) return detail;
  return { ...detail, messages: [...detail.messages, message].sort((a, b) => a.id - b.id) };
}

type WithVisitor = { visitor: { id: number; online: boolean; last_seen: string } };

/** The visitor after a presence event. Leaving means they were last seen just now. */
export function withPresence<V extends WithVisitor["visitor"]>(visitor: V, online: boolean, now = new Date()): V {
  return { ...visitor, online, ...(online ? {} : { last_seen: now.toISOString() }) };
}

/** Rows with one visitor's presence changed. */
export function setOnline<T extends WithVisitor>(rows: T[] | null, visitorId: number, online: boolean) {
  if (!rows?.some((r) => r.visitor.id === visitorId)) return rows;
  return rows.map((r) => (r.visitor.id === visitorId ? { ...r, visitor: withPresence(r.visitor, online) } : r));
}

/** Pieces of `text`, marking each case-insensitive occurrence of `query`. */
export function highlight(text: string, query: string): { text: string; hit: boolean }[] {
  const q = query.trim().toLowerCase();
  if (!q) return [{ text, hit: false }];
  const parts: { text: string; hit: boolean }[] = [];
  const lower = text.toLowerCase();
  let from = 0;
  for (let at = lower.indexOf(q); at >= 0; at = lower.indexOf(q, from)) {
    if (at > from) parts.push({ text: text.slice(from, at), hit: false });
    parts.push({ text: text.slice(at, at + q.length), hit: true });
    from = at + q.length;
  }
  if (from < text.length) parts.push({ text: text.slice(from), hit: false });
  return parts;
}
