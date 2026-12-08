"""Dashboard APIs for saved replies: the team's ready answers, picked with `/` in the inbox."""

from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from ninja import Router, Schema
from ninja.errors import HttpError
from pydantic import Field

from apps.accounts.security import token_auth
from apps.workspaces.services import member_workspace

from .models import SavedReply

router = Router(tags=["saved replies"], auth=token_auth)

MAX_PER_WORKSPACE = 500


class SavedReplyIn(Schema):
    shortcut: str = Field(pattern=r"^[a-z0-9][a-z0-9-]{0,31}$")
    body: str = Field(min_length=1, max_length=5000)


class SavedReplyOut(Schema):
    id: int
    shortcut: str
    body: str


def save(reply: SavedReply, payload: SavedReplyIn) -> SavedReply:
    reply.shortcut, reply.body = payload.shortcut, payload.body.strip()
    if not reply.body:
        raise HttpError(400, "Write the reply's text.")
    try:
        with transaction.atomic():
            reply.save()
    except IntegrityError:
        raise HttpError(400, f"/{payload.shortcut} is already a saved reply.") from None
    return reply


@router.get("/workspaces/{workspace_id}/saved-replies", response=list[SavedReplyOut])
def list_saved_replies(request, workspace_id: int):
    return list(member_workspace(request.auth, workspace_id).saved_replies.all())


@router.post("/workspaces/{workspace_id}/saved-replies", response=SavedReplyOut)
def create_saved_reply(request, workspace_id: int, payload: SavedReplyIn):
    workspace = member_workspace(request.auth, workspace_id)
    if workspace.saved_replies.count() >= MAX_PER_WORKSPACE:
        raise HttpError(400, f"A workspace can have {MAX_PER_WORKSPACE} saved replies.")
    return save(SavedReply(workspace=workspace), payload)


@router.put("/workspaces/{workspace_id}/saved-replies/{reply_id}", response=SavedReplyOut)
def update_saved_reply(request, workspace_id: int, reply_id: int, payload: SavedReplyIn):
    workspace = member_workspace(request.auth, workspace_id)
    return save(get_object_or_404(SavedReply, pk=reply_id, workspace=workspace), payload)


@router.delete("/workspaces/{workspace_id}/saved-replies/{reply_id}")
def delete_saved_reply(request, workspace_id: int, reply_id: int):
    workspace = member_workspace(request.auth, workspace_id)
    get_object_or_404(SavedReply, pk=reply_id, workspace=workspace).delete()
    return {"ok": True}
