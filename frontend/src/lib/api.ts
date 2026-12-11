"use client";

import type { SoundName } from "./alert-sound";
import type { A2uiMessage } from "@/lib/a2ui/surface";
import type { BillingState } from "@/lib/billing";
import type { ChatFile } from "@/lib/chat-file";
import type { PatternName } from "@/lib/patterns";
import { forgetUser } from "@/lib/replay";
import type { Action, Condition } from "@/lib/rules";

// The login itself is an httpOnly cookie that only the server reads (apps/accounts/sessions.py).
// The page keeps only a hint that someone is logged in, to know where to send them first.
const SIGNED_IN_KEY = "whileisleep:signed-in";
// Where logins were kept before they were cookies. Moved into the cookie once, then removed.
const OLD_TOKEN_KEY = "whileisleep:token";

function stored(key: string): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

/** Whether this browser has logged in, as far as the page knows. The server has the last word. */
export function isSignedIn(): boolean {
  return Boolean(stored(SIGNED_IN_KEY) || stored(OLD_TOKEN_KEY));
}

export function setSignedIn(on: boolean) {
  try {
    if (on) localStorage.setItem(SIGNED_IN_KEY, "1");
    else localStorage.removeItem(SIGNED_IN_KEY);
    localStorage.removeItem(OLD_TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

let moving: Promise<void> | null = null;

/** A login from before cookies: hands its token to the server once, which puts it in the cookie.
 * Kept until the server says yes or no: a server not yet updated answers neither, and meanwhile
 * the token goes along as before (`oldLogin`), so the order of a deploy doesn't log anyone out. */
function moveOldLogin(): Promise<void> {
  const old = stored(OLD_TOKEN_KEY);
  if (!old) return Promise.resolve();
  moving ??= fetch("/api/v1/auth/session", { method: "POST", headers: { Authorization: `Bearer ${old}` } })
    .then((response) => {
      if (response.ok || response.status === 401) {
        setSignedIn(response.ok);
        moving = null;
      }
    })
    .catch(() => {});
  return moving;
}

/** The header for a login not yet moved into the cookie; empty once it is. */
export function oldLogin(): Record<string, string> {
  const old = stored(OLD_TOKEN_KEY);
  return old ? { Authorization: `Bearer ${old}` } : {};
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Calls /api/v1; the browser sends the login cookie. 401 sends you to the login page. */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  await moveOldLogin();
  // A form (a file upload) is sent as it is: the browser writes its content type.
  const form = init.body instanceof FormData;
  const response = await fetch(`/api/v1${path}`, {
    method: init.method ?? "GET",
    headers: { ...(form ? {} : { "Content-Type": "application/json" }), ...oldLogin() },
    body: init.body === undefined ? undefined : form ? (init.body as FormData) : JSON.stringify(init.body),
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && !path.startsWith("/auth/")) {
    setSignedIn(false);
    forgetUser();
    // Not in a component, so no router here; a full load also clears stale state.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/login";
  }
  if (!response.ok) {
    const detail = (data as { detail?: unknown }).detail;
    const message = typeof detail === "string" ? detail : Array.isArray(detail) ? detail.map((d) => d.msg).join(", ") : "";
    throw new ApiError(message || `Request failed (${response.status})`, response.status);
  }
  return data as T;
}

/** Uploads one file. */
export function upload<T>(path: string, file: File): Promise<T> {
  const body = new FormData();
  body.append("file", file);
  return api<T>(path, { method: "POST", body });
}

// --- Types matching the Django schemas ---

export interface User {
  id: number;
  name: string;
  email: string;
  photo_url: string;
  /** Of this installation: may edit the docs. */
  is_superuser: boolean;
}

/** "minimal" is a white header; the rest are the widget's color, with or without a pattern. */
export type WidgetBackground = "plain" | "minimal" | PatternName;
export type ColorMode = "light" | "dark" | "auto";

/** How the dashboard alerts the team: the organization's choice. */
export interface AlertSettings {
  alert_sound: SoundName;
  /** Percent. */
  alert_volume: number;
  alert_on: "person" | "all";
  /** Seconds between rings until the chat is read; 0 rings once. */
  alert_repeat: 0 | 30 | 60 | 120;
}

export interface Workspace extends AlertSettings {
  id: number;
  name: string;
  /** The workspace's name in dashboard URLs: /w/<slug>/inbox. */
  slug: string;
  public_key: string;
  website: string;
  color: string;
  /** The widget's header pattern, and light, dark or the visitor's own setting. */
  background: WidgetBackground;
  color_mode: ColorMode;
  logo_url: string;
  greeting: string;
  /** IANA name; rules read the local hour and weekday in it. */
  timezone: string;
  ai_enabled: boolean;
  ai_instructions: string;
  /** AI replies a day: to one visitor, and to all of them together. Past either, the chat goes to the team. */
  ai_replies_per_visitor: number;
  ai_replies_per_day: number;
  role: "owner" | "agent";
  unread_count: number;
  /** The organization has a model and its provider's key. */
  llm_ready: boolean;
  /** Chats our model still answers for free until the organization has a model of its own. */
  free_chats_left: number;
  is_organization_owner: boolean;
  /** The server has somewhere to store images. */
  uploads_enabled: boolean;
  /** Where the organization stands with its plan. */
  billing_state: BillingState;
  trial_days_left: number | null;
  /** Articles can have images and chats files: the organization connected its own bucket for them. */
  article_uploads_enabled: boolean;
}

export type ProviderId = "openai" | "anthropic" | "google" | "openrouter";

export interface LlmProvider {
  id: ProviderId;
  name: string;
  /** Where its keys are made. */
  keys_url: string;
  has_key: boolean;
  key_hint: string;
}

export interface LlmModel {
  id: string;
  name: string;
  /** Whether the picker offers it. Any other can be typed. */
  recommended: boolean;
  /** How it is priced next to the others offered; "" when the provider isn't sorted by price. */
  tier: "low" | "mid" | "high" | "";
}

export interface Organization extends AlertSettings {
  id: number;
  name: string;
  providers: LlmProvider[];
  llm_provider: ProviderId;
  llm_model: string;
  /** "" when there is no fallback. */
  fallback_provider: ProviderId | "";
  fallback_model: string;
  /** AI replies a day in all workspaces together. null: no limit. */
  ai_replies_per_day: number | null;
  llm_ready: boolean;
  free_chats_left: number;
  workspace_count: number;
}

/** The organization's own bucket. The key itself never comes back. */
export interface StorageSettings {
  connected: boolean;
  endpoint_url: string;
  region: string;
  bucket: string;
  key_hint: string;
  public_base_url: string;
  image_count: number;
  /** Files in chat messages. */
  file_count: number;
}

export interface KeyCheck {
  ok: boolean;
  message: string;
  label: string;
  usage: number | null;
  limit_remaining: number | null;
}

/** A named value about a visitor or a conversation, and who said so. */
export interface Attribute {
  key: string;
  value: string | number | boolean;
  source: "verified" | "agent" | "rule" | "host" | "visitor" | "ai";
}

export interface Visitor {
  id: number;
  name: string;
  email: string;
  /** The host site signed for this visitor's identity. */
  verified: boolean;
  /** Marked as spam: they can't chat. */
  blocked?: boolean;
  attributes: Attribute[];
  online: boolean;
  current_url: string;
  page_title: string;
  referrer: string;
  user_agent: string;
  first_seen: string;
  last_seen: string;
  conversation_id: number | null;
}

export interface Message {
  id: number;
  sender: "visitor" | "agent" | "bot" | "system";
  author_name: string;
  author_photo: string;
  body: string;
  a2ui: A2uiMessage[] | null;
  is_note: boolean;
  /** Label a host-site button attached (rules match on it). */
  intent: string;
  attachments: ChatFile[];
  /** A bot reply the visitor rated: 1 helpful, -1 not. */
  rating?: 1 | -1 | null;
  /** The host site wrote it (window.whileisleep.say) and the visitor replied to it. */
  from_page?: boolean;
  created_at: string;
}

export interface ConversationRow {
  id: number;
  status: "open" | "resolved" | "spam";
  unread: boolean;
  human_requested: boolean;
  /** A rule told the team about it, and nobody has opened it yet. */
  team_notified: boolean;
  tags: string[];
  attributes: Attribute[];
  assignee_id: number | null;
  last_message_at: string;
  preview: string;
  visitor: Visitor;
  /** With a search: the newest message that matched, cut around the match. */
  match?: { message_id: number; text: string } | null;
}

export interface ConversationDetail extends ConversationRow {
  messages: Message[];
}

export interface Article {
  id: number;
  title: string;
  body: string;
  published: boolean;
  /** Picked to show under the widget's greeting; at most three are. */
  suggested: boolean;
  /** The page it was imported from, if any. */
  source_url: string;
  updated_at: string;
}

export interface Tool {
  id: number;
  name: string;
  description: string;
  method: "GET" | "POST";
  url: string;
  input_schema: { type: "object"; properties?: Record<string, unknown>; required?: string[] };
  header_names: string[];
  /** Runs only after the visitor presses Yes. */
  confirm_first: boolean;
  enabled: boolean;
  /** Set when the tool comes from an MCP server, which defines it. */
  mcp_server_id: number | null;
  /** The server's own claim that the tool changes nothing. */
  read_only: boolean;
  /** An MCP tool whose definition changed since it was approved: not offered to the agent. */
  needs_review: boolean;
}

export interface McpServer {
  id: number;
  name: string;
  url: string;
  header_names: string[];
  enabled: boolean;
  tool_count: number;
  active_tool_count: number;
  last_synced_at: string | null;
  last_error: string;
}

/** Something a plugin asks an owner for. "choices" values have commas between them. */
export interface PluginField {
  name: string;
  label: string;
  kind: "text" | "secret" | "choice" | "choices" | "select";
  help: string;
  /** Shown where it catches the eye. Text between backticks is code. */
  tip: string;
  placeholder: string;
  options: { value: string; label: string }[];
  default: string;
  required: boolean;
}

/** One connection of a workspace to an outside service. */
export interface Connection {
  id: number;
  /** The account at the other end, as people call it. */
  account_name: string;
  settings: Record<string, string>;
  /** Names of the secrets that are saved; their values never come back. */
  secrets: string[];
  ready: boolean;
  /** Why it isn't working. */
  last_error: string;
}

export interface Integration<C extends Connection = Connection> {
  plugin: string;
  name: string;
  description: string;
  notice: string;
  /** An SVG, as text. */
  icon: string;
  /** The server has what the plugin needs. */
  available: boolean;
  missing_options: string[];
  /** Connecting opens the service's own page, instead of connect_fields. */
  has_page: boolean;
  /** A workspace may have several connections. */
  many: boolean;
  connections: C[];
}

export interface ConnectionDetail extends Connection {
  /** What the owner copies into the service. */
  shown: { label: string; value: string; secret: boolean; help: string }[];
}

export interface IntegrationDetail extends Integration<ConnectionDetail> {
  connect_fields: PluginField[];
  settings_fields: PluginField[];
  save_label: string;
  /** Owners see what was sent lately. */
  keeps_log: boolean;
}

/** An event sent to a connection, or on its way. */
export interface Delivery {
  id: number;
  event: string;
  status: "pending" | "sent" | "failed";
  attempts: number;
  detail: string;
  created_at: string;
  conversation_id: number;
}

export interface Rule {
  id: number;
  name: string;
  enabled: boolean;
  position: number;
  /** When it applies and what it does; see lib/rules.ts. */
  conditions: Condition;
  actions: Action[];
  match_count: number;
  last_matched_at: string | null;
}

export interface Playbook {
  id: number;
  title: string;
  when_to_use: string;
  instructions: string;
  enabled: boolean;
  updated_at: string;
}

/** A ready answer the team picks with / in the inbox. `body` is Markdown, like a message. */
export interface SavedReply {
  id: number;
  shortcut: string;
  body: string;
}

export interface Member {
  user_id: number;
  name: string;
  email: string;
  role: string;
  photo_url: string;
}
