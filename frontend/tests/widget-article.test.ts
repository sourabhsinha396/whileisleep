// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { formatArticle } from "@/widget/article";

const show = (markdown: string) => {
  const box = document.createElement("div");
  box.append(...formatArticle(markdown));
  return box;
};

describe("a help article in the widget", () => {
  it("draws a table, with text before and after it", () => {
    const box = show("Write to us.\n\n| About | Please include |\n| --- | --- |\n| A bug | The page, and **what happened** |\n| Pay \\| bill | Your invoice |\n\nThanks.");
    expect(Array.from(box.children).map((node) => node.tagName)).toEqual(["P", "DIV", "P"]);
    expect(Array.from(box.querySelectorAll("th")).map((cell) => cell.textContent)).toEqual(["About", "Please include"]);
    const rows = Array.from(box.querySelectorAll("tbody tr")).map((row) => Array.from(row.children).map((cell) => cell.textContent));
    expect(rows).toEqual([["A bug", "The page, and what happened"], ["Pay | bill", "Your invoice"]]);
    expect(box.querySelector("td strong")!.textContent).toBe("what happened");
  });

  it("leaves pipes in a sentence alone", () => {
    expect(show("Pick one | or the other").querySelector("table")).toBeNull();
  });

  it("links an email address", () => {
    expect(show("[help@acme.test](mailto:help@acme.test)").querySelector("a")!.getAttribute("href")).toBe("mailto:help@acme.test");
  });
});
