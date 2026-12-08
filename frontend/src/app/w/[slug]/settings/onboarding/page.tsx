"use client";

import { useEffect, useRef, useState } from "react";
import { Checklist, useOnboardingContext } from "@/components/onboarding";
import { ErrorText, Notice, PageHeader, Spinner } from "@/components/ui";
import { useWorkspace } from "@/components/workspace-context";
import { api } from "@/lib/api";
import { type Mark, type OnboardingStep, withMark } from "@/lib/onboarding";

export default function OnboardingPage() {
  const { workspace } = useWorkspace();
  const { steps, set } = useOnboardingContext();
  const [error, setError] = useState("");
  const base = `/workspaces/${workspace.id}/onboarding`;
  // Ticks the server hasn't answered yet; the last one to answer wins.
  const pending = useRef(0);

  // Fresh on opening, also once the sidebar has stopped asking.
  useEffect(() => {
    if (workspace.role !== "owner") return;
    api<OnboardingStep[]>(base)
      .then(set)
      .catch((e: Error) => setError(e.message));
  }, [base, set, workspace.role]);

  async function mark(key: string, state: Mark) {
    if (!steps) return;
    const before = steps;
    set(withMark(steps, key, state));
    setError("");
    const mine = ++pending.current;
    try {
      const answer = await api<OnboardingStep[]>(`${base}/${key}`, { method: "PUT", body: { state } });
      if (mine === pending.current) set(answer);
    } catch (e) {
      if (mine === pending.current) set(before);
      setError((e as Error).message);
    }
  }

  return (
    <>
      <PageHeader title="Onboarding" docs="onboarding" description="What makes whileisleep work well for you. Steps we can see tick themselves; tick the rest when you've done them." />
      <div className="mx-auto max-w-2xl space-y-3 p-8">
        {workspace.role !== "owner" ? (
          <Notice tone="primary">The workspace&apos;s owners set it up, so this list is theirs.</Notice>
        ) : steps ? (
          <Checklist workspace={workspace} steps={steps} onMark={mark} />
        ) : (
          !error && <Spinner />
        )}
        <ErrorText>{error}</ErrorText>
      </div>
    </>
  );
}
