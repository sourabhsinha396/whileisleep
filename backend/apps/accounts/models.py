import hashlib
import secrets
from datetime import timedelta

from django.conf import settings
from django.db import models
from django.utils import timezone

from whileisleep.folders import user_photo


def new_token() -> str:
    return "at_" + secrets.token_urlsafe(32)


def digest(raw: str) -> str:
    """What the database keeps of a token: its SHA-256. A copy of the table logs nobody in."""
    return hashlib.sha256(raw.encode()).hexdigest()


class AuthToken(models.Model):
    """One dashboard login. The browser holds the token in an httpOnly cookie
    (apps.accounts.sessions); here is only its hash. Deleting the row logs that session out.

    The token itself exists only while the login is made: `AuthToken.objects.create(user=...)`
    puts it on the new row as `.key`, once, to hand to the browser.
    """

    key_hash = models.CharField(max_length=64, unique=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="auth_tokens")
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"token for {self.user}"

    def save(self, *args, **kwargs):
        if not self.key_hash:
            self.key = new_token()
            self.key_hash = digest(self.key)
        super().save(*args, **kwargs)

    @staticmethod
    def matching(raw: str):
        """The live login this token is for, as a queryset (also for async views)."""
        since = timezone.now() - timedelta(days=settings.DASHBOARD_SESSION_DAYS)
        return AuthToken.objects.select_related("user").filter(
            key_hash=digest(raw), user__is_active=True, created_at__gte=since
        )


class Profile(models.Model):
    """What we keep about a person beyond Django's user. Made on first use, so it may be absent."""

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="profile")
    # Visitors see it next to this person's replies, in every workspace they belong to.
    photo = models.FileField(upload_to=user_photo, max_length=200, blank=True)
    # Their account at Google, once they have logged in with it. An email can change hands; this can't.
    google_id = models.CharField(max_length=255, unique=True, null=True, blank=True)

    def __str__(self):
        return f"profile of {self.user}"


def photo_url(user) -> str:
    """Load `profile` with select_related before calling this for many users."""
    profile = getattr(user, "profile", None)
    return profile.photo.url if profile and profile.photo else ""
