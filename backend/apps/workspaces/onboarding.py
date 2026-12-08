"""The onboarding checklist: what a workspace still has to set up, for the dashboard's Onboarding page
and the row at the bottom of its sidebar.

A few steps get a new workspace working; the rest are optional, folded away on the page and left out
of the count, so the list doesn't look like a lot of work. A step we can see in our data is done when
the thing itself is there. Someone can also tick a step by hand (OnboardingMark), for one we can't
see or can't see yet. Nothing here is required to use the product; the sidebar row stays until the
steps that aren't optional are all done.
"""

from collections.abc import Callable
from dataclasses import dataclass

from django.db.models import Q

from apps.accounts.models import photo_url

from .models import Workspace


@dataclass(frozen=True)
class Step:
    key: str
    # Whether it is done, from our data. None: we can't tell, so only a person can tick it.
    detect: Callable[[Workspace], bool] | None = None
    # Worth doing, but the chat works well without it.
    optional: bool = False
    # Set up once for the whole organization, on pages only its owner can open.
    organization: bool = False


def installed(workspace: Workspace) -> bool:
    """The widget has been loaded on a page that isn't the dashboard's own test page."""
    test_page = Q(current_url__contains=f"/demo?key={workspace.public_key}")
    return workspace.visitors.exclude(test_page).exclude(current_url="").exists()


def styled(workspace: Workspace) -> bool:
    """The chat no longer looks like everyone else's: a logo, color, background or greeting of its own."""
    default = {name: Workspace._meta.get_field(name).default for name in ("color", "background", "greeting")}
    return bool(workspace.logo) or any(getattr(workspace, name) != value for name, value in default.items())


STEPS = [
    # The AI answers from articles, so they come first; the test chat shows it working before the
    # chat goes on the site. The free chats (apps.agent.free) carry the AI until it is connected.
    Step("knowledge", lambda w: w.articles.filter(published=True).exists()),
    Step("chat", lambda w: w.conversations.filter(messages__sender="visitor").exists()),
    Step("install", installed),
    Step("ai", lambda w: w.organization.llm_ready, organization=True),
    Step("look", styled, optional=True),
    Step("instructions", lambda w: bool(w.ai_instructions.strip()), optional=True),
    Step("tools", lambda w: w.tools.exists() or w.mcp_servers.exists(), optional=True),
    Step("team", lambda w: w.memberships.count() > 1, optional=True),
    Step("alerts", optional=True),
    Step("slack", lambda w: w.integrations.filter(plugin="slack").exists(), optional=True),
    Step("storage", lambda w: w.organization.storage_bucket is not None, optional=True, organization=True),
]
BY_KEY = {step.key: step for step in STEPS}


def visible(step: Step, workspace: Workspace, viewer) -> bool:
    return not step.organization or workspace.organization.owner_id == viewer.id


def steps(workspace: Workspace, viewer) -> list[dict]:
    """The steps this person can take, in the order to take them."""
    marks = {m.step: m for m in workspace.onboarding_marks.select_related("marked_by__profile")}
    rows = []
    for step in STEPS:
        if not visible(step, workspace, viewer):
            continue
        detected = step.detect is not None and step.detect(workspace)
        given = None if detected else marks.get(step.key)
        rows.append(
            {
                "key": step.key,
                "manual": step.detect is None,
                "optional": step.optional,
                "detected": detected,
                "done": detected or given is not None,
                "marked_by": marker(given.marked_by) if given and given.marked_by else None,
            }
        )
    return rows


def marker(user) -> dict:
    return {"name": user.first_name or user.email, "photo_url": photo_url(user)}


def mark(workspace: Workspace, viewer, key: str, done: bool) -> None:
    """Ticks a step by hand, or takes the tick back. A step we detect stays done either way."""
    step = BY_KEY.get(key)
    if step is None or not visible(step, workspace, viewer):
        raise LookupError(key)
    if done:
        workspace.onboarding_marks.update_or_create(step=key, defaults={"marked_by": viewer})
    else:
        workspace.onboarding_marks.filter(step=key).delete()
