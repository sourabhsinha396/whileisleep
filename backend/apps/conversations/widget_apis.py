"""Public APIs the embeddable widget calls from customers' websites.

The workspace is named by its public key in the path. The visitor proves who they are
with the `X-Visitor-Token` header that POST /session hands out.
"""

from django.db.models import Case, When
from django.shortcuts import get_object_or_404
from django.utils import timezone
from ninja import File, Router, UploadedFile
from ninja.errors import HttpError

from apps.accounts.models import photo_url
from apps.agent import actions, pipeline
from apps.billing import services as billing
from apps.knowledge.chunking import without_images
from apps.knowledge.models import MAX_SUGGESTED, Article
from apps.knowledge.search import search
from apps.realtime import events, presence
from apps.workspaces.models import Membership, Workspace
from whileisleep.client_ip import client_ip

from . import attachments, blocking, identity, limits
from .models import Message, Visitor
from .schemas import (
    ArticleOut,
    ArticleRef,
    AttachmentOut,
    WidgetActionIn,
    WidgetConfigOut,
    WidgetMessageIn,
    WidgetMessagesOut,
    WidgetRatingIn,
    WidgetSessionIn,
    WidgetSessionOut,
)
from .serializers import attachment_out, message_out
from .services import add_message, current_conversation, is_stale, start_conversation, touch_visitor

router = Router(tags=["widget"])

TEAM_FACES = 3
RATINGS_PER_MINUTE = 20
# Said to a blocked visitor; the widget doesn't load for them.
BLOCKED = "This chat isn't available."


def get_workspace(key: str) -> Workspace:
    return get_object_or_404(Workspace, public_key=key)


def get_visitor(request, workspace: Workspace) -> Visitor:
    token = request.headers.get("X-Visitor-Token", "")
    visitor = Visitor.objects.filter(workspace=workspace, token=token).first() if token else None
    if visitor is None:
        raise HttpError(401, "Unknown visitor. Start a session first.")
    if blocking.is_blocked(workspace, visitor, client_ip(request)):
        raise HttpError(403, BLOCKED)
    return visitor


def team_faces(workspace: Workspace) -> list[dict]:
    """The teammates the widget's header shows: those with a photo, owners first."""
    members = (
        workspace.memberships.filter(user__profile__photo__gt="")
        .select_related("user__profile")
        .order_by(Case(When(role=Membership.Role.OWNER, then=0), default=1), "pk")[:TEAM_FACES]
    )
    # Never an email here: anyone can read this.
    return [{"name": m.user.first_name, "photo_url": photo_url(m.user)} for m in members]


@router.get("/{key}/config", response=WidgetConfigOut)
def config(request, key: str):
    workspace = get_object_or_404(Workspace.objects.select_related("organization__bucket"), public_key=key)
    workspace.uploads_enabled = workspace.organization.storage_bucket is not None
    workspace.team = team_faces(workspace)
    # Paying customers get the widget without our name on it.
    workspace.branding = billing.standing(workspace.organization).state != "active"
    return workspace


@router.post("/{key}/session", response=WidgetSessionOut)
def session(request, key: str, payload: WidgetSessionIn):
    """Start or resume a visitor. The widget calls it on each page load; its live stream
    (or, without one, its polling) keeps the visitor online after that."""
    workspace = get_workspace(key)
    token = request.headers.get("X-Visitor-Token", "")
    visitor = Visitor.objects.filter(workspace=workspace, token=token).first() if token else None
    if payload.identity_token:
        try:
            claims = identity.verify(workspace, payload.identity_token)
        except identity.IdentityError as error:
            raise HttpError(401, str(error)) from error
        # The signed-in user's own visitor, which may not be the one this browser had.
        visitor = identity.sign_in(workspace, visitor, claims)
    if blocking.is_blocked(workspace, visitor, client_ip(request)):
        raise HttpError(403, BLOCKED)
    if visitor is None:
        if not limits.allow_new_visitor(client_ip(request)):
            raise HttpError(429, "Too many new chats from your network. Please try again later.")
        visitor = Visitor(workspace=workspace, ip=client_ip(request))
    touch_visitor(
        visitor,
        current_url=payload.url,
        page_title=payload.title,
        referrer=payload.referrer or None,
        user_agent=request.headers.get("User-Agent", ""),
        details=payload.details(),
    )
    presence.touch(visitor)
    conversation = current_conversation(visitor)
    last = conversation.messages.filter(is_note=False).order_by("-id").first() if conversation else None
    return {
        "token": visitor.token,
        "visitor_id": visitor.id,
        "conversation_id": conversation.id if conversation else None,
        "last_message_id": last.id if last else None,
    }


@router.post("/{key}/restart", response=dict)
def restart(request, key: str):
    """Start a new chat. The old conversation stays in the inbox; the widget just stops showing it."""
    workspace = get_workspace(key)
    visitor = get_visitor(request, workspace)
    visitor.chat_cleared_at = timezone.now()
    visitor.save(update_fields=["chat_cleared_at"])
    return {"ok": True}


