"""The onboarding checklist: a step is done when we see the thing itself, or when an owner ticks it."""

import pytest

from apps.conversations.models import Message
from apps.integrations.models import Integration
from apps.workspaces.models import OnboardingMark

from .conftest import Api
from .factories import (
    ArticleFactory,
    AuthTokenFactory,
    ConversationFactory,
    MembershipFactory,
    MessageFactory,
    ToolFactory,
    UserFactory,
    VisitorFactory,
    WorkspaceFactory,
)

pytestmark = pytest.mark.django_db

ESSENTIAL = ["knowledge", "chat", "install", "ai"]
OPTIONAL = ["look", "instructions", "tools", "team", "alerts", "slack", "storage"]


def steps(api, workspace) -> dict[str, dict]:
    response = api.get(f"/workspaces/{workspace.id}/onboarding")
    assert response.status_code == 200, response.content
    return {step["key"]: step for step in response.json()}


def done(api, workspace) -> list[str]:
    return [key for key, step in steps(api, workspace).items() if step["done"]]


def tick(api, workspace, key, value=True):
    return api.put(f"/workspaces/{workspace.id}/onboarding/{key}", {"done": value})


def test_a_new_workspace_has_a_few_essential_steps_and_the_rest_optional(api, workspace):
    rows = steps(api, workspace)
    assert list(rows) == ESSENTIAL + OPTIONAL
    assert [key for key, step in rows.items() if not step["optional"]] == ESSENTIAL
    assert not any(step["done"] for step in rows.values())
    assert rows["install"] == {
        "key": "install",
        "manual": False,
        "optional": False,
        "detected": False,
        "done": False,
        "marked_by": None,
    }
    assert [key for key, step in rows.items() if step["manual"]] == ["alerts"]


# --- What we see for ourselves ---


def test_installed_once_the_widget_loads_on_a_site(api, anon, workspace):
    anon.post(f"/widget/{workspace.public_key}/session", {"url": "https://shop.example.com/"})
    assert done(api, workspace) == ["install"]
    assert steps(api, workspace)["install"]["detected"] is True


def test_the_test_page_is_not_an_installation(api, anon, workspace):
    url = f"https://app.example.com/demo?key={workspace.public_key}"
    anon.post(f"/widget/{workspace.public_key}/session", {"url": url})
    anon.post(f"/widget/{workspace.public_key}/session", {"url": ""})
    assert done(api, workspace) == []
    # A customer's own page called /demo is.
    anon.post(f"/widget/{workspace.public_key}/session", {"url": "https://shop.example.com/demo"})
    assert done(api, workspace) == ["install"]


@pytest.mark.parametrize("change", [{"color": "#15803d"}, {"background": "minimal"}, {"greeting": "Hey there"}])
def test_the_chat_looks_like_yours_once_anything_about_it_changes(api, workspace, change):
    api.patch(f"/workspaces/{workspace.id}", {"name": "Renamed"})
    assert done(api, workspace) == []
    api.patch(f"/workspaces/{workspace.id}", change)
    assert done(api, workspace) == ["look"]


def test_a_logo_makes_it_yours(api, workspace):
    workspace.logo.name = "logos/acme.png"
    workspace.save()
    assert done(api, workspace) == ["look"]


def test_chatted_once_a_visitor_writes(api, workspace):
    visitor = VisitorFactory(workspace=workspace, current_url="")
    conversation = ConversationFactory(workspace=workspace, visitor=visitor)
    MessageFactory(conversation=conversation, sender=Message.Sender.AGENT)
    assert done(api, workspace) == []
    MessageFactory(conversation=conversation, sender=Message.Sender.VISITOR)
    assert done(api, workspace) == ["chat"]


def test_ai_needs_both_a_key_and_a_model(api, workspace):
    api.put("/organization/keys/openrouter", {"api_key": "sk-or-v1-abcdefgh1234"})
    assert done(api, workspace) == []
    api.patch("/organization", {"llm_model": "x/y"})
    assert done(api, workspace) == ["ai"]


def test_knowledge_counts_published_articles_only(api, workspace):
    ArticleFactory(workspace=workspace, published=False)
    assert done(api, workspace) == []
    ArticleFactory(workspace=workspace)
    assert done(api, workspace) == ["knowledge"]


