"""The limit on wrong passwords, at the dashboard's log-in and at Django's admin."""

import pytest
from django.contrib.auth import get_user_model
from django.test import Client

from apps.accounts import attempts

pytestmark = pytest.mark.django_db

EMAIL, PASSWORD = "bo@example.com", "longpassword"
TRIES = 6
HOME, ELSEWHERE = "203.0.113.9", "198.51.100.7"


@pytest.fixture(autouse=True)
def direct(settings):
    settings.TRUSTED_PROXY_COUNT = 0  # the address is the connection's own


@pytest.fixture(autouse=True)
def owner(db):
    return get_user_model().objects.create_superuser(EMAIL, EMAIL, PASSWORD)


def app_login(password, email=EMAIL, ip=HOME) -> int:
    data = {"email": email, "password": password}
    return Client().post("/api/v1/auth/login", data, content_type="application/json", REMOTE_ADDR=ip).status_code


def admin_login(password, email=EMAIL, ip=HOME):
    return Client().post("/admin/login/", {"username": email, "password": password}, REMOTE_ADDR=ip)


def test_the_app_refuses_even_the_right_password_after_six_wrong_ones():
    assert [app_login("nope") for _ in range(TRIES)] == [401] * TRIES
    assert app_login(PASSWORD) == 429


def test_the_admin_does_too_and_says_why():
    for _ in range(TRIES):
        response = admin_login("nope")
        assert response.status_code == 200 and attempts.TOO_MANY not in response.content.decode()
    response = admin_login(PASSWORD)
    assert response.status_code == 200
    assert attempts.TOO_MANY in response.content.decode()


def test_the_right_password_still_opens_the_admin():
    assert admin_login(PASSWORD).status_code == 302


def test_both_forms_count_together_however_the_email_is_typed():
    for _ in range(TRIES // 2):
        app_login("nope")
        admin_login("nope", email=EMAIL.upper())
    assert app_login(PASSWORD) == 429
    assert admin_login(PASSWORD).status_code == 200


@pytest.mark.parametrize("login", [app_login, admin_login])
def test_logging_in_starts_the_count_again(login):
    for _ in range(TRIES - 1):
        login("nope")
    login(PASSWORD)
    assert [app_login("nope") for _ in range(TRIES)] == [401] * TRIES


def test_a_stranger_failing_locks_out_only_themselves(settings):
    settings.RATE_LIMITS = settings.RATE_LIMITS | {"logins_per_email_per_15_minutes": TRIES + 2}
    for _ in range(TRIES * 3):
        app_login("nope", ip=ELSEWHERE)
    assert app_login(PASSWORD) == 200


def test_another_account_on_the_same_address_is_not_held_up():
    get_user_model().objects.create_user("ana@example.com", "ana@example.com", PASSWORD)
    for _ in range(TRIES + 1):
        app_login("nope")
    assert app_login(PASSWORD, email="ana@example.com") == 200


def test_guessing_from_many_addresses_is_stopped(settings):
    settings.RATE_LIMITS = settings.RATE_LIMITS | {"logins_per_email_per_15_minutes": 4}
    assert [app_login("nope", ip=f"198.51.100.{n}") for n in range(5)] == [401] * 4 + [429]


def test_the_limit_ends_with_its_window(monkeypatch):
    from apps.conversations import limits

    now = 1_000_000_000.0
    monkeypatch.setattr(limits.time, "time", lambda: now)
    for _ in range(TRIES + 1):
        app_login("nope")
    assert app_login(PASSWORD) == 429
    now += attempts.WINDOW_SECONDS
    assert app_login(PASSWORD) == 200
