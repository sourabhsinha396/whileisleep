"""How the AI agent is doing: how many chats it handled alone, what visitors thought of its
answers, what it cost, and where it fell short (so the team knows what to teach it next)."""

from datetime import date, datetime, timedelta
from decimal import Decimal

from django.db.models import Count, Exists, OuterRef, Q, Subquery, Sum
from django.db.models.functions import TruncDate
from django.utils import timezone
from ninja import Router, Schema

from apps.accounts.security import token_auth
from apps.conversations.models import Conversation, Message
from apps.workspaces.services import member_workspace

from .models import Turn

router = Router(tags=["performance"], auth=token_auth)

MAX_DAYS = 365
# Entries in each list of shortfalls.
SHOWN = 8
# Characters of a message shown in a list.
TEXT = 200
# How request_human (apps.conversations.services) words its note.
HANDOFF_NOTE = "Visitor asked for a person."


class DayOut(Schema):
    day: date
    ai_alone: int
    handed_off: int
    no_reply: int


class ShortfallOut(Schema):
    conversation_id: int
    # The message to open the chat at.
    message_id: int | None
    # What the visitor asked.
    question: str
    # The answer that didn't help, or why the chat went to the team.
    detail: str
    created_at: datetime


class PerformanceOut(Schema):
    days: int
    # Chats started in the period with a visitor message in them, spam left out.
    conversations: int
    # The AI answered and nobody from the team had to.
    ai_alone: int
    # Handed to the team, or a teammate wrote.
    handed_off: int
    # Nobody answered: the AI was off, or a chat is still waiting.
    no_reply: int
    # Visitors' thumbs on the AI's answers.
    helpful: int
    not_helpful: int
    # US dollars the AI's replies cost, where the provider reports it.
    cost: Decimal
    daily: list[DayOut]
    unhelpful: list[ShortfallOut]
    handoffs: list[ShortfallOut]


def _short(text: str | None) -> str:
    text = " ".join((text or "").split())
    return text if len(text) <= TEXT else text[: TEXT - 1].rstrip() + "…"


def _reason(note: str | None) -> str:
    if not note:
        return "A teammate stepped in."
    reason = note.removeprefix(HANDOFF_NOTE).strip().removeprefix("Reason:").strip()
    return reason or "The visitor asked for a person."


@router.get("/workspaces/{workspace_id}/ai/performance", response=PerformanceOut)
def performance(request, workspace_id: int, days: int = 30):
    workspace = member_workspace(request.auth, workspace_id)
    days = max(1, min(days, MAX_DAYS))
    since = timezone.now() - timedelta(days=days)

    messages = Message.objects.filter(conversation=OuterRef("pk"))
    visitor_messages = messages.filter(sender=Message.Sender.VISITOR).order_by("id")
    chats = (
        Conversation.objects.filter(workspace=workspace, created_at__gte=since)
        .exclude(status=Conversation.Status.SPAM)
        .filter(Exists(visitor_messages))
        .annotate(
            ai=Exists(messages.filter(sender=Message.Sender.BOT, from_page=False)),
            team=Exists(messages.filter(sender=Message.Sender.AGENT, is_note=False)),
        )
    )
    handed = Q(human_requested=True) | Q(team=True)
    counts = {
        "ai_alone": Count("id", filter=Q(ai=True) & ~handed),
        "handed_off": Count("id", filter=handed),
        "no_reply": Count("id", filter=Q(ai=False) & ~handed),
    }
    totals = chats.aggregate(conversations=Count("id"), **counts)

    by_day = {row["day"]: row for row in chats.annotate(day=TruncDate("created_at")).values("day").annotate(**counts)}
    today = timezone.localdate()
    daily = []
    for back in range(days - 1, -1, -1):
        day = today - timedelta(days=back)
        row = by_day.get(day, {})
        daily.append({"day": day, **{key: row.get(key, 0) for key in counts}})

    replies = Message.objects.filter(
        conversation__workspace=workspace, sender=Message.Sender.BOT, from_page=False, created_at__gte=since
    ).exclude(conversation__status=Conversation.Status.SPAM)
    ratings = replies.aggregate(helpful=Count("id", filter=Q(rating=1)), not_helpful=Count("id", filter=Q(rating=-1)))

    asked_before = Message.objects.filter(
        conversation=OuterRef("conversation"), sender=Message.Sender.VISITOR, id__lt=OuterRef("id")
    ).order_by("-id")
    unhelpful = [
        {
            "conversation_id": m.conversation_id,
            "message_id": m.id,
            "question": _short(m.question),
            "detail": _short(m.body),
            "created_at": m.created_at,
        }
        for m in replies.filter(rating=-1)
        .annotate(question=Subquery(asked_before.values("body")[:1]))
        .order_by("-id")[:SHOWN]
    ]

    notes = messages.filter(sender=Message.Sender.SYSTEM, body__startswith=HANDOFF_NOTE).order_by("-id")
    handoffs = [
        {
            "conversation_id": c.id,
            "message_id": c.first_id,
            "question": _short(c.question),
            "detail": _reason(c.note),
            "created_at": c.created_at,
        }
        for c in chats.filter(handed)
        .annotate(
            question=Subquery(visitor_messages.values("body")[:1]),
            first_id=Subquery(visitor_messages.values("id")[:1]),
            note=Subquery(notes.values("body")[:1]),
        )
        .order_by("-created_at")[:SHOWN]
    ]

    cost = Turn.objects.filter(workspace=workspace, created_at__gte=since).aggregate(cost=Sum("cost"))["cost"]
    return {
        "days": days,
        **totals,
        **ratings,
        "cost": cost or Decimal(0),
        "daily": daily,
        "unhelpful": unhelpful,
        "handoffs": handoffs,
    }
