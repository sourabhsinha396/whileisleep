/**
 * Help articles as DOM nodes, without innerHTML. Unlike chat messages (text.ts) they can show
 * images: articles are written by the team, while a chat message may come from a visitor or
 * the AI, and loading an image whose address they chose could send data to another site.
 */

import { type Inline, type List, parse, parseInline } from "@/lib/article";
import { safeHref } from "./text";

export function formatArticle(markdown: string, base?: string): HTMLElement[] {
  return pieces(markdown).flatMap((piece) => (typeof piece === "string" ? blocks(piece, base) : [table(piece, base)]));
}

/** A row of cells, split on the pipes that aren't escaped: "| a | b \| c |" -> ["a", "b | c"]. */
function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/(?<!\\)\|$/, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replace(/\\\|/g, "|"));
}

const DIVIDER = /^\s*\|?(\s*:?-+:?\s*\|)+\s*:?-*:?\s*$/;

/** The text between tables, and each table (a header row, a "| --- |" row, then rows) as its rows. */
function pieces(markdown: string): (string | string[][])[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const out: (string | string[][])[] = [];
  let text: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim().startsWith("|") && DIVIDER.test(lines[i + 1] ?? "")) {
      out.push(text.join("\n"));
      text = [];
      const rows = [cells(lines[i])];
      for (i += 2; i < lines.length && lines[i].trim().startsWith("|"); i++) rows.push(cells(lines[i]));
      i--;
      out.push(rows);
    } else {
      text.push(lines[i]);
    }
  }
  out.push(text.join("\n"));
  return out.filter((piece) => typeof piece !== "string" || piece.trim());
}

/** In a box of its own that scrolls sideways when it is wider than the panel. */
function table([head, ...rows]: string[][], base?: string): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "table";
  const node = document.createElement("table");
  const row = (values: string[], tag: "th" | "td") => {
    const tr = document.createElement("tr");
    for (const value of values) {
      const cell = document.createElement(tag);
      cell.append(...parseInline(value).map((piece) => inline(piece, base)));
      tr.appendChild(cell);
    }
    return tr;
  };
  const thead = document.createElement("thead");
  thead.appendChild(row(head, "th"));
  const tbody = document.createElement("tbody");
  tbody.append(...rows.map((values) => row(values, "td")));
  node.append(thead, tbody);
  wrap.appendChild(node);
  return wrap;
}

function blocks(markdown: string, base?: string): HTMLElement[] {
  return parse(markdown).map((block) => {
    if (block.type === "list") return list(block, base);
    // The article's title is an h3.
    const node = document.createElement(block.type === "paragraph" ? "p" : block.level <= 2 ? "h4" : "h5");
    node.append(...block.content.map((piece) => inline(piece, base)));
    return node;
  });
}

function list(source: List, base?: string): HTMLElement {
  const node = document.createElement(source.ordered ? "ol" : "ul");
  if (source.ordered && source.start !== 1) node.setAttribute("start", String(source.start));
  for (const item of source.items) {
    const li = document.createElement("li");
    li.append(...item.content.map((piece) => inline(piece, base)), ...item.lists.map((child) => list(child, base)));
    node.appendChild(li);
  }
  return node;
}

function inline(piece: Inline, base?: string): Node {
  if (piece.type === "break") return document.createElement("br");
  if (piece.type === "image") return image(piece.src, piece.alt);
  let node: Node = document.createTextNode(piece.text);
  if (piece.bold) {
    const strong = document.createElement("strong");
    strong.appendChild(node);
    node = strong;
  }
  // An article may also give an email address: the team wrote it, not a visitor.
  const href = piece.href && (piece.href.startsWith("mailto:") ? piece.href : safeHref(piece.href, base));
  return href ? link(href, node) : node;
}

function link(href: string, child: Node): HTMLAnchorElement {
  const a = document.createElement("a");
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.appendChild(child);
  return a;
}

/** Opens full size in a new tab. Only https: the site around the widget may be on https. */
function image(src: string, alt: string): Node {
  const href = safeHref(src);
  if (!href?.startsWith("https://")) return document.createTextNode(alt);
  const img = document.createElement("img");
  img.alt = alt;
  img.loading = "lazy";
  img.referrerPolicy = "no-referrer";
  img.src = href;
  return link(href, img);
}
