"use client";

import clsx from "clsx";
import { BookOpen, ChevronDown, FileText, Hand, Moon, Search, Sparkles, Wrench } from "lucide-react";
import { useEffect, useState } from "react";
import { LogoMark } from "@/components/ui";

/**
 * The hero: the whileisleep inbox in the middle of the night, the AI answering one chat after
 * another while you're asleep. `handoff` (set by the demo when a visitor asks for a person)
 * adds a chat that's waiting for you, and the status flips from asleep to needed.
 */

type Chat = { name: string; site: string; time: string; q: string; step: { icon: typeof Wrench; text: string }; a: string };

const CHATS: Chat[] = [
  { name: "Maya Chen", site: "acme.shop", time: "11:52 PM", q: "Where's my order #4821?", step: { icon: Wrench, text: "order_status → shipped, arrives Thu" }, a: "It shipped yesterday and arrives Thursday." },
  { name: "Leo Martin", site: "pixelkit.dev", time: "12:37 AM", q: "Does the license cover two laptops?", step: { icon: BookOpen, text: "Help center → Licenses" }, a: "Yes, one license covers two of your own devices." },
  { name: "Priya Shah", site: "habitly.app", time: "1:20 AM", q: "Can I switch to the yearly plan?", step: { icon: FileText, text: "Playbook → Plan changes" }, a: "Sure. Yearly saves you 20%. Shall I switch it now?" },
  { name: "Sam Okafor", site: "acme.shop", time: "2:14 AM", q: "Is the blue one still in stock?", step: { icon: Wrench, text: "check_stock → 12 left" }, a: "Yes, 12 left in blue. Here's the link." },
  { name: "Ana Costa", site: "pixelkit.dev", time: "4:05 AM", q: "¿Puedo exportar en SVG?", step: { icon: BookOpen, text: "Help center → Exporting" }, a: "¡Sí! Archivo → Exportar → SVG." },
  { name: "Tom Becker", site: "habitly.app", time: "6:48 AM", q: "How do I reset my streak?", step: { icon: BookOpen, text: "Help center → Streaks" }, a: "Settings → Streaks → Reset. It can't be undone." },
];

const HANDOFF = { name: "Jo Rivera", site: "habitly.app", time: "2:41 AM", q: "I was charged twice. I want a person." };

const SITES = [
  { name: "acme.shop", color: "bg-[var(--series-1)]", count: 21 },
  { name: "pixelkit.dev", color: "bg-[var(--series-2)]", count: 9 },
  { name: "habitly.app", color: "bg-success", count: 14 },
];

const TICK_MS = 1500;

const initials = (name: string) =>
  name
    .split(" ")
    .map((p) => p[0])
    .join("");

