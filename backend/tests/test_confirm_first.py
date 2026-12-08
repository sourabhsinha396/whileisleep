"""Tools that run only after the visitor presses Yes (apps.agent.confirm)."""

import pytest

from apps.agent import bot, confirm, http_tools
from apps.agent.models import Turn
from apps.conversations.models import Message

from .conftest import Api, assistant, final, tool_call
from .factories import AuthTokenFactory, MembershipFactory, MessageFactory, OrganizationFactory, ToolFactory

pytestmark = pytest.mark.django_db

ORDER = {"order": "A-17", "reason": "too small"}
ASK = "I can refund order A-17 because it's too small. Shall I go ahead?"


@pytest.fixture
def refund(monkeypatch):
    """A visitor asking for a refund, a refund tool that asks first, and its runs."""
    conversation = MessageFactory(
        body="Please refund order A-17, it's too small",
        conversation__workspace__organization=OrganizationFactory(ready=True),
    ).conversation
    tool = ToolFactory(
        workspace=conversation.workspace,
        name="refund_order",
        method="POST",
        description="Refunds an order in full.",
        confirm_first=True,
    )
    runs = []

    def run(tool, inputs, visitor):
        runs.append((tool.name, inputs))
        return '{"refunded": "A-17", "amount": "$24"}', False

    monkeypatch.setattr(http_tools, "run", run)
    return conversation, tool, runs


def asks(choices=("Yes, refund it", "No, keep it"), **extra):
    """The model calling the refund, then asking."""
    args = {"reply": ASK, "article_ids": [], "offer_human": False, "choices": list(choices), **extra}
    return [assistant(tool_call("refund_order", ORDER)), assistant(tool_call("reply_to_visitor", args, id="call_f"))]


def press(conversation, message, index):
    return Api(visitor_token=conversation.visitor.token).post(
        f"/widget/{conversation.workspace.public_key}/actions",
        {"name": "choose", "surfaceId": message.form["surface_id"], "context": {"choice": index}},
    )


def tool_results(request) -> list[str]:
    return [m["content"] for m in request["messages"] if m.get("role") == "tool"]


def test_the_call_waits_and_yes_runs_it_once_as_asked(refund, llm):
    conversation, _, runs = refund
    fake = llm(*asks(), final("Done: order A-17 is refunded, $24."))

    asked = bot.reply(conversation.id)

    assert runs == []
    assert asked.body == ASK
    assert asked.form["choices"] == ["Yes, refund it", "No, keep it"]
    assert asked.form["confirm"] == {"tool": "refund_order", "arguments": ORDER}
    # The model is told it hasn't run, and knows up front that the tool asks first.
    assert tool_results(fake.requests[1])[0] == confirm.NOT_YET
    offered = {t["function"]["name"]: t["function"] for t in fake.requests[0]["tools"]}
    assert bot.CONFIRM_NOTE in offered["refund_order"]["description"]
    assert conversation.messages.filter(is_note=True, body__contains="waiting for the visitor's OK").exists()

    assert press(conversation, asked, 0).status_code == 200

    assert runs == [("refund_order", ORDER)]
    done = conversation.messages.filter(sender=Message.Sender.BOT).last()
    assert done.body == "Done: order A-17 is refunded, $24."
    prompt = fake.requests[-1]["messages"][0]["content"]
    assert "has just run" in prompt and '"amount": "$24"' in prompt
    turn = Turn.objects.get(trigger__body="Yes, refund it")
    assert [s["name"] for s in turn.steps if s["type"] == "tool"] == ["refund_order"]

    # A second press, or the same answer job arriving twice, does nothing more.
    assert press(conversation, asked, 0).status_code == 400
    assert confirm.claim(conversation, turn.trigger) is None
    assert runs == [("refund_order", ORDER)]


def test_no_leaves_it_undone(refund, llm):
    conversation, _, runs = refund
    fake = llm(*asks(), final("Okay, I won't refund it."))
    asked = bot.reply(conversation.id)

    press(conversation, asked, 1)

    assert runs == []
    assert "pressed No" in fake.requests[-1]["messages"][0]["content"]


def test_yes_and_no_when_the_model_gives_no_answers_and_no_form(refund, llm):
    conversation, _, _ = refund
    form = {"fields": [{"name": "email", "label": "Email", "type": "email"}]}
    llm(*asks(choices=(), form=form))
    asked = bot.reply(conversation.id)
    assert asked.form["choices"] == confirm.LABELS
    assert "fields" not in asked.form


def test_typing_yes_asks_again(refund, llm):
    conversation, _, runs = refund
    llm(*asks(), *asks())
    bot.reply(conversation.id)
    MessageFactory(conversation=conversation, sender=Message.Sender.VISITOR, body="yes")

    again = bot.reply(conversation.id)

    assert runs == []
    assert again.form["confirm"] == {"tool": "refund_order", "arguments": ORDER}


def test_one_action_waits_at_a_time(refund, llm):
    conversation, tool, runs = refund
    ToolFactory(workspace=tool.workspace, name="cancel_plan", method="POST", confirm_first=True)
    calls = [tool_call("refund_order", ORDER, id="a"), tool_call("cancel_plan", {"q": "pro"}, id="b")]
    fake = llm(assistant(*calls), asks()[1])

    asked = bot.reply(conversation.id)

    assert asked.form["confirm"]["tool"] == "refund_order"
    assert tool_results(fake.requests[1]) == [confirm.NOT_YET, "Error: " + confirm.ONE_AT_A_TIME]
    assert runs == []


def test_a_tool_switched_off_before_yes_does_not_run(refund, llm):
    conversation, tool, runs = refund
    fake = llm(*asks(), final("Sorry, that didn't go through."))
    asked = bot.reply(conversation.id)
    tool.enabled = False
    tool.save()

    press(conversation, asked, 0)

    assert runs == []
    assert "switched off" in fake.requests[-1]["messages"][0]["content"]


def test_yes_while_the_ai_is_off_tells_the_team(refund, llm):
    conversation, _, runs = refund
    llm(*asks())
    asked = bot.reply(conversation.id)
    conversation.workspace.ai_enabled = False
    conversation.workspace.save()

    assert press(conversation, asked, 0).status_code == 200

    assert runs == []
    assert conversation.messages.filter(is_note=True, body__contains="confirmed refund_order").exists()


def test_other_tools_still_run_at_once(refund, llm):
    conversation, tool, runs = refund
    tool.confirm_first = False
    tool.save()
    llm(assistant(tool_call("refund_order", ORDER)), final("Refunded."))
    bot.reply(conversation.id)
    assert runs == [("refund_order", ORDER)]


def test_owners_switch_it_on_any_tool(api, workspace):
    created = api.post(
        f"/workspaces/{workspace.id}/tools",
        {
            "name": "refund_order",
            "description": "Refunds an order in full.",
            "method": "POST",
            "url": "https://shop.example.com/refund",
            "confirm_first": True,
        },
    ).json()
    assert created["confirm_first"] is True

    tool = ToolFactory(workspace=workspace)
    path = f"/workspaces/{workspace.id}/tools/{tool.id}/confirm-first"
    assert api.post(path, {"confirm_first": True}).json()["confirm_first"] is True
    tool.refresh_from_db()
    assert tool.confirm_first

    agent = MembershipFactory(workspace=workspace, role="agent")
    assert Api(token=AuthTokenFactory(user=agent.user).key).post(path, {"confirm_first": False}).status_code == 404
