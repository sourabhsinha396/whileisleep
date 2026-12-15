import { renderSurface } from "@/lib/a2ui/render";
import { applyMessages, type ActionEvent, type Surface } from "@/lib/a2ui/surface";
import { type ChatFile, fitted, isPicture } from "@/lib/chat-file";
import { inkOf, isBright, textOn } from "@/lib/contrast";
import { openLiveStream, throttle, type LiveStream } from "@/lib/live-stream";
import { isPattern, patternSvg } from "@/lib/patterns";
import { isAtEnd, stayAtEnd } from "@/lib/stay-at-end";
import { formatArticle } from "./article";
import { WidgetApi, type ChatMessage, type Identity, type Intent, type OpenOptions, type StreamEvent, type WidgetConfig } from "./api";
import { styles } from "./styles";
import { Composer, fileCard } from "./composer";
import { button, div } from "./dom";
import { continues, timeOf } from "./groups";
import { formatText } from "./text";
import { ago, peekOf, type Said } from "./peek";
import { chimeFor, playChime, unlockAudio } from "./sound";

const ICONS = {
  // Solid bubble, tilted a little so the launcher reads as friendly rather than a generic icon.
  chat: '<svg viewBox="0 0 24 24"><g transform="rotate(-12 12 12)"><path fill="currentColor" d="M5 3.5h14a3.5 3.5 0 0 1 3.5 3.5v8A3.5 3.5 0 0 1 19 18.5h-7.6l-4.9 3.7A.9.9 0 0 1 5 21.5v-3h0A3.5 3.5 0 0 1 1.5 15V7A3.5 3.5 0 0 1 5 3.5z"/><g fill="var(--od-color)"><circle cx="7.5" cy="11" r="1.35"/><circle cx="12" cy="11" r="1.35"/><circle cx="16.5" cy="11" r="1.35"/></g></g></svg>',
  restart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  chevronDown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
  book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  chevronRight: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" width="15" height="15"><path d="m15 6-6 6 6 6"/></svg>',
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 14V2"/><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/></svg>',
};

/** "Acme Store" -> "AS". */
function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

// Polling is the fallback for when the live stream is down.
const POLL_OPEN_MS = 2500;
const POLL_CLOSED_MS = 15000;
const TYPING_TIMEOUT_MS = 45000;
// The visitor's typing goes to the team at most this often; a teammate's shows this long.
const TYPING_SEND_MS = 3000;
const AGENT_TYPING_MS = 6000;

type Tab = "chat" | "help";
/** The greeting is shown like a message, but was never sent. */
type Shown = Omit<ChatMessage, "id" | "created_at"> & { id?: number; created_at?: string };

/** Buttons that answer the bot's question (apps/agent/choices.py on the server). */
function isChoices(surface: Surface): boolean {
  const root = surface.components.get("root");
  return root?.component === "Row" && root.variant === "choices";
}

/** The chat bubble and panel. All DOM lives in a shadow root on `host`. */
export class Widget {
  private root: ShadowRoot;
  private config!: WidgetConfig;
  private messages: ChatMessage[] = [];
  private lastId = 0;
  private seenId = 0;
  private open = false;
  private tab: Tab = "chat";
  private waitingForReply = 0;
  private humanRequested = false;
  // Surfaces whose buttons were used; they render disabled so they can't fire twice.
  private usedSurfaces = new Set<string>();
  private pollTimer?: ReturnType<typeof setTimeout>;
  // The live stream; while it is connected the widget doesn't poll.
  private stream?: LiveStream;
  private live = false;
  // What the AI is doing ("Searching the help center"), and a teammate typing.
  private botStatus = "";
  private agentTyping: { name: string; photo?: string; until: number } | null = null;
  private agentTypingTimer?: ReturnType<typeof setTimeout>;
  private sendTyping = throttle(() => this.api.typing().catch(() => {}), TYPING_SEND_MS);
  // Label from open(message, intent), sent with the next message unless the visitor clears the box.
  private pendingIntent?: Intent;
  private sending = false;
  private el: { [name: string]: HTMLElement } = {};
  private composer!: Composer;
  // The newest message already on screen; only later ones slide in.
  private shownId = 0;
  // The articles the team picked for an empty chat, fetched once.
  private suggested?: Promise<{ id: number; title: string }[]>;
  // What the host site said with say(); the server keeps it only when the visitor replies.
  private said?: Said;

