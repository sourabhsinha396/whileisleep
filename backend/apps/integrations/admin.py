from django.contrib import admin

from whileisleep.admin import Admin, shortened

from .models import Delivery, Integration, Thread


@admin.register(Integration)
class IntegrationAdmin(Admin):
    list_display = ("id", "plugin", "workspace", "account_name", "connected_by", shortened("last_error"), "created_at")
    list_display_links = ("id", "plugin")
    list_select_related = ("workspace", "connected_by")
    search_fields = ("plugin", "account_id", "account_name", "workspace__slug", "workspace__name")


@admin.register(Thread)
class ThreadAdmin(Admin):
    list_display = ("id", "external_id", "integration", "conversation")
    list_display_links = ("id", "external_id")
    list_select_related = ("integration__workspace", "conversation__visitor")
    search_fields = ("conversation__id__exact", "external_id", "integration__plugin", "integration__workspace__slug")


@admin.register(Delivery)
class DeliveryAdmin(Admin):
    list_display = ("id", "event", "integration", "conversation", "status", "attempts", "due_at", shortened("detail"))
    list_display_links = ("id", "event")
    list_select_related = ("integration__workspace", "conversation__visitor")
    search_fields = (
        "conversation__id__exact",
        "event",
        "status",
        "detail",
        "integration__plugin",
        "integration__workspace__slug",
    )
