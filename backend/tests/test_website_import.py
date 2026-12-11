"""Help articles from a website (apps.knowledge.website)."""

import httpx
import pytest

from apps.knowledge import website
from apps.knowledge.models import Article
from whileisleep import outbound

pytestmark = pytest.mark.django_db

FILLER = "Our team answers every question within a day, and most orders leave the warehouse the same day. " * 3


def page(title: str, body: str, links: str = "") -> str:
    return f"""<!doctype html><html><head><title>{title} | Acme Help</title><script>var x = 1;</script></head>
<body><header><a href="/">Acme</a><nav><a href="/help/menu">Menu</a></nav></header>
<main><h1>{title}</h1>{body}{links}</main><footer>© Acme</footer></body></html>"""


class FakeSite:
    """Answers outbound requests from a dict of address → (status, headers, text)."""

    def __init__(self, pages: dict):
        self.pages = pages
        self.asked: list[str] = []

    def request(self, method, url, *, headers=None, timeout=10, **kwargs):
        answer = self.pages.get(url)
        if method == "HEAD":
            # Only where the start address leads matters.
            redirect = isinstance(answer, tuple) and answer[0] in (301, 302)
            if isinstance(answer, Exception):
                raise answer
            return httpx.Response(
                301 if redirect else 200, headers=answer[1] if redirect else {}, request=httpx.Request(method, url)
            )
        self.asked.append(url)
        if isinstance(answer, Exception):
            raise answer
        if answer is None:
            return httpx.Response(404, request=httpx.Request(method, url))
        status, extra, text = answer
        return httpx.Response(status, headers=extra, text=text, request=httpx.Request(method, url))


def html(text: str) -> tuple:
    return 200, {"content-type": "text/html; charset=utf-8"}, text


@pytest.fixture
def site(monkeypatch):
    def install(pages: dict) -> FakeSite:
        fake = FakeSite(pages)
        monkeypatch.setattr(outbound, "request", fake.request)
        return fake

    return install


HELP = {
    "https://acme.test/robots.txt": (200, {"content-type": "text/plain"}, "User-agent: *\nDisallow: /help/secret\n"),
    "https://acme.test/help": html(
        page(
            "Help center",
            f"<p>{FILLER}</p>",
            '<a href="/help/shipping">Shipping</a> <a href="shipping#rates">Rates</a>'
            ' <a href="/help/returns?x=1">Returns</a>'
            ' <a href="/pricing">Pricing</a> <a href="/help/guide.pdf">PDF</a> <a href="mailto:a@acme.test">Mail</a>'
            ' <a href="https://other.test/help/x">Other</a> <a href="/help/secret">Secret</a>'
            ' <a href="/help/empty">Empty</a> <a href="/help/old">Old</a>',
        )
    ),
    "https://acme.test/help/shipping": html(
        page(
            "Shipping",
            f"<p>{FILLER}</p><h2>Rates</h2><ul><li>Europe: <b>5 EUR</b><li>World: 15 EUR</ul>"
            "<table><tr><th>Zone</th><th>Days</th></tr><tr><td>EU</td><td>2-4</td></tr></table>"
            '<p>See <a href="/help/returns">returns</a>.</p><pre>code  kept</pre>',
        )
    ),
    "https://acme.test/help/returns": html(
        page("Returns", f"<p>{FILLER}</p><ol><li>Pack it</li><li>Send it</li></ol>")
    ),
    "https://acme.test/help/empty": html(
        '<html><body><div id="app"></div><script src="/app.js"></script></body></html>'
    ),
    "https://acme.test/help/old": (301, {"location": "/help/returns"}, ""),
    "https://acme.test/pricing": html(page("Pricing", f"<p>{FILLER}</p>")),
    "https://acme.test/help/secret": html(page("Secret", f"<p>{FILLER}</p>")),
}


