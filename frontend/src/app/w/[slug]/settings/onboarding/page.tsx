"use client";

import { useEffect, useRef, useState } from "react";
import { Checklist, useOnboardingContext } from "@/components/onboarding";
import { ErrorText, Notice, PageHeader, Spinner } from "@/components/ui";
import { useWorkspace } from "@/components/workspace-context";
import { api } from "@/lib/api";
import { type OnboardingStep, withTick } from "@/lib/onboarding";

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

  async function tick(key: string, done: boolean) {
    if (!steps) return;
    const before = steps;
    set(withTick(steps, key, done));
    setError("");
    const mine = ++pending.current;
    try {
      const answer = await api<OnboardingStep[]>(`${base}/${key}`, { method: "PUT", body: { done } });
      if (mine === pending.current) set(answer);
    } catch (e) {
      if (mine === pending.current) set(before);
      setError((e as Error).message);
    }
  }

  return (
    <>
      <PageHeader title="Onboarding" docs="onboarding" description="A few steps to a chat that answers. They tick themselves as you go." />
      <div className="mx-auto max-w-2xl space-y-3 px-8 py-10">
        {workspace.role !== "owner" ? (
          <Notice tone="primary">The workspace&apos;s owners set it up, so this list is theirs.</Notice>
        ) : steps ? (
          <Checklist workspace={workspace} steps={steps} onTick={tick} />
        ) : (
          !error && <Spinner />
        )}
        <ErrorText>{error}</ErrorText>
      </div>
    </>
  );
}
