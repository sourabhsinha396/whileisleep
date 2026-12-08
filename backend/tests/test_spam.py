from datetime import timedelta

import pytest
from django.utils import timezone

from apps.conversations.models import BlockedAddress, Conversation, Visitor

from .conftest import Api
from .factories import ConversationFactory, MessageFactory, WorkspaceFactory
from .test_widget import start

pytestmark = pytest.mark.django_db


def spam(api, conversation):
    return api.post(f"/workspaces/{conversation.workspace_id}/conversations/{conversation.id}/spam")


def chat(workspace) -> tuple[Api, Conversation]:
    """A visitor who has written once, from the test client's address."""
    widget = start(workspace)
    assert widget.post(f"/widget/{workspace.public_key}/messages", {"body": "buy cheap followers"}).status_code == 200
    return widget, Conversation.objects.get(visitor__token=widget.visitor_token)


def test_marking_spam_moves_all_their_chats_and_blocks_them(api, workspace):
    widget, conversation = chat(workspace)
    older = ConversationFactory(workspace=workspace, visitor=conversation.visitor, status=Conversation.Status.RESOLVED)

    row = spam(api, conversation).json()

    assert row["status"] == "spam"
    older.refresh_from_db()
    assert older.status == "spam"
    assert Visitor.objects.get(pk=conversation.visitor_id).blocked_at is not None
    assert BlockedAddress.objects.filter(workspace=workspace, ip="127.0.0.1").exists()


def test_spam_has_its_own_list(api, workspace):
    _, conversation = chat(workspace)
    ConversationFactory(workspace=workspace)
    spam(api, conversation)

    def ids(status):
        return [r["id"] for r in api.get(f"/workspaces/{workspace.id}/conversations", status=status).json()]

    assert conversation.id not in ids("open") + ids("all")
    assert ids("spam") == [conversation.id]


def test_a_blocked_visitor_cannot_chat(api, workspace):
    widget, conversation = chat(workspace)
    spam(api, conversation)
    key = workspace.public_key

    assert widget.post(f"/widget/{key}/session", {"url": "https://shop.example.com/"}).status_code == 403
    assert widget.post(f"/widget/{key}/messages", {"body": "hello?"}).status_code == 403
    assert widget.get(f"/widget/{key}/messages").status_code == 403
    assert conversation.messages.count() == 2  # their message and the AI's reply, nothing since


def test_clearing_cookies_does_not_get_round_the_block(api, workspace):
    _, conversation = chat(workspace)
    spam(api, conversation)
    # A new visitor from the same address.
    response = Api().post(f"/widget/{workspace.public_key}/session", {"url": "https://shop.example.com/"})
    assert response.status_code == 403
    assert Visitor.objects.count() == 1


def test_a_blocked_address_lapses(api, workspace):
    _, conversation = chat(workspace)
    spam(api, conversation)
    BlockedAddress.objects.update(created_at=timezone.now() - timedelta(days=31))
    assert start(workspace).visitor_token


def test_blocks_stay_in_their_workspace(api, workspace):
    _, conversation = chat(workspace)
    spam(api, conversation)
    assert start(WorkspaceFactory()).visitor_token


def test_not_spam_undoes_it(api, workspace):
    widget, conversation = chat(workspace)
    older = ConversationFactory(workspace=workspace, visitor=conversation.visitor)
    spam(api, conversation)

    row = api.delete(f"/workspaces/{workspace.id}/conversations/{conversation.id}/spam").json()

    assert row["status"] == "open"
    older.refresh_from_db()
    assert older.status == "resolved"
    assert not BlockedAddress.objects.exists()
    assert widget.post(f"/widget/{workspace.public_key}/messages", {"body": "sorry"}).status_code == 200


def test_spam_only_changes_through_its_own_actions(api, workspace):
    conversation = ConversationFactory(workspace=workspace)
    path = f"/workspaces/{workspace.id}/conversations/{conversation.id}"
    assert api.patch(path, {"status": "spam"}).status_code == 400
    assert api.delete(f"{path}/spam").status_code == 400
    spam(api, conversation)
    assert api.patch(path, {"status": "open"}).status_code == 400


def test_a_visitor_without_an_address_is_still_blocked(api, workspace):
    conversation = ConversationFactory(workspace=workspace, visitor__ip=None)
    MessageFactory(conversation=conversation)
    assert spam(api, conversation).status_code == 200
    assert not BlockedAddress.objects.exists()
    assert Visitor.objects.get(pk=conversation.visitor_id).blocked_at is not None


def test_only_members_mark_spam(workspace):
    conversation = ConversationFactory(workspace=workspace)
    assert spam(Api(), conversation).status_code == 401
