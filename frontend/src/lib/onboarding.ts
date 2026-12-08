import type { Workspace } from "@/lib/api";

/** A step of the onboarding checklist, as the server sends it. */
export interface OnboardingStep {
  key: string;
  group: string;
  /** We can't see it from our data, so only a person can tick it. */
  manual: boolean;
  /** It can be skipped. */
  optional: boolean;
  /** Done because the server saw the thing itself; nobody can untick it. */
  detected: boolean;
  state: "todo" | "done" | "skipped";
  /** Who ticked or skipped it by hand. */
  marked_by: { name: string; photo_url: string } | null;
}

export type Mark = OnboardingStep["state"];

/** The words and link of a step. */
export interface StepText {
  label: string;
  /** What it gives you, and for a manual step how to do it. */
  why: string;
  href?: string;
  /** The link's words. */
  action?: string;
  /** Opens beside the dashboard instead of replacing it. */
  newTab?: boolean;
}

export const GROUPS: Record<string, { label: string; dot: string }> = {
  chat: { label: "Put the chat on your site", dot: "bg-sky-500" },
  ai: { label: "Teach the AI", dot: "bg-violet-500" },
  team: { label: "Work as a team", dot: "bg-amber-500" },
};

export const ONBOARDING_PAGE = "settings/onboarding";

/** What each step says, and where it is done. Links are below /w/<slug>/ unless they start with "/". */
export function stepText(workspace: Pick<Workspace, "slug" | "public_key"> & Partial<Pick<Workspace, "free_chats_left">>, key: string): StepText | undefined {
  const free = workspace.free_chats_left ?? 0;
  const page = (href: string) => `/w/${workspace.slug}/${href}`;
  const texts: Record<string, StepText> = {
    install: {
      label: "Install the chat on your site",
      why: "Paste one script tag before </body>. This ticks itself when the chat loads on your site.",
      href: page("settings/install"),
      action: "Get the snippet",
    },
    look: {
      label: "Make the chat look like yours",
      why: "Add your logo, pick a color and write the greeting visitors see first.",
      href: page("settings/appearance"),
      action: "Appearance",
    },
    chat: {
      label: "Send a test chat",
      why: "See what a visitor sees, then answer it from your inbox.",
      href: `/demo?key=${workspace.public_key}`,
      action: "Open test page",
      newTab: true,
    },
    contact: {
      label: "Point people to the chat",
      why: "Say on your contact or help page that the chat answers fastest. We can't see your pages, so tick this yourself.",
    },
    ai: {
      label: "Connect your AI",
      why:
        free > 0
          ? `Our AI answers your next ${free} ${free === 1 ? "chat" : "chats"} for free. Add your own provider's key and pick a model to keep it answering.`
          : "Add your AI provider's key and pick a model, so the agent writes the answers.",
      href: page("settings/ai-model"),
      action: "AI model",
    },
    knowledge: {
      label: "Add help articles",
      why: "The AI answers from them. Import them from your website, or write a few.",
      href: page("knowledge"),
      action: "Knowledge base",
    },
    instructions: {
      label: "Tell the AI about your business",
      why: "A few lines on what you sell, how you talk and what it should never promise.",
      href: page("ai/behavior"),
      action: "Behavior",
    },
    tools: {
      label: "Let the AI look things up",
      why: "Connect order status, stock or bookings, so it answers with facts instead of handing off.",
      href: page("ai/tools"),
      action: "Tools",
    },
    storage: {
      label: "Connect storage",
      why: "Add images to articles and files to chats, kept in your own R2 or S3 bucket.",
      href: page("settings/storage"),
      action: "Storage",
    },
    team: {
      label: "Invite a teammate",
      why: "Share the inbox, so chats the AI hands off are answered while you're away.",
      href: page("settings/team"),
      action: "Team",
    },
    alerts: {
      label: "Turn on alerts",
      why: "In the account menu at the bottom of the sidebar, switch on alerts in each browser you answer from. We can't see your browser, so tick this yourself.",
    },
    slack: {
      label: "Get chats in Slack",
      why: "Read and answer chats from Slack, without the dashboard open.",
      href: page("integrations/slack"),
      action: "Slack",
    },
  };
  return texts[key];
}

/** The steps this dashboard knows how to show, in the server's order. */
export function known(steps: OnboardingStep[]): OnboardingStep[] {
  return steps.filter((step) => stepText({ slug: "", public_key: "" }, step.key) && GROUPS[step.group]);
}

/** How far along the checklist is. A skipped step counts as settled. */
export function progress(steps: OnboardingStep[]) {
  const shown = known(steps);
  const left = shown.filter((step) => step.state === "todo");
  return {
    done: shown.length - left.length,
    total: shown.length,
    next: left.at(0),
    finished: shown.length > 0 && left.length === 0,
  };
}

/** The open steps by group, in order, leaving out groups with nothing open. */
export function openGroups(steps: OnboardingStep[]): { key: string; steps: OnboardingStep[] }[] {
  const open = known(steps).filter((step) => step.state === "todo");
  return Object.keys(GROUPS)
    .map((key) => ({ key, steps: open.filter((step) => step.group === key) }))
    .filter((group) => group.steps.length > 0);
}

/** The same steps with one marked differently, before the server answers. */
export function withMark(steps: OnboardingStep[], key: string, state: Mark): OnboardingStep[] {
  return steps.map((step) => (step.key === key && !step.detected ? { ...step, state } : step));
}
