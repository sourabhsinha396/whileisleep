"""Free AI chats: until an organization adds a provider key of its own, its first chats are
answered by our model on our OpenRouter key, so a new customer sees the AI work before any setup.

A chat becomes free at its first AI reply and stays free; the organization's count of them never
goes down. Each free chat has at most so many AI replies. After that, or once the free chats are
used up, the help center answers by keyword, as it always did without a key.
"""

from django.conf import settings
from django.db import transaction

from apps.conversations.models import Conversation
from apps.workspaces.models import LlmChoice, Organization, Provider

from .models import Turn


def our_model() -> LlmChoice | None:
    if not settings.FREE_AI_KEY:
        return None
    return LlmChoice(Provider.OPENROUTER, settings.FREE_AI_MODEL, settings.FREE_AI_KEY)


def chats_used(organization: Organization) -> int:
    return Conversation.objects.filter(workspace__organization=organization, free_ai=True).count()


def chats_left(organization: Organization) -> int:
    """For the dashboard. 0 once the organization has its own model: it doesn't need them."""
    if organization.llm_ready or our_model() is None:
        return 0
    return max(settings.FREE_AI_CHATS - chats_used(organization), 0)


def models_for(conversation: Conversation) -> list[LlmChoice]:
    """The models that answer this conversation, in order: the organization's own, else ours
    while this is one of its free chats. Empty: none, the help center answers."""
    organization = conversation.workspace.organization
    if organization.llm_ready:
        return organization.llm_choices
    ours = our_model()
    if ours is None or not claim(conversation):
        return []
    return [ours]


def claim(conversation: Conversation) -> bool:
    """Whether this chat is, or now becomes, a free one with a reply left."""
    if not conversation.free_ai:
        with transaction.atomic():
            # Two chats starting at once must not both take the last free one.
            organization = Organization.objects.select_for_update().get(pk=conversation.workspace.organization_id)
            if chats_used(organization) >= settings.FREE_AI_CHATS:
                return False
            Conversation.objects.filter(pk=conversation.pk).update(free_ai=True)
        conversation.free_ai = True
    replies = Turn.objects.filter(conversation=conversation, stage=Turn.Stage.AI).count()
    return replies < settings.FREE_AI_REPLIES_PER_CHAT
