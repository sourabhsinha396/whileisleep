"""Help articles from a website: the owner gives an address, and the pages under it become articles.

`import_website` runs in a background job. It reads the start page, follows its links to pages
on the same site whose address starts the same way (so https://example.com/help reads only the
help pages), and makes each page with enough text an article. Running it again updates the
articles it made before (Article.source_url) instead of adding copies, and leaves alone any the
team wrote or edited by hand.

Every request goes through whileisleep.outbound, like tools: never a private address, and each
redirect is checked again. robots.txt is respected. It is capped by pages and by time.

Pages are turned into Markdown with Python's own HTML parser: the main part of the page (its
<main> or <article> when it has one), without menus, scripts or pictures. A site that builds its
pages with JavaScript in the browser has no text to read; the owner is told so.
"""

import logging
import re
import time
from dataclasses import dataclass, field
from html.parser import HTMLParser
from urllib.parse import urldefrag, urljoin, urlsplit, urlunsplit
from urllib.robotparser import RobotFileParser

import httpx
from django.conf import settings
from django.core.cache import cache

from whileisleep import outbound

from .models import Article

log = logging.getLogger(__name__)

USER_AGENT = "whileisleep-import"
TIMEOUT_SECONDS = 10
MAX_BYTES = 2_000_000
MAX_REDIRECTS = 3
MIN_TEXT = 200  # characters of text, below which a page isn't worth an article
MAX_BODY = 60_000
STATUS_SECONDS = 24 * 3600
# A job that started this long ago and never finished (its worker died) no longer blocks a new one.
STALE_SECONDS = 30 * 60

FILE_EXTENSIONS = re.compile(
    r"\.(pdf|zip|gz|png|jpe?g|gif|webp|svg|ico|mp4|mp3|webm|css|js|json|xml|rss|txt|csv|docx?|xlsx?|pptx?)$", re.I
)
SKIPPED = {"script", "style", "noscript", "template", "svg", "iframe", "form", "button", "select", "dialog", "nav"}
# Around the content rather than in it, when the page has no <main> or <article>.
FRAME = {"header", "footer", "aside"}
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
HEADINGS = {"h1", "h2", "h3", "h4", "h5", "h6"}
CONTAINERS = {
    "html", "body", "main", "article", "section", "div", "header", "footer", "aside", "p", "figure",
    "figcaption", "details", "summary", "dl", "dt", "dd", "address", "center",
}  # fmt: skip


def status_key(workspace_id: int) -> str:
    return f"knowledge:import:{workspace_id}"


def status(workspace_id: int) -> dict | None:
    """The latest import of this workspace, while it runs and for a day after."""
    return cache.get(status_key(workspace_id))


def start(workspace_id: int, url: str) -> dict:
    """Queues an import, unless one is running. Raises ValueError with a message to show."""
    url = clean_start(url)
    current = status(workspace_id)
    if current and current["status"] == "running" and time.time() - current["started"] < STALE_SECONDS:
        raise ValueError("An import is already running. Wait for it to finish.")
    state = {"status": "running", "url": url, "started": time.time(), "pages": 0, "created": 0, "updated": 0}
    cache.set(status_key(workspace_id), state, STATUS_SECONDS)
    from .tasks import import_website as job

    job.delay(workspace_id, url)
    return state


def clean_start(url: str) -> str:
    url = url.strip()
    if not re.match(r"^[a-z][a-z0-9+.-]*://", url, re.I):
        url = "https://" + url  # "example.com/help"
    parts = urlsplit(url)
    if parts.scheme.lower() not in ("http", "https") or not parts.hostname:
        raise ValueError("Enter a web address, like https://example.com/help.")
    return canonical(url)


def canonical(url: str) -> str:
    """The address without its #fragment or ?query, so one page is read once."""
    parts = urlsplit(urldefrag(url)[0])
    return urlunsplit((parts.scheme.lower(), parts.netloc.lower(), parts.path or "/", "", ""))


@dataclass
class Scope:
    """Which addresses an import reads: the start's site, under the start's path."""

    scheme: str
    host: str
    prefix: str

    @classmethod
    def of(cls, start: str) -> "Scope":
        parts = urlsplit(start)
        return cls(parts.scheme, parts.netloc, parts.path.rstrip("/"))

    def covers(self, url: str) -> bool:
        parts = urlsplit(url)
        path = parts.path or "/"
        return (
            parts.scheme == self.scheme
            and parts.netloc == self.host
            and (not self.prefix or path == self.prefix or path.startswith(self.prefix + "/"))
            and not FILE_EXTENSIONS.search(path)
        )


