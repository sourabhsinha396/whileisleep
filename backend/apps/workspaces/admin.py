from django.contrib import admin

from whileisleep.admin import Admin, shortened

from .models import Bucket, Membership, OnboardingMark, Organization, Workspace


@admin.register(Organization)
class OrganizationAdmin(Admin):
    list_display = (
        "id",
        "name",
        "owner",
        "llm_provider",
        "llm_model",
        "fallback_model",
        "ai_replies_per_day",
        "created_at",
    )
    list_display_links = ("id", "name")
    list_select_related = ("owner",)
    search_fields = ("name", "owner__username", "workspaces__slug", "workspaces__name")


@admin.register(Workspace)
class WorkspaceAdmin(Admin):
    list_display = ("id", "name", "slug", "organization", "website", "ai_enabled", "public_key", "created_at")
    list_display_links = ("id", "name", "slug")
    list_select_related = ("organization",)
    search_fields = ("slug", "name", "website", "public_key", "organization__name", "organization__owner__username")
    prepopulated_fields = {"slug": ("name",)}


@admin.register(Membership)
class MembershipAdmin(Admin):
    list_display = ("id", "user", "workspace", "role")
    list_display_links = ("id", "user")
    list_select_related = ("user", "workspace")
    search_fields = ("user__username", "user__first_name", "workspace__slug", "workspace__name", "role")


@admin.register(Bucket)
class BucketAdmin(Admin):
    list_display = ("id", "bucket", "organization", shortened("endpoint_url"), "public_base_url", "created_at")
    list_display_links = ("id", "bucket")
    list_select_related = ("organization",)
    search_fields = ("bucket", "endpoint_url", "public_base_url", "organization__name", "organization__owner__username")


@admin.register(OnboardingMark)
class OnboardingMarkAdmin(Admin):
    list_display = ("id", "step", "workspace", "marked_by", "created_at")
    list_display_links = ("id", "step")
    list_select_related = ("workspace", "marked_by")
    search_fields = ("step", "workspace__slug", "workspace__name", "marked_by__username")
