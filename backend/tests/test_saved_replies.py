"""Saved replies: the team's ready answers, shared in a workspace and picked with / in the inbox."""

import pytest

from apps.conversations.models import SavedReply

from .conftest import Api
from .factories import AuthTokenFactory, MembershipFactory, WorkspaceFactory


def path(workspace, reply_id=None):
    base = f"/workspaces/{workspace.id}/saved-replies"
    return f"{base}/{reply_id}" if reply_id else base


REFUND = {"shortcut": "refund", "body": "We refund **90%** if you don't pass. [Policy](https://x.io/refunds)"}


def test_a_saved_reply_is_made_listed_changed_and_deleted(api, workspace):
    made = api.post(path(workspace), REFUND).json()
    assert made["shortcut"] == "refund" and made["body"] == REFUND["body"]
    api.post(path(workspace), {"shortcut": "exam-available", "body": "Search the exam on our site."})
    assert [r["shortcut"] for r in api.get(path(workspace)).json()] == ["exam-available", "refund"]

    changed = api.put(path(workspace, made["id"]), {"shortcut": "refunds", "body": "  New text  "}).json()
    assert changed == {"id": made["id"], "shortcut": "refunds", "body": "New text"}

    assert api.delete(path(workspace, made["id"])).status_code == 200
    assert not SavedReply.objects.filter(pk=made["id"]).exists()


def test_teammates_share_them(api, workspace):
    api.post(path(workspace), REFUND)
    teammate = MembershipFactory(workspace=workspace).user
    listed = Api(token=AuthTokenFactory(user=teammate).key).get(path(workspace)).json()
    assert [r["shortcut"] for r in listed] == ["refund"]


def test_a_shortcut_is_used_once_per_workspace(api, workspace):
    api.post(path(workspace), REFUND)
    response = api.post(path(workspace), REFUND)
    assert response.status_code == 400
    assert "/refund is already" in response.json()["detail"]


@pytest.mark.parametrize("shortcut", ["", "Refund", "re fund", "-refund", "a" * 33, "/refund"])
def test_a_shortcut_is_lowercase_letters_digits_and_dashes(api, workspace, shortcut):
    assert api.post(path(workspace), {"shortcut": shortcut, "body": "x"}).status_code == 422


def test_a_reply_needs_text(api, workspace):
    assert api.post(path(workspace), {"shortcut": "x", "body": "   "}).status_code == 400


def test_another_workspaces_replies_are_out_of_reach(api, workspace):
    other = WorkspaceFactory()
    theirs = SavedReply.objects.create(workspace=other, shortcut="secret", body="theirs")
    assert api.get(path(other)).status_code == 404
    assert api.put(path(workspace, theirs.id), REFUND).status_code == 404
    assert api.delete(path(workspace, theirs.id)).status_code == 404
    assert SavedReply.objects.filter(pk=theirs.id).exists()


def test_signed_out_gets_nothing(anon, workspace):
    assert anon.get(path(workspace)).status_code == 401
