from ninja.security import HttpBearer

from . import sessions


class TokenAuth(HttpBearer):
    """Dashboard auth: the login cookie, or `Authorization: Bearer <token>` (apps.accounts.sessions).
    Sets request.auth to the user."""

    def __call__(self, request):
        return sessions.user_for(request)

    def authenticate(self, request, token):  # pragma: no cover - __call__ does the work
        return sessions.user_for(request)


token_auth = TokenAuth()
