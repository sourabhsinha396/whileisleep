"""Pictures a visitor sent, for the model to look at: a screenshot of an error says more than
the visitor's description of it.

The conversation's history carries only where each picture is (apps.agent.bot.chat_history).
`show` fetches the newest few right before the model is asked and puts their bytes in the
message, so every provider gets them the same way and none has to reach the customer's bucket.

A picture that can't be fetched is left out: the model still reads the line that names it, and
knows it can't see what it isn't shown. Documents (PDF, Word...) are never shown.
"""

import base64
import io

import httpx
from PIL import Image

from apps.conversations import attachments
from apps.conversations.models import Message
from whileisleep import outbound

# The newest pictures of a conversation the model sees. Each costs about as much as a long message.
MAX_IMAGES = 4
# Longest side sent, in pixels. Models shrink anything larger themselves, so more is only bytes.
SIDE = 1568
TIMEOUT_SECONDS = 10
FORMATS = {"PNG": "image/png", "JPEG": "image/jpeg", "WEBP": "image/webp"}


def pictures(message: Message) -> list[dict]:
    """Where the message's pictures are. Only a picture has a width."""
    return [{"url": a.url} for a in message.attachments.all() if a.width]


def load(url: str) -> dict | None:
    """The picture as a provider client sends it: {"media_type", "data"}, data in base64."""
    try:
        response = outbound.request("GET", url, timeout=TIMEOUT_SECONDS)
    except (outbound.BlockedAddress, httpx.HTTPError):
        return None
    content = response.content
    if response.status_code != 200 or len(content) > attachments.MAX_BYTES:
        return None
    try:
        with Image.open(io.BytesIO(content), formats=list(FORMATS)) as image:
            kind = image.format
            if max(image.size) > SIDE:
                image.thumbnail((SIDE, SIDE))
                out = io.BytesIO()
                image.save(out, kind)
                content = out.getvalue()
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        return None
    return {"media_type": FORMATS[kind], "data": base64.b64encode(content).decode()}


def show(history: list[dict]) -> list[dict]:
    """The history with its newest pictures loaded, and the older ones left as names."""
    left = MAX_IMAGES
    shown = []
    for turn in reversed(history):
        found = turn.get("images") or []
        kept = found[-left:] if left else []
        left -= len(kept)
        loaded = [picture for picture in (load(ref["url"]) for ref in kept) if picture]
        turn = {key: value for key, value in turn.items() if key != "images"}
        if loaded:
            turn["images"] = loaded
        shown.append(turn)
    return shown[::-1]


def hide(messages: list[dict]) -> list[dict]:
    """The same messages without pictures, for a model that turned out not to take them."""
    return [{key: value for key, value in message.items() if key != "images"} for message in messages]


def any_shown(messages: list[dict]) -> bool:
    return any(message.get("images") for message in messages)
