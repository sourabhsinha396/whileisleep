"""Spam: the team marks a chat as spam, which blocks its visitor and the network they wrote
from. Blocked visitors can't load the widget or send anything; "Not spam" undoes it all.
"""

from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from apps.realtime import events

from .models import BlockedAddress, Conversation, Visitor

# A blocked address lapses after this; a visitor stays blocked until unblocked.
ADDRESS_DAYS = 30


def is_blocked(workspace, visitor: Visitor | None, ip: str | None) -> bool:
    if visitor is not None and visitor.blocked_at is not None:
        return True
    if not ip:
        return False
    since = timezone.now() - timedelta(days=ADDRESS_DAYS)
    return BlockedAddress.objects.filter(workspace=workspace, ip=ip, created_at__gte=since).exists()


def _move(conversations, status: str) -> None:
    for conversation in conversations:
        conversation.status = status
        conversation.unread = False
        conversation.save(update_fields=["status", "unread"])
        events.conversation_changed(conversation)


@transaction.atomic
def mark_spam(conversation: Conversation) -> None:
    """Moves all of the visitor's chats to spam and blocks them and their address."""
    visitor = conversation.visitor
    visitor.blocked_at = timezone.now()
    visitor.save(update_fields=["blocked_at"])
    if visitor.ip:
        BlockedAddress.objects.update_or_create(
            workspace=conversation.workspace, ip=visitor.ip, defaults={"created_at": timezone.now()}
        )
    _move(visitor.conversations.exclude(status=Conversation.Status.SPAM), Conversation.Status.SPAM)


@transaction.atomic
def not_spam(conversation: Conversation) -> None:
    """Unblocks the visitor and their address. This chat goes back to open, their other
    spam chats to resolved."""
    visitor = conversation.visitor
    visitor.blocked_at = None
    visitor.save(update_fields=["blocked_at"])
    if visitor.ip:
        BlockedAddress.objects.filter(workspace=conversation.workspace, ip=visitor.ip).delete()
    others = visitor.conversations.filter(status=Conversation.Status.SPAM).exclude(pk=conversation.pk)
    _move(others, Conversation.Status.RESOLVED)
    _move([conversation], Conversation.Status.OPEN)
