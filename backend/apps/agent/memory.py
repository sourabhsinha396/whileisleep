"""Working memory that persists across the turns of one conversation.

Each visitor message is answered by a fresh run of apps.agent.bot.run_agent, which rebuilds
its prompt from scratch: the help center is re-searched and the tool-calling loop's state is
thrown away when it ends. So without this a multi-step task ("look up the order, ask why, then
act on it") forgets between messages what it already learned, and re-calls tools or re-asks
the visitor.

This keeps a small blob on the Conversation (`agent_memory`) and feeds it back into the next
prompt: the tool results gathered so far, the active playbook (the one `read_playbook`
loaded), and the model's own one-line note on where things stand. It is a flat JSON dict, not
a subsystem: bounded by a character budget (settings.AGENT_MEMORY_*) and trimmed oldest-first.

A new Conversation starts with an empty blob (the field defaults to {}), so after
CONVERSATION_IDLE_HOURS of quiet the next message — which starts a new conversation — begins
fresh for free.
"""

import json

from django.conf import settings

from apps.conversations.models import Conversation

from .models import Playbook


def key(entry: dict) -> tuple[str, str]:
    """Identifies a tool result by its call, so a repeated call replaces the older result."""
    return entry["name"], json.dumps(entry.get("arguments") or {}, ensure_ascii=False, sort_keys=True)


def render(conversation: Conversation) -> str:
    """The working-memory block for the system prompt, or "" when there's nothing to show.

    Kept out of the cached prompt prefix: this is per-conversation state that changes every
    message, so bot.system_prompt takes it as its own argument.
    """
    memory = conversation.agent_memory or {}
    blocks = []
    if note := memory.get("summary"):
        blocks.append(f"Where things stand: {note}")
    if playbook := active_playbook(conversation, memory.get("playbook")):
        blocks.append(
            f'Active playbook "{playbook.title}" — keep following it unless the conversation has '
            f"clearly moved on:\n{playbook.instructions}"
        )
    if tools := memory.get("tools"):
        shown = "\n".join(
            f"{t['name']}({json.dumps(t.get('arguments') or {}, ensure_ascii=False)}) → {t['result']}" for t in tools
        )
        blocks.append("Tool results already gathered earlier in this conversation:\n" + shown)
    if not blocks:
        return ""
    return (
        "## Working memory\n"
        "What you have already established earlier in THIS conversation. The tool results below are "
        "reference from earlier messages, not fresh tool calls — don't re-run a tool just to get what "
        "is already here, but do call it again if the value may have changed since.\n\n" + "\n\n".join(blocks)
    )


def active_playbook(conversation: Conversation, title: str | None) -> Playbook | None:
    """The stored playbook if it still exists and is enabled; otherwise nothing."""
    if not title:
        return None
    return Playbook.objects.filter(workspace_id=conversation.workspace_id, enabled=True, title__iexact=title).first()


def update(conversation: Conversation, tools: list[dict], playbook_title: str | None = None, summary: str = "") -> None:
    """Merge one run_agent pass into the stored memory and save it, trimmed to the budget.

    `tools` are this pass's successful tool results ({"name", "arguments", "result"}),
    `playbook_title` the one read this pass (None keeps the previous), `summary` the model's
    latest note (empty keeps the previous).
    """
    memory = dict(conversation.agent_memory or {})
    if summary:
        memory["summary"] = summary[: settings.AGENT_MEMORY_SUMMARY_CHARS]
    if playbook_title:
        memory["playbook"] = playbook_title

    kept = list(memory.get("tools") or [])
    for entry in tools:
        fresh = {
            "name": entry["name"],
            "arguments": entry.get("arguments") or {},
            "result": entry["result"][: settings.AGENT_MEMORY_RESULT_CHARS],
        }
        # A repeated call supersedes its older result instead of piling up.
        kept = [e for e in kept if key(e) != key(fresh)]
        kept.append(fresh)
    memory["tools"] = trim(kept)

    conversation.agent_memory = memory
    conversation.save(update_fields=["agent_memory"])


def trim(tools: list[dict]) -> list[dict]:
    """Keep the newest tool results that fit the character budget; drop the oldest first.

    The last result always stays, so a single large one can't empty the memory.
    """
    kept: list[dict] = []
    used = 0
    for entry in reversed(tools):
        size = (
            len(entry["name"])
            + len(json.dumps(entry.get("arguments") or {}, ensure_ascii=False))
            + len(entry["result"])
        )
        if kept and used + size > settings.AGENT_MEMORY_BUDGET_CHARS:
            break
        kept.append(entry)
        used += size
    return kept[::-1]
