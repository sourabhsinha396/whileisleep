"""Dashboard logins in an httpOnly cookie.

The browser keeps the token where the page's scripts can't read it, so a script slipped into the
page can't carry it off. Being a cookie, the browser also sends it with requests other sites start,
so a request that changes something is accepted on the cookie only when it comes from our own
site (its Origin, or else its Referer). The cookie is also SameSite=Lax, which keeps it off most
of those requests in the first place.

`Authorization: Bearer <token>` still works, for scripts and tests: a browser never adds it by itself.
"""

from urllib.parse import urlsplit

from django.conf import settings
from django.http import HttpRequest, HttpResponse

from .models import AuthToken

COOKIE = "wis_session"
# Only the API needs it, the live streams included.
PATH = "/api/"
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def start(response: HttpResponse, user) -> None:
    """Logs `user` in: a new token, in the cookie."""
    set_cookie(response, AuthToken.objects.create(user=user).key)


def set_cookie(response: HttpResponse, raw: str) -> None:
    response.set_cookie(
        COOKIE,
        raw,
        max_age=settings.DASHBOARD_SESSION_DAYS * 24 * 3600,
        path=PATH,
        secure=settings.SESSION_COOKIE_SECURE,
        httponly=True,
        samesite="Lax",
    )


def end(request: HttpRequest, response: HttpResponse) -> None:
    """Logs this browser (or bearer) out."""
    raw, _ = token_of(request)
    if raw:
        AuthToken.matching(raw).delete()
    response.delete_cookie(COOKIE, path=PATH, samesite="Lax")


def token_of(request: HttpRequest) -> tuple[str, bool]:
    """(token, whether it came from the cookie). A bearer header wins."""
    scheme, _, key = request.headers.get("Authorization", "").partition(" ")
    if scheme.lower() == "bearer" and key.strip():
        return key.strip(), False
    return request.COOKIES.get(COOKIE, ""), True


def from_our_site(request: HttpRequest) -> bool:
    """Whether the page that sent this request is one of ours. Browsers send Origin with every
    request that changes something; Referer is the fallback for the few that don't."""
    sent = request.headers.get("Origin") or request.headers.get("Referer") or ""
    if not sent or sent == "null":
        return False
    parts = urlsplit(sent)
    origin = f"{parts.scheme}://{parts.netloc}".lower()
    ours = {urlsplit(settings.SITE_URL)._replace(path="", query="", fragment="").geturl().lower()}
    ours.add(f"{request.scheme}://{request.get_host()}".lower())
    return origin in ours


def user_for(request: HttpRequest):
    """Who is logged in on this request, or None."""
    raw, from_cookie = token_of(request)
    if not raw:
        return None
    if from_cookie and request.method not in SAFE_METHODS and not from_our_site(request):
        return None
    row = AuthToken.matching(raw).first()
    return row.user if row else None
