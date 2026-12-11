from django.contrib import admin
from django.core.exceptions import ValidationError

from whileisleep.admin import Admin, AdminForm, shortened

from . import rules
from .models import McpServer, Playbook, Rule, Tool, Turn


@admin.register(McpServer)
class McpServerAdmin(Admin):
    list_display = ("id", "name", "workspace", shortened("url"), "enabled", "last_synced_at", shortened("last_error"))
    list_display_links = ("id", "name")
    list_select_related = ("workspace",)
    search_fields = ("name", "url", "workspace__slug", "workspace__name")


@admin.register(Tool)
class ToolAdmin(Admin):
    list_display = ("id", "name", "workspace", "method", shortened("url"), "mcp_server", "confirm_first", "enabled")
    list_display_links = ("id", "name")
    list_select_related = ("workspace", "mcp_server")
    search_fields = ("name", "description", "url", "mcp_server__name", "workspace__slug", "workspace__name")


class RuleForm(AdminForm):
    def clean(self):
        """As strict as the dashboard: a malformed rule would fail on every visitor message."""
        data = super().clean()
        if "conditions" in data and "actions" in data:
            try:
                rules.validate(data["conditions"], data["actions"])
            except rules.InvalidRule as error:
                raise ValidationError(str(error)) from error
        return data


@admin.register(Rule)
class RuleAdmin(Admin):
    form = RuleForm
    list_display = ("id", "name", "workspace", "position", "enabled", "match_count", "last_matched_at")
    list_display_links = ("id", "name")
    list_select_related = ("workspace",)
    search_fields = ("name", "workspace__slug", "workspace__name")


@admin.register(Playbook)
class PlaybookAdmin(Admin):
    list_display = ("id", "title", "workspace", shortened("when_to_use"), "enabled", "updated_at")
    list_display_links = ("id", "title")
    list_select_related = ("workspace",)
    search_fields = ("title", "when_to_use", "instructions", "workspace__slug", "workspace__name")


@admin.register(Turn)
class TurnAdmin(Admin):
    list_display = (
        "id",
        "conversation",
        "workspace",
        "stage",
        "rule",
        "model",
        "llm_calls",
        "cost",
        "duration_ms",
        shortened("error"),
        "created_at",
    )
    list_display_links = ("id",)
    list_select_related = ("workspace", "conversation__visitor", "rule")
    search_fields = ("conversation__id__exact", "stage", "model", "error", "rule__name", "workspace__slug")
