"""Tools that run only after the visitor says yes.

An owner can mark a tool "ask the visitor first" (Tool.confirm_first): a refund, a cancellation,
an address change. When the AI calls one, it doesn't run. The call, exactly as the AI made it, is
kept on the reply, which gets Yes and No buttons (apps.agent.choices). Pressing Yes runs that kept
call in the next reply job (apps.agent.bot.run_agent), once; the AI then tells the visitor what
happened. The AI can't change the inputs between the question and the run.

Typing "yes" doesn't count: the AI would have to judge words it might misread, so it asks again.
It costs no extra model call: the press is answered like any message.
"""

from django.db import transaction

from apps.conversations.models import Conversation, Message

LABELS = ["Yes", "No"]

NOT_YET = (
    "Not run yet: this action needs the visitor's OK. In your reply, say exactly what it will do, with the "
    "details you passed, and ask them to confirm. Buttons to confirm or cancel are added under your reply; "
    "add choices with exactly two short answers in their language, the yes first. Don't say it's done. "
    "Only pressing the button counts, so if they type yes instead, call it again to ask again."
)
ONE_AT_A_TIME = "Not run: another action is already waiting for the visitor's OK. Ask about that one first."


def pending(name: str, arguments: dict) -> dict:
    """What a reply keeps (Message.form["confirm"]) about the call it asks about."""
    return {"tool": name, "arguments": arguments}


def labels(offered: list[str] | None) -> list[str]:
    """The AI's own two answers (in the visitor's language) when it gave exactly two, else Yes/No."""
    return offered if offered and len(offered) == 2 else LABELS


def answered(message: Message, answer: Message, index: int) -> None:
    """Records the press on the message that asked (`index` 0 is yes). Saved by the caller."""
    message.form = {**message.form, "confirm": {**message.form["confirm"], "answer": answer.pk, "yes": index == 0}}


def claim(conversation: Conversation, trigger: Message | None) -> dict | None:
    """The call the visitor answered at or before `trigger`, taken so it is acted on once.

    Taken before it runs: if the worker dies half-way the action is lost, never done twice
    (a teammate sees the press in the chat). Returns {"tool", "arguments", "yes"}.
    """
    if trigger is None:
        return None
    with transaction.atomic():
        asked = (
            conversation.messages.select_for_update()
            .filter(sender=Message.Sender.BOT, form__confirm__answer__lte=trigger.pk)
            .exclude(form__confirm__has_key="taken")
            .order_by("-pk")
            .first()
        )
        if asked is None:
            return None
        call = asked.form["confirm"]
        asked.form = {**asked.form, "confirm": {**call, "taken": True}}
        asked.save(update_fields=["form"])
    return {"tool": call["tool"], "arguments": call["arguments"], "yes": bool(call.get("yes"))}


def instruction(call: dict, result: str = "", is_error: bool = False, label: str = "") -> str:
    """What the AI is told about the visitor's answer, for this reply only."""
    name = call["tool"]
    if not call["yes"]:
        return (
            f"The visitor pressed No when you asked to run {name}, so it did not run. Don't run it; "
            "ask what they'd like instead."
        )
    if is_error:
        return (
            f"The visitor confirmed, so {name} was run, but it failed: {result}\n"
            "Tell them it didn't go through, and offer a teammate."
        )
    shown = f"[result {label}]\n" if label else ""
    return (
        f"The visitor confirmed, so {name} has just run, with the inputs you asked about. Don't call it "
        f"again. Its result:\n{shown}{result}\nTell them what happened."
    )
