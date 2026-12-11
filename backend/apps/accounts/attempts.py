"""A limit on guessing passwords, shared by the two forms that take one: the dashboard's log-in
(apis.py) and Django's admin (admin.py). They open the same accounts, so they count together.

Tries are counted by address and email together, so a stranger failing on purpose locks out only
themselves. A second, higher limit on the email alone stops guessing from many addresses.
"""

import hashlib

from django.conf import settings

from apps.conversations.limits import forget, hit
from whileisleep.client_ip import client_ip

WINDOW_SECONDS = 15 * 60
TOO_MANY = "Too many tries. Wait 15 minutes and try again."


def _keys(request, email: str) -> tuple[str, str]:
    # Hashed: whatever was typed, of any length, fits in a cache key, and no email is kept there.
    who = hashlib.sha256(email.strip().lower().encode()).hexdigest()
    return f"{client_ip(request) or '-'}:{who}", who


def allow(request, email: str) -> bool:
    """Counts one try, before the password is checked, so tries sent all at once can't slip past."""
    here, anywhere = _keys(request, email)
    limits = settings.RATE_LIMITS
    # In this order: an address past its own limit uses up nothing of the email's.
    return hit("login", here, limits["logins_per_ip_and_email_per_15_minutes"], WINDOW_SECONDS) and hit(
        "login_email", anywhere, limits["logins_per_email_per_15_minutes"], WINDOW_SECONDS
    )


def succeeded(request, email: str) -> None:
    """The password was right: this address starts again from none."""
    forget("login", _keys(request, email)[0], WINDOW_SECONDS)
