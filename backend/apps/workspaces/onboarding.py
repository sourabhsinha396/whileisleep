"""The onboarding checklist: what a workspace still has to set up, for the dashboard's Onboarding page
and the row at the bottom of its sidebar.

A step we can see in our data is done when the thing itself is there. Someone can also mark a step
by hand (OnboardingMark): done, for one we can't see (or can't see yet), or skipped, for an
optional one that isn't for them. Nothing here is required to use the product; the sidebar row
stays until every step is done or skipped.
"""

from collections.abc import Callable
from dataclasses import dataclass

from django.db.models import Q

from apps.accounts.models import photo_url

from .models import OnboardingMark, Workspace


@dataclass(frozen=True)
class Step:
    key: str
    group: str
    # Whether it is done, from our data. None: we can't tell, so only a person can mark it.
    detect: Callable[[Workspace], bool] | None = None
    # Worth doing, but plenty of teams are fine without it, so it can be skipped.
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
    Step("install", "chat", installed),
    Step("look", "chat", styled),
    Step("chat", "chat", lambda w: w.conversations.filter(messages__sender="visitor").exists()),
    Step("contact", "chat"),
    Step("ai", "ai", lambda w: w.organization.llm_ready, organization=True),
    Step("knowledge", "ai", lambda w: w.articles.filter(published=True).exists()),
    Step("instructions", "ai", lambda w: bool(w.ai_instructions.strip())),
    Step("tools", "ai", lambda w: w.tools.exists() or w.mcp_servers.exists(), optional=True),
    Step("storage", "ai", lambda w: w.organization.storage_bucket is not None, optional=True, organization=True),
    Step("team", "team", lambda w: w.memberships.count() > 1, optional=True),
    Step("alerts", "team"),
    Step("slack", "team", lambda w: w.integrations.filter(plugin="slack").exists(), optional=True),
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
                "group": step.group,
                "manual": step.detect is None,
                "optional": step.optional,
                "detected": detected,
                "state": "done" if detected else given.state if given else "todo",
                "marked_by": marker(given.marked_by) if given and given.marked_by else None,
            }
        )
    return rows


def marker(user) -> dict:
    return {"name": user.first_name or user.email, "photo_url": photo_url(user)}


def mark(workspace: Workspace, viewer, key: str, state: str) -> None:
    """Marks a step done or skipped by hand, or takes the mark back ("todo"). A step we detect
    stays done whatever its mark says."""
    step = BY_KEY.get(key)
    if step is None or not visible(step, workspace, viewer):
        raise LookupError(key)
    if state == OnboardingMark.State.SKIPPED and not step.optional:
        raise ValueError("Only an optional step can be skipped.")
    if state == "todo":
        workspace.onboarding_marks.filter(step=key).delete()
    else:
        workspace.onboarding_marks.update_or_create(step=key, defaults={"state": state, "marked_by": viewer})
