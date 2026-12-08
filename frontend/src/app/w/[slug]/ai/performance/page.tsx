"use client";

import clsx from "clsx";
import { Bot, BookPlus, MessageSquare, ThumbsDown, ThumbsUp, UserRound, Wallet } from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import { EmptyState, PageHeader, Segmented } from "@/components/ui";
import { useWorkspace } from "@/components/workspace-context";
import { api } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { dayName, dollars, niceMax, type Performance, type PerformanceDay, share, type Shortfall } from "@/lib/performance";
import { usePoll } from "@/lib/use-poll";

type Period = "7" | "30" | "90";
const REFRESH_MS = 60000;

export default function PerformancePage() {
  const { workspace } = useWorkspace();
  const [period, setPeriod] = useState<Period>("30");
  const { data } = usePoll(
    useCallback(() => api<Performance>(`/workspaces/${workspace.id}/ai/performance?days=${period}`), [workspace.id, period]),
    REFRESH_MS,
  );

  return (
    <>
      <PageHeader title="Performance" docs="performance" description="How the AI agent is doing, and where it needs your help.">
        <Segmented
          value={period}
          onChange={setPeriod}
          options={[
            { value: "7", label: "7 days" },
            { value: "30", label: "30 days" },
            { value: "90", label: "90 days" },
          ]}
        />
      </PageHeader>
      <div className="mx-auto max-w-5xl space-y-6 p-8">{data && (data.conversations === 0 ? <NoChats days={data.days} /> : <Report data={data} />)}</div>
    </>
  );
}

function NoChats({ days }: { days: number }) {
  return (
    <EmptyState icon={MessageSquare} title={`No chats in the last ${days} days`}>
      Once visitors write to you, this page shows how many chats the AI handled on its own, what they thought of its answers, and which
      questions it couldn&apos;t answer.
    </EmptyState>
  );
}

function Report({ data }: { data: Performance }) {
  const { workspace } = useWorkspace();
  const rated = data.helpful + data.not_helpful;
  const cost = Number(data.cost);
  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Tile icon={Bot} label="Handled by AI alone" value={share(data.ai_alone, data.conversations)}>
          {data.ai_alone} of {data.conversations} {data.conversations === 1 ? "chat" : "chats"}, no one from your team needed
        </Tile>
        <Tile icon={UserRound} label="Handed to your team" value={share(data.handed_off, data.conversations)}>
          {data.handed_off} {data.handed_off === 1 ? "chat" : "chats"}
          {data.no_reply > 0 && `, and ${data.no_reply} got no answer`}
        </Tile>
        <Tile icon={ThumbsUp} label="Answers that helped" value={share(data.helpful, rated)}>
          {rated ? (
            <span className="inline-flex items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <ThumbsUp size={12} /> {data.helpful}
              </span>
              <span className="inline-flex items-center gap-1">
                <ThumbsDown size={12} /> {data.not_helpful}
              </span>
            </span>
          ) : (
            "No ratings yet"
          )}
        </Tile>
        <Tile icon={Wallet} label="AI cost" value={dollars(cost)}>
          {data.ai_alone > 0 && cost > 0 ? `${dollars(cost / data.ai_alone)} per chat it handled alone` : "Where your AI provider reports it"}
        </Tile>
      </div>

      <ChatsChart days={data.daily} />

      <div className="grid gap-6 lg:grid-cols-2">
        <ShortfallList
          title="Answers that didn't help"
          hint="Visitors pressed thumbs down. Add what was missing to your help center."
          empty={rated ? "Every rated answer helped." : "No ratings yet. Visitors can rate the AI's latest answer in the chat."}
          items={data.unhelpful}
          slug={workspace.slug}
        />
        <ShortfallList
          title="Handed to your team"
          hint="Questions the AI passed on. Answer the common ones in your help center, or with a rule or tool."
          empty="The AI handled every chat on its own."
          items={data.handoffs}
          slug={workspace.slug}
        />
      </div>
    </>
  );
}

function Tile({ icon: Icon, label, value, children }: { icon: React.ComponentType<{ size?: number }>; label: string; value: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border bg-surface p-4 shadow-sm">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
        <Icon size={13} /> {label}
      </p>
      <p className="mt-2 text-3xl font-bold tracking-tight tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{children}</p>
    </div>
  );
}

const SERIES = [
  { key: "ai_alone", label: "AI alone", color: "var(--series-1)" },
  { key: "handed_off", label: "Your team", color: "var(--series-2)" },
] as const;

