"use client";

import clsx from "clsx";
import { DE, ES, FR, IN, NG, US } from "country-flag-icons/react/3x2";
import {
  Blocks,
  BookOpen,
  BookText,
  Bot,
  ChevronDown,
  Eye,
  Hand,
  Inbox,
  type LucideIcon,
  Moon,
  Search,
  Sparkles,
  Wrench,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { LogoMark } from "@/components/ui";

/**
 * The hero: the whileisleep inbox in the middle of the night, the AI answering one chat after
 * another while you're asleep. Close to the real dashboard: its sidebar, flags and tags on each
 * chat, and the part of the agent each answer used (knowledge base, a playbook, a tool, a rule)
 * lights up in the sidebar while it's used. `handoff` (set by the demo when a visitor asks for a
 * person) adds a chat that's waiting for you, and the status flips from asleep to needed.
 */

/** The sidebar entries an answer can draw on. */
type Lane = "kb" | "playbooks" | "tools" | "rules";

type Flag = typeof US;

type Chat = {
  name: string;
  flag: Flag;
  country: string;
  site: string;
  page: string;
  time: string;
  tag: string;
  q: string;
  step: { lane: Lane; text: string };
  a: string;
};

const CHATS: Chat[] = [
  { name: "Maya Chen", flag: US, country: "United States", site: "acme.shop", page: "/orders", time: "11:52 PM", tag: "Orders", q: "Where's my order #4821?", step: { lane: "tools", text: "order_status → shipped, arrives Thu" }, a: "It shipped yesterday and arrives Thursday." },
  { name: "Leo Martin", flag: FR, country: "France", site: "pixelkit.dev", page: "/pricing", time: "12:37 AM", tag: "Licenses", q: "Does the license cover two laptops?", step: { lane: "kb", text: "Knowledge base → Licenses" }, a: "Yes, one license covers two of your own devices." },
  { name: "Priya Shah", flag: IN, country: "India", site: "habitly.app", page: "/account/plan", time: "1:20 AM", tag: "Billing", q: "Can I switch to the yearly plan?", step: { lane: "playbooks", text: "Playbook → Plan changes" }, a: "Sure. Yearly saves you 20%. Shall I switch it now?" },
  { name: "Sam Okafor", flag: NG, country: "Nigeria", site: "acme.shop", page: "/p/canvas-tote", time: "2:14 AM", tag: "Stock", q: "Is the blue one still in stock?", step: { lane: "tools", text: "check_stock → 12 left" }, a: "Yes, 12 left in blue. Here's the link." },
  { name: "Ana Costa", flag: ES, country: "Spain", site: "pixelkit.dev", page: "/docs/export", time: "4:05 AM", tag: "Spanish", q: "¿Puedo exportar en SVG?", step: { lane: "kb", text: "Knowledge base → Exporting" }, a: "¡Sí! Archivo → Exportar → SVG." },
  { name: "Tom Becker", flag: DE, country: "Germany", site: "habitly.app", page: "/settings", time: "6:48 AM", tag: "How-to", q: "How do I reset my streak?", step: { lane: "kb", text: "Knowledge base → Streaks" }, a: "Settings → Streaks → Reset. It can't be undone." },
];

const HANDOFF = { name: "Jo Rivera", flag: US, country: "United States", site: "habitly.app", page: "/billing", time: "2:41 AM", q: "I was charged twice. I want a person." };

const NAV: { label: string; icon: LucideIcon; lane?: Lane; sub?: boolean }[] = [
  { label: "Visitors", icon: Eye },
  { label: "Knowledge base", icon: BookOpen, lane: "kb" },
  { label: "AI agent", icon: Bot, lane: "tools" },
  { label: "Rules", icon: Zap, lane: "rules", sub: true },
  { label: "Playbooks", icon: BookText, lane: "playbooks", sub: true },
  { label: "Integrations", icon: Blocks },
];

const LANE_ICON: Record<Lane, LucideIcon> = { kb: BookOpen, playbooks: BookText, tools: Wrench, rules: Zap };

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
  const answered = 37 + round;
  // What the agent is drawing on right now, lit in the sidebar.
  const using: Lane | null = handoff ? "rules" : phase >= 1 ? chat.step.lane : null;
  const shown = handoff ? HANDOFF : chat;
  const ShownFlag = shown.flag;

  return (
    <div className="overflow-hidden rounded-[16px] bg-surface text-left shadow-float">
      {/* Top bar */}
      <div className="flex h-11 items-center gap-3 border-b px-3 sm:px-4">
        <span className="flex items-center gap-2 text-[13px] font-medium">
          <LogoMark className="size-5" />
          {shown.site}
          <ChevronDown size={13} className="text-muted-foreground" />
        </span>
        <span className="ml-4 hidden h-7 w-56 items-center gap-2 rounded-full border bg-background px-2.5 text-xs text-muted-foreground md:flex">
          <Search size={12} className="shrink-0" />
          <span className="truncate">Search messages, people, tags…</span>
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
        <span className="hidden font-mono text-[11px] text-muted-foreground tabular-nums sm:block">{shown.time}</span>
      </div>

      <div className="grid h-[440px] grid-cols-1 sm:grid-cols-[16rem_minmax(0,1fr)] lg:grid-cols-[12.5rem_17rem_minmax(0,1fr)]">
        {/* Sidebar, as in the dashboard */}
        <aside className="hidden flex-col border-r bg-[color-mix(in_oklch,var(--muted)_45%,transparent)] p-2.5 text-[13px] lg:flex">
          <NavItem label="Inbox" icon={Inbox} active count={handoff ? 1 : undefined} />
          {NAV.map((item) => (
            <NavItem key={item.label} {...item} using={!!item.lane && item.lane === using} />
          ))}

          <p className="mt-3 px-2 pb-1 text-[11px] font-medium text-muted-foreground">Sites</p>
          {SITES.map((s) => (
            <p key={s.name} className="flex items-center gap-2 rounded-md px-2 py-1 text-muted-foreground">
              <span className={`size-2 rounded-[3px] ${s.color}`} />
              <span className="truncate">{s.name}</span>
              <span className="ml-auto font-mono text-[11px] tabular-nums">{s.count}</span>
            </p>
          ))}

          <div className="mt-auto rounded-lg border bg-surface p-2.5 text-xs shadow-sm">
            <p className="flex items-center gap-1.5 font-semibold">
              <Bot size={13} className="text-primary-text" /> AI agent
              <span className="ml-auto rounded-full bg-success-soft px-1.5 py-px text-[9px] font-bold text-success uppercase">On</span>
            </p>
            <p className="mt-1 text-muted-foreground">
              <span className="font-mono text-foreground tabular-nums">{answered}</span> answered tonight
            </p>
          </div>
        </aside>

        {/* Conversation list */}
        <ul className="hidden overflow-hidden border-r p-1.5 sm:block">
          {handoff && <Row name={HANDOFF.name} flag={HANDOFF.flag} time={HANDOFF.time} preview={HANDOFF.q} status="you" badge="Needs a person" active />}
          {CHATS.map((c, n) => (
            <Row
              key={c.name}
              name={c.name}
              flag={c.flag}
              time={c.time}
              preview={n === current && phase < 2 ? "AI is replying…" : c.a}
              status={n === current && phase < 2 ? "live" : "done"}
              badge={c.tag}
              active={!handoff && n === current}
            />
          ))}
        </ul>

        {/* Thread */}
        <div className="flex min-w-0 flex-col">
          <div className="flex items-center gap-2.5 border-b px-4 py-2.5">
            <Avatar name={shown.name} />
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[13px] font-medium">
                {shown.name}
                <ShownFlag title={shown.country} className="h-2.5 w-[15px] shrink-0 rounded-[2px] ring-1 ring-foreground/10" />
              </p>
              <p className="truncate text-[11px] text-muted-foreground">
                {shown.country} · {shown.site}
                <span className="font-mono">{shown.page}</span>
              </p>
            </div>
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
              {phase >= 1 && <Chip icon={LANE_ICON[chat.step.lane]} text={chat.step.text} />}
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

function NavItem({ label, icon: Icon, active, sub, using, count }: { label: string; icon: LucideIcon; active?: boolean; sub?: boolean; using?: boolean; count?: number }) {
  return (
    <p
      className={clsx(
        "flex items-center gap-2.5 rounded-md py-1.5 transition-colors duration-300",
        sub ? "pr-2 pl-7 text-[12px]" : "px-2",
        active ? "bg-surface font-medium shadow-raised" : using ? "bg-primary-soft text-primary-text" : "text-muted-foreground",
      )}
    >
      <Icon size={sub ? 13 : 15} className="shrink-0" />
      <span className="truncate">{label}</span>
      {using && <span className="ml-auto size-1.5 shrink-0 animate-pulse rounded-full bg-primary" aria-hidden />}
      {count !== undefined && <span className="ml-auto font-mono text-[11px] font-semibold text-warning tabular-nums">{count}</span>}
    </p>
  );
}

function Avatar({ name }: { name: string }) {
  return (
    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground ring-1 ring-border">{initials(name)}</span>
  );
}

function Row({
  name,
  flag: Flag,
  time,
  preview,
  status,
  badge,
  active,
}: {
  name: string;
  flag: Flag;
  time: string;
  preview: string;
  status: "live" | "done" | "you";
  badge: string;
  active?: boolean;
}) {
  return (
    <li className={clsx("mb-0.5 flex gap-2.5 rounded-lg px-2.5 py-2", active && "bg-primary-soft", status === "you" && "land-in")}>
      <Avatar name={name} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[13px] font-medium">{name}</span>
          <Flag className="h-2.5 w-[15px] shrink-0 rounded-[2px] ring-1 ring-foreground/10" />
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
        <span
          className={clsx(
            "mt-1 inline-block rounded-full px-1.5 py-px text-[10px] font-medium",
            status === "you" ? "bg-warning-soft text-warning" : "bg-muted text-muted-foreground",
          )}
        >
          {badge}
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

function Chip({ icon: Icon, text, tone }: { icon: LucideIcon; text: string; tone?: "warning" }) {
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