  // Resolves once the panel is built; calls made before then wait for it.
  private ready: Promise<void>;
  private markReady!: () => void;

  constructor(
    private api: WidgetApi,
    private host: HTMLElement,
  ) {
    this.root = host.attachShadow({ mode: "open" });
    this.ready = new Promise((resolve) => (this.markReady = resolve));
  }

  async start() {
    this.config = await this.api.config();
    const session = await this.api.session();
    this.seenId = Number(readStored(this.api.key, "seen")) || 0;
    this.build();
    this.markReady();
    if (session.conversation_id) await this.poll(false, true);
    // Replies already in the chat when the page loads aren't news; only later ones ring.
    this.recordChimed(this.lastId);
    for (const type of ["pointerdown", "keydown"]) document.addEventListener(type, unlockAudio, { capture: true, passive: true });
    // Polls until the stream connects; the open stream also keeps the visitor online.
    this.schedulePoll();
    this.connect();
  }

  /** The panel alone, to look at in the dashboard: nothing is fetched, sent or kept. */
  showPreview(config: WidgetConfig, messages: ChatMessage[]) {
    this.config = config;
    this.messages = messages;
    this.lastId = this.shownId = messages[messages.length - 1]?.id ?? 0;
    this.build();
    this.root.querySelector(".od")!.classList.add("preview");
    this.open = true;
    this.el.panel.hidden = false;
    this.composer.refresh();
    this.renderBody(true);
  }

  /** (Re)opens the live stream, e.g. after identify() switched to another visitor. */
  private connect() {
    this.stream?.close();
    this.live = false;
    this.stream = openLiveStream({
      url: this.api.streamUrl,
      headers: () => this.api.streamHeaders(),
      // Anything newer than what we show is sent first, so nothing is lost across a reconnect.
      lastEventId: () => this.lastId,
      onEvent: (event) => this.onStreamEvent(event as StreamEvent),
      onLive: (live) => {
        this.live = live;
        if (live) clearTimeout(this.pollTimer);
        else this.schedulePoll();
      },
    });
  }

  private onStreamEvent({ event, data }: StreamEvent) {
    if (event === "message") {
      const before = this.lastId;
      this.merge([data.message]);
      if (this.lastId === before) return;
      this.chime([data.message]);
      if (this.open) this.markSeen();
      this.renderBadge();
    } else if (event === "conversation") {
      this.humanRequested = data.human_requested;
      return;
    } else if (event === "status") {
      this.botStatus = data.text;
      // A reply is on its way, even if this page didn't send the question.
      if (data.text && !this.waitingForReply) this.waitingForReply = Date.now();
    } else if (event === "typing" && data.sender === "agent") {
      this.agentTyping = { name: data.name, photo: data.photo, until: Date.now() + AGENT_TYPING_MS };
      clearTimeout(this.agentTypingTimer);
      this.agentTypingTimer = setTimeout(() => this.tab === "chat" && this.renderBody(), AGENT_TYPING_MS + 50);
    } else {
      return;
    }
    if (this.tab === "chat") this.renderBody();
  }

  // --- public API (window.whileisleep) ---

  /** Opens the chat; with `message`, types it in ready to send, or with `send` sends it for the
   * visitor. `intent` labels that message for the workspace's rules (e.g. {intent:
   * "exam_request", data: {exam_code: "SY0-401"}}). */
  async openWith(message?: string, intent?: Intent | null, options: OpenOptions = {}) {
    await this.ready;
    this.switchTab("chat");
    this.toggle(true);
    // Clicked again while the last one is being sent: that one is on its way.
    if (options.send && this.sending) return;
    if (message) this.composer.text = message;
    this.pendingIntent = message && intent?.intent ? intent : undefined;
    if (message && options.send && this.composer.ready) await this.send();
  }

  async close() {
    await this.ready;
    this.toggle(false);
  }

  /** The host site says something to the visitor, e.g. as they are about to leave: it shows
   * beside the closed launcher and in the chat. Kept only if they reply. The same words show
   * once per browser tab; nothing shows while the chat is open. */
  async say(text: string) {
    await this.ready;
    const body = String(text ?? "").trim().slice(0, SAID_MAX_CHARS);
    if (!body || this.open) return;
    const said = readSaid(this.api.key);
    if (said.includes(body)) return;
    writeSaid(this.api.key, [...said, body]);
    this.said = { body, at: Date.now(), seen: false, dismissed: false };
    if (this.tab === "chat") this.renderBody();
    this.renderBadge();
  }