/** Chats started each day, stacked by who answered them. */
function ChatsChart({ days }: { days: PerformanceDay[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const top = niceMax(Math.max(...days.map((d) => d.ai_alone + d.handed_off)));
  const shown = hover === null ? null : days[hover];
  const ticks = [0, Math.floor((days.length - 1) / 2), days.length - 1];
  return (
    <section className="rounded-lg border bg-surface p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">Chats per day</h2>
        <ul className="flex gap-4 text-xs text-muted-foreground" aria-label="Legend">
          {SERIES.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: s.color }} />
              {s.label}
            </li>
          ))}
        </ul>
      </div>
      <div className="flex gap-3" aria-hidden>
        <div className="flex h-44 flex-col justify-between pb-0 text-right text-[11px] text-muted-foreground tabular-nums">
          <span className="-translate-y-1/2">{top}</span>
          <span className="-translate-y-1/2">{top / 2}</span>
          <span className="translate-y-1/2">0</span>
        </div>
        <div className="relative flex-1">
          <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
            <span className="border-t border-dashed" />
            <span className="border-t border-dashed" />
            <span className="border-t" />
          </div>
          <div className="relative flex h-44 items-end" onMouseLeave={() => setHover(null)}>
            {days.map((d, i) => (
              <div
                key={d.day}
                className="flex h-full flex-1 flex-col justify-end px-[1px]"
                onMouseEnter={() => setHover(i)}
              >
                <div className={clsx("flex flex-col-reverse gap-[2px] transition-opacity", hover !== null && hover !== i && "opacity-50")}>
                  {SERIES.map((s, n) => {
                    const value = d[s.key];
                    if (!value) return null;
                    const last = SERIES.slice(n + 1).every((next) => !d[next.key]);
                    return (
                      <div
                        key={s.key}
                        className={clsx(last && "rounded-t-[4px]")}
                        style={{ height: `${(value / top) * 176}px`, background: s.color, minHeight: 2 }}
                      />
                    );
                  })}
                </div>
              </div>
            ))}
            {shown && hover !== null && (
              <div
                className="pointer-events-none absolute bottom-full z-10 mb-2 w-44 -translate-x-1/2 rounded-md border bg-surface px-3 py-2 text-xs shadow-lg"
                style={{ left: `clamp(5.5rem, ${((hover + 0.5) / days.length) * 100}%, calc(100% - 5.5rem))` }}
              >
                <p className="mb-1 font-semibold">{dayName(shown.day)}</p>
                {SERIES.map((s) => (
                  <p key={s.key} className="flex items-center gap-1.5">
                    <span className="size-2 rounded-sm" style={{ background: s.color }} />
                    <span className="flex-1 text-muted-foreground">{s.label}</span>
                    <span className="font-semibold tabular-nums">{shown[s.key]}</span>
                  </p>
                ))}
                {shown.no_reply > 0 && <p className="mt-1 text-muted-foreground">{shown.no_reply} with no answer</p>}
              </div>
            )}
          </div>
          <div className="mt-2 flex justify-between text-[11px] text-muted-foreground">
            {ticks.map((i) => (
              <span key={i}>{dayName(days[i].day)}</span>
            ))}
          </div>
        </div>
      </div>
      <table className="sr-only">
        <caption>Chats per day</caption>
        <thead>
          <tr>
            <th>Day</th>
            <th>AI alone</th>
            <th>Your team</th>
            <th>No answer</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <td>{dayName(d.day)}</td>
              <td>{d.ai_alone}</td>
              <td>{d.handed_off}</td>
              <td>{d.no_reply}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function ShortfallList({ title, hint, empty, items, slug }: { title: string; hint: string; empty: string; items: Shortfall[]; slug: string }) {
  return (
    <section className="rounded-lg border bg-surface shadow-sm">
      <div className="border-b px-5 py-4">
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
      </div>
      {items.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="divide-y">
          {items.map((item) => (
            <li key={`${item.conversation_id}-${item.message_id}`} className="group px-5 py-3">
              <Link
                href={`/w/${slug}/inbox?c=${item.conversation_id}${item.message_id ? `&m=${item.message_id}` : ""}`}
                className="block rounded-sm outline-offset-4"
              >
                <p className="line-clamp-2 text-sm font-medium group-hover:text-primary-text">{item.question || "(no text)"}</p>
                <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{item.detail}</p>
              </Link>
              <p className="mt-1.5 flex items-center gap-3 text-xs text-muted-foreground">
                <span>{timeAgo(item.created_at)}</span>
                {item.question && (
                  <Link href={`/w/${slug}/knowledge?new=${encodeURIComponent(item.question)}`} className="inline-flex items-center gap-1 font-medium text-primary-text hover:underline">
                    <BookPlus size={12} /> Write an article
                  </Link>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