export function HeroVisual({ handoff = false }: { handoff?: boolean }) {
  // One tick at a time: each chat shows its question, then the lookup, then the answer.
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setTick((t) => t + 1), TICK_MS);
    return () => clearInterval(id);
  }, []);
  const round = Math.floor(tick / 3);
  const current = round % CHATS.length;
  const phase = tick === 0 ? 2 : tick % 3;
  const chat = CHATS[current];
  const StepIcon = chat.step.icon;
  const answered = 37 + round;

  return (
    <div className="overflow-hidden rounded-[16px] bg-surface text-left shadow-float">
      {/* Top bar */}
      <div className="flex h-11 items-center gap-3 border-b px-3 sm:px-4">
        <span className="flex items-center gap-2 text-[13px] font-medium">
          <LogoMark className="size-5" />
          {handoff ? HANDOFF.site : chat.site}
          <ChevronDown size={13} className="text-muted-foreground" />
        </span>
        <span className="ml-4 hidden h-7 w-56 items-center gap-2 rounded-md bg-muted px-2.5 text-xs text-muted-foreground md:flex">
          <Search size={12} /> Search chats
        </span>
        <span
          className={clsx(
            "ml-auto flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors duration-300",
            handoff ? "bg-warning-soft text-warning" : "bg-muted text-muted-foreground",
          )}
        >
          {handoff ? <Hand size={12} /> : <Moon size={12} />}
          {handoff ? "1 needs you" : "You're asleep"}
        </span>
        <span className="hidden font-mono text-[11px] text-muted-foreground tabular-nums sm:block">{handoff ? HANDOFF.time : chat.time}</span>
      </div>

      <div className="grid h-[420px] grid-cols-1 sm:grid-cols-[15rem_minmax(0,1fr)] lg:grid-cols-[11rem_15rem_minmax(0,1fr)]">
        {/* Rail */}
        <aside className="hidden border-r bg-[color-mix(in_oklch,var(--muted)_45%,transparent)] p-3 text-[13px] lg:block">
          <p className="px-2 pb-1.5 text-[11px] font-medium text-muted-foreground">Inbox</p>
          <RailItem label="Open" value={handoff ? 1 : 0} />
          <RailItem label="Waiting for you" value={handoff ? 1 : 0} tone={handoff ? "warning" : undefined} />
          <RailItem label="Answered by AI" value={answered} active />
          <p className="mt-4 px-2 pb-1.5 text-[11px] font-medium text-muted-foreground">Sites</p>
          {SITES.map((s) => (
            <p key={s.name} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-muted-foreground">
              <span className={`size-2 rounded-[3px] ${s.color}`} />
              <span className="truncate">{s.name}</span>
              <span className="ml-auto font-mono text-[11px] tabular-nums">{s.count}</span>
            </p>
          ))}
        </aside>

        {/* Conversation list */}
        <ul className="hidden overflow-hidden border-r sm:block">
          {handoff && <Row name={HANDOFF.name} time={HANDOFF.time} preview={HANDOFF.q} status="you" active />}
          {CHATS.map((c, n) => (
            <Row
              key={c.name}
              name={c.name}
              time={c.time}
              preview={n === current && phase < 2 ? "AI is replying…" : c.a}
              status={n === current && phase < 2 ? "live" : "done"}
              active={!handoff && n === current}
            />
          ))}
        </ul>

        {/* Thread */}
        <div className="flex min-w-0 flex-col">
          <div className="border-b px-4 py-2.5">
            <p className="text-[13px] font-medium">{handoff ? HANDOFF.name : chat.name}</p>
            <p className="text-[11px] text-muted-foreground">
              {handoff ? HANDOFF.site : chat.site} · {handoff ? HANDOFF.time : chat.time}
            </p>
          </div>
          {handoff ? (
            <div className="flex flex-1 flex-col gap-2.5 p-4 text-[13px]">
              <Bubble from="visitor">{HANDOFF.q}</Bubble>
              <Chip tone="warning" icon={Hand} text="Rule “Billing problem” → handed to you" />
              <Bubble from="bot">I&apos;ve passed this to the team. They&apos;ll reply right here.</Bubble>
            </div>
          ) : (
            <div key={current} className="flex flex-1 flex-col gap-2.5 p-4 text-[13px]">
              <Bubble from="visitor">{chat.q}</Bubble>
              {phase >= 1 && <Chip icon={StepIcon} text={chat.step.text} />}
              {phase >= 2 ? <Bubble from="bot">{chat.a}</Bubble> : <Typing />}
              {phase >= 2 && <p className="land-in self-end font-mono text-[10px] text-muted-foreground uppercase">Answered in 4s · $0.001</p>}
            </div>
          )}
          <div className="m-3 mt-0 flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-muted-foreground shadow-raised">
            <span className="flex-1 truncate">{handoff ? "Reply to Jo…" : "The AI has this one"}</span>
            <span className="flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-medium text-primary-text">
              <Sparkles size={11} /> AI on
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function RailItem({ label, value, active, tone }: { label: string; value: number; active?: boolean; tone?: "warning" }) {
  return (
    <p className={clsx("flex items-center justify-between rounded-md px-2 py-1.5", active ? "bg-surface font-medium shadow-raised" : "text-muted-foreground")}>
      {label}
      <span className={clsx("font-mono text-[11px] tabular-nums", tone === "warning" && "font-semibold text-warning")}>{value}</span>
    </p>
  );
}

function Row({ name, time, preview, status, active }: { name: string; time: string; preview: string; status: "live" | "done" | "you"; active?: boolean }) {
  return (
    <li className={clsx("flex gap-2.5 border-b px-3 py-2.5", active && "bg-muted", status === "you" && "land-in")}>
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground ring-1 ring-border">{initials(name)}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-[13px] font-medium">{name}</span>
          <span className="ml-auto shrink-0 font-mono text-[10px] text-muted-foreground tabular-nums">{time}</span>
        </span>
        <span className="mt-0.5 flex items-center gap-1.5">
          <span
            className={clsx(
              "size-1.5 shrink-0 rounded-full",
              status === "live" && "animate-pulse bg-primary",
              status === "done" && "bg-success",
              status === "you" && "bg-warning",
            )}
          />
          <span className="truncate text-xs text-muted-foreground">{preview}</span>
        </span>
      </span>
    </li>
  );
}

function Bubble({ from, children }: { from: "visitor" | "bot"; children: React.ReactNode }) {
  return (
    <p
      className={clsx(
        "land-in max-w-[85%] rounded-2xl px-3 py-2 leading-snug",
        from === "visitor" ? "self-start rounded-bl-md bg-muted" : "self-end rounded-br-md bg-primary text-primary-foreground",
      )}
    >
      {children}
    </p>
  );
}

function Chip({ icon: Icon, text, tone }: { icon: typeof Wrench; text: string; tone?: "warning" }) {
  return (
    <p
      className={clsx(
        "land-in flex w-fit max-w-full items-center gap-1.5 self-end rounded-md px-2 py-1 font-mono text-[11px]",
        tone === "warning" ? "bg-warning-soft text-warning" : "bg-primary-soft text-primary-text",
      )}
    >
      <Icon size={11} className="shrink-0" />
      <span className="truncate">{text}</span>
    </p>
  );
}

function Typing() {
  return (
    <p className="land-typing flex w-fit gap-1 self-end rounded-2xl rounded-br-md bg-primary-soft px-3 py-2.5" aria-label="Typing">
      <span className="size-1.5 rounded-full bg-primary" />
      <span className="size-1.5 rounded-full bg-primary" />
      <span className="size-1.5 rounded-full bg-primary" />
    </p>
  );
}
