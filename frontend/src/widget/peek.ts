import type { ChatMessage } from "./api";

/** What the host site said with whileisleep.say(): shown, but kept only if the visitor replies. */
export interface Said {
  body: string;
  /** When it was said, to order it against the replies that come after. */
  at: number;
  seen: boolean;
  dismissed: boolean;
}

/** One message beside the closed launcher: the newest unread one, however many there are. */
export type Peek = { message: ChatMessage; said?: undefined } | { said: Said; message?: undefined };

export function peekOf(messages: ChatMessage[], seenId: number, dismissedId: number, said?: Said): Peek | null {
  const latest = messages.findLast((m) => m.sender !== "visitor" && m.sender !== "system" && m.id > seenId);
  const fromSite = said && !said.seen && !said.dismissed ? said : undefined;
  const fromChat = latest && latest.id > dismissedId ? latest : undefined;
  if (fromSite && (!fromChat || fromSite.at >= Date.parse(fromChat.created_at))) return { said: fromSite };
  return fromChat ? { message: fromChat } : null;
}

/** "now", "5m", "3h", "2d": how long ago, as short as the pop-up needs. */
export function ago(at: number, now = Date.now()): string {
  const minutes = Math.floor((now - at) / 60000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}
