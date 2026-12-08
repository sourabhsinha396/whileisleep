"""Free AI chats: an organization without a key of its own gets its first chats answered by our
model, on our key (apps.agent.free)."""

import pytest

from apps.agent import bot
from apps.agent.models import Turn
from apps.conversations.models import Message

from .conftest import final
from .factories import ConversationFactory, MessageFactory, OrganizationFactory, WorkspaceFactory

pytestmark = pytest.mark.django_db

OUR_KEY = "sk-or-v1-ours-1234"


@pytest.fixture(autouse=True)
def free_chats(settings):
    settings.FREE_AI_KEY = OUR_KEY
    settings.FREE_AI_MODEL = "anthropic/claude-haiku-5.5"
    settings.FREE_AI_CHATS = 2
    settings.FREE_AI_REPLIES_PER_CHAT = 3


def ask(workspace, conversation=None, body="Do you ship to Canada?"):
    conversation = conversation or ConversationFactory(workspace=workspace)
    message = MessageFactory(conversation=conversation, body=body)
    bot.reply(conversation.id, trigger_id=message.pk)
    return conversation


def stages(conversation):
    return list(conversation.turns.order_by("id").values_list("stage", flat=True))


def test_a_new_organization_is_answered_by_our_model(llm):
    fake = llm(final("Yes, we ship to Canada."))
    conversation = ask(WorkspaceFactory())
    assert [(r["provider"], r["model"], r["api_key"]) for r in fake.requests] == [
        ("openrouter", "anthropic/claude-haiku-5.5", OUR_KEY)
    ]
    assert conversation.messages.filter(sender=Message.Sender.BOT).last().body == "Yes, we ship to Canada."
    assert stages(conversation) == [Turn.Stage.AI]


def test_only_the_first_chats_are_free(llm):
    llm(*[final("Yes.")] * 3)
    workspace = WorkspaceFactory()
    first, second, third = (ask(workspace) for _ in range(3))
    assert [stages(c) for c in (first, second, third)] == [[Turn.Stage.AI], [Turn.Stage.AI], [Turn.Stage.FALLBACK]]
    assert third.free_ai is False


def test_a_free_chat_stays_free_after_the_others_are_used(llm):
    llm(*[final("Yes.")] * 4)
    workspace = WorkspaceFactory()
    first = ask(workspace)
    ask(workspace)
    ask(workspace, first, "And to Mexico?")
    assert stages(first) == [Turn.Stage.AI, Turn.Stage.AI]


def test_the_count_is_for_the_whole_organization(llm):
    llm(*[final("Yes.")] * 3)
    organization = OrganizationFactory()
    ask(WorkspaceFactory(organization=organization))
    ask(WorkspaceFactory(organization=organization))
    assert stages(ask(WorkspaceFactory(organization=organization))) == [Turn.Stage.FALLBACK]


def test_a_free_chat_has_only_so_many_ai_replies(llm):
    llm(*[final("Yes.")] * 4)
    conversation = ask(WorkspaceFactory())
    for _ in range(3):
        ask(conversation.workspace, conversation, "And more?")
    assert stages(conversation) == [Turn.Stage.AI] * 3 + [Turn.Stage.FALLBACK]


def test_an_organization_with_its_own_model_uses_it_and_no_free_chat(llm):
    fake = llm(final("Yes."))
    conversation = ask(WorkspaceFactory(organization=OrganizationFactory(ready=True)))
    assert fake.requests[0]["api_key"] == "sk-or-test-key-1234"
    conversation.refresh_from_db()
    assert conversation.free_ai is False


def test_no_free_chats_without_our_key(llm, settings):
    settings.FREE_AI_KEY = ""
    fake = llm(final("Yes."))
    conversation = ask(WorkspaceFactory())
    assert fake.requests == [] and stages(conversation) == [Turn.Stage.FALLBACK]


def test_the_dashboard_shows_how_many_are_left(api, workspace, llm, settings):
    llm(final("Yes."))
    assert api.get(f"/workspaces/{workspace.id}").json()["free_chats_left"] == 2
    ask(workspace)
    assert api.get("/organization").json()["free_chats_left"] == 1
    api.put("/organization/keys/openrouter", {"api_key": "sk-or-v1-theirs-5678"})
    assert api.patch("/organization", {"llm_provider": "openrouter", "llm_model": "x/y"}).json()["free_chats_left"] == 0
