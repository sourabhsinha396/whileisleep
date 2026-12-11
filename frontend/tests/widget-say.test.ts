// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WidgetApi, type ChatMessage } from "@/widget/api";
import { ago, peekOf } from "@/widget/peek";
import { Widget } from "@/widget/widget";

const BASE = "https://chat.example.com/api/v1/widget/ws_1";
const SAID = "Leaving already? We can help you pick a plan.";

function message(id: number, sender: ChatMessage["sender"], body: string, created_at = "2026-11-23T10:00:00Z"): ChatMessage {
  return { id, sender, body, author_name: sender === "agent" ? "Sam" : "", a2ui: null, created_at };
}

/** The widget's API, answering with `history` and recording what was sent. */
function fakeServer(history: ChatMessage[] = []) {
  const sent: Record<string, unknown>[] = [];
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const path = url.replace(BASE, "").split("?")[0];
      if (path === "/config") return json({ name: "Acme", website: "", color: "#2563eb", logo_url: "", greeting: "Hi!", ai_enabled: false, max_message_length: 500 });
      if (path === "/session") return json({ token: "vt_1", visitor_id: 1, conversation_id: history.length ? 5 : null, last_message_id: null });
      if (path === "/messages" && init.method === "POST") {
        const body = JSON.parse(String(init.body));
        sent.push(body);
        const kept = body.said ? [{ ...message(20, "bot", body.said), from_page: true }] : [];
        return json({ conversation_id: 5, human_requested: false, messages: [...kept, message(21, "visitor", body.body)] });
      }
      if (path === "/messages") return json({ conversation_id: 5, human_requested: false, messages: history });
      if (path === "/stream") return new Response("{}", { status: 503 });
      return json([]);
    }),
  );
  return { sent };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

async function startWidget() {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const widget = new Widget(new WidgetApi("https://chat.example.com", "ws_1"), host);
  await widget.start();
  await settle();
  const root = host.shadowRoot!;
  const peek = () => root.querySelector<HTMLElement>(".peek")!;
  return {
    widget,
    root,
    peek,
    peekText: () => (peek().hidden ? "" : peek().querySelector(".peek-body")!.textContent),
    badge: () => root.querySelector(".badge")?.textContent ?? "",
  };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  document.body.innerHTML = "";
});
afterEach(() => vi.unstubAllGlobals());

describe("the pop-up beside the launcher", () => {
  it("shows only the newest unread message, and the count of all", async () => {
    fakeServer([message(1, "visitor", "Hi"), message(2, "agent", "Hello there"), message(3, "agent", "Still there?")]);
    const { peekText, badge, peek } = await startWidget();

    expect(badge()).toBe("2");
    expect(peekText()).toBe("Still there?");
    expect(peek().querySelectorAll(".peek-card")).toHaveLength(1);
    expect(peek().querySelector(".peek-meta")!.textContent).toMatch(/^Sam · /);
  });

  it("goes when the chat opens, and stays gone once seen", async () => {
    fakeServer([message(2, "agent", "Hello there")]);
    const { widget, peek } = await startWidget();

    peek().querySelector<HTMLElement>(".peek-open")!.click();
    expect(peek().hidden).toBe(true);
    widget.toggle(false);
    expect(peek().hidden).toBe(true);
  });

  it("can be dismissed, keeping the count", async () => {
    fakeServer([message(2, "agent", "Hello there")]);
    const { peek, badge } = await startWidget();

    peek().querySelector<HTMLElement>(".peek-close")!.click();

    expect(peek().hidden).toBe(true);
    expect(badge()).toBe("1");
    expect(localStorage.getItem("whileisleep:ws_1:peeked")).toBe("2");
  });

  it("isn't there with nothing unread", async () => {
    fakeServer([message(1, "visitor", "Hi")]);
    const { peek, badge } = await startWidget();
    expect(peek().hidden).toBe(true);
    expect(badge()).toBe("");
  });
});