@router.get("/{key}/messages", response=WidgetMessagesOut)
def messages(request, key: str, after: int = 0):
    """New messages since `after`. The widget polls this when it has no live stream, so it
    also keeps the visitor online."""
    workspace = get_workspace(key)
    visitor = get_visitor(request, workspace)
    presence.touch(visitor)
    conversation = current_conversation(visitor)
    if conversation is None:
        return {"conversation_id": None, "messages": []}
    rows = conversation.messages.filter(is_note=False, id__gt=after).exclude(sender=Message.Sender.SYSTEM)
    return {
        "conversation_id": conversation.id,
        "human_requested": conversation.human_requested,
        "messages": [message_out(m) for m in rows.select_related("author__profile").prefetch_related("attachments")],
    }


@router.post("/{key}/messages", response=WidgetMessagesOut)
def send(request, key: str, payload: WidgetMessageIn):
    workspace = get_workspace(key)
    visitor = get_visitor(request, workspace)
    if not limits.allow_message(visitor.id, client_ip(request)):
        raise HttpError(429, "You're sending messages too quickly. Please wait a minute.")
    files = attachments.unsent(workspace, payload.attachments, visitor=visitor)
    conversation = current_conversation(visitor)
    if conversation is None or is_stale(conversation):
        conversation = start_conversation(visitor)
    # What the host site said that they are answering is kept only now, before their reply,
    # so the team and the AI know what the reply is about.
    said = payload.said.strip()
    first = add_message(conversation, Message.Sender.BOT, said, from_page=True) if said else None
    message = add_message(
        conversation,
        Message.Sender.VISITOR,
        payload.body.strip(),
        intent=payload.intent,
        intent_data=payload.data,
        attachments=files,
    )
    pipeline.handle(conversation, message)
    conversation.refresh_from_db(fields=["human_requested"])
    rows = conversation.messages.filter(is_note=False, id__gte=(first or message).id).exclude(
        sender=Message.Sender.SYSTEM
    )
    return {
        "conversation_id": conversation.id,
        "human_requested": conversation.human_requested,
        "messages": [message_out(m) for m in rows.prefetch_related("attachments")],
    }


@router.post("/{key}/messages/{message_id}/rating", response=dict)
def rate(request, key: str, message_id: int, payload: WidgetRatingIn):
    """The visitor says whether an AI reply helped. The team sees it on the reply."""
    workspace = get_workspace(key)
    visitor = get_visitor(request, workspace)
    if not limits.hit("rating", str(visitor.id), RATINGS_PER_MINUTE, 60):
        raise HttpError(429, "Please wait a moment.")
    message = get_object_or_404(
        Message,
        pk=message_id,
        conversation__visitor=visitor,
        sender=Message.Sender.BOT,
        is_note=False,
        from_page=False,
    )
    message.rating = payload.rating
    message.save(update_fields=["rating"])
    events.message_rated(message)
    return {"ok": True}


@router.post("/{key}/attachments", response=AttachmentOut)
def upload(request, key: str, file: UploadedFile = File(...)):  # noqa: B008
    """Stores a file the visitor is about to send. Sending a message with its id attaches it."""
    workspace = get_workspace(key)
    visitor = get_visitor(request, workspace)
    if not limits.allow_upload(visitor.id, client_ip(request)):
        raise HttpError(429, "You're sending too many files. Please try again later.")
    return attachment_out(attachments.upload(workspace, file, visitor=visitor))


@router.post("/{key}/typing", response=dict)
def typing(request, key: str):
    """The visitor is typing. The widget sends it at most every few seconds while they type;
    the team's inbox shows it. Nothing is sent before there is a conversation."""
    workspace = get_workspace(key)
    visitor = get_visitor(request, workspace)
    conversation = current_conversation(visitor)
    if conversation is not None and not is_stale(conversation):
        events.typing(conversation, Message.Sender.VISITOR)
    return {"ok": True}


@router.post("/{key}/actions", response=dict)
def action(request, key: str, payload: WidgetActionIn):
    """An A2UI action event: the visitor pressed a button in a bot message."""
    workspace = get_workspace(key)
    visitor = get_visitor(request, workspace)
    if payload.name == "choose" and not limits.allow_message(visitor.id, client_ip(request)):
        # It sends a message.
        raise HttpError(429, "You're sending messages too quickly. Please wait a minute.")
    conversation = current_conversation(visitor)
    if conversation is None:
        raise HttpError(400, "No conversation yet.")
    try:
        return actions.handle(conversation, payload.name, payload.context, payload.surfaceId)
    except actions.ActionError as error:
        raise HttpError(400, str(error)) from error


@router.get("/{key}/articles", response=list[ArticleRef])
def articles(request, key: str, q: str = "", suggested: bool = False):
    """Published articles: those matching `q`, or with `suggested`, the ones the team picked for
    an empty chat."""
    workspace = get_workspace(key)
    published = Article.objects.filter(workspace=workspace, published=True)
    if suggested:
        rows = published.filter(suggested=True)[:MAX_SUGGESTED]
    elif q.strip():
        rows = search(workspace, q, limit=10, prefix=True)
    else:
        rows = published[:20]
    return [{"id": a.id, "title": a.title, "excerpt": without_images(a.body).strip()[:160]} for a in rows]


@router.get("/{key}/articles/{article_id}", response=ArticleOut)
def article(request, key: str, article_id: int):
    workspace = get_workspace(key)
    return get_object_or_404(Article, pk=article_id, workspace=workspace, published=True)
