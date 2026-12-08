// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WidgetApi } from "@/widget/api";
import { Widget } from "@/widget/widget";

const BASE = "https://chat.example.com/api/v1/widget/ws_1";

/** The widget's API, with a live stream the test writes to. */
function fakeServer({ streamStatus = 200, logo = "", actionStatus = 200 } = {}) {
  const calls: { method: string; path: string; headers: Record<string, string> }[] = [];
  const actions: { name: string; surfaceId: string; context: unknown }[] = [];
  const ratings: { path: string; rating: number | null }[] = [];
  const encoder = new TextEncoder();
  let stream: ReadableStreamDefaultController<Uint8Array> | null = null;
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const path = url.replace(BASE, "").split("?")[0];
      calls.push({ method: init.method ?? "GET", path, headers: (init.headers ?? {}) as Record<string, string> });
      if (path === "/config") return json({ name: "Acme", website: "", color: "#2563eb", logo_url: logo, greeting: "Hi!", ai_enabled: true, max_message_length: 500 });
      if (path === "/session") return json({ token: "vt_1", visitor_id: 1, conversation_id: 5, last_message_id: 10 });
      if (path === "/messages") {
        return json({ conversation_id: 5, human_requested: false, messages: [message(10, "visitor", "Where is my order?")] });
      }
      if (path === "/actions") {
        actions.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify({ detail: "Too quick." }), { status: actionStatus });
      }
      if (path === "/typing") return json({ ok: true });
      if (path.endsWith("/rating")) {
        ratings.push({ path, rating: JSON.parse(String(init.body)).rating });
        return json({ ok: true });
      }
      if (path === "/stream") {
        if (streamStatus !== 200) return new Response("{}", { status: streamStatus });
        return new Response(new ReadableStream({ start: (c) => void (stream = c) }), { status: 200 });
      }
      return new Response("{}", { status: 404 });
    }),
  );
  return {
    calls,
    actions,
    ratings,
    send(event: string, data: unknown) {
      stream!.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
    },
  };
}

function message(id: number, sender: string, body: string, author_name = "") {
  return { id, sender, body, author_name, a2ui: null, created_at: "2026-11-23T10:00:00Z" };
}