describe("whileisleep.say()", () => {
  it("pops up from the workspace, counts as unread, and shows in the chat", async () => {
    fakeServer();
    const { widget, root, peekText, badge, peek } = await startWidget();

    await widget.say(SAID);

    expect(peekText()).toBe(SAID);
    expect(peek().querySelector(".peek-meta")!.textContent).toMatch(/^Acme · now$/);
    expect(badge()).toBe("1");
    expect(root.querySelector(".body")!.textContent).toContain(SAID);
  });

  it("can have a link, which opens the page and not the chat", async () => {
    fakeServer();
    const { widget, peek, peekText } = await startWidget();

    await widget.say("[Compare our plans](https://example.com/pricing) first.");

    expect(peekText()).toBe("Compare our plans first.");
    const link = peek().querySelector<HTMLAnchorElement>(".peek-body a")!;
    expect(link.href).toBe("https://example.com/pricing");
    expect(link.target).toBe("_blank");
    expect(link.closest("button")).toBeNull();
    link.addEventListener("click", (event) => event.preventDefault());
    link.click();
    expect(peek().hidden).toBe(false);
  });

  it("is sent with the visitor's reply, then comes back as a kept message", async () => {
    const server = fakeServer();
    const { widget, root } = await startWidget();
    await widget.say(SAID);
    widget.toggle(true);

    const box = root.querySelector("textarea")!;
    box.value = "Yes please";
    box.dispatchEvent(new Event("input"));
    root.querySelector<HTMLButtonElement>(".send")!.click();
    await settle();

    expect(server.sent).toEqual([expect.objectContaining({ body: "Yes please", said: SAID })]);
    const text = root.querySelector(".body")!.textContent!;
    expect(text.split(SAID)).toHaveLength(2); // once, not the local copy and the kept one
  });

  it("shows once when the kept copy arrives (e.g. by the live stream) first, and can't be rated", async () => {
    fakeServer();
    const { widget, root } = await startWidget();
    await widget.say(SAID);
    widget.toggle(true);

    (widget as unknown as { merge(rows: ChatMessage[]): void }).merge([{ ...message(20, "bot", SAID), from_page: true }]);
    (widget as unknown as { renderBody(): void }).renderBody();

    expect(root.querySelector(".body")!.textContent!.split(SAID)).toHaveLength(2);
    expect(root.querySelector(".rate")).toBeNull();
  });

  it("sends nothing until the visitor replies", async () => {
    const server = fakeServer();
    const { widget } = await startWidget();
    await widget.say(SAID);
    await settle();
    expect(server.sent).toEqual([]);
  });

  it("says the same words once per tab, and a new one replaces the old", async () => {
    fakeServer();
    const { widget, peekText, peek } = await startWidget();

    await widget.say(SAID);
    peek().querySelector<HTMLElement>(".peek-close")!.click();
    await widget.say(SAID);
    expect(peek().hidden).toBe(true);

    await widget.say("Free shipping today");
    expect(peekText()).toBe("Free shipping today");
  });

  it("stays quiet while the chat is open, and ignores empty text", async () => {
    fakeServer();
    const { widget, badge } = await startWidget();
    await widget.say("   ");
    expect(badge()).toBe("");

    widget.toggle(true);
    await widget.say(SAID);
    widget.toggle(false);
    expect(badge()).toBe("");
  });
});

describe("peekOf", () => {
  const said = (at: number) => ({ body: SAID, at, seen: false, dismissed: false });

  it("picks the newer of the site's words and the chat's", () => {
    const reply = message(4, "agent", "Hi", "2026-11-23T10:00:00Z");
    expect(peekOf([reply], 0, 0, said(Date.parse("2026-11-23T10:05:00Z")))?.said?.body).toBe(SAID);
    expect(peekOf([reply], 0, 0, said(Date.parse("2026-11-23T09:55:00Z")))?.message?.id).toBe(4);
  });

  it("skips the visitor's own, seen and dismissed messages", () => {
    const rows = [message(1, "agent", "Old"), message(2, "visitor", "Mine")];
    expect(peekOf(rows, 1, 0)).toBeNull();
    expect(peekOf(rows, 0, 1)).toBeNull();
    expect(peekOf(rows, 0, 0)?.message?.id).toBe(1);
  });
});

it("ago is short", () => {
  const now = Date.parse("2026-11-23T12:00:00Z");
  expect(ago(now - 20_000, now)).toBe("now");
  expect(ago(now - 52 * 60_000, now)).toBe("52m");
  expect(ago(now - 3 * 3_600_000, now)).toBe("3h");
  expect(ago(now - 50 * 3_600_000, now)).toBe("2d");
});
