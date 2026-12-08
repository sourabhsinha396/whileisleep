"use client";

import clsx from "clsx";
import { ArrowRight, BookOpen, Check, Copy, Globe, Hash, KeyRound, Sparkles, X, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/**
 * What it does, as a wall of small live pieces: each tile plays its part on a loop once it
 * scrolls into view, with a name under it and no more words than that.
 */

/** Counts 0, 1, 2… every `ms` while the element is on screen; stays at `still` for reduced motion. */
function useLoop(steps: number, ms: number, still = steps - 1) {
  const ref = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = setTimeout(() => setStep(still));
      return () => clearTimeout(id);
    }
    let id: ReturnType<typeof setInterval> | undefined;
    const watch = new IntersectionObserver(([entry]) => {
      clearInterval(id);
      if (entry.isIntersecting) id = setInterval(() => setStep((s) => (s + 1) % steps), ms);
    });
    watch.observe(el);
    return () => {
      clearInterval(id);
      watch.disconnect();
    };
  }, [steps, ms, still]);
  return [ref, step] as const;
}

export function Tiles({ origin }: { origin: string }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Tile name="Every site, one account">
        <Sites />
      </Tile>
      <Tile name="Finds it by meaning">
        <Meaning />
      </Tile>
      <Tile name="Asks before it acts">
        <Confirm />
      </Tile>
      <Tile name="Your site becomes articles">
        <Import />
      </Tile>
      <Tile name="Answer from Slack">
        <Slack />
      </Tile>
      <Tile name="Never goes quiet">
        <Fallback />
      </Tile>
      <Tile name="One line to install">
        <Install origin={origin} />
      </Tile>
      <Tile name="Your AI key, your price">
        <Providers />
      </Tile>
      <Tile name="Rules first, for free">
        <Rule />
      </Tile>
    </ul>
  );
}

function Tile({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <li className="flex h-72 flex-col rounded-[20px] bg-muted ring-1 ring-black/[0.03] dark:ring-white/[0.04]">
      <div className="grid flex-1 place-items-center px-5 pt-5">{children}</div>
      <h3 className="px-5 pt-3 pb-4 text-sm font-medium">{name}</h3>
    </li>
  );
}

const card = "w-full max-w-72 rounded-xl bg-surface p-3 text-xs shadow-raised";

function Sites() {
  const [ref, step] = useLoop(4, 1100, 3);
  const sites = ["acme.shop", "pixelkit.dev", "habitly.app"];
  return (
    <div ref={ref} className="w-full max-w-72 space-y-1.5">
      {sites.map((site, n) => (
        <div key={site} className={clsx("flex items-center gap-2 rounded-lg bg-surface px-3 py-2 text-xs shadow-raised transition-opacity duration-500", n >= step && step < 3 && "opacity-40")}>
          <span className={clsx("size-2 rounded-full", ["bg-[var(--series-1)]", "bg-[var(--series-2)]", "bg-success"][n])} />
          <span className="font-medium">{site}</span>
          <span className="ml-auto text-muted-foreground">chat · help · inbox</span>
        </div>
      ))}
      <p className="flex items-center justify-center gap-1.5 pt-1 text-[11px] font-semibold text-primary-text">
        <KeyRound size={12} /> one key · one bill
      </p>
    </div>
  );
}

function Meaning() {
  const [ref, step] = useLoop(3, 1500, 2);
  return (
    <div ref={ref} className="w-full max-w-72 space-y-2 text-xs">
      <p className="w-fit rounded-2xl rounded-bl-sm bg-surface px-3 py-2 shadow-raised">I can&apos;t get into my account</p>
      <div className={clsx("flex items-center gap-2 rounded-lg bg-surface px-3 py-2 shadow-raised transition-all duration-500", step === 0 ? "translate-y-1 opacity-0" : "opacity-100")}>
        <BookOpen size={13} className="text-primary-text" />
        <span className="font-medium">Signing in</span>
        <span className={clsx("ml-auto rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-semibold text-success transition-opacity duration-500", step < 2 && "opacity-0")}>
          same meaning
        </span>
      </div>
    </div>
  );
}

function Confirm() {
  const [done, setDone] = useState<"yes" | "no" | null>(null);
  useEffect(() => {
    if (!done) return;
    const id = setTimeout(() => setDone(null), 2600);
    return () => clearTimeout(id);
  }, [done]);
  return (
    <div className={card}>
      <p className="flex items-center gap-1.5 font-mono text-[10px] text-primary-text">
        <Zap size={11} /> refund_order · waiting
      </p>
      <p className="mt-1.5">Refund $24 for order #4821 to your card?</p>
      {done ? (
        <p className="land-in mt-2.5 flex items-center gap-1.5 font-semibold text-success">
          <Check size={13} /> {done === "yes" ? "Refunded, once" : "Nothing changed"}
        </p>
      ) : (
        <div className="mt-2.5 flex gap-2">
          <button type="button" onClick={() => setDone("yes")} className="btn btn-ink h-7 px-3 text-xs">
            Yes
          </button>
          <button type="button" onClick={() => setDone("no")} className="btn btn-plain h-7 px-3 text-xs">
            No
          </button>
        </div>
      )}
    </div>
  );
}

const PAGES = ["Shipping", "Returns", "Signing in", "Billing"];