def fetch(url: str, scope: Scope, read: set[str]) -> tuple[str, str] | None:
    """(final address, HTML) of a page, or None. Redirects are followed by hand, each checked
    again by outbound and kept inside the scope; not to a page in `read` (already fetched)."""
    for _ in range(MAX_REDIRECTS + 1):
        response = outbound.request(
            "GET", url, headers={"User-Agent": USER_AGENT, "Accept": "text/html"}, timeout=TIMEOUT_SECONDS
        )
        if response.is_redirect and response.headers.get("location"):
            url = canonical(urljoin(url, response.headers["location"]))
            if not scope.covers(url) or url in read:
                return None
            continue
        kind = response.headers.get("content-type", "")
        if response.status_code != 200 or "html" not in kind or len(response.content) > MAX_BYTES:
            return None
        return url, response.text
    return None


def where(url: str) -> str:
    """The address a start address redirects to, to any site, each step checked by outbound."""
    for _ in range(MAX_REDIRECTS):
        response = outbound.request("HEAD", url, headers={"User-Agent": USER_AGENT}, timeout=TIMEOUT_SECONDS)
        if not (response.is_redirect and response.headers.get("location")):
            break
        url = canonical(urljoin(url, response.headers["location"]))
    return url


def robots(scope: Scope) -> RobotFileParser | None:
    """The site's robots.txt, or None when it has none we can read (then everything is allowed)."""
    try:
        response = outbound.request(
            "GET", f"{scope.scheme}://{scope.host}/robots.txt", headers={"User-Agent": USER_AGENT}, timeout=5
        )
    except (outbound.BlockedAddress, httpx.HTTPError):
        return None
    if response.status_code != 200:
        return None
    parser = RobotFileParser()
    parser.parse(response.text.splitlines())
    return parser


def import_website(workspace_id: int, start_url: str) -> dict:
    """Reads the site and saves its pages as articles. Returns (and keeps, for the dashboard)
    how it went: pages read, articles created and updated, or the error."""
    from apps.workspaces.models import Workspace

    state = status(workspace_id) or {"started": time.time()}
    state.update(status="running", url=start_url, pages=0, created=0, updated=0, error="")
    workspace = Workspace.objects.filter(pk=workspace_id).first()
    if workspace is None:
        return state
    try:
        # "acme.com" often moves to "https://www.acme.com/": read the site where it really is.
        start_url = where(start_url)
    except outbound.BlockedAddress as error:
        state.update(status="failed", error=str(error), finished=time.time())
        cache.set(status_key(workspace_id), state, STATUS_SECONDS)
        return state
    except httpx.HTTPError:
        state.update(status="failed", error=f"Couldn't open {start_url}.", finished=time.time())
        cache.set(status_key(workspace_id), state, STATUS_SECONDS)
        return state
    scope = Scope.of(start_url)
    rules = robots(scope)
    queue, seen = [start_url], {start_url}
    # Pages saved, by their address after redirects: two links can lead to one page.
    saved: set[str] = set()
    deadline = time.monotonic() + settings.KNOWLEDGE_IMPORT_SECONDS
    try:
        while queue and state["pages"] < settings.KNOWLEDGE_IMPORT_MAX_PAGES and time.monotonic() < deadline:
            url = queue.pop(0)
            if rules is not None and not rules.can_fetch(USER_AGENT, url):
                continue
            try:
                fetched = fetch(url, scope, saved | {url})
            except outbound.BlockedAddress as error:
                if url == start_url:
                    raise ValueError(str(error)) from error
                continue
            except httpx.HTTPError:
                if url == start_url:
                    raise ValueError(f"Couldn't open {start_url}.") from None
                continue
            if fetched is None:
                if url == start_url:
                    raise ValueError(f"{start_url} didn't answer with a web page.")
                continue
            final, html = fetched
            page = read(html, final)
            for link in page.links:
                if link not in seen and scope.covers(link):
                    seen.add(link)
                    queue.append(link)
            if len(page.body) < MIN_TEXT or final in saved:
                continue
            saved.add(final)
            saved.add(url)
            state["pages"] += 1
            outcome = save(workspace, final, page)
            if outcome:
                state[outcome] += 1
            cache.set(status_key(workspace_id), state, STATUS_SECONDS)
        if state["pages"] == 0:
            raise ValueError(
                "No pages with text were found there. If the site builds its pages in the browser with "
                "JavaScript, there is no text to read; add articles by hand instead."
            )
        state["status"] = "done"
    except ValueError as error:
        state.update(status="failed", error=str(error))
    except Exception:
        log.exception("Website import failed for workspace %s", workspace_id)
        state.update(status="failed", error="Something went wrong while reading the site.")
    state["finished"] = time.time()
    cache.set(status_key(workspace_id), state, STATUS_SECONDS)
    return state


