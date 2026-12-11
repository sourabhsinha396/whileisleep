from datetime import timedelta

import pytest
from django.utils import timezone

from apps.conversations.models import Conversation, Message

from .factories import ConversationFactory, MessageFactory, UserFactory, VisitorFactory

pytestmark = pytest.mark.django_db


def test_list_open_conversations_with_preview(api, workspace):
    conversation = ConversationFactory(workspace=workspace)
    MessageFactory(conversation=conversation, body="Where is my order?")
    MessageFactory(conversation=conversation, body="secret note", is_note=True, sender=Message.Sender.AGENT)
    ConversationFactory(workspace=workspace, status=Conversation.Status.RESOLVED)

    rows = api.get(f"/workspaces/{workspace.id}/conversations").json()

    assert [r["id"] for r in rows] == [conversation.id]
    assert rows[0]["preview"] == "Where is my order?"
    assert len(api.get(f"/workspaces/{workspace.id}/conversations", status="all").json()) == 2


def test_opening_marks_read_and_shows_notes(api, workspace):
    conversation = ConversationFactory(workspace=workspace)
    MessageFactory(conversation=conversation, sender=Message.Sender.AGENT, body="note", is_note=True)
    detail = api.get(f"/workspaces/{workspace.id}/conversations/{conversation.id}").json()
    assert detail["messages"][0]["is_note"] is True
    conversation.refresh_from_db()
    assert conversation.unread is False


def test_sidebar_counts_open_chats_until_they_are_read(api, workspace):
    def count():
        return api.get("/workspaces").json()[0]["unread_count"]

    conversation = ConversationFactory(workspace=workspace)
    ConversationFactory(workspace=workspace, status=Conversation.Status.RESOLVED)
    assert count() == 1
    api.get(f"/workspaces/{workspace.id}/conversations/{conversation.id}")
    assert count() == 0
    conversation.refresh_from_db()
    assert conversation.status == Conversation.Status.OPEN


def test_reply_assigns_and_silences_the_bot(api, workspace, membership):
    conversation = ConversationFactory(workspace=workspace)
    sent = api.post(f"/workspaces/{workspace.id}/conversations/{conversation.id}/messages", {"body": "On it!"})
    assert sent.json()["sender"] == "agent"
    conversation.refresh_from_db()
    assert conversation.assignee == membership.user
    assert conversation.human_requested is True


def test_note_does_not_silence_the_bot(api, workspace):
    conversation = ConversationFactory(workspace=workspace)
    api.post(f"/workspaces/{workspace.id}/conversations/{conversation.id}/messages", {"body": "hm", "is_note": True})
    conversation.refresh_from_db()
    assert conversation.human_requested is False


def test_resolve(api, workspace):
    conversation = ConversationFactory(workspace=workspace)
    updated = api.patch(f"/workspaces/{workspace.id}/conversations/{conversation.id}", {"status": "resolved"})
    assert updated.json()["status"] == "resolved"


def test_cannot_assign_outsider(api, workspace):
    conversation = ConversationFactory(workspace=workspace)
    outsider = UserFactory()
    response = api.patch(f"/workspaces/{workspace.id}/conversations/{conversation.id}", {"assignee_id": outsider.id})
    assert response.status_code == 400


def test_visitors_online_filter(api, workspace):
    online = VisitorFactory(workspace=workspace)
    VisitorFactory(workspace=workspace, last_seen=timezone.now() - timedelta(minutes=10))
    rows = api.get(f"/workspaces/{workspace.id}/visitors", online="true").json()
    assert [v["id"] for v in rows] == [online.id]
    assert rows[0]["online"] is True
    assert len(api.get(f"/workspaces/{workspace.id}/visitors").json()) == 2


def test_message_a_visitor_first(api, workspace):
    visitor = VisitorFactory(workspace=workspace)
    started = api.post(f"/workspaces/{workspace.id}/visitors/{visitor.id}/conversations", {"body": "Need help?"})
    assert started.status_code == 200
    assert Conversation.objects.get().messages.get().body == "Need help?"


# --- Search ---


def search(api, workspace, q, status="all"):
    return api.get(f"/workspaces/{workspace.id}/conversations", status=status, q=q).json()


def test_search_finds_words_in_any_message_and_says_which(api, workspace):
    refund = ConversationFactory(workspace=workspace)
    MessageFactory(conversation=refund, body="Hi there")
    asked = MessageFactory(conversation=refund, body="I failed AZ-104, can I get a REFUND please?")
    MessageFactory(conversation=refund, body="Thanks!")
    other = ConversationFactory(workspace=workspace)
    MessageFactory(conversation=other, body="Do you have SAA-C03?")

    [row] = search(api, workspace, "refund")
    assert row["id"] == refund.id
    assert row["match"] == {"message_id": asked.id, "text": "I failed AZ-104, can I get a REFUND please?"}
    # The list still shows the newest message.
    assert row["preview"] == "Thanks!"


def test_search_looks_in_notes_the_visitor_and_tags(api, workspace):
    noted = ConversationFactory(workspace=workspace)
    MessageFactory(conversation=noted, body="Chargeback risk", sender=Message.Sender.AGENT, is_note=True)
    named = ConversationFactory(workspace=workspace, visitor=VisitorFactory(workspace=workspace, name="Priya Rao"))
    mailed = ConversationFactory(workspace=workspace, visitor=VisitorFactory(workspace=workspace, email="kim@corp.io"))
    tagged = ConversationFactory(workspace=workspace, tags=["exam-request"])

    assert [r["id"] for r in search(api, workspace, "chargeback")] == [noted.id]
    assert [r["id"] for r in search(api, workspace, "priya")] == [named.id]
    assert [r["id"] for r in search(api, workspace, "corp.io")] == [mailed.id]
    [row] = search(api, workspace, "exam-request")
    assert row["id"] == tagged.id and row["match"] is None


def test_search_keeps_the_status_filter(api, workspace):
    done = ConversationFactory(workspace=workspace, status=Conversation.Status.RESOLVED)
    MessageFactory(conversation=done, body="refund")
    assert search(api, workspace, "refund", status="open") == []
    assert [r["id"] for r in search(api, workspace, "refund", status="resolved")] == [done.id]


def test_search_shows_the_part_of_a_long_message_that_matched(api, workspace):
    conversation = ConversationFactory(workspace=workspace)
    MessageFactory(conversation=conversation, body="x" * 300 + " the invoice number is 42 " + "y" * 300)
    text = search(api, workspace, "invoice")[0]["match"]["text"]
    assert "the invoice number is 42" in text
    assert text.startswith("…") and text.endswith("…")


def test_search_shows_a_short_message_from_just_before_the_match(api, workspace):
    conversation = ConversationFactory(workspace=workspace)
    MessageFactory(conversation=conversation, body="Please prioritize the data entry for CompTIA Security+ (SY0-401).")
    text = search(api, workspace, "security+")[0]["match"]["text"]
    assert text == "…data entry for CompTIA Security+ (SY0-401)."


def test_search_stays_in_the_workspace(api, workspace):
    MessageFactory(conversation=ConversationFactory(), body="refund")
    assert search(api, workspace, "refund") == []


def test_one_letter_doesnt_filter(api, workspace):
    ConversationFactory(workspace=workspace)
    assert len(search(api, workspace, "a")) == 1