function Import() {
  const [ref, step] = useLoop(PAGES.length + 3, 650, PAGES.length);
  const shown = Math.min(step, PAGES.length);
  return (
    <div ref={ref} className={card}>
      <p className="flex items-center gap-2">
        <Globe size={13} className="text-primary-text" />
        <span className="font-mono">acme.shop/help</span>
        <span className="ml-auto font-semibold text-success tabular-nums">{shown}</span>
      </p>
      <ul className="mt-2 space-y-1 border-t pt-2">
        {PAGES.map((page, n) => (
          <li key={page} className={clsx("flex items-center gap-2 transition-opacity duration-300", n >= shown && "opacity-0")}>
            <Check size={12} className="text-success" /> {page}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Slack() {
  const [ref, step] = useLoop(3, 1600, 2);
  return (
    <div ref={ref} className={card}>
      <p className="flex items-center gap-1 font-semibold">
        <Hash size={12} /> support
      </p>
      <p className="mt-1.5 text-muted-foreground">habitly.app · “Charged twice this month”</p>
      <p className={clsx("mt-1.5 border-l-2 border-primary pl-2 transition-opacity duration-500", step === 0 && "opacity-0")}>Refunded the second one, sorry!</p>
      <p className={clsx("mt-1.5 flex items-center gap-1 text-[10px] text-success transition-opacity duration-500", step < 2 && "opacity-0")}>
        <Check size={11} /> Sent to the visitor&apos;s chat
      </p>
    </div>
  );
}

function Fallback() {
  const [ref, step] = useLoop(3, 1400, 2);
  return (
    <div ref={ref} className="w-full max-w-72 space-y-1.5 text-xs">
      <p className={clsx("flex items-center gap-2 rounded-lg bg-surface px-3 py-2 shadow-raised transition-opacity duration-500", step > 0 && "opacity-50")}>
        {step > 0 ? <X size={13} className="text-danger" /> : <span className="size-2 rounded-full bg-primary" />}
        <span className={clsx(step > 0 && "line-through")}>First choice</span>
        {step > 0 && <span className="ml-auto text-muted-foreground">down</span>}
      </p>
      <p className={clsx("flex items-center gap-2 rounded-lg bg-surface px-3 py-2 shadow-raised transition-opacity duration-500", step < 2 && "opacity-40")}>
        {step === 2 ? <Check size={13} className="text-success" /> : <span className="size-2 rounded-full bg-muted-foreground" />}
        <span className="font-medium">Fallback, another provider</span>
        {step === 2 && <span className="ml-auto text-success">answered</span>}
      </p>
    </div>
  );
}

function Install({ origin }: { origin: string }) {
  const [copied, setCopied] = useState("");
  const tag = `<script src="${origin}/widget.js" data-workspace="YOUR_KEY" async></script>`;
  const prompt = `Add the whileisleep chat widget to every page of this site. Put this tag just before </body> in the shared layout, so it loads once on every page, and change nothing else:\n\n${tag}`;
  const copy = (what: string, text: string) => navigator.clipboard.writeText(text).then(() => setCopied(what));
  return (
    <div className="w-full max-w-72 space-y-2">
      <code className="block truncate rounded-xl bg-gray-900 px-3 py-2.5 font-mono text-[11px] text-gray-100">{tag}</code>
      <div className="flex justify-center gap-1.5">
        <button type="button" onClick={() => copy("tag", tag)} className="inline-flex items-center gap-1.5 btn btn-plain h-7 px-2.5 text-[11px]">
          {copied === "tag" ? <Check size={12} className="text-success" /> : <Copy size={12} />} Tag
        </button>
        <button type="button" onClick={() => copy("prompt", prompt)} className="inline-flex items-center gap-1.5 btn btn-plain h-7 px-2.5 text-[11px]">
          {copied === "prompt" ? <Check size={12} className="text-success" /> : <Sparkles size={12} />} Prompt for your AI tool
        </button>
      </div>
    </div>
  );
}

function Providers() {
  const [ref, step] = useLoop(4, 1300, 0);
  const providers = ["OpenAI", "Anthropic", "Gemini", "OpenRouter"];
  return (
    <div ref={ref} className="grid w-full max-w-64 grid-cols-2 gap-1.5 text-xs">
      {providers.map((p, n) => (
        <span
          key={p}
          className={clsx(
            "rounded-lg bg-surface px-3 py-2 text-center font-medium shadow-raised transition-all duration-500",
            n === step ? "text-primary-text ring-2 ring-primary" : "text-muted-foreground",
          )}
        >
          {p}
        </span>
      ))}
      <span className="col-span-2 pt-1 text-center text-[11px] text-muted-foreground">≈ $0.001 a reply on Claude Haiku 5.5</span>
    </div>
  );
}

function Rule() {
  return (
    <div className={card}>
      <p className="flex items-center gap-1.5 font-semibold">
        <Zap size={12} className="text-primary-text" /> Wants a person
      </p>
      <p className="mt-2 flex items-center gap-1.5 text-muted-foreground">
        “human”, “manager” <ArrowRight size={11} /> hand off
      </p>
      <p className="mt-2 flex items-center justify-between border-t pt-2">
        <span className="text-muted-foreground">AI calls</span>
        <span className="font-mono font-semibold text-success">0 · $0</span>
      </p>
    </div>
  );
}
