"use client";

import clsx from "clsx";
import {
  Ban,
  Bot,
  Check,
  ChevronDown,
  CircleCheck,
  Clock,
  Globe,
  Hash,
  Inbox as InboxIcon,
  Mail,
  MapPin,
  MessageSquare,
  Monitor,
  RotateCcw,
  Search,
  ShieldCheck,
  StickyNote,
  Tag,
  ThumbsDown,
  ThumbsUp,
  UserRound,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Fragment, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { A2uiPreview } from "@/components/a2ui-preview";
import { ChatFiles, ChatText } from "@/components/chat-message";
import { Composer, type Draft } from "@/components/composer";
import { CountryFlag } from "@/components/country-flag";
import { useLive, useLiveEvents } from "@/components/live-context";
import { Avatar, Badge, Button, Segmented } from "@/components/ui";
import { useWorkspace } from "@/components/workspace-context";
import { setViewing } from "@/lib/alerts";
import { api, type ConversationDetail, type ConversationRow, type Message, type SavedReply, upload } from "@/lib/api";
import type { ChatFile } from "@/lib/chat-file";
import { plainText } from "@/lib/chat-text";
import { countryOf } from "@/lib/country";
import { ago, browserName, clock, timeAgo } from "@/lib/format";
import { addMessage, applyConversation, highlight, setOnline, withPresence, type Filter } from "@/lib/inbox";
import { throttle } from "@/lib/live-stream";
import { stayAtEnd } from "@/lib/stay-at-end";
import { usePoll } from "@/lib/use-poll";

// Polling is the fallback; with the live stream connected it only double-checks now and then.
const LIST_POLL_MS = 4000;
const CONVERSATION_POLL_MS = 2500;
const LIVE_POLL_MS = 30000;
// Saved replies change rarely; a new one shows up within this.
const SAVED_REPLIES_POLL_MS = 60000;
// The visitor's "is typing" shows this long after their last keystroke event.
const TYPING_SHOWN_MS = 6000;
const TYPING_SEND_MS = 3000;
// Searching waits for a pause in typing, and needs this many characters.
const SEARCH_DELAY_MS = 250;
const MIN_SEARCH = 2;

export default function InboxPage() {
  return (
    <Suspense>
      <Inbox />
    </Suspense>
  );
}

function Inbox() {
  const { workspace } = useWorkspace();
  const params = useSearchParams();
  const [filter, setFilter] = useState<Filter>("open");
  const [query, setQuery] = useState("");
  // The search the list shows: the query once typing pauses, long enough to be worth sending.
  const [q, setQ] = useState("");
  useEffect(() => {
    const next = query.trim().length >= MIN_SEARCH ? query.trim() : "";
    const timer = setTimeout(() => setQ(next), next ? SEARCH_DELAY_MS : 0);
    return () => clearTimeout(timer);
  }, [query]);
  // In the address, so a link (or a desktop notification) can open a chat here at any time.
  // `m` is a message to show, when a search result was picked.
  const selected = params.get("c") ? Number(params.get("c")) : null;
  const jumpTo = params.get("m") ? Number(params.get("m")) : null;
  const base = `/workspaces/${workspace.id}/conversations`;
  const live = useLive();
  const list = usePoll(
    useCallback(() => api<ConversationRow[]>(`${base}?status=${filter}${q ? `&q=${encodeURIComponent(q)}` : ""}`), [base, filter, q]),
    live ? LIVE_POLL_MS : LIST_POLL_MS,
  );
  const { setData, reload } = list;
  useLiveEvents((e) => {
    if (e.event === "open") reload();
    else if (e.event === "conversation") setData((rows) => applyConversation(rows, e.data, filter, !!q));
    else if (e.event === "presence") setData((rows) => setOnline(rows, e.data.visitor_id, e.data.online));
  });

  const rows = list.data ?? [];
  const searching = query.trim().length >= MIN_SEARCH && query.trim() !== q;
  const current = selected ?? rows[0]?.id ?? null;

  return (
    <div className="flex h-full">
      <section className="flex w-[340px] shrink-0 flex-col border-r bg-surface">
        <div className="space-y-3 border-b px-4 pt-4 pb-3">
          <div className="flex items-center justify-between">
            <h1 className="text-lg font-bold tracking-tight">Inbox</h1>
            {/* Counts the loaded list, so it costs no query. At none, the list itself says so. */}
            {(searching || rows.length > 0) && (
              <span className="text-xs font-medium text-muted-foreground">
                {searching ? "Searching…" : `${rows.length} ${q ? (rows.length === 1 ? "result" : "results") : rows.length === 1 ? "conversation" : "conversations"}`}
              </span>
            )}
          </div>
          <Segmented
            value={filter}
            onChange={setFilter}
            options={[
              { value: "open", label: "Open" },
              { value: "resolved", label: "Resolved" },
              { value: "all", label: "All" },
              { value: "spam", label: "Spam" },
            ]}
          />
          <label className="relative block">
            <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              aria-label="Search conversations"
              placeholder="Search messages, people, tags…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setQuery("")}
              className="block w-full rounded-full border bg-background py-1.5 pr-3 pl-9 text-sm outline-none placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/30"
            />
          </label>
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          {list.data && rows.length === 0 && (
            <div className="px-4 py-12 text-center">
              <span className="mx-auto mb-3 grid size-11 place-items-center rounded-full bg-primary-soft text-primary-text">
                <InboxIcon size={20} />
              </span>
              <p className="text-sm font-semibold">{q ? "No matches" : filter === "open" ? "All caught up" : filter === "spam" ? "No spam" : "Nothing here yet"}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {q
                  ? `Nothing in ${filter === "all" ? "any" : filter} chats mentions "${q}".`
                  : filter === "spam"
                    ? "Chats you mark as spam land here, and their visitors can't chat any more."
                    : "New chats from your widget land here."}
              </p>
            </div>
          )}
          {rows.map((row) => {
            const active = row.id === current;
            return (
              <button
                key={row.id}
                onClick={() => window.history.replaceState(null, "", `?c=${row.id}${row.match ? `&m=${row.match.message_id}` : ""}`)}
                className={clsx(
                  "mb-0.5 flex w-full gap-3 rounded-lg px-3 py-3 text-left transition-colors",
                  active ? "bg-primary-soft" : "hover:bg-muted",
                )}
              >
                <Avatar name={row.visitor.name} online={row.visitor.online} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className={clsx("truncate text-sm", row.unread ? "font-bold" : "font-semibold")}>{row.visitor.name}</span>
                    <CountryFlag country={countryOf(row.visitor.attributes)} />
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground">{ago(row.last_message_at)}</span>
                  </span>
                  <span className="mt-0.5 flex items-center gap-2">
                    <span className={clsx("flex-1 text-sm", row.match ? "line-clamp-2" : "line-clamp-1", row.unread ? "text-foreground" : "text-muted-foreground")}>
                      {row.match ? <Highlighted text={plainText(row.match.text)} query={q} /> : plainText(row.preview) || "…"}
                    </span>
                    {row.unread ? (
                      <span className="size-2.5 shrink-0 rounded-full bg-primary" aria-label="Unread" />
                    ) : row.status === "resolved" ? (
                      <CircleCheck size={16} className="shrink-0 text-success" aria-label="Resolved" />
                    ) : null}
                  </span>
                  {(((row.human_requested || row.team_notified) && row.status === "open") || row.tags.length > 0) && (
                    <span className="mt-1.5 flex flex-wrap gap-1">
                      {row.human_requested && row.status === "open" && <Badge tone="warning">Needs a person</Badge>}
                      {row.team_notified && !row.human_requested && row.status === "open" && <Badge tone="primary">Worth a look</Badge>}
                      {row.tags.map((tag) => (
                        <Badge key={tag} tone="primary">
                          {tag}
                        </Badge>
                      ))}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </section>
      {current ? (
        <Conversation key={current} id={current} jumpTo={current === selected ? jumpTo : null} onChange={list.reload} />
      ) : (
        <div className="grid flex-1 place-items-center bg-muted/30">
          <div className="text-center">
            <span className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-primary-soft text-primary-text">
              <MessageSquare size={22} />
            </span>
            <p className="font-semibold">No conversation selected</p>
            <p className="mt-1 text-sm text-muted-foreground">Pick one from the list to read and reply.</p>
          </div>
        </div>
      )}
    </div>
  );
}

/** Text with the searched words marked. */
function Highlighted({ text, query }: { text: string; query: string }) {
  return highlight(text, query).map((part, i) =>
    part.hit ? (
      <mark key={i} className="rounded-sm bg-warning/25 px-0.5 text-foreground">
        {part.text}
      </mark>
    ) : (
      <Fragment key={i}>{part.text}</Fragment>
    ),
  );
}

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

function Conversation({ id, jumpTo, onChange }: { id: number; jumpTo: number | null; onChange: () => void }) {
  const { workspace } = useWorkspace();
  const path = `/workspaces/${workspace.id}/conversations/${id}`;
  const live = useLive();
  const { data, setData, reload } = usePoll(
    useCallback(() => api<ConversationDetail>(path), [path]),
    live ? LIVE_POLL_MS : CONVERSATION_POLL_MS,
  );
  // Live: what the AI is doing, and until when the visitor counts as typing.
  const [botStatus, setBotStatus] = useState("");
  const [visitorTypingUntil, setVisitorTypingUntil] = useState(0);
  const end = useRef<HTMLDivElement>(null);
  const count = data?.messages.length ?? 0;
  const savedReplies = usePoll(
    useCallback(() => api<SavedReply[]>(`/workspaces/${workspace.id}/saved-replies`), [workspace.id]),
    SAVED_REPLIES_POLL_MS,
  ).data;
  const sendTyping = useMemo(() => throttle(() => api(`${path}/typing`, { method: "POST" }).catch(() => {}), TYPING_SEND_MS), [path]);

  useLiveEvents((e) => {
    switch (e.event) {
      case "open":
        reload();
        return;
      case "presence":
        setData((d) => (d && d.visitor.id === e.data.visitor_id ? { ...d, visitor: withPresence(d.visitor, e.data.online) } : d));
        return;
      case "conversation":
        if (e.data.id === id) setData((d) => (d ? { ...d, ...e.data, messages: d.messages } : d));
        return;
      case "message":
        if (e.data.conversation_id !== id) return;
        setData((d) => addMessage(d, e.data.message));
        if (e.data.message.sender === "visitor") {
          setVisitorTypingUntil(0);
          // Opening the conversation marks it read; so does a message arriving while it's open.
          reload();
        } else if (!e.data.message.is_note) {
          setBotStatus("");
        }
        return;
      case "status":
        if (e.data.conversation_id === id) setBotStatus(e.data.text);
        return;
      case "typing":
        if (e.data.conversation_id === id && e.data.sender === "visitor") setVisitorTypingUntil(Date.now() + TYPING_SHOWN_MS);
        return;
      case "rating":
        if (e.data.conversation_id !== id) return;
        setData((d) => d && { ...d, messages: d.messages.map((m) => (m.id === e.data.message_id ? { ...m, rating: e.data.rating } : m)) });
        return;
    }
  });

  useEffect(() => {
    setViewing(id);
    return () => setViewing(null);
  }, [id]);

  // Clear "is typing" once it lapses.
  useEffect(() => {
    if (!visitorTypingUntil) return;
    const timer = setTimeout(() => setVisitorTypingUntil(0), Math.max(0, visitorTypingUntil - Date.now()));
    return () => clearTimeout(timer);
  }, [visitorTypingUntil]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [count, botStatus, visitorTypingUntil]);

  // A picked search result: show its message instead of the end, once it has loaded.
  const jumped = useRef<number | null>(null);
  useEffect(() => {
    if (!jumpTo || jumped.current === jumpTo) return;
    const el = document.getElementById(`message-${jumpTo}`);
    if (!el) return;
    jumped.current = jumpTo;
    el.scrollIntoView({ block: "center" });
    el.classList.remove("found-flash");
    void el.offsetWidth; // restart the glow if this message glowed before
    el.classList.add("found-flash");
  }, [jumpTo, count]);

  if (!data) return <div className="flex-1 bg-muted/30" />;

  async function send(draft: Draft) {
    await api<Message>(`${path}/messages`, { method: "POST", body: draft });
    onChange();
    await reload();
  }

  async function patch(body: object) {
    const row = await api<ConversationRow>(path, { method: "PATCH", body });
    setData({ ...data!, ...row });
    onChange();
  }

  async function markSpam(on: boolean) {
    const row = await api<ConversationRow>(`${path}/spam`, { method: on ? "POST" : "DELETE" });
    setData({ ...data!, ...row });
    onChange();
  }

  const v = data.visitor;
  const country = countryOf(v.attributes);
  const spam = data.status === "spam";
  const handler = spam
    ? "Marked as spam"
    : data.human_requested
      ? "Your team is handling it"
      : workspace.ai_enabled
        ? "AI agent answering"
        : "Waiting for your team";

  return (
    <>
      <section className="flex min-w-0 flex-1 flex-col bg-muted/30">
        <header className="flex items-center gap-3 border-b bg-surface px-6 py-3">
          <Avatar name={v.name} online={v.online} size={36} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-bold tracking-tight">{v.name}</h2>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {spam ? (
                <Ban size={12} className="text-danger" />
              ) : data.human_requested ? (
                <UserRound size={12} />
              ) : workspace.ai_enabled ? (
                <Bot size={12} className="text-primary-text" />
              ) : (
                <Clock size={12} />
              )}
              {handler} · opened {timeAgo(data.messages[0]?.created_at ?? data.last_message_at)}
            </p>
          </div>
          {!spam && (
            <Button variant="ghost" onClick={() => markSpam(true)} title="Mark as spam and block this visitor" aria-label="Mark as spam">
              <Ban size={16} />
            </Button>
          )}
          {data.human_requested && workspace.ai_enabled && !spam && (
            <Button variant="secondary" onClick={() => patch({ human_requested: false })} title="Let the AI agent answer the next visitor message">
              <Bot size={16} /> Hand back to AI
            </Button>
          )}
          {spam ? null : data.status === "open" ? (
            <Button variant="success" onClick={() => patch({ status: "resolved" })}>
              <Check size={16} /> Resolve
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => patch({ status: "open" })}>
              <RotateCcw size={16} /> Reopen
            </Button>
          )}
        </header>

        <div ref={stayAtEnd} className="flex-1 space-y-3 overflow-y-auto px-6 py-5">
          {data.messages.map((m, i) => {
            const day = dayLabel(m.created_at);
            const showDay = i === 0 || day !== dayLabel(data.messages[i - 1].created_at);
            return (
              <Fragment key={m.id}>
                {showDay && (
                  <div className="flex justify-center py-2">
                    <span className="rounded-full border bg-surface px-3 py-0.5 text-[11px] font-semibold text-muted-foreground shadow-sm">{day}</span>
                  </div>
                )}
                <div id={`message-${m.id}`}>
                  <MessageBubble message={m} visitorName={v.name} website={workspace.website} />
                </div>
              </Fragment>
            );
          })}
          {(botStatus || visitorTypingUntil > 0) && (
            <p className="flex items-center gap-2 px-1 text-xs text-muted-foreground" aria-live="polite">
              {botStatus ? <Bot size={12} className="text-primary-text" /> : <UserRound size={12} />}
              {botStatus ? `AI agent: ${botStatus}…` : `${v.name} is typing…`}
            </p>
          )}
          <div ref={end} />
        </div>

        {spam ? (
          <div className="flex items-center gap-3 border-t bg-surface px-6 py-4">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-danger-soft text-danger">
              <Ban size={17} />
            </span>
            <p className="min-w-0 flex-1 text-sm" title="New visitors from the same network are blocked for 30 days.">
              <span className="block font-semibold">Marked as spam</span>
              <span className="block text-muted-foreground">{v.name} and their network can&apos;t chat with you.</span>
            </p>
            <Button variant="secondary" size="sm" onClick={() => markSpam(false)}>
              <ShieldCheck size={14} /> Not spam
            </Button>
          </div>
        ) : (
          <Composer
            visitorName={v.name}
            aiEnabled={workspace.ai_enabled && !data.human_requested}
            uploadsEnabled={workspace.article_uploads_enabled}
            savedReplies={savedReplies ?? []}
            manageRepliesHref={`/w/${workspace.slug}/settings/saved-replies`}
            onUpload={(file) => upload<ChatFile>(`/workspaces/${workspace.id}/attachments`, file)}
            onSend={send}
            onTyping={sendTyping}
          />
        )}
      </section>

      <aside className="w-80 shrink-0 overflow-y-auto border-l bg-surface">
        <div className="flex flex-col items-center border-b px-5 pt-6 pb-5 text-center">
          <Avatar name={v.name} online={v.online} size={64} />
          <p className="mt-3 truncate text-lg font-bold tracking-tight">{v.name}</p>
          <p className="text-sm text-muted-foreground">{v.email || "No email yet"}</p>
          {v.blocked ? (
            <Badge tone="danger" className="mt-2">
              <Ban size={10} /> Blocked
            </Badge>
          ) : (
            <Badge tone={v.online ? "success" : "neutral"} className="mt-2">
              {v.online ? "Online now" : `Last seen ${timeAgo(v.last_seen)}`}
            </Badge>
          )}
        </div>
        <Section title="Visitor">
          <Detail icon={Mail} label="Email">{v.email || <span className="text-muted-foreground">Not shared yet</span>}</Detail>
          {country && (
            <Detail icon={MapPin} label="Country">
              <span className="flex items-center gap-2">
                <CountryFlag country={country} label={false} />
                {country.name}
              </span>
            </Detail>
          )}
          <Detail icon={Globe} label="Current page">
            {v.current_url ? (
              <a className="break-all text-primary-text hover:underline" href={v.current_url} target="_blank" rel="noreferrer">
                {v.page_title || v.current_url}
              </a>
            ) : (
              "—"
            )}
          </Detail>
          <Detail icon={Monitor} label="Browser">{browserName(v.user_agent)}</Detail>
          <Detail icon={UserRound} label="First seen">{new Date(v.first_seen).toLocaleString()}</Detail>
        </Section>
        <Section title="Conversation">
          <Detail icon={CircleCheck} label="Status">
            <Badge tone={data.status === "open" ? "primary" : data.status === "spam" ? "danger" : "success"} className="capitalize">
              {data.status}
            </Badge>
          </Detail>
          <Detail icon={Bot} label="AI agent">
            {spam ? "Off for spam" : data.human_requested ? "Paused, a person is handling it" : workspace.ai_enabled ? "Answering" : "Off"}
          </Detail>
          <Detail icon={Tag} label="Tags">
            {data.tags.length ? (
              <span className="mt-0.5 flex flex-wrap gap-1">
                {data.tags.map((t) => (
                  <Badge key={t} tone="primary">
                    {t}
                  </Badge>
                ))}
              </span>
            ) : (
              <span className="text-muted-foreground">None</span>
            )}
          </Detail>
          <Detail icon={Hash} label="ID">#{data.id}</Detail>
        </Section>
      </aside>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="border-b">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center justify-between px-5 py-3 text-sm font-semibold hover:bg-muted/50" aria-expanded={open}>
        {title}
        <ChevronDown size={16} className={clsx("text-muted-foreground transition-transform", !open && "-rotate-90")} />
      </button>
      {open && <dl className="space-y-3 px-5 pb-5 text-sm">{children}</dl>}
    </div>
  );
}

function Detail({ icon: Icon, label, children }: { icon: typeof Mail; label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <Icon size={16} className="mt-0.5 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd>{children}</dd>
      </div>
    </div>
  );
}

function MessageBubble({ message: m, visitorName, website }: { message: Message; visitorName: string; website: string }) {
  if (m.sender === "system") {
    return (
      <div className="flex justify-center">
        <span className="max-w-[80%] rounded-2xl bg-muted px-3 py-1 text-center text-xs whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]">
          {m.body}
          <span className="ml-2 opacity-70">{clock(m.created_at)}</span>
        </span>
      </div>
    );
  }
  const mine = m.sender !== "visitor";
  const who = m.sender === "visitor" ? visitorName : m.from_page ? "Your website" : m.sender === "bot" ? "AI agent" : m.author_name;
  return (
    <div className={clsx("flex gap-2.5", mine ? "flex-row-reverse" : "flex-row")}>
      {m.sender === "bot" ? (
        <span className="grid size-8 shrink-0 place-items-center self-end rounded-full bg-primary-soft text-primary-text">
          {m.from_page ? <Globe size={15} /> : <Bot size={15} />}
        </span>
      ) : (
        <span className="self-end">
          <Avatar name={who} src={m.author_photo} size={32} />
        </span>
      )}
      <div className={clsx("flex max-w-[72%] flex-col", mine ? "items-end" : "items-start")}>
        <p className="mb-1 flex items-center gap-2 px-1 text-xs">
          <span className="font-semibold">{who}</span>
          <span className="text-muted-foreground">{clock(m.created_at)}</span>
          {m.sender === "bot" && !m.from_page && (
            <Badge tone="success">
              <Bot size={10} /> AI reply
            </Badge>
          )}
          {m.from_page && (
            <Badge title={`Your site showed this with whileisleep.say(), and ${visitorName} replied`}>
              <Globe size={10} /> From your website
            </Badge>
          )}
          {m.rating === 1 && (
            <Badge tone="success" title={`${visitorName} found this helpful`}>
              <ThumbsUp size={10} /> Helpful
            </Badge>
          )}
          {m.rating === -1 && (
            <Badge tone="danger" title={`${visitorName} said this didn't help`}>
              <ThumbsDown size={10} /> Didn&apos;t help
            </Badge>
          )}
          {m.is_note && (
            <Badge tone="warning">
              <StickyNote size={10} /> Note
            </Badge>
          )}
          {m.intent && (
            <Badge tone="primary" className="font-mono" title="Sent from a button on your site">
              {m.intent}
            </Badge>
          )}
        </p>
        {(m.body || m.a2ui) && (
          <div
            className={clsx(
              "rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed shadow-sm",
              m.is_note
                ? "bg-warning-soft ring-1 ring-warning/30"
                : mine
                  ? "rounded-br-md bg-primary text-primary-foreground"
                  : "rounded-bl-md border bg-surface",
            )}
          >
            <ChatText text={m.body} plain={m.sender === "visitor"} base={website || undefined} />
            {m.a2ui && <A2uiPreview messages={m.a2ui} />}
          </div>
        )}
        {m.attachments.length > 0 && (
          <div className={clsx("flex flex-col", mine ? "items-end" : "items-start", (m.body || m.a2ui) && "mt-1.5")}>
            <ChatFiles files={m.attachments} />
          </div>
        )}
      </div>
    </div>
  );
}
