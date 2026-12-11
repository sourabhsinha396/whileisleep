from django.contrib import admin

from whileisleep.admin import Admin, shortened

from . import attributes
from .models import Attachment, BlockedAddress, Conversation, Message, SavedReply, Visitor


@admin.register(Visitor)
class VisitorAdmin(Admin):
    list_display = ("id", "display_name", "email", "external_id", "workspace", "ip", "blocked_at", "last_seen")
    list_display_links = ("id", "display_name")
    list_select_related = ("workspace",)
    search_fields = ("name", "email", "external_id", "ip", "workspace__slug")

    def save_model(self, request, obj, form, change):
        """A name or an email is an attribute too, which rules and the AI read."""
        known = dict(obj.attributes or {})
        for key in attributes.COLUMNS:
            if key in form.changed_data:
                known.pop(key, None)
                if value := getattr(obj, key):
                    known[key] = {"value": value, "source": str(attributes.Source.AGENT)}
        obj.attributes = known
        super().save_model(request, obj, form, change)


@admin.register(Conversation)
class ConversationAdmin(Admin):
    list_display = (
        "id",
        "visitor",
        "workspace",
        "status",
        "assignee",
        "human_requested",
        "unread",
        "tags",
        "last_message_at",
    )
    list_display_links = ("id", "visitor")
    list_select_related = ("workspace", "visitor", "assignee")
    search_fields = (
        "visitor__id__exact",
        "visitor__name",
        "visitor__email",
        "workspace__slug",
        "assignee__username",
        "status",
        "tags",
    )


@admin.register(Message)
class MessageAdmin(Admin):
    list_display = (
        "id",
        "conversation",
        "workspace",
        "sender",
        shortened("body", 100),
        "is_note",
        "rating",
        "created_at",
    )
    list_display_links = ("id",)
    list_select_related = ("conversation__visitor", "conversation__workspace")
    search_fields = ("conversation__id__exact", "body", "intent", "conversation__workspace__slug")

    @admin.display(ordering="conversation__workspace__name")
    def workspace(self, message):
        return message.conversation.workspace


@admin.register(SavedReply)
class SavedReplyAdmin(Admin):
    list_display = ("id", "shortcut", "workspace", shortened("body"), "updated_at")
    list_display_links = ("id", "shortcut")
    list_select_related = ("workspace",)
    search_fields = ("shortcut", "body", "workspace__slug", "workspace__name")


@admin.register(Attachment)
class AttachmentAdmin(Admin):
    list_display = (
        "id",
        "name",
        "workspace",
        "message",
        "content_type",
        "size",
        "visitor",
        "uploaded_by",
        "created_at",
    )
    list_display_links = ("id", "name")
    list_select_related = ("workspace", "message", "visitor", "uploaded_by")
    search_fields = ("message__id__exact", "name", "path", "content_type", "workspace__slug", "uploaded_by__username")


@admin.register(BlockedAddress)
class BlockedAddressAdmin(Admin):
    list_display = ("id", "ip", "workspace", "created_at")
    list_display_links = ("id", "ip")
    list_select_related = ("workspace",)
    search_fields = ("ip", "workspace__slug", "workspace__name")