def test_instructions_need_more_than_spaces(api, workspace):
    api.patch(f"/workspaces/{workspace.id}", {"ai_instructions": "  \n "})
    assert done(api, workspace) == []
    api.patch(f"/workspaces/{workspace.id}", {"ai_instructions": "We sell shoes. Be brief."})
    assert done(api, workspace) == ["instructions"]


def test_a_tool_lets_the_ai_look_things_up(api, workspace):
    ToolFactory(workspace=workspace)
    assert done(api, workspace) == ["tools"]


def test_storage_once_a_bucket_is_connected(api, workspace, connected):
    assert done(api, workspace) == ["storage"]


def test_a_teammate_makes_a_team(api, workspace):
    MembershipFactory(workspace=workspace, role="agent")
    assert done(api, workspace) == ["team"]


def test_slack_once_it_is_connected(api, workspace):
    Integration.objects.create(workspace=workspace, plugin="webhooks")
    assert done(api, workspace) == []
    Integration.objects.create(workspace=workspace, plugin="slack")
    assert done(api, workspace) == ["slack"]


def test_another_workspace_does_not_count(api, workspace):
    other = WorkspaceFactory()
    MessageFactory(conversation__workspace=other)
    ArticleFactory(workspace=other)
    MembershipFactory(workspace=other)
    OnboardingMark.objects.create(workspace=other, step="alerts")
    assert done(api, workspace) == []


# --- What an owner ticks by hand ---


def test_an_owner_ticks_a_step_we_cant_see(api, membership, workspace):
    membership.user.first_name = "Asha"
    membership.user.save()
    response = tick(api, workspace, "alerts")
    assert response.status_code == 200
    alerts = {step["key"]: step for step in response.json()}["alerts"]
    assert alerts["done"] is True
    assert alerts["detected"] is False
    assert alerts["marked_by"] == {"name": "Asha", "photo_url": ""}


def test_a_step_we_could_see_can_be_ticked_before_we_see_it(api, anon, workspace):
    """Installed on a page nobody has opened yet, say."""
    tick(api, workspace, "install")
    assert done(api, workspace) == ["install"]
    # Once we see it, it is ours: nobody's name on it, and taking the tick back changes nothing.
    anon.post(f"/widget/{workspace.public_key}/session", {"url": "https://shop.example.com/"})
    assert steps(api, workspace)["install"]["marked_by"] is None
    tick(api, workspace, "install", False)
    assert done(api, workspace) == ["install"]


def test_a_tick_can_be_taken_back(api, workspace):
    tick(api, workspace, "alerts")
    assert tick(api, workspace, "alerts", False).status_code == 200
    assert steps(api, workspace)["alerts"]["done"] is False
    assert not OnboardingMark.objects.exists()


def test_ticking_twice_keeps_one_tick(api, workspace):
    tick(api, workspace, "alerts")
    tick(api, workspace, "alerts")
    assert OnboardingMark.objects.count() == 1


def test_unknown_steps_are_refused(api, workspace):
    assert tick(api, workspace, "from-the-future").status_code == 404
    assert api.put(f"/workspaces/{workspace.id}/onboarding/alerts", {"done": "maybe"}).status_code == 422


# --- Who sees what ---


def test_organization_steps_are_for_its_owner(workspace):
    """Another owner of the workspace can't open the organization's pages, so isn't asked to."""
    other_owner = Api(token=AuthTokenFactory(user=MembershipFactory(workspace=workspace).user).key)
    keys = list(steps(other_owner, workspace))
    assert keys == [key for key in ESSENTIAL + OPTIONAL if key not in ("ai", "storage")]
    assert tick(other_owner, workspace, "storage").status_code == 404


def test_the_team_sees_the_ticks_but_only_owners_make_them(api, workspace):
    tick(api, workspace, "alerts")
    agent = Api(token=AuthTokenFactory(user=MembershipFactory(workspace=workspace, role="agent").user).key)
    assert steps(agent, workspace)["alerts"]["done"] is True
    assert tick(agent, workspace, "look").status_code == 404
    assert steps(api, workspace)["look"]["done"] is False


def test_strangers_see_nothing(workspace):
    stranger = Api(token=AuthTokenFactory(user=UserFactory()).key)
    assert stranger.get(f"/workspaces/{workspace.id}/onboarding").status_code == 404
    assert tick(stranger, workspace, "alerts").status_code == 404
    assert Api().get(f"/workspaces/{workspace.id}/onboarding").status_code == 401
