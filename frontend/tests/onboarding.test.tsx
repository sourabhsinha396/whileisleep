import { existsSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Checklist, OnboardingRow, useOnboarding } from "@/components/onboarding";
import type { Workspace } from "@/lib/api";
import { known, type OnboardingStep, openGroups, progress, stepText, withMark } from "@/lib/onboarding";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const OWNER = { id: 1, slug: "acme", name: "Acme", public_key: "ws_1", role: "owner", is_organization_owner: true } as Workspace;
const GROUP: Record<string, string> = { install: "chat", look: "chat", contact: "chat", ai: "ai", knowledge: "ai", slack: "team", alerts: "team" };
const MANUAL = ["contact", "alerts"];
const OPTIONAL = ["slack"];
const KEYS = Object.keys(GROUP);

/** The steps as the server sends them: `done` were seen, `ticked` and `skipped` marked by Asha. */
function server({ done = [], ticked = [], skipped = [] }: { done?: string[]; ticked?: string[]; skipped?: string[] } = {}): OnboardingStep[] {
  return KEYS.map((key) => ({
    key,
    group: GROUP[key],
    manual: MANUAL.includes(key),
    optional: OPTIONAL.includes(key),
    detected: done.includes(key),
    state: done.includes(key) || ticked.includes(key) ? "done" : skipped.includes(key) ? "skipped" : "todo",
    marked_by: ticked.includes(key) || skipped.includes(key) ? { name: "Asha", photo_url: "" } : null,
  }));
}

describe("the checklist's logic", () => {
  it("has words for every step the server knows", () => {
    for (const key of [...KEYS, "chat", "instructions", "tools", "storage", "team"]) expect(stepText(OWNER, key)).toBeDefined();
  });

  it("counts down the free chats on the AI step", () => {
    expect(stepText({ ...OWNER, free_chats_left: 3 }, "ai")?.why).toContain("next 3 chats for free");
    expect(stepText({ ...OWNER, free_chats_left: 1 }, "ai")?.why).toContain("next 1 chat for free");
    expect(stepText({ ...OWNER, free_chats_left: 0 }, "ai")?.why).not.toContain("free");
  });

  it("only links to pages that exist", () => {
    for (const key of KEYS) {
      const href = stepText(OWNER, key)?.href;
      if (!href || href.startsWith("/demo")) continue;
      const path = href.replace("/w/acme", "/w/[slug]");
      const dynamic = path.replace("/integrations/slack", "/integrations/[plugin]");
      expect(existsSync(join(process.cwd(), "src/app", dynamic, "page.tsx")), href).toBe(true);
    }
    expect(stepText(OWNER, "chat")?.href).toBe("/demo?key=ws_1");
  });

  it("counts ticked and skipped steps as settled, and says what is next", () => {
    const steps = server({ done: ["install"], ticked: ["contact"], skipped: ["slack"] });
    expect(progress(steps)).toEqual({ done: 3, total: 7, next: steps[1], finished: false });
    expect(progress(server({ done: KEYS })).finished).toBe(true);
  });

  it("leaves out steps it doesn't know", () => {
    const steps = [...server(), { ...server()[0], key: "from-the-future" }];
    expect(known(steps)).toHaveLength(KEYS.length);
    expect(progress(steps).total).toBe(KEYS.length);
  });

  it("groups the open steps, leaving out groups with nothing open", () => {
    const groups = openGroups(server({ done: ["install", "look", "contact"] }));
    expect(groups.map((g) => g.key)).toEqual(["ai", "team"]);
    expect(groups[0].steps.map((s) => s.key)).toEqual(["ai", "knowledge"]);
  });

  it("never unticks a step the server saw", () => {
    const steps = server({ done: ["install"] });
    expect(withMark(steps, "install", "todo")[0].state).toBe("done");
    expect(withMark(steps, "contact", "done")[2].state).toBe("done");
  });
});

