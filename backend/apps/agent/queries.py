"""What to search the help center for, before the AI answers.

The visitor's latest message is often a poor query on its own: "and for Europe?" says nothing
without the chat before it, "can't get in" shares no word with a page about signing in, and a
question in Spanish finds nothing in English pages. One short model call turns the message,
with the chat so far, into a full question plus the words the help center would likely use.
The message itself is searched as well (apps.agent.bot.prefetch), so a poor rewrite costs
little; a failed one falls back to the message alone.
"""

import logging
from dataclasses import dataclass

from django.conf import settings

from apps.workspaces.models import LlmChoice

from . import providers

log = logging.getLogger(__name__)

# Enough of the chat to know what "it" is.
MESSAGES = 6
CHARS_PER_MESSAGE = 600
# A rewrite that takes longer than this isn't worth the wait; the message alone is searched.
TIMEOUT_SECONDS = 8
MAX_QUERY_CHARS = 300

PROMPT = """You turn a customer support chat into a search query for the company's help center.

Write the visitor's LAST message as one complete question that makes sense on its own: fill in \
what it refers to from earlier in the chat (the product, plan, exam, country...). Then add up to \
8 other words the help pages may use for the same thing: synonyms and the formal terms (e.g. \
"can't get in" -> sign in, login, password reset, account access).

Write it in {language}, whatever language the visitor used. Reply with the query only, on one \
line: no quotes, no explanation. If the last message asks nothing (a greeting, thanks), repeat it."""


@dataclass
class Rewrite:
    query: str
    # The model call, for the turn's cost; None when none was made or it failed.
    completion: providers.Completion | None = None
    choice: LlmChoice | None = None


def language() -> str:
    """The help center's language, from the Postgres search configuration ("english")."""
    config = settings.SEARCH_LANGUAGE
    return "the visitor's language" if config == "simple" else config.capitalize()


def transcript(history: list[dict]) -> str:
    lines = []
    for message in history[-MESSAGES:]:
        who = "Visitor" if message["role"] == "user" else "Support"
        text = message["content"] if isinstance(message["content"], str) else ""
        lines.append(f"{who}: {text[:CHARS_PER_MESSAGE]}")
    return "\n".join(lines)


def search_query(choices: list[LlmChoice], history: list[dict]) -> Rewrite:
    """The last message of `history` (role/content dicts, oldest first) as a search query."""
    last = history[-1]["content"] if history else ""
    messages = [
        {"role": "system", "content": PROMPT.format(language=language())},
        {"role": "user", "content": transcript(history)},
    ]
    for choice in choices:
        try:
            completion = providers.complete(
                choice.provider, choice.api_key, choice.model, messages, [], TIMEOUT_SECONDS
            )
        except providers.ProviderError as error:
            log.info("Search query rewrite failed with %s: %s", choice.label, error)
            continue
        query = " ".join(str(completion.message.get("content") or "").split())[:MAX_QUERY_CHARS]
        return Rewrite(query or last, completion, choice)
    return Rewrite(last)
