import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Cost } from "@/components/landing/cost";
import { Faq } from "@/components/landing/faq";
import { PricingPlans } from "@/components/landing/pricing-plans";
import { RollingNumber } from "@/components/landing/rolling-number";
import { Tiles } from "@/components/landing/tiles";
import { LogoMark } from "@/components/ui";
import { SiteHeader } from "@/components/site-header";
import { ShineBorder } from "@/components/magicui/shine-border";
import { HOME_QUESTIONS, PRICING_QUESTIONS } from "@/lib/faq";
import { identityPrompt, installPrompt } from "@/lib/install";

function render(node: React.ReactNode): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = renderToStaticMarkup(node);
  return root;
}

describe("homepage FAQ", () => {
  it("renders every question closed, with its answer", () => {
    const items = [...render(<Faq />).querySelectorAll("details")];
    expect(items.map((d) => d.querySelector("summary")?.textContent)).toEqual(HOME_QUESTIONS.map(({ q }) => q));
    expect(items.map((d) => d.querySelector("p")?.textContent)).toEqual(HOME_QUESTIONS.map(({ a }) => a));
    expect(items.some((d) => d.open)).toBe(false);
  });

  it("asks nothing twice", () => {
    for (const list of [HOME_QUESTIONS, PRICING_QUESTIONS]) {
      expect(new Set(list.map(({ q }) => q)).size).toBe(list.length);
    }
  });
});

describe("pricing plans", () => {
  const headings = (node: React.ReactNode, tag: string) => [...render(node).querySelectorAll(tag)].map((h) => h.textContent);

  it("are second-level headings on their own page", () => {
    expect(headings(<PricingPlans />, "h2")).toEqual(["Self-hosted", "Cloud"]);
  });

  it("sit one level lower under a section title", () => {
    expect(headings(<PricingPlans heading="h3" />, "h3")).toEqual(["Self-hosted", "Cloud"]);
    expect(headings(<PricingPlans heading="h3" />, "h2")).toEqual([]);
  });
});

describe("hero decoration", () => {
  it("rolls numbers digit by digit, and reads them out whole", () => {
    const number = render(<RollingNumber value="$1,204" />);
    expect(number.querySelector(".sr-only")?.textContent).toBe("$1,204");
    expect(number.querySelectorAll("[aria-hidden] > span > span").length).toBe(40);
  });

  it("blinks the logo only where asked", () => {
    expect(render(<LogoMark blink />).querySelectorAll(".logo-eye")).toHaveLength(2);
    expect(render(<LogoMark />).querySelectorAll(".logo-eye")).toHaveLength(0);
  });

  it("never takes clicks from the inbox under it, and stands still for reduced motion", () => {
    const border = render(<ShineBorder />).firstElementChild;
    expect(border?.className).toContain("pointer-events-none");
    expect(border?.className).toContain("motion-safe:animate-shine");
  });
});

it("links to the source code from the header, with a name for the logo", () => {
  const link = render(<SiteHeader />).querySelector("a[href='https://github.com/sourabhsinha396/whileisleep']");
  expect(link?.getAttribute("aria-label")).toBe("whileisleep on GitHub");
  expect(link?.querySelector("svg")).not.toBeNull();
});

it("the install prompt allows a CSP change and points to the install page as Markdown", () => {
  const prompt = installPrompt("https://chat.example.com", "ws_1");
  expect(prompt).toContain('<script src="https://chat.example.com/widget.js" data-workspace="ws_1" async></script>');
  expect(prompt).toContain("allow https://chat.example.com in script-src and connect-src");
  expect(prompt).toContain("follow https://chat.example.com/docs/install.md");
});

it("the identity prompt names the secret's environment variable and points to the docs", () => {
  const prompt = identityPrompt("https://chat.example.com");
  expect(prompt).toContain("WHILEISLEEP_IDENTITY_SECRET");
  expect(prompt).toContain("window.whileisleep.identify({ token })");
  expect(prompt).toContain("https://chat.example.com/docs/verified-identity.md");
});

describe("homepage tiles", () => {
  it("show the install tag for this installation", () => {
    expect(render(<Tiles origin="https://chat.example.com" />).querySelector("code")?.textContent).toBe(
      '<script src="https://chat.example.com/widget.js" data-workspace="YOUR_KEY" async></script>',
    );
  });

  it("are named in a few words each", () => {
    const names = [...render(<Tiles origin="" />).querySelectorAll("h3")].map((h) => h.textContent ?? "");
    expect(names).toContain("Asks before it acts");
    expect(names.every((name) => name.split(" ").length <= 5)).toBe(true);
  });
});

describe("price comparison", () => {
  it("prices 1,000 chats on 3 sites from each list price, and ours", () => {
    const text = render(<Cost />).textContent ?? "";
    expect(text).toContain("$3.16 with us.");
    expect(text).toContain("Crisp, the next cheapest, costs 90× as much.");
    // Intercom Expert $132 + 600 outcomes at $0.99; Zendesk $55 + 595 resolutions at $1.50; Tidio's 1,000 tier; Crisp $95 × 3.
    for (const price of ["$726", "$948", "$583", "$285"]) expect(text).toContain(price);
  });
});
