"""Working memory the AI agent carries across the turns of one conversation (apps.agent.memory)."""

import pytest

from apps.agent import bot, http_tools, memory
from apps.conversations.models import Message

from .conftest import assistant, final, tool_call
from .factories import ConversationFactory, MessageFactory, OrganizationFactory, PlaybookFactory, ToolFactory

pytestmark = pytest.mark.django_db


def ready_conversation(body: str):
    """A conversation whose visitor just asked `body`, in a workspace with an LLM."""
    organization = OrganizationFactory(ready=True)
    message = MessageFactory(body=body, conversation__workspace__organization=organization)
    return message.conversation


def say(conversation, body: str) -> Message:
    """The visitor's next message, the start of a new turn."""
    return MessageFactory(conversation=conversation, body=body)


def reply_with(reply: str, **extra) -> dict:
    """reply_to_visitor carrying extra arguments (e.g. a state_note)."""
    args = {"reply": reply, "article_ids": [], "offer_human": False, **extra}
    return assistant(tool_call("reply_to_visitor", args, id="call_final"))


def test_a_new_conversation_starts_with_empty_memory(llm):
    """A visitor who writes after CONVERSATION_IDLE_HOURS starts a new Conversation, so fresh
    rows get empty memory for free and the first prompt has no working-memory block."""
    conversation = ConversationFactory()
    assert conversation.agent_memory == {}
    assert memory.render(conversation) == ""

    conversation = ready_conversation("hi")
    fake = llm(final("Hello!"))
    bot.reply(conversation.id)
    assert "## Working memory" not in fake.requests[0]["messages"][0]["content"]


def test_memory_carries_a_tool_result_to_the_next_turn(llm, monkeypatch):
    conversation = ready_conversation("Do you have the AZ-104 exam?")
    ToolFactory(workspace=conversation.workspace, name="search_exams", url="https://shop.example.com/api/exams")
    monkeypatch.setattr(
        http_tools, "run", lambda tool, inputs, visitor: ('[{"code":"AZ-104","name":"Azure Administrator"}]', False)
    )
    fake = llm(
        assistant(tool_call("search_exams", {"q": "AZ-104"})),
        final("Yes, we have the AZ-104."),
        final("It costs $100."),
    )

    bot.reply(conversation.id)
    conversation.refresh_from_db()
    [stored] = conversation.agent_memory["tools"]
    assert stored["name"] == "search_exams"
    assert "AZ-104" in stored["result"]

    say(conversation, "How much is it?")
    bot.reply(conversation.id)
    # The next turn sees the earlier result as reference, so it needn't re-call the tool.
    turn2 = fake.requests[2]["messages"][0]
    assert "## Working memory" in turn2["content"]
    assert "search_exams" in turn2["content"] and "AZ-104" in turn2["content"]
    # The working memory is per-conversation state, kept out of the cached prompt prefix.
    assert "## Working memory" not in turn2["content"][: turn2["cached"]]


def test_a_repeated_tool_call_replaces_its_older_result(llm, monkeypatch):
    conversation = ready_conversation("Where is my order?")
    ToolFactory(workspace=conversation.workspace, name="get_order")
    monkeypatch.setattr(http_tools, "run", lambda tool, inputs, visitor: ('{"status":"shipped"}', False))
    llm(assistant(tool_call("get_order", {"id": "7"})), final("It shipped."))
    bot.reply(conversation.id)

    monkeypatch.setattr(http_tools, "run", lambda tool, inputs, visitor: ('{"status":"delivered"}', False))
    say(conversation, "any update?")
    llm(assistant(tool_call("get_order", {"id": "7"})), final("It's delivered now."))
    bot.reply(conversation.id)

    conversation.refresh_from_db()
    [stored] = conversation.agent_memory["tools"]
    assert "delivered" in stored["result"] and "shipped" not in stored["result"]


def test_the_active_playbook_persists_across_turns(llm):
    conversation = ready_conversation("I want a refund")
    PlaybookFactory(
        workspace=conversation.workspace,
        title="Refunds",
        when_to_use="Refund requests.",
        instructions="Check the order date. Refunds only within 30 days.",
    )
    fake = llm(
        assistant(tool_call("read_playbook", {"title": "Refunds"})),
        final("When did you order?"),
        final("That's within 30 days, so you're eligible."),
    )

    bot.reply(conversation.id)
    conversation.refresh_from_db()
    assert conversation.agent_memory["playbook"] == "Refunds"

    say(conversation, "It was last week")
    bot.reply(conversation.id)
    # The next turn still has the full playbook, without calling read_playbook again.
    turn2 = fake.requests[2]["messages"][0]["content"]
    assert 'Active playbook "Refunds"' in turn2
    assert "within 30 days" in turn2


def test_a_disabled_playbook_drops_out_of_memory(llm):
    conversation = ready_conversation("I want a refund")
    playbook = PlaybookFactory(
        workspace=conversation.workspace, title="Refunds", instructions="Refunds within 30 days."
    )
    memory.update(conversation, [], playbook_title="Refunds")
    assert 'Active playbook "Refunds"' in memory.render(conversation)

    playbook.enabled = False
    playbook.save()
    assert "Active playbook" not in memory.render(conversation)


def test_the_state_note_is_remembered_and_never_shown(llm):
    conversation = ready_conversation("I need help with my order")
    fake = llm(
        reply_with("What's your order number?", state_note="Visitor wants order help; waiting for the order number."),
        final("Thanks, looking it up."),
    )

    message = bot.reply(conversation.id)
    assert message.body == "What's your order number?"
    conversation.refresh_from_db()
    assert "order number" in conversation.agent_memory["summary"]

    say(conversation, "it's 12345")
    bot.reply(conversation.id)
    turn2 = fake.requests[1]["messages"][0]["content"]
    assert "Where things stand:" in turn2
    assert "waiting for the order number" in turn2


def test_the_budget_trims_the_oldest_tool_results_first(settings):
    settings.AGENT_MEMORY_RESULT_CHARS = 600
    # Each entry is name(1) + arguments("{}" = 2) + result(20) = 23 chars; the budget fits two.
    settings.AGENT_MEMORY_BUDGET_CHARS = 50
    conversation = ConversationFactory()
    for name in ("a", "b", "c"):
        memory.update(conversation, [{"name": name, "arguments": {}, "result": name * 20}])

    conversation.refresh_from_db()
    kept = [t["name"] for t in conversation.agent_memory["tools"]]
    assert kept == ["b", "c"]  # the oldest, "a", was dropped


def test_a_result_longer_than_the_budget_is_still_kept(settings):
    settings.AGENT_MEMORY_BUDGET_CHARS = 10
    settings.AGENT_MEMORY_RESULT_CHARS = 600
    conversation = ConversationFactory()
    memory.update(conversation, [{"name": "big", "arguments": {}, "result": "x" * 100}])

    conversation.refresh_from_db()
    assert len(conversation.agent_memory["tools"]) == 1


def test_a_stored_result_is_cut_to_the_per_result_cap(settings):
    settings.AGENT_MEMORY_RESULT_CHARS = 30
    conversation = ConversationFactory()
    memory.update(conversation, [{"name": "t", "arguments": {}, "result": "y" * 100}])

    conversation.refresh_from_db()
    assert len(conversation.agent_memory["tools"][0]["result"]) == 30
