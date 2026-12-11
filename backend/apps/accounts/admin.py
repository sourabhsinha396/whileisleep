from django.contrib import admin
from django.contrib.admin.forms import AdminAuthenticationForm
from django.contrib.auth import get_user_model
from django.contrib.auth.admin import UserAdmin as DjangoUserAdmin
from django.core.exceptions import ValidationError

from whileisleep.admin import Admin, SearchById

from . import attempts
from .models import AuthToken, Profile

User = get_user_model()


class LimitedLoginForm(AdminAuthenticationForm):
    """The admin's own log-in form, with the limit on wrong passwords."""

    def clean(self):
        email, password = self.cleaned_data.get("username"), self.cleaned_data.get("password")
        if not email or not password:
            return super().clean()
        if not attempts.allow(self.request, email):
            raise ValidationError(attempts.TOO_MANY, code="too_many")
        cleaned = super().clean()  # raises when the password is wrong or the account isn't staff
        attempts.succeeded(self.request, email)
        return cleaned


admin.site.login_form = LimitedLoginForm


class LowercaseUsername:
    """People log in with their email in lower case (apps.accounts.apis), kept as the username."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if "username" in self.fields:
            self.fields["username"].help_text = "The email they log in with. Changing it changes their email too."

    def clean_username(self):
        self.cleaned_data["username"] = self.cleaned_data["username"].lower()
        check = getattr(super(), "clean_username", None)
        return check() if check else self.cleaned_data["username"]


class UserForm(LowercaseUsername, DjangoUserAdmin.form):
    pass


class NewUserForm(LowercaseUsername, DjangoUserAdmin.add_form):
    pass


admin.site.unregister(User)


@admin.register(User)
class UserAdmin(SearchById, DjangoUserAdmin):
    form = UserForm
    add_form = NewUserForm
    list_display = (
        "id",
        "username",
        "first_name",
        "organization",
        "is_active",
        "is_superuser",
        "last_login",
        "date_joined",
    )
    list_display_links = ("id", "username")
    list_select_related = ("organization",)
    list_filter = ()
    search_fields = ("username", "email", "first_name", "last_name", "organization__name")
    ordering = ("-id",)

    def save_model(self, request, obj, form, change):
        if "username" in form.changed_data and "@" in obj.username:
            obj.email = obj.username
        super().save_model(request, obj, form, change)


@admin.register(Profile)
class ProfileAdmin(Admin):
    list_display = ("id", "user", "photo", "google_id")
    list_display_links = ("id", "user")
    list_select_related = ("user",)
    search_fields = ("user__id__exact", "user__username", "user__first_name", "google_id")


@admin.register(AuthToken)
class AuthTokenAdmin(Admin):
    """Dashboard logins. Deleting one logs that browser out."""

    list_display = ("id", "user", "created_at")
    list_display_links = ("id", "user")
    list_select_related = ("user",)
    search_fields = ("user__id__exact", "user__username", "user__first_name")

    def has_add_permission(self, request):
        return False  # The token is only known to the browser that logged in; one made here opens nothing.