def save(workspace, url: str, page: "Page") -> str | None:
    """Creates or refreshes the article for this page: "created", "updated" or None."""
    article = Article.objects.filter(workspace=workspace, source_url=url).first()
    if article is None:
        Article.objects.create(workspace=workspace, title=page.title, body=page.body, source_url=url)
        return "created"
    if article.edited_by_hand:
        # The team changed it in the editor: their words win over the site's.
        return None
    if (article.title, article.body) == (page.title, page.body):
        return None
    article.title, article.body = page.title, page.body
    article.save()
    return "updated"


# --- HTML to Markdown ---


@dataclass
class Node:
    tag: str
    attrs: dict = field(default_factory=dict)
    children: list = field(default_factory=list)


class TreeBuilder(HTMLParser):
    """A forgiving tree: stray end tags are ignored, and an unclosed <p> or <li> closes at the next."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node("#root")
        self.stack = [self.root]

    def handle_starttag(self, tag, attrs):
        if tag in ("p", "li", "dt", "dd", "tr", "td", "th") and self.stack[-1].tag == tag:
            self.stack.pop()
        node = Node(tag, {k: v or "" for k, v in attrs})
        self.stack[-1].children.append(node)
        if tag not in VOID:
            self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        self.stack[-1].children.append(Node(tag, {k: v or "" for k, v in attrs}))

    def handle_endtag(self, tag):
        for depth in range(len(self.stack) - 1, 0, -1):
            if self.stack[depth].tag == tag:
                del self.stack[depth:]
                return

    def handle_data(self, data):
        self.stack[-1].children.append(data)


@dataclass
class Page:
    title: str
    body: str
    links: list[str]


def read(html: str, url: str) -> Page:
    builder = TreeBuilder()
    builder.feed(html)
    builder.close()
    root = builder.root
    links = []
    for node in walk(root):
        if node.tag == "a" and (href := node.attrs.get("href", "").strip()):
            if not href.startswith(("mailto:", "tel:", "javascript:", "#")):
                links.append(canonical(urljoin(url, href)))
    content = first(root, lambda n: n.tag == "main" or n.attrs.get("role") == "main") or first(
        root, lambda n: n.tag == "article"
    )
    framed = content is None
    content = content or first(root, lambda n: n.tag == "body") or root
    heading = first(content, lambda n: n.tag == "h1")
    title = clip(inline(heading).strip() if heading else "", 200) or page_title(root) or url
    blocks: list[str] = []
    Writer(url, skip={id(heading)} if heading else set(), framed=framed).blocks(content, blocks)
    body = re.sub(r"\n{3,}", "\n\n", "\n\n".join(b for b in blocks if b.strip())).strip()
    return Page(title=title, body=body[:MAX_BODY], links=list(dict.fromkeys(links)))


def walk(node: Node):
    for child in node.children:
        if isinstance(child, Node):
            yield child
            yield from walk(child)


def first(node: Node, test) -> Node | None:
    for child in walk(node):
        if child.tag in SKIPPED:
            continue
        if test(child):
            return child
    return None


def page_title(root: Node) -> str:
    node = first(root, lambda n: n.tag == "title")
    text = " ".join(text_of(node).split()) if node else ""
    # "Shipping | Acme Help" → "Shipping"
    return clip(re.split(r"\s+[|\-–—]\s+", text)[0], 200)


def text_of(node: Node) -> str:
    return "".join(c if isinstance(c, str) else text_of(c) for c in node.children)


def clip(text: str, limit: int) -> str:
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


# Cloudflare hides email addresses from scrapers: the page says "[email protected]", and the
# address is in this link's fragment, or in a data-cfemail attribute, as hex.
CLOUDFLARE_EMAIL = "/cdn-cgi/l/email-protection"


def cloudflare_email(code: str) -> str:
    """The address Cloudflare hid: its first byte is a key, XORed with each byte after it."""
    try:
        data = bytes.fromhex(code)
        return bytes(b ^ data[0] for b in data[1:]).decode() if data else ""
    except (ValueError, UnicodeDecodeError):
        return ""


def inline(node: Node, base: str = "") -> str:
    """A node's text with links, bold, italics and code, on one line."""
    parts = []
    for child in node.children:
        if isinstance(child, str):
            parts.append(re.sub(r"\s+", " ", child))
        elif child.tag in SKIPPED or child.tag == "img":
            continue
        elif child.tag == "a" and CLOUDFLARE_EMAIL in child.attrs.get("href", ""):
            # Without an address it can read back, "[email protected]" says nothing: left out.
            email = cloudflare_email(child.attrs["href"].partition("#")[2])
            parts.append(f"[{email}](mailto:{email})" if email else "")
        elif "data-cfemail" in child.attrs:
            parts.append(cloudflare_email(child.attrs["data-cfemail"]))
        elif child.tag == "br":
            parts.append("\n")
        else:
            inner = inline(child, base)
            stripped = inner.strip()
            if not stripped:
                parts.append(" " if inner else "")
            elif child.tag == "a":
                href = urljoin(base, child.attrs.get("href", "")) if base else child.attrs.get("href", "")
                parts.append(f"[{stripped}]({href})" if href.startswith(("http://", "https://")) else inner)
            elif child.tag in ("strong", "b"):
                parts.append(f"**{stripped}**")
            elif child.tag in ("em", "i"):
                parts.append(f"*{stripped}*")
            elif child.tag == "code":
                parts.append(f"`{stripped}`")
            else:
                parts.append(inner)
    return "".join(parts)


