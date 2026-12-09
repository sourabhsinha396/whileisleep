"""window.whileisleep.say(): the host site's message is kept only when the visitor replies."""

import pytest

from apps.agent import bot
from apps.conversations.models import Conversation, Message

from .factories import ConversationFactory, MessageFactory
from .test_performance import performance
from .test_widget import start

pytestmark = pytest.mark.django_db

SAID = "Leaving already? We can help you pick a plan."


def reply(widget, workspace, body="Yes please", **extra):
    return widget.post(f"/widget/{workspace.public_key}/messages", {"body": body, **extra})


def test_the_sites_message_is_kept_before_the_reply(workspace):
    widget = start(workspace)

    sent = reply(widget, workspace, said=SAID)

    assert sent.status_code == 200
    shown = sent.json()["messages"]
    assert [(m["sender"], m["body"], m["from_page"]) for m in shown[:2]] == [
        ("bot", SAID, True),
        ("visitor", "Yes please", False),
    ]
    said, answer = Message.objects.order_by("id")[:2]
    assert said.from_page and not answer.from_page
    assert said.conversation_id == answer.conversation_id


def test_nothing_is_kept_without_said(workspace):
    widget = start(workspace)

    reply(widget, workspace, said="   ")

    assert not Message.objects.filter(from_page=True).exists()


def test_said_is_limited(workspace):
    widget = start(workspace)

    assert reply(widget, workspace, said="x" * 501).status_code == 422
    assert not Message.objects.exists()


def test_the_ai_reads_it_as_the_sites_words_not_its_own(workspace):
    conversation = ConversationFactory(workspace=workspace)
    MessageFactory(conversation=conversation, sender=Message.Sender.BOT, body=SAID, from_page=True)
    MessageFactory(conversation=conversation, sender=Message.Sender.VISITOR, body="Yes please")

    assert bot.chat_history(conversation) == [{"role": "user", "content": "Yes please"}]
    [fact] = [fact for fact in bot.conversation_facts(conversation) if "website showed" in fact]
    assert SAID in fact and "not by you" in fact


def test_it_is_not_an_ai_reply_in_performance(api, workspace):
    conversation = ConversationFactory(workspace=workspace)
    MessageFactory(conversation=conversation, sender=Message.Sender.BOT, body=SAID, from_page=True)
    MessageFactory(conversation=conversation, sender=Message.Sender.VISITOR, body="Yes please")

    data = performance(api, workspace)

    assert (data["conversations"], data["ai_alone"], data["no_reply"]) == (1, 0, 1)


def test_the_visitor_cannot_rate_it(workspace):
    widget = start(workspace)
    reply(widget, workspace, said=SAID)
    said = Message.objects.get(from_page=True)

    rated = widget.post(f"/widget/{workspace.public_key}/messages/{said.id}/rating", {"rating": 1})

    assert rated.status_code == 404
    assert Conversation.objects.count() == 1
