// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { WidgetApi } from "@/widget/api";
import { Widget } from "@/widget/widget";

const BASE = "https://chat.example.com/api/v1/widget/ws_1";
const ARTICLES = [1, 2, 3].map((id) => ({ id, title: `Article ${id}`, excerpt: "" }));

/** The widget opened on a chat with nothing in it yet. */
async function start(config: object = {}, articles = ARTICLES) {
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const [path, query] = url.replace(BASE, "").split("?");
      if (path === "/config") {
        return json({ name: "Acme Store", website: "", color: "#2563eb", logo_url: "", greeting: "Hi! How can we help?", ai_enabled: true, max_message_length: 500, ...config });
      }
      if (path === "/session") return json({ token: "vt_1", conversation_id: null, last_message_id: null });
      if (path === "/articles") return json(query === "suggested=true" ? articles : []);
      if (path === "/articles/2") return json({ id: 2, title: "Article 2", body: "How it works." });
      return new Response("{}", { status: 404 });
    }),
  );
  const host = document.createElement("div");
  document.body.appendChild(host);
  const widget = new Widget(new WidgetApi("https://chat.example.com", "ws_1"), host);
  await widget.start();
  widget.toggle(true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  return host.shadowRoot!;
}

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("an empty chat", () => {
  it("greets with a message", async () => {
    const root = await start();
    expect(root.querySelector(".msg .bubble")!.textContent).toBe("Hi! How can we help?");
  });

  it("names the workspace and who answers in the header", async () => {
    const root = await start();
    expect(root.querySelector(".head-title strong")!.textContent).toBe("Acme Store");
    expect(root.querySelector(".head-status")!.textContent).toBe("Questions? Chat with us.");
    const team = [{ name: "Maya Chen", photo_url: "" }, { name: "Sam", photo_url: "" }, { name: "Priya Rao", photo_url: "" }];
    expect((await start({ ai_enabled: false, team })).querySelector(".head-status")!.textContent).toBe("Maya, Sam and Priya reply here");
    expect((await start({ ai_enabled: false, team: team.slice(1, 2) })).querySelector(".head-status")!.textContent).toBe("Sam replies here");
    expect((await start({ ai_enabled: false })).querySelector(".head-status")!.textContent).toBe("The team replies here");
  });

  it("offers the articles the team picked, which open in Help", async () => {
    const root = await start();
    const rows = Array.from(root.querySelectorAll<HTMLButtonElement>(".starters .article-row"));
    expect(rows.map((row) => row.textContent)).toEqual(["Article 1", "Article 2", "Article 3"]);
    rows[1].click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(root.querySelector('[data-tab="help"]')!.getAttribute("aria-selected")).toBe("true");
    expect(root.querySelector(".article h3")!.textContent).toBe("Article 2");
  });

  it("leaves the articles out when none were picked", async () => {
    expect((await start({}, [])).querySelector(".starters")!.children).toHaveLength(0);
  });
});
