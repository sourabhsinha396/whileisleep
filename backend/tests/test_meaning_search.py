"""Search by meaning: help center passages as vectors, next to search by words."""

import pytest
from django.core.cache import cache

from apps.agent import bot
from apps.conversations.models import Conversation, Visitor
from apps.knowledge import embedding, search
from apps.knowledge.models import Chunk

from .conftest import topic_vector
from .factories import ArticleFactory, OrganizationFactory, WorkspaceFactory

pytestmark = pytest.mark.django_db
# The space of the `ready` organization's key (OpenRouter: OpenAI's model).
SPACE = "openai/text-embedding-3-small@768"


@pytest.fixture
def big(settings):
    """Every help center counts as too big to read whole, so it is searched."""
    settings.KNOWLEDGE_WHOLE_CHARS = 0


@pytest.fixture
def workspace():
    return WorkspaceFactory(organization=OrganizationFactory(ready=True))


def articles(workspace):
    signin = ArticleFactory(
        workspace=workspace, title="Account access", body="Reset your password from the login page."
    )
    shipping = ArticleFactory(workspace=workspace, title="Shipping", body="Parcels leave within two days.")
    return signin, shipping


def test_saving_an_article_embeds_a_big_help_center(big, workspace, fake_embeddings):
    signin, shipping = articles(workspace)
    chunks = Chunk.objects.filter(workspace=workspace)
    assert all(c.embedded_with == SPACE and len(c.embedding) == 768 for c in chunks)
    # The title and headings are part of what is embedded.
    assert any("Account access" in text for texts, _ in fake_embeddings for text in texts)
    assert not cache.get(embedding.lock_key(workspace.pk))


def test_a_help_center_read_whole_is_not_embedded(workspace, fake_embeddings):
    articles(workspace)
    assert fake_embeddings == []
    assert not Chunk.objects.filter(workspace=workspace).exclude(embedding=None).exists()


def test_an_organization_without_an_embeddings_provider_searches_by_words(big, fake_embeddings):
    org = OrganizationFactory(provider_keys={"anthropic": "sk-ant-1"}, llm_provider="anthropic", llm_model="claude")
    workspace = WorkspaceFactory(organization=org)
    articles(workspace)
    assert fake_embeddings == []
    assert embedding.query_vector(workspace, "can't get in") is None


def test_a_failed_embedding_leaves_words_search_and_tries_again_later(big, workspace):
    # The default in tests: every embedding call fails.
    signin, _ = articles(workspace)
    assert not Chunk.objects.exclude(embedding=None).exists()
    assert not cache.get(embedding.lock_key(workspace.pk))
    assert [p.article_id for p in search.passages(workspace, "password", meaning=None)] == [signin.id]


def test_meaning_finds_a_passage_that_shares_no_words(big, workspace, fake_embeddings):
    signin, _ = articles(workspace)
    question = "I can't get in"
    assert search.passages(workspace, question) == []
    meaning = embedding.query_vector(workspace, question)
    assert meaning == (SPACE, topic_vector(question))
    assert fake_embeddings[-1] == ([question], True)
    [found] = search.passages(workspace, question, limit=1, meaning=meaning)
    assert found.article_id == signin.id


def test_meaning_and_words_are_merged(big, workspace, fake_embeddings):
    signin, shipping = articles(workspace)
    # Words find shipping, meaning finds sign-in: both come back.
    found = search.passages(workspace, "parcels", meaning=embedding.query_vector(workspace, "can't get in"))
    assert {p.article_id for p in found} == {signin.id, shipping.id}


def test_vectors_from_another_model_are_not_compared(big, workspace, fake_embeddings):
    articles(workspace)
    Chunk.objects.filter(workspace=workspace).update(embedded_with="google/gemini-embedding-001@768")
    other = (SPACE, topic_vector("password"))
    assert search.passages(workspace, "zzz", meaning=other) == []


def test_a_search_embeds_passages_still_missing_vectors(big, workspace, fake_embeddings):
    signin, _ = articles(workspace)
    # As after switching to a provider whose vectors don't compare.
    Chunk.objects.filter(workspace=workspace).update(embedding=None, embedded_with="")
    assert embedding.query_vector(workspace, "can't get in") is not None
    assert Chunk.objects.filter(workspace=workspace, embedded_with=SPACE).count() == 2


def test_only_one_embedding_job_runs_per_workspace(big, workspace, fake_embeddings, monkeypatch):
    articles(workspace)
    Chunk.objects.filter(workspace=workspace).update(embedding=None, embedded_with="")
    cache.add(embedding.lock_key(workspace.pk), True)
    calls = len(fake_embeddings)
    embedding.queue(workspace.pk)
    assert len(fake_embeddings) == calls


def test_embedding_skips_unpublished_articles(big, workspace, fake_embeddings):
    draft = ArticleFactory(workspace=workspace, title="Draft", body="Not yet.", published=False)
    articles(workspace)
    assert Chunk.objects.get(article=draft).embedding is None


def test_the_agents_search_tool_matches_meaning(big, workspace, fake_embeddings):
    signin, _ = articles(workspace)
    conversation = Conversation.objects.create(workspace=workspace, visitor=Visitor.objects.create(workspace=workspace))
    result, is_error = bot.call_tool(conversation, {}, "search_knowledge_base", {"query": "can't get in"})
    assert not is_error and f'"article_id": {signin.id}' in result
