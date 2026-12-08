import { existsSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Checklist, OnboardingRow, useOnboarding } from "@/components/onboarding";
import type { Workspace } from "@/lib/api";
import { known, type OnboardingStep, progress, sections, stepText, withTick } from "@/lib/onboarding";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const OWNER = { id: 1, slug: "acme", name: "Acme", public_key: "ws_1", role: "owner", is_organization_owner: true } as Workspace;
const ESSENTIAL = ["knowledge", "chat", "install", "ai"];
const OPTIONAL = ["look", "instructions", "tools", "team", "alerts", "slack", "storage"];
const KEYS = [...ESSENTIAL, ...OPTIONAL];

/** The steps as the server sends them: `seen` were detected, `ticked` ticked by Asha. */
function server({ seen = [], ticked = [] }: { seen?: string[]; ticked?: string[] } = {}): OnboardingStep[] {
  return KEYS.map((key) => ({
    key,
    manual: key === "alerts",
    optional: OPTIONAL.includes(key),
    detected: seen.includes(key),
    done: seen.includes(key) || ticked.includes(key),
    marked_by: ticked.includes(key) ? { name: "Asha", photo_url: "" } : null,
  }));
}

describe("the checklist's logic", () => {
  it("has words for every step the server knows", () => {
    for (const key of KEYS) expect(stepText(OWNER, key), key).toBeDefined();
  });

  it("only links to pages that exist", () => {
    for (const key of KEYS) {
      const href = stepText(OWNER, key)?.href;
      if (!href || href.startsWith("/demo")) continue;
      const path = href.replace("/w/acme", "/w/[slug]").replace("/integrations/slack", "/integrations/[plugin]");
      expect(existsSync(join(process.cwd(), "src/app", path, "page.tsx")), href).toBe(true);
    }
    expect(stepText(OWNER, "chat")?.href).toBe("/demo?key=ws_1");
  });

  it("counts down the free chats on the AI step", () => {
    expect(stepText({ ...OWNER, free_chats_left: 3 }, "ai")?.hint).toBe("3 free chats left, then it needs your own key.");
    expect(stepText({ ...OWNER, free_chats_left: 1 }, "ai")?.hint).toContain("1 free chat left");
    expect(stepText({ ...OWNER, free_chats_left: 0 }, "ai")?.hint).not.toContain("free");
  });

  it("counts only the essential steps, so the list looks short", () => {
    const steps = server({ seen: ["knowledge", "look"], ticked: ["alerts"] });
    expect(progress(steps)).toEqual({ done: 1, total: 4, next: steps[1], finished: false });
    expect(progress(server({ seen: ESSENTIAL })).finished).toBe(true);
  });

  it("splits the page into essential, optional and done", () => {
    const lists = sections(server({ seen: ["install", "look"] }));
    expect(lists.essential.map((s) => s.key)).toEqual(["knowledge", "chat", "ai"]);
    expect(lists.optional.map((s) => s.key)).toEqual(OPTIONAL.slice(1));
    expect(lists.done.map((s) => s.key)).toEqual(["install", "look"]);
  });

  it("leaves out steps it doesn't know", () => {
    const steps = [...server(), { ...server()[0], key: "from-the-future" }];
    expect(known(steps)).toHaveLength(KEYS.length);
    expect(progress(steps).total).toBe(ESSENTIAL.length);
  });

  it("never unticks a step the server saw", () => {
    const steps = server({ seen: ["knowledge"] });
    expect(withTick(steps, "knowledge", false)[0].done).toBe(true);
    expect(withTick(steps, "chat", true)[1].done).toBe(true);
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

  describe("the sidebar row", () => {
    it("links to the page with the next essential step", () => {
      act(() => root.render(<OnboardingRow workspace={OWNER} steps={server({ seen: ["knowledge"] })} active={false} />));
      const link = box.querySelector("a")!;
      expect(link.getAttribute("href")).toBe("/w/acme/settings/onboarding");
      expect(link.textContent).toBe("Next: Send a test chat1/4");
    });

    it("goes away once the essential steps are done, whatever is optional", () => {
      act(() => root.render(<OnboardingRow workspace={OWNER} steps={server({ seen: ESSENTIAL.slice(1), ticked: ["knowledge"] })} active={false} />));
      expect(box.textContent).toBe("");
    });
  });

  describe("the checklist", () => {
    const show = (steps: OnboardingStep[], onTick?: (key: string, done: boolean) => void) =>
      act(() => root.render(<Checklist workspace={OWNER} steps={steps} onTick={onTick} />));
    const buttons = (text: string) => [...box.querySelectorAll("button")].filter((b) => b.textContent === text);
    const current = () => box.querySelector('[aria-current="step"]');

    it("opens only the next step, with one line and one button", () => {
      show(server({ seen: ["knowledge"] }));
      expect(box.querySelector("h2")?.textContent).toBe("Get Acme answering.");
      expect(box.textContent).toContain("1 of 4 done.");
      const bar = box.querySelector('[role="progressbar"]')!;
      expect([bar.getAttribute("aria-valuenow"), bar.getAttribute("aria-valuemax")]).toEqual(["1", "4"]);
      expect(current()?.textContent).toContain("See what your visitors see.");
      expect(box.querySelectorAll('a[href="/demo?key=ws_1"]')).toHaveLength(1);
      // The steps after it are a label each, nothing more.
      expect(box.textContent).not.toContain("One script tag");
      expect(box.querySelector('a[href="/w/acme/settings/install"]')).toBeNull();
    });

    it("opens a later step when it is chosen", () => {
      show(server());
      act(() => buttons("Install on your site")[0].click());
      expect(current()?.textContent).toContain("One script tag");
      expect(box.querySelector('a[href="/w/acme/settings/install"]')).not.toBeNull();
    });

    it("folds the optional extras away until asked", () => {
      show(server({ seen: ["look"] }));
      const fold = box.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
      expect(fold.textContent).toBe("Optional extras6 to explore");
      expect(boxes()).toHaveLength(0);
      act(() => fold.click());
      expect(boxes().map((b) => b.getAttribute("aria-label"))).toEqual(OPTIONAL.map((key) => stepText(OWNER, key)!.label));
      expect(byLabel("Brand the chat").disabled).toBe(true);
      expect(byLabel("Brand the chat").getAttribute("aria-checked")).toBe("true");
    });

    it("ticks a step by hand, and takes a tick back", () => {
      const onTick = vi.fn();
      show(server({ ticked: ["knowledge"] }), onTick);
      expect(box.textContent).toContain("Ticked by Asha");
      act(() => buttons("Mark as done")[0].click());
      expect(onTick).toHaveBeenLastCalledWith("chat", true);
      act(() => buttons("Undo")[0].click());
      expect(onTick).toHaveBeenLastCalledWith("knowledge", false);
      act(() => box.querySelector<HTMLButtonElement>("button[aria-expanded]")!.click());
      act(() => byLabel("Turn on alerts").click());
      expect(onTick).toHaveBeenLastCalledWith("alerts", true);
    });

    it("can't take back what we saw", () => {
      show(server({ seen: ["knowledge"] }), vi.fn());
      expect(box.textContent).toContain("Seen");
      expect(buttons("Undo")).toHaveLength(0);
    });

    it("is read-only without onTick", () => {
      show(server({ ticked: ["knowledge"] }));
      expect(buttons("Mark as done")).toHaveLength(0);
      expect(buttons("Undo")).toHaveLength(0);
      act(() => box.querySelector<HTMLButtonElement>("button[aria-expanded]")!.click());
      expect(boxes().every((b) => b.disabled)).toBe(true);
    });

    it("says when the essentials are done, with the extras open", () => {
      show(server({ seen: ESSENTIAL }));
      expect(box.querySelector("h2")?.textContent).toBe("Acme is ready.");
      expect(current()).toBeNull();
      expect(boxes()).toHaveLength(OPTIONAL.length);
    });
  });

  describe("loading it", () => {
    function Count({ workspace }: { workspace: Workspace }) {
      const { steps } = useOnboarding(workspace);
      return <>{steps === null ? "none" : progress(steps).done}</>;
    }

    it("stops asking once the essentials are done", async () => {
      vi.useFakeTimers();
      const answers = [server({ seen: ["install"] }), server({ seen: ESSENTIAL })];
      const fetch = vi.fn(async () => new Response(JSON.stringify(answers.shift())));
      vi.stubGlobal("fetch", fetch);
      await act(async () => root.render(<Count workspace={OWNER} />));
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(box.textContent).toBe("1");
      await act(() => vi.advanceTimersByTimeAsync(15000));
      expect(box.textContent).toBe("4");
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
