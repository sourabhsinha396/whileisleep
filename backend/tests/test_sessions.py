"""Dashboard logins in an httpOnly cookie, with only the token's hash in the database."""

from datetime import timedelta

import pytest
from django.test import Client
from django.utils import timezone

from apps.accounts import sessions
from apps.accounts.models import AuthToken, digest

from .conftest import Api, session_token
from .factories import AuthTokenFactory, UserFactory

pytestmark = pytest.mark.django_db

SITE = "http://localhost:3004"
OURS = {"HTTP_ORIGIN": SITE}


@pytest.fixture
def browser(settings):
    """A browser that has logged in with a password, on our site."""
    settings.SITE_URL = SITE
    UserFactory(email="ana@example.com", username="ana@example.com", password="longpassword")
    client = Client()
    response = client.post(
        "/api/v1/auth/login",
        {"email": "ana@example.com", "password": "longpassword"},
        content_type="application/json",
        **OURS,
    )
    assert response.status_code == 200
    return client, response


def test_logging_in_sets_an_httponly_cookie_and_hands_out_no_token(browser):
    _, response = browser
    cookie = response.cookies[sessions.COOKIE]
    assert cookie["httponly"] and cookie["samesite"] == "Lax" and cookie["path"] == "/api/"
    assert cookie["max-age"] == 90 * 24 * 3600
    assert "token" not in response.json()
    # Only the hash is kept.
    [row] = AuthToken.objects.all()
    assert row.key_hash == digest(cookie.value) != cookie.value


def test_the_cookie_alone_is_a_login(browser):
    client, _ = browser
    assert client.get("/api/v1/auth/me").json()["email"] == "ana@example.com"


@pytest.mark.parametrize(
    ("headers", "status"),
    [
        (OURS, 200),
        ({"HTTP_REFERER": f"{SITE}/w/acme/settings"}, 200),
        ({"HTTP_ORIGIN": "https://evil.example"}, 401),
        ({"HTTP_ORIGIN": "null"}, 401),
        ({}, 401),
    ],
)
def test_changes_on_the_cookie_must_come_from_our_site(browser, headers, status):
    client, _ = browser
    workspace = {"name": "Two", "website": "https://two.example"}
    response = client.post("/api/v1/workspaces", workspace, content_type="application/json", **headers)
    assert response.status_code == status


def test_a_bearer_needs_no_origin():
    """Scripts and tests send the token themselves; browsers never add this header by themselves."""
    api = Api(token=AuthTokenFactory().key)
    assert api.post("/workspaces", {"name": "Two", "website": "https://two.example"}).status_code == 200


def test_logging_out_ends_the_login_and_clears_the_cookie(browser):
    client, _ = browser
    response = client.post("/api/v1/auth/logout", **OURS)
    assert response.status_code == 200
    assert response.cookies[sessions.COOKIE].value == ""
    assert not AuthToken.objects.exists()
    assert client.get("/api/v1/auth/me").status_code == 401
    # Logged out already: still fine.
    assert client.post("/api/v1/auth/logout", **OURS).status_code == 200


def test_a_login_ends_after_its_days(browser, settings):
    client, _ = browser
    AuthToken.objects.update(created_at=timezone.now() - timedelta(days=settings.DASHBOARD_SESSION_DAYS, minutes=1))
    assert client.get("/api/v1/auth/me").status_code == 401


def test_a_token_from_local_storage_moves_into_the_cookie():
    token = AuthTokenFactory().key
    response = Api(token=token).post("/auth/session")
    assert response.status_code == 200
    assert session_token(response) == token
    assert Api().post("/auth/session").status_code == 401


def test_a_new_row_holds_the_hash_of_its_one_time_key():
    row = AuthToken.objects.create(user=UserFactory())
    assert row.key.startswith("at_") and AuthToken.objects.get(pk=row.pk).key_hash == digest(row.key)
    assert AuthToken.matching(row.key).get().user == row.user