  /** Hides the bubble entirely, e.g. on pages where it would cover the work. */
  setHidden(hidden: boolean) {
    this.host.style.display = hidden ? "none" : "";
    if (hidden && this.open) this.close();
  }

  async identify(details: Identity) {
    await this.ready;
    const before = this.api.token;
    const session = await this.api.session(details);
    if (this.api.token !== before) {
      // Now a different visitor (the signed-in user's own record): show their chat.
      this.clearLocal();
      if (session.conversation_id) await this.poll(false, true);
      this.recordChimed(this.lastId);
      this.renderBody();
      this.renderBadge();
      this.connect();
    }
  }

  /** Forgets this visitor (call on sign-out) so the next person here starts a new chat. */
  async reset() {
    await this.ready;
    this.api.forget();
    this.clearLocal();
    this.composer.clear();
    await this.api.session();
    this.renderBody();
    this.renderBadge();
    this.connect();
  }

  /** Clears the chat and starts a new conversation as the same visitor.
   * The old conversation stays in the team's inbox. */
  async restart() {
    await this.ready;
    this.el.error.textContent = "";
    try {
      await this.api.restart();
    } catch (error) {
      this.el.error.textContent = `Couldn't start a new chat: ${(error as Error).message}`;
      return;
    }
    this.clearLocal();
    this.composer.clear();
    this.pendingIntent = undefined;
    this.switchTab("chat");
    this.renderBadge();
  }

  private clearLocal() {
    writeStored(this.api.key, "seen", "");
    this.messages = [];
    this.lastId = this.seenId = this.shownId = 0;
    this.humanRequested = false;
    this.said = undefined;
    this.waitingForReply = 0;
    this.botStatus = "";
    this.agentTyping = null;
    this.usedSurfaces.clear();
  }

  toggle(force?: boolean) {
    this.open = force ?? !this.open;
    this.el.panel.hidden = !this.open;
    this.el.launcher.innerHTML = this.open ? ICONS.chevronDown : ICONS.chat;
    this.el.launcher.setAttribute("aria-label", this.open ? "Close chat" : "Open chat");
    if (this.open) {
      this.markSeen();
      this.renderBody(true);
      if (!this.live) this.poll(true);
      this.composer.refresh();
      this.composer.focus();
    }
    this.renderBadge();
  }


  // --- building ---

  private build() {
    const style = document.createElement("style");
    style.textContent = styles;
    const wrap = document.createElement("div");
    wrap.className = "od";
    const color = /^#[0-9a-f]{3,8}$/i.test(this.config.color) ? this.config.color : "#2563eb";
    wrap.classList.toggle("bright", isBright(color));
    wrap.classList.toggle("minimal", this.config.background === "minimal");
    this.applyMode(wrap);
    wrap.style.setProperty("--od-color", color);
    wrap.style.setProperty("--od-on", textOn(color));
    wrap.style.setProperty("--od-ink", inkOf(color));

    const launcher = button("launcher", "", () => this.toggle());
    launcher.innerHTML = ICONS.chat;
    launcher.setAttribute("aria-label", "Open chat");

    const panel = div("panel");
    panel.hidden = true;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", `Chat with ${this.config.name}`);

    const head = div("head");
    if (isPattern(this.config.background)) head.innerHTML = patternSvg(this.config.background, "od-pattern");
    const headRow = div("head-row");
    const faces = this.faces();
    const restart = button("icon-btn", "", () => {
      if (confirm("Start a new chat? This conversation will be cleared from this window.")) this.restart();
    });
    restart.innerHTML = ICONS.restart;
    restart.setAttribute("aria-label", "Start a new chat");
    restart.title = "Start a new chat";
    const close = button("icon-btn", "", () => this.toggle(false));
    close.innerHTML = ICONS.close;
    close.setAttribute("aria-label", "Close chat");
    headRow.append(restart, faces, close);

    const tabs = div("tabs");
    tabs.setAttribute("role", "tablist");
    for (const [id, label, icon] of [["chat", "Chat", ICONS.chat], ["help", "Help", ICONS.book]] as const) {
      const tab = button("", "", () => this.switchTab(id));
      tab.innerHTML = icon;
      tab.append(label);
      tab.setAttribute("role", "tab");
      tab.dataset.tab = id;
      tabs.appendChild(tab);
    }
    head.append(headRow, this.title(), tabs);

    const body = div("body");
    body.setAttribute("aria-live", "polite");
    const error = div("error");
    this.composer = new Composer({
      maxLength: this.config.max_message_length || 500,
      uploads: !!this.config.uploads_enabled,
      upload: (file) => this.api.upload(file),
      onSend: () => this.send(),
      onInput: (text) => {
        if (!text.trim()) this.pendingIntent = undefined;
        else this.sendTyping();
      },
      onError: (message) => (this.el.error.textContent = message),
    });
    const compose = this.composer.el;
    const powered = div("powered");
    powered.append("Powered by ");
    const poweredLink = document.createElement("a");
    poweredLink.href = "https://whileisleep.chat";
    poweredLink.target = "_blank";
    poweredLink.rel = "noopener";
    poweredLink.textContent = "whileisleep";
    powered.append(poweredLink);

    const drop = div("drop");
    drop.textContent = "Drop files to send";
    drop.hidden = true;
    panel.append(head, body, error, compose);
    if (this.config.branding !== false) panel.append(powered);
    panel.append(drop);
    if (this.config.uploads_enabled) this.takeDrops(panel, drop);
    const peek = div("peek");
    peek.hidden = true;
    wrap.append(peek, launcher, panel);
    this.root.append(style, wrap);
    this.el = { launcher, panel, tabs, body, error, compose, restart, peek };
    stayAtEnd(body);
    this.switchTab("chat");
  }

