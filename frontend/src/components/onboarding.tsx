"use client";

import clsx from "clsx";
import { ArrowRight, ArrowUpRight, Check, ChevronDown, ChevronRight } from "lucide-react";
import Link from "next/link";
import { createContext, useCallback, useContext, useRef, useState } from "react";
import { Avatar } from "@/components/ui";
import { api, type Workspace } from "@/lib/api";
import { known, ONBOARDING_PAGE, type OnboardingStep, progress, sections, stepText } from "@/lib/onboarding";
import { usePoll } from "@/lib/use-poll";

interface OnboardingState {
  /** null while loading, and for people who don't set the workspace up. */
  steps: OnboardingStep[] | null;
  /** Puts the server's latest answer in place, for the sidebar and the page alike. */
  set: (steps: OnboardingStep[]) => void;
}

export const OnboardingContext = createContext<OnboardingState>({ steps: null, set: () => {} });

export const useOnboardingContext = () => useContext(OnboardingContext);

/** The checklist of a workspace's owner, kept fresh while there is something left to do. */
export function useOnboarding(workspace: Workspace | undefined): OnboardingState {
  const id = workspace?.role === "owner" ? workspace.id : undefined;
  const last = useRef<{ id: number; steps: OnboardingStep[] }>(undefined);
  const { data, setData } = usePoll(
    useCallback(async () => {
      if (id === undefined) return null;
      // Finished: nothing will change by itself any more. The page asks again when it opens.
      if (last.current?.id === id && progress(last.current.steps).finished) return last.current;
      const steps = await api<OnboardingStep[]>(`/workspaces/${id}/onboarding`);
      return (last.current = { id, steps });
    }, [id]),
    15000,
  );
  const set = useCallback(
    (steps: OnboardingStep[]) => {
      if (id === undefined) return;
      last.current = { id, steps };
      setData(last.current);
    },
    [id, setData],
  );
  // Right after switching workspaces, `data` is still the previous one's.
  return { steps: data && data.id === id ? data.steps : null, set };
}

/** The row at the bottom of the sidebar, there until every essential step is done. */
export function OnboardingRow({ workspace, steps, active }: { workspace: Workspace; steps: OnboardingStep[]; active: boolean }) {
  const { done, total, next, finished } = progress(steps);
  if (finished || !next) return null;
  const label = stepText(workspace, next.key)?.label;
  return (
    <Link
      href={`/w/${workspace.slug}/${ONBOARDING_PAGE}`}
      aria-current={active ? "page" : undefined}
      aria-label={`Onboarding, ${done} of ${total} done. Next: ${label}`}
      className={clsx("block rounded-md px-3 py-2 text-xs transition-colors hover:bg-muted", active && "bg-muted")}
    >
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate">
          <span className="text-muted-foreground">Next:</span> <span className="font-medium">{label}</span>
        </span>
        <span className="text-muted-foreground tabular-nums">
          {done}/{total}
        </span>
        <ChevronRight size={14} className="shrink-0 text-muted-foreground" />
      </span>
      <span className="mt-2 block h-1 overflow-hidden rounded-full bg-primary/15">
        <span className="block h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${Math.max(done / total, 0.04) * 100}%` }} />
      </span>
    </Link>
  );
}

type OnTick = (key: string, done: boolean) => void;

/**
 * The whole page: a headline with how far along it is, the essential steps as a stepper with only the
 * current one open, and the optional extras folded into a grid of tiles. People skim this, so each step
 * is a label, one short line and one button. `onTick` is undefined for people who can't tick steps.
 */
export function Checklist({ workspace, steps, onTick }: { workspace: Workspace; steps: OnboardingStep[]; onTick?: OnTick }) {
  const { done, total, next, finished } = progress(steps);
  const lists = sections(steps);
  const essential = known(steps).filter((step) => !step.optional);
  const [chosen, setChosen] = useState<string>();
  // The step someone opened, while it is still to do; otherwise the next one.
  const open = essential.find((step) => step.key === chosen && !step.done) ?? next;
  return (
    <div className="space-y-8">
      <header>
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{finished ? `${workspace.name} is ready.` : `Get ${workspace.name} answering.`}</h2>
        <p className="text-2xl font-semibold tracking-tight text-muted-foreground sm:text-3xl">
          {finished ? "Everything else is optional." : `${done} of ${total} done.`}
        </p>
        <div role="progressbar" aria-label="Onboarding progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} className="mt-5 flex gap-1.5">
          {essential.map((step) => (
            <span key={step.key} className={clsx("h-1.5 flex-1 rounded-full transition-colors duration-500", step.done ? "bg-primary" : "bg-primary/15")} />
          ))}
        </div>
      </header>

      <ol className="rounded-2xl bg-surface p-2 shadow-[var(--elev-raised)]">
        {essential.map((step, i) => (
          <Step
            key={step.key}
            workspace={workspace}
            step={step}
            number={i + 1}
            open={step === open}
            last={i === essential.length - 1}
            onOpen={() => setChosen(step.key)}
            onTick={onTick}
          />
        ))}
      </ol>

      <Extras key={String(finished)} workspace={workspace} steps={known(steps).filter((step) => step.optional)} left={lists.optional.length} startOpen={finished} onTick={onTick} />
    </div>
  );
}

