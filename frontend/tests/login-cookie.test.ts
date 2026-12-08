import { afterEach, describe, expect, it, vi } from "vitest";
import { api, isSignedIn, setSignedIn } from "@/lib/api";

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("the login cookie", () => {
  it("sends no token: the browser sends the cookie", async () => {
    setSignedIn(true);
    const fetched = vi.fn(async () => Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetched);
    await api("/workspaces");
    const [, init] = fetched.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
  });

  it("moves a login kept in localStorage into the cookie, once", async () => {
    localStorage.setItem("whileisleep:token", "at_old");
    expect(isSignedIn()).toBe(true);
    const fetched = vi.fn(async () => Response.json({ user: {} }));
    vi.stubGlobal("fetch", fetched);
    await api("/workspaces");
    await api("/workspaces");
    const paths = fetched.mock.calls.map((call) => (call as unknown as [string, RequestInit])[0]);
    expect(paths).toEqual(["/api/v1/auth/session", "/api/v1/workspaces", "/api/v1/workspaces"]);
    const [, init] = fetched.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.headers).toEqual({ Authorization: "Bearer at_old" });
    expect(localStorage.getItem("whileisleep:token")).toBeNull();
    expect(isSignedIn()).toBe(true);
  });

  it("keeps an old login while the server can't take it yet", async () => {
    localStorage.setItem("whileisleep:token", "at_old");
    const fetched = vi.fn(async (path: string) => (path.endsWith("/auth/session") ? new Response("", { status: 404 }) : Response.json({})));
    vi.stubGlobal("fetch", fetched);
    await api("/workspaces");
    const [, init] = fetched.mock.calls[1] as unknown as [string, RequestInit];
    expect(init.headers).toEqual({ "Content-Type": "application/json", Authorization: "Bearer at_old" });
    expect(localStorage.getItem("whileisleep:token")).toBe("at_old");
  });
});