describe("on screen", () => {
  let root: Root;
  let box: HTMLElement;

  beforeEach(() => {
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
  });
  afterEach(() => {
    act(() => root.unmount());
    box.remove();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const boxes = () => [...box.querySelectorAll<HTMLButtonElement>('[role="checkbox"]')];
  const byLabel = (label: string) => boxes().find((b) => b.getAttribute("aria-label") === label)!;
  const button = (text: string) => [...box.querySelectorAll("button")].find((b) => b.textContent?.startsWith(text));

  describe("the sidebar row", () => {
    it("links to the page with the next step, until everything is settled", () => {
      act(() => root.render(<OnboardingRow workspace={OWNER} steps={server({ done: ["install"] })} active={false} />));
      const link = box.querySelector("a")!;
      expect(link.getAttribute("href")).toBe("/w/acme/settings/onboarding");
      expect(link.textContent).toBe("Next: Make the chat look like yours1/7");
      act(() => root.render(<OnboardingRow workspace={OWNER} steps={server({ done: KEYS.slice(1), ticked: ["install"] })} active={false} />));
      expect(box.textContent).toBe("");
    });

    it("stays while only an optional step is open", () => {
      const steps = server({ done: KEYS.filter((k) => k !== "slack") });
      act(() => root.render(<OnboardingRow workspace={OWNER} steps={steps} active={false} />));
      expect(box.textContent).toContain("Get chats in Slack");
    });
  });

  describe("the checklist", () => {
    const show = (steps: OnboardingStep[], onMark?: (key: string, state: string) => void) =>
      act(() => root.render(<Checklist workspace={OWNER} steps={steps} onMark={onMark} />));

    it("shows open steps by group with a way to do each, and folds the settled ones away", () => {
      show(server({ done: ["install"], ticked: ["contact"] }));
      expect(box.textContent).toContain("2 of 7 done");
      expect([...box.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["Put the chat on your site1", "Teach the AI2", "Work as a team2"]);
      expect(boxes()).toHaveLength(5);
      expect(box.querySelector('a[href="/w/acme/settings/appearance"]')).not.toBeNull();
      act(() => button("Done")!.click());
      expect(boxes()).toHaveLength(7);
      expect(byLabel("Install the chat on your site").disabled).toBe(true);
      expect(box.textContent).toContain("Seen");
      expect(box.textContent).toContain("Ticked by Asha");
    });

    it("ticks a step, and unticks one ticked by hand", () => {
      const onMark = vi.fn();
      show(server({ ticked: ["contact"] }), onMark);
      act(() => byLabel("Turn on alerts").click());
      expect(onMark).toHaveBeenLastCalledWith("alerts", "done");
      act(() => button("Done")!.click());
      act(() => byLabel("Point people to the chat").click());
      expect(onMark).toHaveBeenLastCalledWith("contact", "todo");
    });

    it("offers to skip only optional steps", () => {
      const onMark = vi.fn();
      show(server(), onMark);
      const skips = [...box.querySelectorAll("button")].filter((b) => b.textContent === "Skip");
      expect(skips).toHaveLength(1);
      act(() => skips[0].click());
      expect(onMark).toHaveBeenCalledWith("slack", "skipped");
    });

    it("is read-only without onMark", () => {
      show(server());
      expect(boxes().every((b) => b.disabled)).toBe(true);
      expect(button("Skip")).toBeUndefined();
    });

    it("says when everything is done, with the list open to look back", () => {
      show(server({ done: KEYS }));
      expect(box.textContent).toContain("All set.");
      expect(boxes()).toHaveLength(7);
    });
  });

  describe("loading it", () => {
    function Count({ workspace }: { workspace: Workspace }) {
      const { steps } = useOnboarding(workspace);
      return <>{steps === null ? "none" : progress(steps).done}</>;
    }

    it("stops asking once everything is settled", async () => {
      vi.useFakeTimers();
      const answers = [server({ done: ["install"] }), server({ done: KEYS })];
      const fetch = vi.fn(async () => new Response(JSON.stringify(answers.shift())));
      vi.stubGlobal("fetch", fetch);
      await act(async () => root.render(<Count workspace={OWNER} />));
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(box.textContent).toBe("1");
      await act(() => vi.advanceTimersByTimeAsync(15000));
      expect(box.textContent).toBe("7");
      await act(() => vi.advanceTimersByTimeAsync(60000));
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(String((fetch.mock.calls as unknown[][])[0][0])).toContain("/workspaces/1/onboarding");
    });

    it("never asks on behalf of an agent", async () => {
      const fetch = vi.fn();
      vi.stubGlobal("fetch", fetch);
      await act(async () => root.render(<Count workspace={{ ...OWNER, role: "agent" }} />));
      expect(box.textContent).toBe("none");
      expect(fetch).not.toHaveBeenCalled();
    });
  });
});
