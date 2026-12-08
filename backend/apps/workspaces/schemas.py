from typing import Literal

from ninja import Schema
from pydantic import EmailStr, Field

from .models import AlertOn, AlertSound, ColorMode, Provider, WidgetBackground


class WorkspaceIn(Schema):
    name: str = Field(min_length=1, max_length=120)
    website: str = ""


class WorkspacePatch(Schema):
    name: str | None = Field(None, min_length=1, max_length=120)
    # The name in dashboard URLs (/w/<slug>/inbox). Changing it breaks bookmarks of the old one.
    slug: str | None = Field(None, min_length=2, max_length=60, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    website: str | None = None
    color: str | None = Field(None, max_length=16)
    background: WidgetBackground | None = None
    color_mode: ColorMode | None = None
    greeting: str | None = Field(None, max_length=300)
    timezone: str | None = Field(None, max_length=64)
    ai_enabled: bool | None = None
    ai_instructions: str | None = None
    # AI replies a day: to one visitor, and to all of them together.
    ai_replies_per_visitor: int | None = Field(None, ge=1, le=1_000_000)
    ai_replies_per_day: int | None = Field(None, ge=1, le=1_000_000)


class WorkspaceOut(Schema):
    id: int
    name: str
    slug: str
    public_key: str
    website: str
    color: str
    background: str
    color_mode: str
    logo_url: str
    greeting: str
    timezone: str
    ai_enabled: bool
    ai_instructions: str
    ai_replies_per_visitor: int
    ai_replies_per_day: int
    role: str = ""
    open_count: int = 0
    # The organization has a model and its provider's key, so the AI agent can use an LLM.
    llm_ready: bool = False
    # Chats our model still answers for free while there is no model of its own (apps.agent.free).
    free_chats_left: int = 0
    is_organization_owner: bool = False
    # Whether this server can store images at all.
    uploads_enabled: bool = False
    # Where the organization stands: "off" (no billing here), "trial", "active" or "paused".
    billing_state: str = "off"
    trial_days_left: int | None = None
    # The organization's, for everyone on the team.
    alert_sound: str
    alert_volume: int
    alert_on: str
    alert_repeat: int
    # Whether articles can have images and chats files: the organization connected its own bucket for them.
    article_uploads_enabled: bool = False


class MarkerOut(Schema):
    name: str
    photo_url: str


class OnboardingStepOut(Schema):
    key: str
    # Where it sits on the page: "chat", "ai" or "team".
    group: str
    # We can't see it from our data; only a person can mark it done.
    manual: bool
    # It can be skipped.
    optional: bool
    # Done because we saw the thing itself, so nobody can take it back.
    detected: bool
    state: Literal["todo", "done", "skipped"]
    # Who marked it by hand. None when it was detected, or is still to do.
    marked_by: MarkerOut | None


class OnboardingMarkIn(Schema):
    # "todo" takes a mark back.
    state: Literal["todo", "done", "skipped"]


class IdentitySecretOut(Schema):
    secret: str


class MemberIn(Schema):
    email: EmailStr
    role: str = "agent"


class MemberOut(Schema):
    user_id: int
    name: str
    email: str
    role: str
    photo_url: str


class ProviderOut(Schema):
    id: str
    name: str
    # Where its keys are made.
    keys_url: str
    has_key: bool
    key_hint: str


class OrganizationOut(Schema):
    id: int
    name: str
    providers: list[ProviderOut]
    llm_provider: str
    llm_model: str
    # "" when there is no fallback.
    fallback_provider: str
    fallback_model: str
    # AI replies a day in all workspaces together. None: no cap.
    ai_replies_per_day: int | None
    alert_sound: str
    alert_volume: int
    alert_on: str
    alert_repeat: int
    llm_ready: bool
    free_chats_left: int
    workspace_count: int


class OrganizationPatch(Schema):
    name: str | None = Field(None, min_length=1, max_length=120)
    llm_provider: Provider | None = None
    llm_model: str | None = Field(None, max_length=200)
    # "" removes the fallback.
    fallback_provider: Provider | Literal[""] | None = None
    fallback_model: str | None = Field(None, max_length=200)
    alert_sound: AlertSound | None = None
    alert_volume: int | None = Field(None, ge=0, le=100)
    alert_on: AlertOn | None = None
    alert_repeat: Literal[0, 30, 60, 120] | None = None
    # Sent as null, it removes the cap.
    ai_replies_per_day: int | None = Field(None, ge=1, le=1_000_000)


class ProviderKeyIn(Schema):
    # Write-only.
    api_key: str = Field(min_length=1, max_length=400)


class ModelOut(Schema):
    id: str
    name: str
    # Whether the picker offers it. The others are listed so a typed id can be recognized.
    recommended: bool = True
    # How it is priced next to the others the picker offers: "low", "mid", "high", or "".
    tier: str = ""


class StorageIn(Schema):
    endpoint_url: str = Field(max_length=300)
    region: str = Field("", max_length=40)
    bucket: str = Field(max_length=63)
    # Write-only. Both empty keeps the saved key.
    access_key_id: str = Field("", max_length=300)
    secret_access_key: str = Field("", max_length=300)
    public_base_url: str = Field(max_length=300)


class StorageOut(Schema):
    connected: bool
    endpoint_url: str = ""
    region: str = ""
    bucket: str = ""
    key_hint: str = ""
    public_base_url: str = ""
    image_count: int = 0
    # Files in chat messages.
    file_count: int = 0


class KeyCheckOut(Schema):
    ok: bool
    message: str
    label: str = ""
    usage: float | None = None
    limit_remaining: float | None = None
