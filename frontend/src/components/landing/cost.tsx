"use client";

import clsx from "clsx";
import { useState } from "react";
import { RollingNumber } from "@/components/landing/rolling-number";
import { CLOUD_PRICE } from "@/lib/pricing";

/**
 * A month of support chat, priced by the popular tools and by us, for your chats and your number
 * of sites. Every price is a public list price, written down with the date it was read; the
 * assumptions are printed under the rows. Rows keep their order, so nothing jumps as you drag.
 * Theirs share one warm color, deeper as the bill grows; ours is green.
 */

const CHECKED = "Dec 8, 2026";
const RESOLVED = 0.6; // share of chats their AI settles
const PER_REPLY = 0.00108; // one AI reply on Claude Haiku 5.5, averaged over 326 real replies
const MODEL = "Claude Haiku 5.5";
const REPLIES = 2;
const CHATS = [100, 250, 500, 1000, 2500, 5000, 10000];
const SITES = [1, 2, 3, 5];
const WARM = "#de9b10";
const GREEN = "#1f9d5b";

// Tidio prices AI and human conversations together, by monthly volume (billed yearly).
const TIDIO: [number, number][] = [
  [50, 33],
  [100, 63],
  [200, 117],
  [300, 175],
  [500, 292],
  [750, 438],
  [1000, 583],
];

type Vendor = { name: string; plan: (sites: number) => string; cost: (chats: number, sites: number) => number | null };

const VENDORS: Vendor[] = [
  {
    name: "Intercom",
    plan: (sites) => (sites > 1 ? "Expert seat for several brands, $0.99 an outcome" : "Essential seat, $0.99 an outcome"),
    cost: (chats, sites) => (sites > 1 ? 132 : 19) + 0.99 * RESOLVED * chats,
  },
  {
    name: "Zendesk",
    plan: () => "Suite Team seat, about $1.50 a resolution",
    cost: (chats) => 55 + Math.max(0, RESOLVED * chats - 5) * 1.5,
  },
  {
    name: "Tidio",
    plan: () => "Lyro plan, priced by conversations",
    cost: (chats) => TIDIO.find(([upTo]) => chats <= upTo)?.[1] ?? null,
  },
  {
    name: "Crisp",
    plan: (sites) => (sites > 1 ? `Essentials for each of ${sites} sites` : "Essentials, plus AI past its credits"),
    cost: (_, sites) => 95 * sites,
  },
];

const money = (n: number) => (n >= 100 ? `$${Math.round(n).toLocaleString("en-US")}` : `$${n.toFixed(2)}`);
const short = (n: number) => (n >= 1000 ? `${n / 1000}k` : String(n));
const times = (n: number) => `${Math.round(n).toLocaleString("en-US")}×`;

