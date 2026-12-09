"""The widget's header pattern and color mode."""

import pytest

from apps.billing import services
from apps.workspaces.models import WidgetBackground

from .conftest import Api
from .fake_dodo import end_trial

pytestmark = pytest.mark.django_db


def config(workspace) -> dict:
    return Api().get(f"/widget/{workspace.public_key}/config").json()


def test_a_new_workspace_is_ocean_with_triangles_and_light(workspace):
    workspace = type(workspace).objects.create(organization=workspace.organization, name="Fresh")
    look = config(workspace)
    assert (look["color"], look["background"], look["color_mode"]) == ("#0369a1", "triangles", "light")


def test_powered_by_shows_without_billing(workspace):
    assert config(workspace)["branding"] is True


def test_powered_by_shows_during_the_trial(account, workspace):
    assert config(workspace)["branding"] is True


def test_powered_by_is_hidden_on_a_paid_plan(account, billing, workspace):
    billing.subscribe(account, status="active")
    services.sync("sub_1")
    assert config(workspace)["branding"] is False


def test_powered_by_comes_back_when_the_plan_ends(account, billing, workspace):
    end_trial(account)
    billing.subscribe(account, status="expired")
    services.sync("sub_1")
    assert config(workspace)["branding"] is True


@pytest.mark.parametrize("background", WidgetBackground.values)
def test_an_owner_picks_a_background(api, workspace, background):
    response = api.patch(f"/workspaces/{workspace.id}", {"background": background})
    assert response.json()["background"] == background
    assert config(workspace)["background"] == background


@pytest.mark.parametrize("mode", ["light", "dark", "auto"])
def test_an_owner_picks_a_color_mode(api, workspace, mode):
    assert api.patch(f"/workspaces/{workspace.id}", {"color_mode": mode}).json()["color_mode"] == mode
    assert config(workspace)["color_mode"] == mode


@pytest.mark.parametrize(
    "change", [{"background": "url(x)"}, {"background": "grid"}, {"background": ""}, {"color_mode": "pink"}]
)
def test_anything_else_is_refused(api, workspace, change):
    assert api.patch(f"/workspaces/{workspace.id}", change).status_code == 422


def test_nothing_chosen_changes_nothing(api, workspace):
    api.patch(f"/workspaces/{workspace.id}", {"background": "night", "color_mode": "dark"})
    body = api.patch(f"/workspaces/{workspace.id}", {"background": None, "color_mode": None, "greeting": "Hey"}).json()
    assert (body["background"], body["color_mode"], body["greeting"]) == ("night", "dark", "Hey")
