import clsx from "clsx";
import { BookOpen, FileText, Sparkles, UserRound, Wrench, Zap } from "lucide-react";

/**
 * What the agent did with one question, as a circuit: the agent on the left, wired to what it
 * can use on the right. Each piece it used lights its wire and shows a bar for the time it took.
 */

export type Lane = "rules" | "kb" | "playbook" | "api" | "you";
export type Use = { lane: Lane; tag?: string; ms?: number; waiting?: boolean };

const LANES: { id: Lane; label: string; icon: typeof Zap; color: string }[] = [
  { id: "rules", label: "Rules", icon: Zap, color: "#d4a20b" },
  { id: "kb", label: "Help center", icon: BookOpen, color: "#3b6cf0" },
  { id: "playbook", label: "Playbook", icon: FileText, color: "#e0559a" },
  { id: "api", label: "Your API", icon: Wrench, color: "#7c5cff" },
  { id: "you", label: "You", icon: UserRound, color: "#1f9d5b" },
];

const CARD = 62;
const GAP = 8;
const HEIGHT = LANES.length * CARD + (LANES.length - 1) * GAP;
const LONGEST = 600;

const hatch = (color: string) => ({
  backgroundImage: `repeating-linear-gradient(135deg, ${color} 0 1.25px, transparent 1.25px 4px)`,
  boxShadow: `inset 0 0 0 1px color-mix(in oklch, ${color} 55%, transparent)`,
});

export function AgentCircuit({ question, uses, status, elapsed }: { question?: string; uses: Use[]; status: string; elapsed?: string }) {
  const used = new Map(uses.map((u) => [u.lane, u]));

  return (
    <div className="relative grid gap-3 sm:block" style={{ minHeight: HEIGHT }}>
      {/* Wires */}
      <svg viewBox={`0 0 100 ${HEIGHT}`} preserveAspectRatio="none" aria-hidden className="absolute inset-0 hidden size-full sm:block">
        {LANES.map((lane, n) => {
          const port = HEIGHT / 2 + (n - 2) * 9;
          const at = n * (CARD + GAP) + CARD / 2;
          const on = used.has(lane.id);
          const d = `M 41 ${port} L 48.5 ${port} L 48.5 ${at} L 56 ${at}`;
          return (
            <g key={lane.id}>
              <path d={d} fill="none" stroke="var(--border)" strokeWidth={1.25} vectorEffect="non-scaling-stroke" />
              {on && <path d={d} fill="none" stroke={lane.color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" className="route-flow" />}
            </g>
          );
        })}
      </svg>

      {/* The agent */}
      <div className="lit z-[1] flex flex-col rounded-xl bg-surface p-3.5 shadow-raised sm:absolute sm:top-1/2 sm:left-0 sm:w-[41%] sm:-translate-y-1/2">
        <p className="flex items-center gap-1.5 text-[13px] font-medium">
          <Sparkles size={13} className="text-primary-text" /> Agent
        </p>
        <p className="font-mono text-[11px] text-muted-foreground">on your own AI key</p>
        <p className={clsx("mt-3 text-[13px]", !question && "text-muted-foreground")}>{question ?? "Waiting for a question"}</p>
        <p key={status} className="word-in mt-1 text-[13px] font-medium">
          {status}
        </p>
        <p className="mt-1 font-mono text-[11px] text-muted-foreground tabular-nums">{elapsed ?? "—"}</p>
        <span aria-hidden className="mt-3 h-1.5 rounded-sm opacity-40" style={hatch("var(--muted-foreground)")} />
      </div>

      {/* What it can use */}
      <ul className="z-[1] space-y-2 sm:absolute sm:top-0 sm:right-0 sm:w-[44%]">
        {LANES.map((lane) => {
          const use = used.get(lane.id);
          const Icon = lane.icon;
          const share = use?.ms !== undefined ? Math.max(0.05, Math.min(1, use.ms / LONGEST)) : use ? 0.35 : 0;
          return (
            <li
              key={lane.id}
              className={clsx(
                "flex flex-col justify-center rounded-xl bg-surface px-3 shadow-raised transition-[opacity,box-shadow] duration-300",
                !use && "opacity-55",
              )}
              style={{
                height: CARD,
                ...(use
                  ? {
                      background: `color-mix(in oklch, ${lane.color} 13%, var(--surface))`,
                      boxShadow: `var(--elev-raised), 0 0 0 1px color-mix(in oklch, ${lane.color} 40%, transparent)`,
                    }
                  : {}),
              }}
            >
              <p className="flex items-center gap-1.5 text-xs">
                <span
                  className={clsx("grid size-5 place-items-center rounded-md", !use && "bg-muted text-muted-foreground")}
                  style={use ? { background: `color-mix(in oklch, ${lane.color} 22%, var(--surface))`, color: lane.color } : undefined}
                >
                  <Icon size={11} />
                </span>
                <span className="font-medium">{lane.label}</span>
                {use?.tag && <span className="truncate font-mono text-[11px] text-muted-foreground">{use.tag}</span>}
                <span className="ml-auto shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                  {use?.waiting ? "waiting" : use?.ms !== undefined ? `${use.ms}ms` : use ? "pinged" : ""}
                </span>
              </p>
              <div className="relative mt-1.5 h-2.5">
                {/* A ruler of fine ticks, and the time taken over it */}
                <span
                  aria-hidden
                  className="absolute inset-x-0 bottom-0 h-1"
                  style={{ backgroundImage: "repeating-linear-gradient(90deg, var(--border) 0 1px, transparent 1px 5px)" }}
                />
                {use && (
                  <span
                    className={clsx("land-in absolute top-0 left-0 h-2 rounded-[3px]", use.waiting && "animate-pulse")}
                    style={{ width: `${share * 100}%`, backgroundColor: `color-mix(in oklch, ${lane.color} 22%, transparent)`, ...hatch(lane.color) }}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