export function Cost() {
  const [step, setStep] = useState(3);
  const [sites, setSites] = useState(3);
  const chats = CHATS[step];
  const ours = CLOUD_PRICE.yearlyPerMonth + chats * REPLIES * PER_REPLY;
  const rows = VENDORS.map((v) => ({ name: v.name, plan: v.plan(sites), value: v.cost(chats, sites) }));
  const priced = rows.filter((r): r is typeof r & { value: number } => r.value !== null);
  const top = Math.max(...priced.map((r) => r.value));
  const cheapest = priced.reduce((a, b) => (b.value < a.value ? b : a));

  return (
    <section className="lit rounded-[20px] bg-surface p-5 ring-1 ring-black/[0.07] sm:p-7 dark:ring-white/[0.08]">
      <h3 className="text-[13px] font-medium text-muted-foreground">A month of support chat</h3>
      <p className="mt-1.5 text-xl leading-snug tracking-[-0.02em] text-balance sm:text-2xl" aria-live="polite">
        {money(ours)} with us.{" "}
        <span className="text-[var(--ink-quiet)]">
          {cheapest.name}, the next cheapest, costs {times(cheapest.value / ours)} as much.
        </span>
      </p>

      <div role="radiogroup" aria-label="Sites" className="mt-4 inline-flex items-center rounded-full bg-muted p-0.5 ring-1 ring-black/[0.04] dark:ring-white/[0.06]">
        {SITES.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={sites === n}
            onClick={() => setSites(n)}
            className={clsx(
              "h-7 rounded-full px-3 text-xs font-medium tabular-nums transition-all duration-200",
              sites === n ? "bg-surface text-foreground shadow-raised" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {n} {n === 1 ? "site" : "sites"}
          </button>
        ))}
      </div>

      {/* One bar a tool, on one scale: the bar is the bill */}
      <ul className="mt-5 space-y-2">
        {rows.map((row) => {
          const share = row.value === null ? 0 : row.value / top;
          return (
            <Row
              key={row.name}
              name={row.name}
              note={row.plan}
              value={row.value}
              share={share}
              tint={WARM}
              depth={18 + share * 34}
              extra={row.value === null ? "quotes over 1,000 chats" : `${times(row.value / ours)} us`}
            />
          );
        })}
        <Row name="whileisleep" note={`Yearly plan, every site, ${MODEL} on your own key`} value={ours} share={ours / top} tint={GREEN} depth={30} extra="1×" ours />
      </ul>

      <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <p className="w-36 shrink-0 text-[13px] sm:w-44">
          <span className="font-medium tabular-nums">{chats.toLocaleString("en-US")}</span> <span className="text-muted-foreground">chats a month</span>
        </p>
        <div className="w-full sm:flex-1">
          <input
            type="range"
            min={0}
            max={CHATS.length - 1}
            value={step}
            onChange={(e) => setStep(Number(e.target.value))}
            aria-label="Chats a month"
            aria-valuetext={`${chats} chats a month`}
            className="range block"
            style={{ "--fill": `${(step / (CHATS.length - 1)) * 100}%` } as React.CSSProperties}
          />
          <div className="mt-1 flex justify-between font-mono text-[10px] tracking-[0.06em] text-muted-foreground uppercase">
            {CHATS.map((n, i) => (
              <button key={n} type="button" onClick={() => setStep(i)} className={clsx("tabular-nums transition-colors hover:text-foreground", i === step && "text-foreground")}>
                {short(n)}
              </button>
            ))}
          </div>
        </div>
      </div>

      <p className="mt-6 border-t pt-4 text-[11px] leading-relaxed text-muted-foreground">
        List prices from each pricing page on {CHECKED}, billed yearly, one seat. Assumes their AI settles {RESOLVED * 100}% of chats. Intercom&apos;s
        Essential seat at its new-customer price; Zendesk includes 5 resolutions a seat, and $1.50 each after is the rate widely reported. Tidio counts every
        chat, and quotes over 1,000 a month. Crisp charges AI past its included credits. Ours: the yearly plan, plus {REPLIES} AI replies a chat on your own
        API key, here with {MODEL}, at about ${PER_REPLY.toFixed(3)} a reply as we measured it, paid to Anthropic directly. Any model works; a bigger
        one costs more a reply.
      </p>
    </section>
  );
}

function Row({
  name,
  note,
  value,
  share,
  tint,
  depth,
  extra,
  ours,
}: {
  name: string;
  note: string;
  value: number | null;
  share: number;
  tint: string;
  depth: number;
  extra: string;
  ours?: boolean;
}) {
  return (
    <li
      className="relative isolate flex min-h-[68px] items-center gap-4 overflow-hidden rounded-[14px] px-4 py-3"
      style={{ background: ours ? `color-mix(in oklch, ${tint} 9%, transparent)` : "var(--muted)" }}
    >
      {/* The bill, as a fill from the left */}
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 -z-10 rounded-[14px] transition-[width,background-color] duration-700 ease-[var(--ease-out)]"
        style={{ width: value === null ? 0 : `max(10px, ${share * 100}%)`, background: `color-mix(in oklch, ${tint} ${depth}%, transparent)` }}
      />
      <div className="min-w-0 flex-1">
        <p className={clsx("text-[15px]", ours && "font-medium")}>{name}</p>
        <p className="truncate text-xs text-muted-foreground">
          <span className="hidden sm:inline">{note} · </span>
          <span className="font-medium" style={{ color: `color-mix(in oklch, ${tint} 62%, var(--foreground))` }}>
            {extra}
          </span>
        </p>
      </div>
      <p
        className="shrink-0 text-3xl font-normal tracking-[-0.04em] sm:text-4xl"
        style={ours ? { color: `color-mix(in oklch, ${tint} 85%, var(--foreground))` } : undefined}
      >
        {value === null ? <span className="text-lg tracking-[-0.02em] text-muted-foreground">Quote</span> : <RollingNumber value={money(value)} />}
        {value !== null && <sup className="ml-0.5 text-xs font-normal tracking-normal text-muted-foreground">/mo</sup>}
      </p>
    </li>
  );
}