def test_a_page_becomes_markdown():
    text = HELP["https://acme.test/help/shipping"][2]
    read = website.read(text, "https://acme.test/help/shipping")
    assert read.title == "Shipping"
    assert read.body.startswith(FILLER.strip()[:40])
    assert "## Rates" in read.body
    assert "- Europe: **5 EUR**\n- World: 15 EUR" in read.body
    assert "| Zone | Days |\n| --- | --- |\n| EU | 2-4 |" in read.body
    assert "See [returns](https://acme.test/help/returns)." in read.body
    assert "```\ncode  kept\n```" in read.body
    # Menus, scripts, the footer and the title (shown apart) are left out.
    for gone in ("Menu", "var x", "© Acme", "# Shipping"):
        assert gone not in read.body


def test_a_page_without_main_drops_its_frame():
    text = (
        "<html><head><title>Hours - Acme</title></head>"
        f"<body><header>Logo</header><p>{FILLER}</p><aside>Ad</aside></body></html>"
    )
    read = website.read(text, "https://acme.test/hours")
    assert read.title == "Hours"
    assert read.body == FILLER.strip()


def test_import_reads_the_pages_under_the_address(site, workspace):
    fake = site(HELP)
    state = website.import_website(workspace.id, "https://acme.test/help")

    assert state["status"] == "done"
    assert (state["pages"], state["created"], state["updated"]) == (3, 3, 0)
    articles = {a.source_url: a for a in Article.objects.filter(workspace=workspace)}
    assert set(articles) == {
        "https://acme.test/help",
        "https://acme.test/help/shipping",
        "https://acme.test/help/returns",
    }
    assert articles["https://acme.test/help/returns"].title == "Returns"
    assert all(a.published for a in articles.values())
    # Outside the address, other sites, files, robots.txt's no, and each page only once.
    for never in ("https://acme.test/pricing", "https://other.test/help/x", "https://acme.test/help/guide.pdf"):
        assert never not in fake.asked
    assert "https://acme.test/help/secret" not in fake.asked
    assert fake.asked.count("https://acme.test/help/returns") == 1
    assert website.status(workspace.id)["status"] == "done"


def test_a_second_import_refreshes_and_keeps_the_teams_edits(site, workspace):
    site(HELP)
    website.import_website(workspace.id, "https://acme.test/help")
    edited = Article.objects.get(source_url="https://acme.test/help/returns")
    edited.body, edited.edited_by_hand = "Our own words.", True
    edited.save()

    changed = dict(HELP)
    changed["https://acme.test/help/shipping"] = html(page("Shipping", f"<p>{FILLER} New rates.</p>"))
    changed["https://acme.test/help/returns"] = html(page("Returns", f"<p>{FILLER} Changed.</p>"))
    site(changed)
    state = website.import_website(workspace.id, "https://acme.test/help")

    assert (state["created"], state["updated"]) == (0, 1)
    assert "New rates." in Article.objects.get(source_url="https://acme.test/help/shipping").body
    assert Article.objects.get(pk=edited.pk).body == "Our own words."
    assert Article.objects.filter(workspace=workspace).count() == 3


def test_a_redirect_out_of_the_address_is_not_followed(site, workspace):
    fake = site(
        {
            "https://acme.test/help": html(page("Help", f"<p>{FILLER}</p>", '<a href="/help/away">Away</a>')),
            "https://acme.test/help/away": (302, {"location": "https://evil.test/"}, ""),
        }
    )
    state = website.import_website(workspace.id, "https://acme.test/help")
    assert state["pages"] == 1
    assert "https://evil.test/" not in fake.asked


def test_a_start_address_that_moves_is_read_where_it_is(site, workspace):
    moved = {k.replace("https://acme.test", "https://www.acme.test"): v for k, v in HELP.items()}
    fake = site({"https://acme.test/help": (301, {"location": "https://www.acme.test/help"}, ""), **moved})
    state = website.import_website(workspace.id, "https://acme.test/help")
    assert (state["status"], state["pages"]) == ("done", 3)
    assert "https://www.acme.test/help/shipping" in fake.asked


