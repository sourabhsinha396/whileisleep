"""Help center passages as vectors, so search can match meaning as well as words.

Only for a help center too big to read whole (settings.KNOWLEDGE_WHOLE_CHARS): a small one
goes into the prompt entire and is never searched. Passages are embedded in the background
with the organization's key (apps.agent.embeddings), after an article is saved, and again
whenever a search finds some missing: after a failed call, or a switch to a provider whose
vectors don't compare. Until then, those passages are found by their words alone.
"""

import logging

from django.conf import settings
from django.core.cache import cache
from django.db.models import Q, Sum
from django.db.models.functions import Length

from apps.agent import embeddings
from apps.agent.embeddings import Embedder
from apps.agent.providers import ProviderError
from apps.workspaces.models import Workspace

from .models import Chunk

log = logging.getLogger(__name__)

# One embedding job per workspace at a time; the lock outlives a stuck job by this much.
LOCK_SECONDS = 600


def lock_key(workspace_id: int) -> str:
    return f"knowledge:embedding:{workspace_id}"


def published(workspace_id: int):
    return Chunk.objects.filter(workspace_id=workspace_id, article__published=True)


def too_big_to_read_whole(workspace_id: int) -> bool:
    size = published(workspace_id).aggregate(size=Sum(Length("text")))["size"] or 0
    return size > settings.KNOWLEDGE_WHOLE_CHARS


def missing(workspace_id: int, space: str):
    """Passages without a vector from `space`."""
    return published(workspace_id).filter(~Q(embedded_with=space) | Q(embedding=None))


def text_of(chunk: Chunk) -> str:
    return "\n".join(part for part in (chunk.title, chunk.heading, chunk.text) if part)


def queue(workspace_id: int) -> None:
    """Embeds the workspace's passages in the background, unless that is already under way."""
    from .tasks import embed_passages

    if cache.add(lock_key(workspace_id), True, LOCK_SECONDS):
        embed_passages.delay(workspace_id)


def embed_workspace(workspace_id: int) -> int:
    """Embeds every passage that needs it; returns how many. Called by the job queue() starts."""
    try:
        workspace = Workspace.objects.select_related("organization").filter(pk=workspace_id).first()
        embedder = workspace and embeddings.embedder(workspace.organization.llm_choices)
        if embedder is None or not too_big_to_read_whole(workspace_id):
            return 0
        done = 0
        # Again and again, so passages saved meanwhile are embedded too.
        while batch := list(missing(workspace_id, embedder.space).order_by("pk")[: embeddings.BATCH]):
            try:
                vectors = embeddings.embed(embedder, [text_of(chunk) for chunk in batch])
            except ProviderError as error:
                # The next search that finds passages missing tries again.
                log.warning("Embedding passages of workspace %s failed: %s", workspace_id, error)
                return done
            for chunk, vector in zip(batch, vectors, strict=True):
                chunk.embedding, chunk.embedded_with = vector, embedder.space
            # A passage deleted meanwhile (its article was saved again) is simply not updated.
            Chunk.objects.bulk_update(batch, ["embedding", "embedded_with"])
            done += len(batch)
        return done
    finally:
        cache.delete(lock_key(workspace_id))


def query_vector(workspace: Workspace, text: str) -> tuple[str, list[float]] | None:
    """The meaning of a search, to compare with the passages' (space, vector); None when the
    organization can't embed, no passage has a vector yet, or the call fails. Starts the
    embedding of any passage still missing one."""
    embedder: Embedder | None = embeddings.embedder(workspace.organization.llm_choices)
    if embedder is None or not text.strip():
        return None
    if missing(workspace.pk, embedder.space).exists() and too_big_to_read_whole(workspace.pk):
        queue(workspace.pk)
    if not published(workspace.pk).filter(embedded_with=embedder.space).exists():
        return None
    try:
        [vector] = embeddings.embed(embedder, [text], query=True)
    except ProviderError as error:
        log.info("Embedding a search failed: %s", error)
        return None
    return embedder.space, vector