  /** Light, dark, or whichever the visitor's device is set to, also when that changes. */
  private applyMode(wrap: HTMLElement) {
    const mode = this.config.color_mode;
    if (mode !== "auto") {
      wrap.classList.toggle("dark", mode === "dark");
      return;
    }
    const device = window.matchMedia("(prefers-color-scheme: dark)");
    const follow = () => wrap.classList.toggle("dark", device.matches);
    device.addEventListener("change", follow);
    follow();
  }

  /** The workspace's logo, with the photos of a few teammates tucked behind it. */
  private faces(): HTMLElement {
    const faces = div("faces");
    faces.setAttribute("aria-hidden", "true");
    const team = div("team");
    team.textContent = initialsOf(this.config.name);
    if (this.config.logo_url) team.appendChild(picture(this.config.logo_url));
    const dot = document.createElement("span");
    dot.className = "dot";
    team.appendChild(dot);
    faces.appendChild(team);
    for (const { name, photo_url } of this.config.team ?? []) {
      const face = div("face");
      face.title = name;
      const photo = picture(photo_url);
      // No initials under this one: without its photo there is nothing to show.
      photo.addEventListener("error", () => face.remove());
      face.appendChild(photo);
      faces.appendChild(face);
    }
    return faces;
  }

  /** Files dragged over the panel are sent from the chat. */
  private takeDrops(panel: HTMLElement, drop: HTMLElement) {
    panel.addEventListener("dragover", (e) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      drop.hidden = false;
    });
    panel.addEventListener("dragleave", (e) => {
      if (!panel.contains(e.relatedTarget as Node)) drop.hidden = true;
    });
    panel.addEventListener("drop", (e) => {
      drop.hidden = true;
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (!files.length) return;
      e.preventDefault();
      this.switchTab("chat");
      this.composer.add(files);
    });
  }

  private switchTab(tab: Tab) {
    this.tab = tab;
    for (const node of Array.from(this.el.tabs.children) as HTMLElement[]) {
      node.setAttribute("aria-selected", String(node.dataset.tab === tab));
    }
    this.el.compose.hidden = tab !== "chat";
    if (tab === "chat") this.composer.refresh();
    this.renderBody(true);
  }

  // --- chat ---

  private async send() {
    const { composer } = this;
    const { text, files, restore } = composer.take();
    this.el.error.textContent = "";
    composer.setBusy(true);
    this.sending = true;
    try {
      const data = await this.api.send(text, this.pendingIntent, files.map((file) => file.id), this.said?.body);
      this.pendingIntent = undefined;
      // Kept now, and back from the server as a message like the others.
      this.said = undefined;
      this.humanRequested = data.human_requested;
      this.merge(data.messages);
      if (this.config.ai_enabled && !this.humanRequested && !data.messages.some((m) => m.sender !== "visitor")) {
        this.waitingForReply = Date.now();
      }
      this.renderBody(true);
      if (!this.live) this.poll(true);
    } catch (error) {
      restore();
      this.el.error.textContent = `Couldn't send: ${(error as Error).message}`;
    } finally {
      this.sending = false;
      composer.setBusy(false);
    }
  }

  private merge(incoming: ChatMessage[]) {
    for (const message of incoming) {
      if (message.id <= this.lastId) continue;
      this.messages.push(message);
      this.lastId = message.id;
      // The kept copy of what say() showed, maybe by the live stream before the send returns.
      if (message.from_page && message.body === this.said?.body) this.said = undefined;
      if (message.sender !== "visitor") {
        // The reply is here: no more dots, status or "is typing".
        this.waitingForReply = 0;
        this.botStatus = "";
        this.agentTyping = null;
      }
    }
  }

  private async poll(reschedule: boolean, quiet = false) {
    try {
      const data = await this.api.messages(this.lastId);
      this.humanRequested = data.human_requested;
      const before = this.lastId;
      this.merge(data.messages);
      if (!quiet) this.chime(data.messages);
      if (this.open) this.markSeen();
      if (this.lastId !== before && this.tab === "chat") this.renderBody();
      this.renderBadge();
    } catch {
      /* offline or server restarting: try again next tick */
    }
    if (reschedule) this.schedulePoll();
  }

  private schedulePoll() {
    clearTimeout(this.pollTimer);
    if (this.live) return;
    this.pollTimer = setTimeout(() => this.poll(true), this.open ? POLL_OPEN_MS : POLL_CLOSED_MS);
  }

  private markSeen() {
    if (this.said) this.said.seen = true;
    this.seenId = this.lastId;
    writeStored(this.api.key, "seen", String(this.seenId));
  }

  /** A soft tone when a reply lands while the visitor is on another tab. */
  private chime(incoming: ChatMessage[]) {
    const id = chimeFor(incoming, document.hidden, Number(readStored(this.api.key, "chimed")) || 0);
    if (!id) return;
    this.recordChimed(id);
    playChime();
  }

  private recordChimed(id: number) {
    if (id > (Number(readStored(this.api.key, "chimed")) || 0)) writeStored(this.api.key, "chimed", String(id));
  }

  /** The count on the launcher, and the newest unread message beside it (only that one). */
  private renderBadge() {
    this.el.launcher.querySelector(".badge")?.remove();
    const unread =
      this.messages.filter((m) => m.id > this.seenId && m.sender !== "visitor").length + (this.said && !this.said.seen ? 1 : 0);
    if (!this.open && unread) {
      const badge = div("badge");
      badge.textContent = String(unread);
      this.el.launcher.appendChild(badge);
    }
    this.renderPeek();
  }

  private renderPeek() {
    const node = this.el.peek;
    const dismissed = Number(readStored(this.api.key, "peeked")) || 0;
    const peek = this.open ? null : peekOf(this.messages, this.seenId, dismissed, this.said);
    node.replaceChildren();
    node.hidden = !peek;
    if (!peek) return;
    const { message, said } = peek;
    const name = message?.author_name || this.config.name;
    // The button lies under the words, not around them: a link can't be inside a button.
    const card = div("peek-card");
    const open = button("peek-open", "", () => this.toggle(true));
    open.setAttribute("aria-label", `Open chat: new message from ${name}`);
    const text = div("peek-text");
    const body = div("peek-body");
    const words = said ? said.body : message.body;
    if (words) body.append(...formatText(words, this.config.website || undefined));
    else if (message) body.textContent = fileLabel(message);
    const meta = div("peek-meta");
    meta.textContent = `${name} · ${ago(said ? said.at : Date.parse(message.created_at))}`;
    text.append(body, meta);
    card.append(open, said || message.sender === "bot" ? this.avatar("bot") : this.avatar(message.sender, message.author_name, message.author_photo), text);
    const close = button("peek-close", "", () => {
      if (said) said.dismissed = true;
      else writeStored(this.api.key, "peeked", String(message.id));
      this.renderPeek();
    });
    close.innerHTML = ICONS.close;
    close.setAttribute("aria-label", "Dismiss");
    node.append(card, close);
  }

  private async onAction(event: ActionEvent) {
    const choosing = event.name === "choose";
    if (choosing && this.usedSurfaces.has(event.surfaceId)) return; // a second, quick press
    this.usedSurfaces.add(event.surfaceId);
    this.el.error.textContent = "";
    if (choosing) {
      // Its words go out as a message: a reply is coming, as after sending one.
      if (this.config.ai_enabled && !this.humanRequested) this.waitingForReply = Date.now();
      this.renderBody(true);
    }
    try {
      const result = await this.api.action(event);
      if (result.article) {
        this.switchTab("help");
        this.showArticle(result.article);
        return;
      }
      await this.poll(false);
      this.renderBody(choosing);
    } catch (error) {
      this.usedSurfaces.delete(event.surfaceId);
      if (choosing) this.waitingForReply = 0;
      this.el.error.textContent = (error as Error).message;
      this.renderBody();
    }
  }

  /** `down` goes to the newest message. Otherwise someone reading further up stays there. */
  private renderBody(down = false) {
    this.el.restart.hidden = this.messages.length === 0;
    if (this.tab === "help") return this.renderHelp();
    const body = this.el.body;
    const at = body.scrollTop;
    const atEnd = isAtEnd(body);
    body.replaceChildren();
    body.appendChild(this.renderMessage({ sender: "bot", body: this.config.greeting, author_name: "", a2ui: null }));
    if (!this.messages.length) body.appendChild(this.starters());
    this.messages.forEach((message, i) => {
      const row = this.renderMessage(message, this.messages[i - 1], this.messages[i + 1]);
      if (message.id > this.shownId) row.classList.add("new");
      body.appendChild(row);
    });
    this.shownId = this.lastId;
    if (this.said) {
      const at = new Date(this.said.at).toISOString();
      body.appendChild(this.renderMessage({ sender: "bot", body: this.said.body, author_name: "", a2ui: null, created_at: at }, this.messages.at(-1)));
    }
    const activity = this.activity();
    if (activity) body.appendChild(activity);
    body.scrollTop = down || atEnd ? body.scrollHeight : at;
  }

  /** Under the greeting of an empty chat: the articles the team picked, if it picked any. */
  private starters(): HTMLElement {
    const articles = div("starters");
    this.suggested ??= this.api.suggested().catch(() => []);
    this.suggested.then((rows) => {
      if (!rows.length) return;
      const label = div("starters-label");
      label.textContent = "Suggested articles";
      const list = div("articles");
      for (const row of rows) {
        const item = button("article-row", "", () => {
          this.switchTab("help");
          this.api.article(row.id).then((a) => this.showArticle(a)).catch(() => {});
        });
        const txt = div("txt");
        const strong = document.createElement("strong");
        strong.textContent = row.title;
        txt.appendChild(strong);
        item.appendChild(txt);
        item.insertAdjacentHTML("beforeend", ICONS.chevronRight);
        list.appendChild(item);
      }
      articles.replaceChildren(label, list);
    });
    return articles;
  }

  /** Under the faces: the workspace's name, and who answers. */
  private title(): HTMLElement {
    const title = div("head-title");
    const name = document.createElement("strong");
    name.textContent = this.config.name;
    const status = div("head-status");
    if (this.config.ai_enabled) {
      const live = document.createElement("span");
      live.className = "live";
      status.appendChild(live);
    }
    status.append(this.answeredBy());
    title.append(name, status);
    return title;
  }

  /** "Questions? Chat with us.", or with no AI, who on the team replies. */
  private answeredBy(): string {
    if (this.config.ai_enabled) return "Questions? Chat with us.";
    const names = (this.config.team ?? []).map((m) => m.name.trim().split(/\s+/)[0]).filter(Boolean);
    if (!names.length) return "The team replies here";
    if (names.length === 1) return `${names[0]} replies here`;
    return `${names.slice(0, -1).join(", ")} and ${names.at(-1)} reply here`;
  }

  /** Dots while a reply is coming: the AI's current step, or a teammate typing. */
  private activity(): HTMLElement | null {
    const teammate = this.agentTyping && this.agentTyping.until > Date.now() ? this.agentTyping : null;
    const waiting = this.waitingForReply && Date.now() - this.waitingForReply < TYPING_TIMEOUT_MS;
    if (!teammate && !this.botStatus && !waiting) return null;
    const label = teammate && !this.botStatus ? `${teammate.name || this.config.name} is typing` : this.botStatus;
    const row = div("msg");
    const main = div("msg-main");
    const dots = div("bubble typing");
    dots.innerHTML = "<span></span><span></span><span></span>";
    dots.setAttribute("aria-label", label || "Assistant is typing");
    main.appendChild(dots);
    if (label) {
      const line = div("activity");
      line.textContent = label;
      main.appendChild(line);
    }
    row.append(teammate && !this.botStatus ? this.avatar("agent", teammate.name, teammate.photo) : this.avatar("bot"), main);
    return row;
  }

  private renderMessage(message: Shown, previous?: ChatMessage, next?: ChatMessage): HTMLElement {
    if (message.sender === "system") {
      const node = div("system");
      const pill = document.createElement("span");
      pill.textContent = message.body;
      node.appendChild(pill);
      return node;
    }
    const mine = message.sender === "visitor";
    const first = !continues(previous, message);
    const last = !next || !continues(message, next);
    const row = div(`msg${mine ? " me" : ""}${first ? " first" : ""}${last ? " last" : ""}`);
    const node = div("msg-main");
    // One avatar for what one person said in a row.
    if (!mine) row.appendChild(last ? this.avatar(message.sender, message.author_name, message.author_photo) : div("av none"));
    row.appendChild(node);
    if (first) {
      const who = div("who");
      if (mine) {
        who.textContent = "You";
      } else {
        who.textContent = message.author_name || this.config.name;
      }
      if (message.created_at) {
        const time = document.createElement("time");
        time.dateTime = message.created_at;
        time.textContent = timeOf(message.created_at);
        who.append(time);
      }
      node.appendChild(who);
    }
    if (message.body) {
      const bubble = div("bubble");
      bubble.append(...formatText(message.body, this.config.website || undefined, mine));
      node.appendChild(bubble);
    }
    for (const file of message.attachments ?? []) node.appendChild(isPicture(file) ? this.photo(file) : fileCard(file));
    if (message.a2ui?.length) {
      for (const surface of applyMessages(message.a2ui).values()) {
        const used = this.usedSurfaces.has(surface.surfaceId);
        // Choices go away once the question is answered.
        if (isChoices(surface) && (used || this.answered(message))) continue;
        node.appendChild(
          renderSurface(surface, {
            disabled: used || !!message.form_submitted,
            onAction: (event) => this.onAction(event),
          }),
        );
      }
    }
    // The AI's latest answer, while it is the last word, can be rated.
    if (message.sender === "bot" && !message.from_page && message.id && message.id === this.messages.at(-1)?.id) {
      node.appendChild(this.ratingRow(message as ChatMessage));
    }
    return row;
  }

  /** "Did this help?" with thumbs up and down; pressing the chosen one again takes it back. */
  private ratingRow(message: ChatMessage): HTMLElement {
    const row = div("rate");
    const label = document.createElement("span");
    label.textContent = message.rating ? "Thanks for letting us know" : "Did this help?";
    row.appendChild(label);
    for (const [value, name, icon] of [
      [1, "Helpful", ICONS.up],
      [-1, "Not helpful", ICONS.down],
    ] as const) {
      const press = button("", "", () => this.rate(message, value));
      press.innerHTML = icon;
      press.title = name;
      press.setAttribute("aria-label", name);
      press.setAttribute("aria-pressed", String(message.rating === value));
      row.appendChild(press);
    }
    return row;
  }

  private async rate(message: ChatMessage, value: 1 | -1) {
    const before = message.rating ?? null;
    message.rating = before === value ? null : value;
    this.renderBody();
    try {
      await this.api.rate(message.id, message.rating);
    } catch {
      message.rating = before;
      this.renderBody();
    }
  }

  /** Whether the visitor or a teammate has written since. The server refuses a choice then too. */
  private answered(message: Shown): boolean {
    return this.messages.some((m) => m.id > (message.id ?? 0) && (m.sender === "visitor" || m.sender === "agent"));
  }

  /** A picture someone sent; opens full size. A site's own rules may block images from
   * elsewhere, and then it shows as a file. */
  private photo(file: ChatFile): HTMLElement {
    const a = document.createElement("a");
    a.className = "photo";
    a.href = file.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    const img = document.createElement("img");
    img.alt = file.name;
    img.referrerPolicy = "no-referrer";
    Object.assign(img, fitted(file.width!, file.height!, 220, 220));
    img.addEventListener("error", () => a.replaceWith(fileCard(file)));
    img.src = file.url;
    a.appendChild(img);
    return a;
  }

  /** The workspace's logo (or initials) for the AI agent, a photo or initials for a teammate. */
  private avatar(sender: ChatMessage["sender"], author = "", photo = ""): HTMLElement {
    const av = div("av");
    if (sender === "bot") {
      av.classList.add("brand");
      av.textContent = initialsOf(this.config.name);
      if (this.config.logo_url) av.appendChild(picture(this.config.logo_url));
      av.setAttribute("role", "img");
      av.setAttribute("aria-label", "AI assistant");
    } else {
      av.setAttribute("aria-hidden", "true");
      av.textContent = initialsOf(author || this.config.name);
      if (photo) av.appendChild(picture(photo));
    }
    return av;
  }

  // --- help center ---

  private renderHelp(query = "") {
    const body = this.el.body;
    body.replaceChildren();
    const search = document.createElement("input");
    search.className = "search";
    search.placeholder = "Search help articles";
    search.setAttribute("aria-label", "Search help articles");
    search.value = query;
    const searchWrap = div("search-wrap");
    searchWrap.innerHTML = ICONS.search;
    searchWrap.appendChild(search);
    const list = div("articles");
    const empty = div("empty");
    body.append(searchWrap, list, empty);
    let timer: ReturnType<typeof setTimeout>;
    const load = async (q: string) => {
      const rows = await this.api.articles(q).catch(() => []);
      list.replaceChildren();
      empty.textContent = rows.length ? "" : q ? "No articles match." : "No articles yet.";
      for (const row of rows) {
        const item = button("article-row", "", () => this.api.article(row.id).then((a) => this.showArticle(a)));
        const txt = div("txt");
        const strong = document.createElement("strong");
        strong.textContent = row.title;
        const excerpt = document.createElement("span");
        excerpt.textContent = row.excerpt;
        txt.append(strong, excerpt);
        item.appendChild(txt);
        item.insertAdjacentHTML("beforeend", ICONS.chevronRight);
        list.appendChild(item);
      }
    };
    search.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => load(search.value), 250);
    });
    load(query);
  }

  private showArticle(article: { title: string; body: string }) {
    const body = this.el.body;
    body.replaceChildren();
    const back = button("back", "", () => this.renderHelp());
    back.innerHTML = ICONS.back;
    back.append("All articles");
    const wrap = div("article");
    const h = document.createElement("h3");
    h.textContent = article.title;
    wrap.append(h, ...formatArticle(article.body, this.config.website || undefined));
    body.append(back, wrap);
    body.scrollTop = 0;
  }
}

