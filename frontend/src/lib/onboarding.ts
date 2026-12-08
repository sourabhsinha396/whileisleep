import { Bell, BookOpen, CodeXml, Cpu, HardDrive, Hash, type LucideIcon, MessageCircle, Palette, Plug, SlidersHorizontal, Users } from "lucide-react";
import type { Workspace } from "@/lib/api";

/** A step of the onboarding checklist, as the server sends it. */
export interface OnboardingStep {
  key: string;
  /** We can't see it from our data, so only a person can tick it. */
  manual: boolean;
  /** Folded away on the page and left out of the count. */
  optional: boolean;
  /** Done because the server saw the thing itself; nobody can untick it. */
  detected: boolean;
  done: boolean;
  /** Who ticked it by hand. */
  marked_by: { name: string; photo_url: string } | null;
}

/** The words, icon and link of a step. Kept to a few words: people skim a checklist, they don't read it. */
export interface StepText {
  label: string;
  /** One short line under the label. */
  hint: string;
  icon: LucideIcon;
  href?: string;
  /** The button's words. */
  action?: string;
  /** Opens beside the dashboard instead of replacing it. */
  newTab?: boolean;
}

export const ONBOARDING_PAGE = "settings/onboarding";

/** What each step says, and where it is done. Links are below /w/<slug>/ unless they start with "/". */
export function stepText(workspace: Pick<Workspace, "slug" | "public_key"> & Partial<Pick<Workspace, "free_chats_left">>, key: string): StepText | undefined {
  const free = workspace.free_chats_left ?? 0;
  const page = (href: string) => `/w/${workspace.slug}/${href}`;
  const texts: Record<string, StepText> = {
    knowledge: { label: "Add help articles", hint: "The AI answers from them.", icon: BookOpen, href: page("knowledge"), action: "Add articles" },
    chat: { label: "Send a test chat", hint: "See what your visitors see.", icon: MessageCircle, href: `/demo?key=${workspace.public_key}`, action: "Open test page", newTab: true },
    install: { label: "Install on your site", hint: "One script tag. Ticks itself once it's live.", icon: CodeXml, href: page("settings/install"), action: "Get the snippet" },
    ai: {
      label: "Connect your AI",
      hint: free > 0 ? `${free} free ${free === 1 ? "chat" : "chats"} left, then it needs your own key.` : "Add a provider key and pick a model.",
      icon: Cpu,
      href: page("settings/ai-model"),
      action: "Add your key",
    },
    look: { label: "Brand the chat", hint: "Logo, color, greeting", icon: Palette, href: page("settings/appearance") },
    instructions: { label: "Brief the AI", hint: "Tone, and what to avoid", icon: SlidersHorizontal, href: page("ai/behavior") },
    tools: { label: "Connect tools", hint: "Orders, stock, bookings", icon: Plug, href: page("ai/tools") },
    team: { label: "Invite a teammate", hint: "Share the inbox", icon: Users, href: page("settings/team") },
    alerts: { label: "Turn on alerts", hint: "In your account menu", icon: Bell },
    slack: { label: "Chats in Slack", hint: "Reply from Slack", icon: Hash, href: page("integrations/slack") },
    storage: { label: "Connect storage", hint: "Images in articles", icon: HardDrive, href: page("settings/storage") },
  };
  return texts[key];
}

/** The steps this dashboard knows how to show, in the server's order. */
export function known(steps: OnboardingStep[]): OnboardingStep[] {
  return steps.filter((step) => stepText({ slug: "", public_key: "" }, step.key));
}

/** How far along the essential steps are. Optional ones don't count: a long list puts people off. */
export function progress(steps: OnboardingStep[]) {
  const essential = known(steps).filter((step) => !step.optional);
  const left = essential.filter((step) => !step.done);
  return {
    done: essential.length - left.length,
    total: essential.length,
    next: left.at(0),
    finished: essential.length > 0 && left.length === 0,
  };
}

/** The page's three lists: essential steps still to do, optional ones still to do, and what is done. */
export function sections(steps: OnboardingStep[]) {
  const shown = known(steps);
  return {
    essential: shown.filter((step) => !step.optional && !step.done),
    optional: shown.filter((step) => step.optional && !step.done),
    done: shown.filter((step) => step.done),
  };
}

/** The same steps with one ticked or unticked, before the server answers. */
export function withTick(steps: OnboardingStep[], key: string, done: boolean): OnboardingStep[] {
  return steps.map((step) => (step.key === key && !step.detected ? { ...step, done } : step));
}
