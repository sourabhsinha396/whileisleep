"""Telling the team about a chat while the AI keeps answering (conversations.services.notify_team)."""

import pytest

from apps.conversations.models import Conversation, Message
from apps.conversations.services import notify_team, reply_as, set_status

from .factories import ConversationFactory

pytestmark = pytest.mark.django_db


@pytest.fixture
def notified(workspace):
    conversation = ConversationFactory(workspace=workspace, unread=False)
    notify_team(conversation, "rule pre-order")
    return conversation


def test_it_shows_in_the_inbox_until_someone_opens_it(api, workspace, notified):
    path = f"/workspaces/{workspace.id}/conversations"
    (row,) = api.get(path).json()
    assert row["team_notified"] and row["unread"] and not row["human_requested"]
    assert notified.messages.get(sender=Message.Sender.SYSTEM).body == "Your team was notified. Reason: rule pre-order"
    api.get(f"{path}/{notified.id}")
    (row,) = api.get(path).json()
    assert not row["team_notified"] and not row["unread"]


def test_answering_or_resolving_settles_it(membership, notified):
    reply_as(membership.user, notified, "On it")
    notified.refresh_from_db()
    assert not notified.team_notified and notified.human_requested

    notify_team(notified, "rule pre-order")
    set_status(notified, Conversation.Status.RESOLVED)
    notified.refresh_from_db()
    assert not notified.team_notified