/** What the server's a2ui.choices builds. */
function withChoices(id: number) {
  const buttons = ["Return it", "Exchange it"].flatMap((text, i) => [
    { id: `choice_${i}`, component: "Button", child: `l_${i}`, variant: "default", action: { event: { name: "choose", context: { choice: i } } } },
    { id: `l_${i}`, component: "Text", text },
  ]);
  const root = { id: "root", component: "Row", variant: "choices", children: ["choice_0", "choice_1"] };
  return {
    ...message(id, "bot", "Return or exchange?"),
    a2ui: [
      { version: "1.0", createSurface: { surfaceId: "choices_1" } },
      { version: "1.0", updateComponents: { surfaceId: "choices_1", components: [root, ...buttons] } },
    ],
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

async function startWidget() {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const widget = new Widget(new WidgetApi("https://chat.example.com", "ws_1"), host);
  await widget.start();
  await settle();
  widget.toggle(true);
  const root = host.shadowRoot!;
  return {
    widget,
    root,
    bubbles: () => Array.from(root.querySelectorAll(".bubble:not(.typing)")).map((b) => b.textContent),
    activity: () => root.querySelector(".activity")?.textContent ?? null,
  };
}

describe("the widget on a live stream", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("opens the stream with the visitor token in a header, resuming after the newest message", async () => {
    const server = fakeServer();
    await startWidget();
    const opened = server.calls.find((c) => c.path === "/stream")!;
    expect(opened.headers["X-Visitor-Token"]).toBe("vt_1");
    expect(opened.headers["Last-Event-ID"]).toBe("10");
  });

  it("shows what the AI is doing, then its reply", async () => {
    const server = fakeServer();
    const ui = await startWidget();

    server.send("status", { conversation_id: 5, text: "Searching the help center" });
    await settle();
    expect(ui.activity()).toBe("Searching the help center");

    server.send("message", { conversation_id: 5, message: message(11, "bot", "It shipped yesterday.") });
    await settle();
    expect(ui.bubbles()).toContain("It shipped yesterday.");
    expect(ui.activity()).toBeNull();
  });

  it("asks whether the AI's latest answer helped, while it is the last word", async () => {
    const server = fakeServer();
    const ui = await startWidget();
    const rate = () => ui.root.querySelector(".rate");
    expect(rate()).toBeNull();

    server.send("message", { conversation_id: 5, message: message(11, "bot", "It shipped yesterday.") });
    await settle();
    expect(rate()?.textContent).toBe("Did this help?");

    ui.root.querySelector<HTMLButtonElement>('.rate [aria-label="Not helpful"]')!.click();
    await settle();
    expect(server.ratings).toEqual([{ path: "/messages/11/rating", rating: -1 }]);
    expect(rate()?.textContent).toBe("Thanks for letting us know");
    expect(ui.root.querySelector('.rate [aria-label="Not helpful"]')!.getAttribute("aria-pressed")).toBe("true");

    // Pressed again, it is taken back.
    ui.root.querySelector<HTMLButtonElement>('.rate [aria-label="Not helpful"]')!.click();
    await settle();
    expect(server.ratings.at(-1)).toEqual({ path: "/messages/11/rating", rating: null });

    server.send("message", { conversation_id: 5, message: message(12, "visitor", "Thanks") });
    await settle();
    expect(rate()).toBeNull();
  });

  it("shows a teammate typing", async () => {
    const server = fakeServer();
    const ui = await startWidget();
    server.send("typing", { conversation_id: 5, sender: "agent", name: "Priya" });
    await settle();
    expect(ui.activity()).toBe("Priya is typing");
  });

  it("ignores a message it already has", async () => {
    const server = fakeServer();
    const ui = await startWidget();
    server.send("message", { conversation_id: 5, message: message(10, "visitor", "Where is my order?") });
    await settle();
    expect(ui.bubbles().filter((b) => b === "Where is my order?")).toHaveLength(1);
  });

  it("sends typing at most every few seconds", async () => {
    const server = fakeServer();
    const ui = await startWidget();
    const input = ui.root.querySelector("textarea")!;
    for (const text of ["W", "Wh", "Whe"]) {
      input.value = text;
      input.dispatchEvent(new Event("input"));
    }
    await settle();
    expect(server.calls.filter((c) => c.path === "/typing")).toHaveLength(1);
  });

  it("doesn't poll while the stream is live, and no longer sends a heartbeat", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
    try {
      const server = fakeServer();
      const start = startWidget();
      await vi.advanceTimersByTimeAsync(20);
      await start;
      const before = server.calls.length;
      await vi.advanceTimersByTimeAsync(60000);
      const later = server.calls.slice(before).map((c) => c.path);
      expect(later.filter((p) => p === "/messages" || p === "/session")).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("polls when the server has no live updates", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
    try {
      const server = fakeServer({ streamStatus: 503 });
      const start = startWidget();
      await vi.advanceTimersByTimeAsync(20);
      await start;
      const before = server.calls.length;
      await vi.advanceTimersByTimeAsync(10000);
      expect(server.calls.slice(before).filter((c) => c.path === "/messages").length).toBeGreaterThanOrEqual(3);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("choices", () => {
  async function offered(options = {}) {
    const server = fakeServer(options);
    const { root, activity } = await startWidget();
    server.send("message", { conversation_id: 5, message: withChoices(11) });
    await settle();
    const buttons = () => Array.from(root.querySelectorAll<HTMLButtonElement>(".a2ui-row-choices button"));
    return { server, root, activity, buttons };
  }

  it("sends the position once, then goes away and waits for the reply", async () => {
    const { server, root, buttons } = await offered();
    expect(buttons().map((b) => b.textContent)).toEqual(["Return it", "Exchange it"]);
    const second = buttons()[1];
    second.click();
    second.click();
    expect(buttons()).toEqual([]);
    expect(root.querySelector(".typing")).not.toBeNull();
    await settle();
    expect(server.actions).toHaveLength(1);
    expect(server.actions).toMatchObject([{ name: "choose", surfaceId: "choices_1", context: { choice: 1 } }]);
    server.send("message", { conversation_id: 5, message: message(12, "visitor", "Exchange it") });
    server.send("message", { conversation_id: 5, message: message(13, "bot", "Which size?") });
    await settle();
    expect(root.querySelector(".typing")).toBeNull();
    expect(buttons()).toEqual([]);
  });

  it.each(["visitor", "agent"])("goes away when the %s writes", async (sender) => {
    const { server, buttons } = await offered();
    server.send("message", { conversation_id: 5, message: message(12, sender, "Never mind") });
    await settle();
    expect(buttons()).toEqual([]);
  });

  it("stays when only the bot writes", async () => {
    const { server, buttons } = await offered();
    server.send("message", { conversation_id: 5, message: message(12, "bot", "Still there?") });
    await settle();
    expect(buttons()).toHaveLength(2);
  });

  it("comes back with the reason when it couldn't be sent", async () => {
    const { root, buttons } = await offered({ actionStatus: 429 });
    buttons()[0].click();
    await settle();
    expect(buttons()).toHaveLength(2);
    expect(root.querySelector(".typing")).toBeNull();
    expect(root.textContent).toContain("Too quick.");
  });
});
