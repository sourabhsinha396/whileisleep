"""Everything a plugin may use of whileisleep. Plugins import from here and nowhere else in
`apps`, so the rest can change without breaking them (tests/test_plugins.py checks ours)."""

from pathlib import Path

from django.conf import settings
from django.contrib.auth import get_user_model

from apps.conversations import attributes
from apps.conversations.models import Conversation, Message
from apps.conversations.services import reply_as, set_human_requested, set_status
from apps.conversations.signals import (
    AI_RESUMED,
    CONTACT_UPDATED,
    MESSAGE,
    PERSON_REQUESTED,
    REOPENED,
    RESOLVED,
    STARTED,
    TEAM_NOTIFIED,
    Event,
)

from .http import Unreachable, request
from .models import Delivery, Integration, Thread
from .plugin import (
    BadRequest,
    Connection,
    Field,
    Job,
    Option,
    Plugin,
    PluginError,
    Received,
    Shown,
    WebhookRequest,
)

__all__ = [
    "AI_RESUMED",
    "CONTACT_UPDATED",
    "MESSAGE",
    "PERSON_REQUESTED",
    "REOPENED",
    "RESOLVED",
    "STARTED",
    "TEAM_NOTIFIED",
    "BadRequest",
    "Connection",
    "Conversation",
    "Event",
    "Field",
    "Integration",
    "Job",
    "Message",
    "Option",
    "Plugin",
    "PluginError",
    "Received",
    "Shown",
    "Thread",
    "Unreachable",
    "WebhookRequest",
    "add_note",
    "attributes_of",
    "conversation_in",
    "display_name",
    "email_is_verified",
    "find_integration",
    "find_thread",
    "give_to_ai",
    "icon_of",
    "inbox_url",
    "integrations_of_account",
    "link_thread",
    "needs_person",
    "reopen",
    "reply",
    "request",
    "resolve",
    "teammate",
    "thread_expected",
    "thread_of",
    "transcript",
    "webhook_url",
]

# --- About the plugin itself ---


def icon_of(file: str) -> str:
    """icon.svg beside the module whose __file__ this is."""
    return (Path(file).parent / "icon.svg").read_text(encoding="utf-8")


def webhook_url(plugin: Plugin) -> str:
    """Where the service sends what `receive` gets."""
    return f"{settings.SITE_URL}/api/v1/integrations/{plugin.id}/webhook"


# --- Looking things up ---


def find_integration(plugin: Plugin, account_id: str) -> Integration | None:
    """For a plugin whose every connection has an account id of its own."""
    if not account_id:
        return None
    rows = Integration.objects.filter(plugin=plugin.id, account_id=account_id)
    return rows.select_related("workspace", "connected_by").first()


def conversation_in(integration: Integration, conversation_id) -> Conversation | None:
    """The conversation with this id, if it is in the integration's workspace."""
    if type(conversation_id) is not int:
        return None
    rows = Conversation.objects.filter(workspace_id=integration.workspace_id, pk=conversation_id)
    return rows.select_related("visitor", "workspace").first()


def attributes_of(target) -> dict:
    """What is known about a visitor or a conversation, by name."""
    return {row["key"]: row["value"] for row in attributes.listing(target)}


def integrations_of_account(plugin: Plugin, account_id: str):
    """Every workspace's connection to this account: one Slack can serve several sites."""
    return Integration.objects.filter(plugin=plugin.id, account_id=account_id)


def thread_of(integration: Integration, conversation: Conversation) -> Thread | None:
    return Thread.objects.filter(integration=integration, conversation=conversation).first()


def thread_expected(integration: Integration, conversation: Conversation) -> bool:
    """There is a thread, or an event on its way that may start one."""
    pending = Delivery.objects.filter(
        integration=integration, conversation=conversation, status=Delivery.Status.PENDING
    )
    return thread_of(integration, conversation) is not None or pending.exists()


def find_thread(plugin: Plugin, account_id: str, external_id: str) -> Thread | None:
    """The thread a webhook is about, with its integration and conversation."""
    return (
        Thread.objects.filter(
            integration__plugin=plugin.id, integration__account_id=account_id, external_id=external_id
        )
        .select_related("integration__workspace", "conversation__visitor", "conversation__workspace")
        .first()
    )


def link_thread(integration: Integration, conversation: Conversation, external_id: str, **data) -> Thread:
    return Thread.objects.create(integration=integration, conversation=conversation, external_id=external_id, data=data)


def teammate(workspace, email: str):
    """The member of the workspace with this email, if there is one. Only they may act for it."""
    if not email:
        return None
    return (
        get_user_model().objects.filter(email__iexact=email, is_active=True, memberships__workspace=workspace).first()
    )


def needs_person(conversation: Conversation) -> bool:
    """Nobody but the team will answer: it was handed over, or the AI is off."""
    return conversation.human_requested or not conversation.workspace.ai_enabled


def email_is_verified(visitor) -> bool:
    """The website's server vouched for the visitor's email; otherwise anyone may have typed it."""
    return attributes.is_verified(visitor, "email")


def inbox_url(conversation: Conversation) -> str:
    return f"{settings.SITE_URL}/w/{conversation.workspace.slug}/inbox?c={conversation.pk}"


def display_name(user) -> str:
    return user.first_name or user.email


def transcript(conversation: Conversation, limit: int, up_to: int | None = None) -> list[Message]:
    """The newest messages the visitor can see, oldest first, ending with the message `up_to`."""
    rows = conversation.messages.filter(is_note=False).exclude(sender=Message.Sender.SYSTEM)
    if up_to is not None:
        rows = rows.filter(pk__lte=up_to)
    rows = rows.select_related("author").prefetch_related("attachments").order_by("-id")[:limit]
    return list(rows)[::-1]


# --- Acting for a teammate ---
# Each takes the integration it came through, which is then not told about it again.


def reply(integration: Integration, conversation: Conversation, user, text: str) -> Message:
    """Sends the visitor a message from this teammate."""
    return reply_as(user, conversation, text, origin=integration.origin)


def add_note(integration: Integration, conversation: Conversation, user, text: str) -> Message:
    """Only the team sees it."""
    return reply_as(user, conversation, text, is_note=True, origin=integration.origin)


def resolve(integration: Integration, conversation: Conversation, user) -> None:
    set_status(conversation, Conversation.Status.RESOLVED, by=user, origin=integration.origin)


def reopen(integration: Integration, conversation: Conversation, user) -> None:
    set_status(conversation, Conversation.Status.OPEN, by=user, origin=integration.origin)


def give_to_ai(integration: Integration, conversation: Conversation, user) -> None:
    set_human_requested(conversation, False, by=user, origin=integration.origin)
