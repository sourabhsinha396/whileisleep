"""Text as vectors, with the organization's own key."""

import math

import httpx
import pytest

from apps.agent import embeddings
from apps.agent.embeddings import DIMENSIONS, Embedder
from apps.agent.providers import ProviderError
from apps.workspaces.models import LlmChoice

from .test_providers import FakeHttp

pytestmark = pytest.mark.real_embeddings

OPENAI = Embedder("openai", "sk-1", "openai/text-embedding-3-small@768")
ROUTER = Embedder("openrouter", "sk-or", "openai/text-embedding-3-small@768")
GEMINI = Embedder("google", "g-1", "google/gemini-embedding-001@768")


def vector(first: float) -> list[float]:
    return [first] + [0.0] * (DIMENSIONS - 1)


@pytest.fixture
def http(monkeypatch):
    def install(data=None, status=200):
        fake = FakeHttp(data, status)
        monkeypatch.setattr(httpx, "request", fake)
        return fake

    return install


def test_the_first_model_that_can_embed_is_used():
    claude = LlmChoice("anthropic", "claude", "a")
    gemini = LlmChoice("google", "gemini", "g")
    assert embeddings.embedder([claude, gemini]) == Embedder("google", "g", GEMINI.space)
    assert embeddings.embedder([LlmChoice("openrouter", "x/y", "r")]).space == OPENAI.space
    assert embeddings.embedder([claude]) is None


@pytest.mark.parametrize(
    ("embedder", "url", "model"),
    [
        (OPENAI, "https://api.openai.com/v1/embeddings", "text-embedding-3-small"),
        (ROUTER, "https://openrouter.ai/api/v1/embeddings", "openai/text-embedding-3-small"),
    ],
)
def test_openai_style_request_and_order(http, embedder, url, model):
    # Answers may come out of order: `index` says whose they are.
    fake = http({"data": [{"index": 1, "embedding": vector(2.0)}, {"index": 0, "embedding": vector(-3.0)}]})
    found = embeddings.embed(embedder, ["first", "second"])
    assert fake.calls[0]["url"] == url
    assert fake.calls[0]["headers"]["Authorization"] == f"Bearer {embedder.api_key}"
    sent = {"model": model, "input": ["first", "second"], "dimensions": DIMENSIONS, "encoding_format": "float"}
    assert fake.body == sent
    assert [v[0] for v in found] == [-1.0, 1.0]


def test_gemini_request_marks_documents_and_queries(http):
    fake = http({"embeddings": [{"values": vector(5.0)}]})
    embeddings.embed(GEMINI, ["a page"])
    assert fake.calls[0]["url"].endswith("/models/gemini-embedding-001:batchEmbedContents")
    assert fake.calls[0]["headers"]["x-goog-api-key"] == "g-1"
    [request] = fake.body["requests"]
    assert request["taskType"] == "RETRIEVAL_DOCUMENT" and request["outputDimensionality"] == DIMENSIONS
    assert request["content"] == {"parts": [{"text": "a page"}]}
    embeddings.embed(GEMINI, ["a question"], query=True)
    assert fake.body["requests"][0]["taskType"] == "RETRIEVAL_QUERY"
    assert fake.calls[1]["timeout"] == embeddings.QUERY_TIMEOUT_SECONDS


def test_vectors_come_back_with_length_one(http):
    http({"embeddings": [{"values": [3.0, 4.0] + [0.0] * (DIMENSIONS - 2)}]})
    [found] = embeddings.embed(GEMINI, ["x"])
    assert found[:2] == [0.6, 0.8] and math.isclose(sum(v * v for v in found), 1.0)


def test_many_texts_go_in_batches(monkeypatch):
    sizes = []

    def request(method, url, **kwargs):
        texts = kwargs["json"]["input"]
        sizes.append(len(texts))
        data = {"data": [{"index": n, "embedding": vector(1.0)} for n in range(len(texts))]}
        return httpx.Response(200, json=data, request=httpx.Request(method, url))

    monkeypatch.setattr(httpx, "request", request)
    assert len(embeddings.embed(OPENAI, [f"t{n}" for n in range(150)])) == 150
    assert sizes == [64, 64, 22]


@pytest.mark.parametrize(
    "data",
    [
        {"data": []},
        {"data": [{"index": 0, "embedding": [1.0, 2.0]}]},
        {"error": {"message": "No such model"}},
    ],
)
def test_a_wrong_answer_is_an_error(http, data):
    http(data)
    with pytest.raises(ProviderError):
        embeddings.embed(OPENAI, ["x"])


def test_empty_texts_are_still_sent(http):
    fake = http({"data": [{"index": 0, "embedding": vector(1.0)}]})
    embeddings.embed(OPENAI, ["  "])
    assert fake.body["input"] == ["-"]
