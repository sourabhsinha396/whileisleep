"use client";

import clsx from "clsx";
import { ArrowUpRight, Check, ChevronDown, ChevronRight, Minus } from "lucide-react";
import Link from "next/link";
import { createContext, useCallback, useContext, useRef, useState } from "react";
import { Avatar } from "@/components/ui";
import { api, type Workspace } from "@/lib/api";
import { GROUPS, known, type Mark, ONBOARDING_PAGE, type OnboardingStep, openGroups, progress, stepText } from "@/lib/onboarding";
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

/** The row at the bottom of the sidebar, there until every step is ticked or skipped. */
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

/** A small pie of how much is done. */
function Pie({ done, total }: { done: number; total: number }) {
  const r = 5;
  const length = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 14 14" className="size-3.5 -rotate-90" aria-hidden>
      <circle cx="7" cy="7" r={r} fill="none" strokeWidth="4" className="stroke-primary/15" />
      <circle
        cx="7"
        cy="7"
        r={r}
        fill="none"
        strokeWidth="4"
        strokeDasharray={`${(done / Math.max(total, 1)) * length} ${length}`}
        className="stroke-primary transition-[stroke-dasharray] duration-500"
      />
    </svg>
  );
}

/**
 * The whole checklist: open steps by group, then the settled ones in a Done list that folds away.
 * `onMark` is undefined for people who can't tick steps.
 */
export function Checklist({
  workspace,
  steps,
  onMark,
}: {
  workspace: Workspace;
  steps: OnboardingStep[];
  onMark?: (key: string, state: Mark) => void;
}) {
  const { done, total, finished } = progress(steps);
  const settled = known(steps).filter((step) => step.state !== "todo");
  const [showDone, setShowDone] = useState(finished);
  return (
    <section aria-label="Onboarding checklist" className="rounded-2xl border bg-muted/60 p-1.5 shadow-sm">
      <header className="flex items-center justify-between gap-3 px-3.5 pt-2 pb-2.5">
        <div>
          <h2 className="text-sm font-semibold">Set up {workspace.name}</h2>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
            <Pie done={done} total={total} />
            <span role="progressbar" aria-label="Onboarding progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
              {done} of {total} done
            </span>
          </p>
        </div>
      </header>
      <div className="rounded-xl border bg-surface">
        {finished && (
          <p className="px-4 pt-4 pb-1 text-sm">
            <span className="font-semibold">All set.</span> <span className="text-muted-foreground">This list stays here in Settings if you want to look back.</span>
          </p>
        )}
        {openGroups(steps).map((group) => (
          <div key={group.key} className="px-1.5 pt-3 pb-1">
            <h3 className="flex items-center gap-2 px-2.5 pb-1 text-xs font-medium">
              <span className={clsx("size-1.5 rounded-[2px]", GROUPS[group.key].dot)} aria-hidden />
              {GROUPS[group.key].label}
              <span className="text-muted-foreground tabular-nums">{group.steps.length}</span>
            </h3>
            <ul>
              {group.steps.map((step) => (
                <Row key={step.key} workspace={workspace} step={step} onMark={onMark} />
              ))}
            </ul>
          </div>
        ))}
        {settled.length > 0 && (
          <div className={clsx("px-1.5 pb-1.5", !finished && "mt-2 border-t pt-1.5")}>
            <button
              onClick={() => setShowDone(!showDone)}
              aria-expanded={showDone}
              className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-muted-foreground hover:bg-muted"
            >
              <span className="flex-1">
                Done <span className="tabular-nums">{settled.length}</span>
              </span>
              <ChevronDown size={14} className={clsx("transition-transform", showDone && "rotate-180")} />
            </button>
            {showDone && (
              <ul>
                {settled.map((step) => (
                  <Row key={step.key} workspace={workspace} step={step} onMark={onMark} />
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function Row({ workspace, step, onMark }: { workspace: Workspace; step: OnboardingStep; onMark?: (key: string, state: Mark) => void }) {
  const text = stepText(workspace, step.key)!;
  const open = step.state === "todo";
  const skipped = step.state === "skipped";
  // A step we saw for ourselves stays ticked.
  const canToggle = onMark && !step.detected;
  return (
    <li className="group flex items-start gap-3 rounded-lg px-2.5 py-2 transition-colors hover:bg-muted/60">
      <button
        role="checkbox"
        aria-checked={!open}
        aria-label={text.label}
        disabled={!canToggle}
        title={step.detected ? "We saw this in your workspace" : undefined}
        onClick={() => onMark?.(step.key, open ? "done" : "todo")}
        className={clsx(
          "mt-0.5 grid size-4 shrink-0 place-items-center rounded-[5px] border transition-colors",
          open ? "border-muted-foreground/40 bg-surface enabled:hover:border-primary" : "border-foreground bg-foreground text-background",
          skipped && "border-muted-foreground/50 bg-muted-foreground/50",
          !canToggle && "cursor-default",
        )}
      >
        {open ? null : skipped ? <Minus size={11} strokeWidth={3} /> : <Check size={11} strokeWidth={3} />}
      </button>
      <div className="min-w-0 flex-1">
        <p className={clsx("text-sm", !open && "text-muted-foreground line-through decoration-muted-foreground/60")}>
          {text.label}
          {step.optional && open && <span className="ml-1.5 text-xs text-muted-foreground">Optional</span>}
        </p>
        {open && <p className="mt-0.5 text-xs text-muted-foreground">{text.why}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {open && step.optional && onMark && (
          <button
            onClick={() => onMark(step.key, "skipped")}
            className="rounded-md px-2 py-1 text-xs text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:bg-muted hover:text-foreground focus:opacity-100"
          >
            Skip
          </button>
        )}
        {open && text.href && (
          <Link
            href={text.href}
            target={text.newTab ? "_blank" : undefined}
            className="flex items-center gap-1 rounded-md border bg-surface px-2 py-1 text-xs font-medium shadow-xs hover:border-primary/40"
          >
            {text.action}
            {text.newTab ? <ArrowUpRight size={12} /> : <ChevronRight size={12} />}
          </Link>
        )}
        {!open && <Who step={step} />}
      </div>
    </li>
  );
}

/** Why a settled step is settled: we saw it, or someone ticked or skipped it. */
function Who({ step }: { step: OnboardingStep }) {
  if (step.detected) return <span className="rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-medium text-success">Seen</span>;
  const verb = step.state === "skipped" ? "Skipped" : "Ticked";
  if (!step.marked_by) return <span className="text-[11px] text-muted-foreground">{verb}</span>;
  return (
    <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground" title={`${verb} by ${step.marked_by.name}`}>
      {step.state === "skipped" && verb}
      <Avatar name={step.marked_by.name} src={step.marked_by.photo_url} size={20} />
      <span className="sr-only">
        {verb} by {step.marked_by.name}
      </span>
    </span>
  );
}
