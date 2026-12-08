"""Text as vectors, for finding help center passages by meaning rather than by shared words
("can't get in" near a page about signing in; a question in Spanish near an English page).

Made with the organization's own key, like everything else the AI does. Anthropic has no
embeddings, so an organization with only Claude keys searches by words alone.

Every model here gives DIMENSIONS numbers, so one column and one index fit all of them. A
vector is only comparable with vectors from the same model: `Embedder.space` names it, and
each passage remembers the space it was embedded in. OpenAI's model through OpenRouter is the
same space as through OpenAI.
"""

import math
from dataclasses import dataclass

from apps.workspaces.models import LlmChoice

from .providers import base

DIMENSIONS = 768
# Texts per request; well under every provider's limit.
BATCH = 64
# Passages are embedded in the background, a question while the visitor waits.
TIMEOUT_SECONDS = 20
QUERY_TIMEOUT_SECONDS = 5
OPENAI_MODEL = "text-embedding-3-small"
GEMINI_MODEL = "gemini-embedding-001"


@dataclass(frozen=True)
class Embedder:
    provider: str
    api_key: str
    space: str


def embedder(choices: list[LlmChoice]) -> Embedder | None:
    """The first of the organization's models whose provider can embed, or None."""
    for choice in choices:
        if choice.provider in ("openai", "openrouter"):
            return Embedder(choice.provider, choice.api_key, f"openai/{OPENAI_MODEL}@{DIMENSIONS}")
        if choice.provider == "google":
            return Embedder(choice.provider, choice.api_key, f"google/{GEMINI_MODEL}@{DIMENSIONS}")
    return None


def _unit(vector: list) -> list[float]:
    """Length 1, so that a shortened vector compares fairly (Gemini's aren't, at this size)."""
    values = [float(v) for v in vector]
    if len(values) != DIMENSIONS:
        raise base.ProviderError(f"Embedding has {len(values)} numbers, not {DIMENSIONS}.")
    norm = math.sqrt(sum(v * v for v in values)) or 1.0
    return [v / norm for v in values]


def _openai_style(name: str, url: str, model: str, api_key: str, texts: list[str], timeout: float) -> list:
    body = {"model": model, "input": texts, "dimensions": DIMENSIONS, "encoding_format": "float"}
    data = base.call(name, "POST", url, {"Authorization": f"Bearer {api_key}"}, timeout=timeout, json=body)
    if data.get("error"):
        error = base.as_dict(data["error"])
        raise base.ProviderError(f"{name}: {error.get('message') or 'Unknown error'}")
    rows = sorted(base.as_list(data.get("data")), key=lambda row: base.as_dict(row).get("index", 0))
    return [base.as_dict(row).get("embedding") or [] for row in rows]


def _gemini(api_key: str, texts: list[str], task: str, timeout: float) -> list:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:batchEmbedContents"
    requests = [
        {
            "model": f"models/{GEMINI_MODEL}",
            "content": {"parts": [{"text": text}]},
            "taskType": task,
            "outputDimensionality": DIMENSIONS,
        }
        for text in texts
    ]
    data = base.call("Gemini", "POST", url, {"x-goog-api-key": api_key}, timeout=timeout, json={"requests": requests})
    return [base.as_dict(row).get("values") or [] for row in base.as_list(data.get("embeddings"))]


def embed(embedder: Embedder, texts: list[str], query: bool = False) -> list[list[float]]:
    """One vector per text, in order. Raises ProviderError."""
    timeout = QUERY_TIMEOUT_SECONDS if query else TIMEOUT_SECONDS
    vectors: list = []
    for start in range(0, len(texts), BATCH):
        batch = [text.strip() or "-" for text in texts[start : start + BATCH]]
        if embedder.provider == "openai":
            url = "https://api.openai.com/v1/embeddings"
            vectors += _openai_style("OpenAI", url, OPENAI_MODEL, embedder.api_key, batch, timeout)
        elif embedder.provider == "openrouter":
            url = "https://openrouter.ai/api/v1/embeddings"
            vectors += _openai_style("OpenRouter", url, f"openai/{OPENAI_MODEL}", embedder.api_key, batch, timeout)
        else:
            task = "RETRIEVAL_QUERY" if query else "RETRIEVAL_DOCUMENT"
            vectors += _gemini(embedder.api_key, batch, task, timeout)
    if len(vectors) != len(texts):
        raise base.ProviderError(f"Asked for {len(texts)} embeddings, got {len(vectors)}.")
    return [_unit(vector) for vector in vectors]
