from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from apps.agent.models import Turn
from apps.conversations.models import Conversation, Message
from apps.conversations.services import request_human

from .factories import ConversationFactory, MessageFactory, WorkspaceFactory

pytestmark = pytest.mark.django_db

BOT = Message.Sender.BOT


def chat(workspace, *said, **fields) -> Conversation:
    """A conversation with these (sender, body) messages, the visitor first."""
    conversation = ConversationFactory(workspace=workspace, **fields)
    for sender, body in said:
        MessageFactory(conversation=conversation, sender=sender, body=body)
    return conversation


def performance(api, workspace, **params):
    response = api.get(f"/workspaces/{workspace.id}/ai/performance", **params)
    assert response.status_code == 200, response.content
    return response.json()


def test_counts_what_the_ai_handled_alone_and_what_went_to_the_team(api, workspace):
    chat(workspace, ("visitor", "Do you ship to Canada?"), (BOT, "Yes, in 5 days."))
    chat(workspace, ("visitor", "Refund please"), (BOT, "Let me get someone."), human_requested=True)
    chat(workspace, ("visitor", "Hi"), (BOT, "Hello!"), ("agent", "Hi, Sam here."))
    chat(workspace, ("visitor", "Anyone there?"))
    # Not counted: no visitor message, spam, or before the period.
    chat(workspace, (BOT, "Welcome!"))
    chat(workspace, ("visitor", "buy followers"), status=Conversation.Status.SPAM)
    old = chat(workspace, ("visitor", "Old"), (BOT, "Old answer"))
    Conversation.objects.filter(pk=old.pk).update(created_at=timezone.now() - timedelta(days=40))

    data = performance(api, workspace)

    assert data["conversations"] == 4
    assert (data["ai_alone"], data["handed_off"], data["no_reply"]) == (1, 2, 1)
    assert len(data["daily"]) == 30
    assert data["daily"][-1] == {"day": timezone.localdate().isoformat(), "ai_alone": 1, "handed_off": 2, "no_reply": 1}


def test_ratings_and_the_answers_that_did_not_help(api, workspace):
    conversation = chat(workspace, ("visitor", "Can I download the PDF?"))
    bad = MessageFactory(conversation=conversation, sender=BOT, body="I couldn't find that.", rating=-1)
    MessageFactory(conversation=chat(workspace, ("visitor", "Price?")), sender=BOT, body="$25", rating=1)

    data = performance(api, workspace)

    assert (data["helpful"], data["not_helpful"]) == (1, 1)
    [shortfall] = data["unhelpful"]
    assert shortfall["conversation_id"] == conversation.id
    assert shortfall["message_id"] == bad.id
    assert shortfall["question"] == "Can I download the PDF?"
    assert shortfall["detail"] == "I couldn't find that."


def test_hand_offs_say_what_was_asked_and_why(api, workspace):
    asked = chat(workspace, ("visitor", "Where is my refund?"), (BOT, "Checking."))
    request_human(asked, reason="Account question")
    chat(workspace, ("visitor", "Hello"), ("agent", "Hi!"))

    handoffs = performance(api, workspace)["handoffs"]

    assert [(h["question"], h["detail"]) for h in handoffs] == [
        ("Hello", "A teammate stepped in."),
        ("Where is my refund?", "Account question"),
    ]


def test_cost_adds_up_the_period(api, workspace):
    conversation = chat(workspace, ("visitor", "Hi"))
    Turn.objects.create(workspace=workspace, conversation=conversation, stage=Turn.Stage.AI, cost=Decimal("0.0021"))
    Turn.objects.create(workspace=workspace, conversation=conversation, stage=Turn.Stage.AI, cost=Decimal("0.0004"))
    assert Decimal(performance(api, workspace)["cost"]) == Decimal("0.0025")


def test_period_and_workspace(api, workspace):
    chat(WorkspaceFactory(), ("visitor", "Elsewhere"), (BOT, "Hi"))
    data = performance(api, workspace, days=7)
    assert data["days"] == 7 and len(data["daily"]) == 7
    assert data["conversations"] == 0
    assert performance(api, workspace, days=5000)["days"] == 365


def test_only_members_see_it(anon, workspace):
    assert anon.get(f"/workspaces/{workspace.id}/ai/performance").status_code == 401