/** Covers the initials under it, which show again if it can't load (a site's own rules may
 * block images from elsewhere). */
function picture(src: string): HTMLImageElement {
  const img = document.createElement("img");
  img.className = "pic";
  img.alt = "";
  img.addEventListener("error", () => img.remove());
  img.src = src;
  return img;
}

const SAID_MAX_CHARS = 500;

/** "Sent a picture" for a message that is only files. */
function fileLabel(message: ChatMessage): string {
  const files = message.attachments ?? [];
  if (!files.length) return "New message";
  return files.every(isPicture) ? "Sent a picture" : "Sent a file";
}

/** What say() already showed in this browser tab, so the same words don't nag twice. */
function readSaid(key: string): string[] {
  try {
    const said = JSON.parse(sessionStorage.getItem(`whileisleep:${key}:said`) ?? "[]");
    return Array.isArray(said) ? said : [];
  } catch {
    return [];
  }
}

function writeSaid(key: string, said: string[]) {
  try {
    sessionStorage.setItem(`whileisleep:${key}:said`, JSON.stringify(said.slice(-20)));
  } catch {
    /* ignore */
  }
}

function readStored(key: string, name: string): string {
  try {
    return localStorage.getItem(`whileisleep:${key}:${name}`) ?? "";
  } catch {
    return "";
  }
}

function writeStored(key: string, name: string, value: string) {
  try {
    localStorage.setItem(`whileisleep:${key}:${name}`, value);
  } catch {
    /* ignore */
  }
}