class Writer:
    """Turns block elements into Markdown blocks: headings, paragraphs, lists, tables, code."""

    def __init__(self, base: str, skip: set[int], framed: bool):
        self.base = base
        self.skip = skip
        self.framed = framed

    def blocks(self, node: Node, out: list[str]) -> None:
        line: list = []

        def flush():
            text = "\n".join(" ".join(part.split()) for part in "".join(line).split("\n")).strip()
            if text:
                out.append(text)
            line.clear()

        for child in node.children:
            if isinstance(child, str):
                line.append(re.sub(r"\s+", " ", child))
                continue
            tag = child.tag
            if tag in SKIPPED or id(child) in self.skip or (self.framed and tag in FRAME):
                continue
            if tag in HEADINGS:
                flush()
                if text := " ".join(inline(child, self.base).split()):
                    out.append("#" * int(tag[1]) + " " + text)
            elif tag in ("ul", "ol"):
                flush()
                out.append(self.list(child, 0))
            elif tag == "pre":
                flush()
                if code := text_of(child).strip("\n"):
                    out.append(f"```\n{code}\n```")
            elif tag == "table":
                flush()
                out.append(self.table(child))
            elif tag == "blockquote":
                flush()
                inner: list[str] = []
                self.blocks(child, inner)
                out.append("\n".join("> " + row for row in "\n\n".join(inner).split("\n")))
            elif tag in CONTAINERS:
                flush()
                self.blocks(child, out)
            elif tag == "img":
                continue
            else:
                line.append(inline(Node("#", children=[child]), self.base))
        flush()

    def list(self, node: Node, depth: int) -> str:
        rows = []
        number = 0
        for item in node.children:
            if not isinstance(item, Node) or item.tag != "li":
                continue
            number += 1
            marker = f"{number}." if node.tag == "ol" else "-"
            nested = [c for c in item.children if isinstance(c, Node) and c.tag in ("ul", "ol")]
            own = Node("li", children=[c for c in item.children if c not in nested])
            parts: list[str] = []
            self.blocks(own, parts)
            text = " ".join(" ".join(parts).split())
            if text:
                rows.append("  " * depth + f"{marker} {text}")
            rows.extend(self.list(sub, depth + 1) for sub in nested)
        return "\n".join(row for row in rows if row)

    def table(self, node: Node) -> str:
        rows = []
        for row in walk(node):
            if row.tag != "tr":
                continue
            cells = [c for c in row.children if isinstance(c, Node) and c.tag in ("td", "th")]
            rows.append([" ".join(inline(c, self.base).split()).replace("|", "\\|") for c in cells])
        rows = [r for r in rows if any(r)]
        if not rows:
            return ""
        width = max(len(r) for r in rows)
        rows = [r + [""] * (width - len(r)) for r in rows]
        lines = ["| " + " | ".join(rows[0]) + " |", "|" + " --- |" * width]
        lines += ["| " + " | ".join(r) + " |" for r in rows[1:]]
        return "\n".join(lines)
