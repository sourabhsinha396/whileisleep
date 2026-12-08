"""The onboarding checklist (apps.workspaces.onboarding): what a workspace still has to set up.

Any member can read it; only a workspace's owners mark steps, since they are the ones setting it up.
"""

from ninja import Router
from ninja.errors import HttpError

from apps.accounts.security import token_auth

from . import onboarding
from .schemas import OnboardingMarkIn, OnboardingStepOut
from .services import member_workspace, owner_workspace

router = Router(tags=["workspaces"], auth=token_auth)


@router.get("/workspaces/{workspace_id}/onboarding", response=list[OnboardingStepOut])
def steps(request, workspace_id: int):
    """The steps this person can take, in order, and where each stands."""
    return onboarding.steps(member_workspace(request.auth, workspace_id), request.auth)


@router.put("/workspaces/{workspace_id}/onboarding/{key}", response=list[OnboardingStepOut])
def mark(request, workspace_id: int, key: str, payload: OnboardingMarkIn):
    """Marks a step done or skipped by hand, or takes the mark back. Answers with every step."""
    workspace = owner_workspace(request.auth, workspace_id)
    try:
        onboarding.mark(workspace, request.auth, key, payload.state)
    except LookupError as error:
        raise HttpError(404, "No such step.") from error
    except ValueError as error:
        raise HttpError(400, str(error)) from error
    return onboarding.steps(workspace, request.auth)