function Step({
  workspace,
  step,
  number,
  open,
  last,
  onOpen,
  onTick,
}: {
  workspace: Workspace;
  step: OnboardingStep;
  number: number;
  open: boolean;
  last: boolean;
  onOpen: () => void;
  onTick?: OnTick;
}) {
  const text = stepText(workspace, step.key)!;
  return (
    <li className={clsx("relative rounded-xl px-3 py-3 transition-colors", open && "bg-muted/70")} aria-current={open ? "step" : undefined}>
      {/* The line joining the numbers. */}
      {!last && <span aria-hidden className="absolute top-11 bottom-[-0.75rem] left-[1.6rem] w-px bg-border" />}
      <div className="flex items-center gap-3">
        <span
          className={clsx(
            "relative grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold transition-colors",
            step.done ? "bg-primary text-primary-foreground" : open ? "bg-surface text-primary-text ring-2 ring-primary" : "bg-surface text-muted-foreground ring-1 ring-border",
          )}
        >
          {step.done ? <Check size={14} strokeWidth={3} aria-label="Done" /> : number}
        </span>
        {step.done || open ? (
          <span className={clsx("flex-1 text-sm font-medium", step.done && "text-muted-foreground")}>{text.label}</span>
        ) : (
          <button onClick={onOpen} className="flex-1 text-left text-sm font-medium hover:text-primary-text">
            {text.label}
          </button>
        )}
        {step.done && <DoneBy step={step} onTick={onTick} />}
      </div>
      {open && !step.done && (
        <div className="mt-1 pl-10">
          <p className="text-sm text-muted-foreground">{text.hint}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {text.href && (
              <Link
                href={text.href}
                target={text.newTab ? "_blank" : undefined}
                className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
              >
                {text.action}
                {text.newTab ? <ArrowUpRight size={15} /> : <ArrowRight size={15} />}
              </Link>
            )}
            {onTick && (
              <button onClick={() => onTick(step.key, true)} className="rounded-full px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-surface hover:text-foreground">
                Mark as done
              </button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

/** How a finished step got done: we saw it, or someone ticked it, which they can take back. */
function DoneBy({ step, onTick }: { step: OnboardingStep; onTick?: OnTick }) {
  if (step.detected) return <span className="rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-medium text-success">Seen</span>;
  return (
    <span className="flex items-center gap-2">
      {onTick && (
        <button onClick={() => onTick(step.key, false)} className="rounded-full px-2 py-0.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground">
          Undo
        </button>
      )}
      {step.marked_by && (
        <span title={`Ticked by ${step.marked_by.name}`}>
          <Avatar name={step.marked_by.name} src={step.marked_by.photo_url} size={20} />
          <span className="sr-only">Ticked by {step.marked_by.name}</span>
        </span>
      )}
    </span>
  );
}

/** The optional steps: folded away until someone wants them, then a grid of small tiles. */
function Extras({ workspace, steps, left, startOpen, onTick }: { workspace: Workspace; steps: OnboardingStep[]; left: number; startOpen: boolean; onTick?: OnTick }) {
  const [open, setOpen] = useState(startOpen);
  if (steps.length === 0) return null;
  return (
    <section>
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2 rounded-lg py-1 text-left text-sm">
        <span className="font-medium">Optional extras</span>
        <span className="text-muted-foreground">{left > 0 ? `${left} to explore` : "all done"}</span>
        <ChevronDown size={15} className={clsx("ml-auto text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {steps.map((step) => (
            <Tile key={step.key} workspace={workspace} step={step} onTick={onTick} />
          ))}
        </ul>
      )}
    </section>
  );
}

function Tile({ workspace, step, onTick }: { workspace: Workspace; step: OnboardingStep; onTick?: OnTick }) {
  const text = stepText(workspace, step.key)!;
  const Icon = text.icon;
  const body = (
    <>
      <span className={clsx("grid size-8 shrink-0 place-items-center rounded-lg", step.done ? "bg-success-soft text-success" : "bg-muted text-foreground")}>
        <Icon size={16} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={clsx("block truncate text-sm font-medium", step.done && "text-muted-foreground")}>{text.label}</span>
        <span className="block truncate text-xs text-muted-foreground">{text.hint}</span>
      </span>
    </>
  );
  // A step we saw stays ticked, and one without a page is ticked here.
  const canToggle = onTick && !step.detected;
  return (
    <li className="flex items-center gap-2 rounded-xl bg-surface p-2.5 shadow-[var(--elev-raised)] transition-shadow hover:shadow-[var(--elev-float)]">
      {text.href ? (
        <Link href={text.href} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg">
          {body}
        </Link>
      ) : (
        <span className="flex min-w-0 flex-1 items-center gap-3">{body}</span>
      )}
      <button
        role="checkbox"
        aria-checked={step.done}
        aria-label={text.label}
        disabled={!canToggle}
        title={step.detected ? "We saw this in your workspace" : step.done ? "Undo" : "Mark as done"}
        onClick={() => onTick?.(step.key, !step.done)}
        className={clsx(
          "grid size-5 shrink-0 place-items-center rounded-full border transition-colors",
          step.done ? "border-success bg-success text-white" : "border-muted-foreground/30 enabled:hover:border-primary",
          !canToggle && "cursor-default",
          !canToggle && !step.done && "opacity-0",
        )}
      >
        {step.done && <Check size={12} strokeWidth={3} />}
      </button>
    </li>
  );
}
