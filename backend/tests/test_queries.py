"""The visitor's message, rewritten as a help center search."""

import pytest

from apps.agent import providers, queries
from apps.agent.providers import Completion, ProviderError
from apps.workspaces.models import LlmChoice

FIRST = LlmChoice("openrouter", "a/one", "k1")
SECOND = LlmChoice("openai", "two", "k2")
CHAT = [
    {"role": "user", "content": "Do you sell the B2 exam pack?"},
    {"role": "assistant", "content": "Yes, for 40 euros."},
    {"role": "user", "content": "and for Europe?"},
]


@pytest.fixture
def calls(monkeypatch):
    """Each call's model and messages; answers come from `calls.answers`, one per call."""
    made = []

    def complete(provider, api_key, model, messages, tools, timeout):
        made.append({"model": model, "messages": messages, "tools": tools, "timeout": timeout})
        answer = made.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return Completion(message={"role": "assistant", "content": answer})

    made = type("Calls", (list,), {})()
    made.answers = []
    monkeypatch.setattr(providers, "complete", complete)
    return made


def test_the_last_message_is_rewritten_with_the_chat_before_it(calls):
    calls.answers = ["  Is the B2 exam pack sold in Europe?\n shipping countries  "]
    rewrite = queries.search_query([FIRST], CHAT)
    assert rewrite.query == "Is the B2 exam pack sold in Europe? shipping countries"
    assert rewrite.choice == FIRST and rewrite.completion is not None
    [call] = calls
    assert call["tools"] == [] and call["timeout"] == queries.TIMEOUT_SECONDS
    assert call["messages"][1]["content"] == (
        "Visitor: Do you sell the B2 exam pack?\nSupport: Yes, for 40 euros.\nVisitor: and for Europe?"
    )


def test_the_next_model_is_tried_when_one_fails(calls):
    calls.answers = [ProviderError("down"), "B2 pack Europe"]
    rewrite = queries.search_query([FIRST, SECOND], CHAT)
    assert rewrite.query == "B2 pack Europe" and rewrite.choice == SECOND


def test_when_every_model_fails_the_message_itself_is_searched(calls):
    calls.answers = [ProviderError("down"), ProviderError("down too")]
    rewrite = queries.search_query([FIRST, SECOND], CHAT)
    assert rewrite.query == "and for Europe?" and rewrite.completion is None


def test_an_empty_answer_falls_back_to_the_message(calls):
    calls.answers = ["   "]
    assert queries.search_query([FIRST], CHAT).query == "and for Europe?"


def test_a_long_answer_is_cut(calls):
    calls.answers = ["refund " * 100]
    assert len(queries.search_query([FIRST], CHAT).query) <= queries.MAX_QUERY_CHARS


def test_only_the_recent_chat_is_sent_and_long_messages_are_cut():
    chat = [{"role": "user", "content": f"message {n} " + "x" * 1000} for n in range(10)]
    lines = queries.transcript(chat).split("\n")
    assert len(lines) == queries.MESSAGES
    assert lines[0].startswith("Visitor: message 4 ")
    assert all(len(line) <= len("Visitor: ") + queries.CHARS_PER_MESSAGE for line in lines)


@pytest.mark.parametrize(("config", "said"), [("english", "English"), ("simple", "the visitor's language")])
def test_the_query_is_written_in_the_help_centers_language(settings, config, said):
    settings.SEARCH_LANGUAGE = config
    assert queries.language() == said