def test_a_missing_start_page_says_so(site, workspace):
    site({})
    state = website.import_website(workspace.id, "https://acme.test/help")
    assert state["status"] == "failed"
    assert "didn't answer with a web page" in state["error"]


def test_the_page_cap(site, workspace, settings):
    settings.KNOWLEDGE_IMPORT_MAX_PAGES = 2
    site(HELP)
    assert website.import_website(workspace.id, "https://acme.test/help")["pages"] == 2


def test_a_private_address_fails_with_the_reason(site, workspace):
    site({"https://acme.test/help": outbound.BlockedAddress("acme.test is on a private network.")})
    state = website.import_website(workspace.id, "https://acme.test/help")
    assert state["status"] == "failed"
    assert "private network" in state["error"]


def test_a_site_built_in_the_browser_has_nothing_to_read(site, workspace):
    site({"https://acme.test/help": HELP["https://acme.test/help/empty"]})
    state = website.import_website(workspace.id, "https://acme.test/help")
    assert state["status"] == "failed"
    assert "JavaScript" in state["error"]
    assert not Article.objects.filter(workspace=workspace).exists()


# --- the API ---


def test_starting_an_import_and_reading_how_it_went(api, workspace, site):
    site(HELP)
    path = f"/workspaces/{workspace.id}/articles/import"
    assert api.get(path).json()["status"] == "none"

    started = api.post(path, {"url": "acme.test/help"})
    assert started.status_code == 200
    assert started.json()["url"] == "https://acme.test/help"
    # The job runs at once in tests.
    done = api.get(path).json()
    assert done["status"] == "done" and done["created"] == 3
    assert {a["source_url"] for a in api.get(f"/workspaces/{workspace.id}/articles").json()} >= {
        "https://acme.test/help/shipping"
    }


def test_one_import_at_a_time(api, workspace, site):
    site(HELP)
    website.cache.set(website.status_key(workspace.id), {"status": "running", "started": website.time.time()}, 60)
    response = api.post(f"/workspaces/{workspace.id}/articles/import", {"url": "https://acme.test/help"})
    assert response.status_code == 400
    assert "already running" in response.json()["detail"]


@pytest.mark.parametrize("url", ["ftp://acme.test/help", "https://"])
def test_only_web_addresses(api, workspace, url):
    assert api.post(f"/workspaces/{workspace.id}/articles/import", {"url": url}).status_code == 400


def test_editing_an_imported_article_keeps_it_from_the_next_import(api, workspace):
    imported = Article.objects.create(workspace=workspace, title="T", body="B", source_url="https://acme.test/help")
    own = Article.objects.create(workspace=workspace, title="Own", body="B")
    for article in (imported, own):
        api.put(f"/workspaces/{workspace.id}/articles/{article.id}", {"title": "New", "body": "B"})
    imported.refresh_from_db()
    own.refresh_from_db()
    assert imported.edited_by_hand and not own.edited_by_hand


def test_an_address_cloudflare_hid_is_read_back():
    code = "422a272e320223212f276c36273136"  # help@acme.test, as Cloudflare hides it
    text = (
        "<html><head><title>Contact - Acme</title></head><body><main>"
        f'<p>Write to <a href="/cdn-cgi/l/email-protection#{code}" class="__cf_email__"'
        f' data-cfemail="{code}">[email&#160;protected]</a>.</p>'
        f'<p>Or <span class="__cf_email__" data-cfemail="{code}">[email&#160;protected]</span>, {FILLER}</p>'
        f'<p><a href="/cdn-cgi/l/email-protection#zz">[email&#160;protected]</a></p>'
        "</main></body></html>"
    )
    body = website.read(text, "https://acme.test/contact").body
    assert "Write to [help@acme.test](mailto:help@acme.test)." in body
    assert "Or help@acme.test," in body
    assert "cdn-cgi" not in body
    assert "protected" not in body
