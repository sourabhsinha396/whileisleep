"""Django's admin: every model is there, can be edited and is found by searching."""

import json
import re

import pytest
from django.apps import apps
from django.contrib import admin
from django.contrib.auth import get_user_model
from django.db import connection
from django.test import Client
from django.test.utils import CaptureQueriesContext
from django.urls import reverse

from apps.agent.models import McpServer, Rule, Turn
from apps.billing.models import BillingAccount, Subscription
from apps.conversations.models import Attachment, BlockedAddress, SavedReply
from apps.docs.models import DocPage
from apps.integrations.models import Delivery, Integration, Thread
from apps.knowledge.models import ArticleImage, Chunk
from apps.workspaces.models import Bucket, OnboardingMark
from whileisleep.admin import MASK, mask, unmask

from .factories import (
    ArticleFactory,
    AuthTokenFactory,
    ConversationFactory,
    MembershipFactory,
    MessageFactory,
    OrganizationFactory,
    PlaybookFactory,
    RuleFactory,
    ToolFactory,
    UserFactory,
    VisitorFactory,
    WorkspaceFactory,
)

pytestmark = pytest.mark.django_db

OURS = [model for model in apps.get_models() if model.__module__.startswith("apps.")]
MODELS = [get_user_model(), *OURS]
by_name = pytest.mark.parametrize("model", MODELS, ids=lambda model: model.__name__)


@pytest.fixture
def browser():
    client = Client()
    client.force_login(
        get_user_model().objects.create_superuser("root@example.com", "root@example.com", "longpassword")
    )
    return client


def url(model, page="changelist", *args) -> str:
    return reverse(f"admin:{model._meta.app_label}_{model._meta.model_name}_{page}", args=args)


def make_everything(name="one"):
    """One row of every model, as little filled in as the code ever leaves it."""
    message = MessageFactory()
    conversation, workspace = message.conversation, message.conversation.workspace
    organization, user = workspace.organization, workspace.organization.owner
    user.profile = user._meta.get_field("profile").related_model.objects.create(user=user)
    AuthTokenFactory(user=user)
    MembershipFactory(user=user, workspace=workspace)
    bucket = Bucket.objects.create(
        organization=organization,
        endpoint_url="https://s3.example.com",
        bucket="files",
        access_key_id="access-key-1234",
        secret_access_key="secret-key-5678",
        public_base_url="https://cdn.example.com",
    )
    OnboardingMark.objects.create(workspace=workspace, step="widget")
    article = ArticleFactory(workspace=workspace)
    ArticleImage.objects.create(article=article, file="a.png", bucket=bucket)
    Attachment.objects.create(
        workspace=workspace,
        path="a.png",
        url="https://cdn.example.com/a.png",
        name="a",
        content_type="image/png",
        size=1,
    )
    BlockedAddress.objects.create(workspace=workspace, ip="203.0.113.9")
    SavedReply.objects.create(workspace=workspace, shortcut="refund", body="Within 30 days.")
    ToolFactory(workspace=workspace)
    McpServer.objects.create(workspace=workspace, name="stripe", url="https://mcp.example.com")
    RuleFactory(workspace=workspace)
    PlaybookFactory(workspace=workspace)
    Turn.objects.create(workspace=workspace, conversation=conversation, stage="none")
    account = BillingAccount.objects.create(organization=organization)
    Subscription.objects.create(account=account, provider_id=name, status="active", interval="monthly")
    integration = Integration.objects.create(workspace=workspace, plugin="slack")
    Thread.objects.create(integration=integration, conversation=conversation, external_id="t1")
    Delivery.objects.create(integration=integration, conversation=conversation, event="message")
    DocPage.objects.create(page=name)


def typed(form) -> dict:
    """What the browser sends when someone presses Save on this form."""
    sent = {}
    for bound in form:
        value = bound.value()
        widget = getattr(bound.field.widget, "widget", bound.field.widget)
        if value is None or value is False or widget.needs_multipart_form:
            continue
        if hasattr(widget, "decompress"):
            parts = widget.decompress(value)
            sent |= {
                f"{bound.html_name}_{n}": widget.widgets[n].format_value(part) or "" for n, part in enumerate(parts)
            }
        else:
            sent[bound.html_name] = value
    return sent


def save(browser, row, **changes):
    page = url(type(row), "change", row.pk)
    form = browser.get(page).context["adminform"].form
    response = browser.post(page, typed(form) | changes)
    errors = response.context and response.context["adminform"].form.errors
    if not errors:
        assert response.status_code == 302
        row.refresh_from_db()
    return errors


def found(browser, model, words) -> list[int]:
    return [row.pk for row in browser.get(url(model), {"q": words}).context["cl"].result_list]


@by_name
def test_every_model_is_registered_without_filters(model):
    registered = admin.site.get_model_admin(model)
    assert not registered.list_filter
    assert registered.search_fields


@by_name
def test_every_list_search_and_form_opens_and_saves(model, browser):
    make_everything()
    row = model.objects.first()
    for words in ("", "acme", "2", f"#{row.pk}", "#99999999999999999999"):
        assert browser.get(url(model), {"q": words}).status_code == 200
    assert found(browser, model, f"#{row.pk}") == [row.pk]
    assert not save(browser, row)


@by_name
def test_everything_but_the_automatic_dates_can_be_edited(model, browser):
    make_everything()
    row = model.objects.first()
    editable = set(browser.get(url(model, "change", row.pk)).context["adminform"].form.fields)
    made_by_code = {"search", "embedding", "embedded_with"} if model is Chunk else set()
    assert {
        field.name for field in model._meta.fields if field.editable and not field.primary_key
    } - editable == made_by_code


@by_name
def test_a_list_takes_as_many_queries_however_long(model, browser):
    make_everything()
    with CaptureQueriesContext(connection) as one:
        browser.get(url(model))
    make_everything("two")
    with CaptureQueriesContext(connection) as two:
        browser.get(url(model))
    assert len(two) == len(one)


def test_a_workspace_is_picked_by_its_slug(browser):
    WorkspaceFactory(name="Acme", slug="acme")
    wanted = WorkspaceFactory(name="Acme", slug="acme-2")
    field = {"app_label": "conversations", "model_name": "visitor", "field_name": "workspace"}
    for words in ("acme-2", f"#{wanted.pk}"):
        results = browser.get(reverse("admin:autocomplete"), field | {"term": words}).json()["results"]
        assert results == [{"id": str(wanted.pk), "text": "Acme (acme-2)"}]


def test_messages_are_found_by_conversation_and_by_workspace(browser):
    conversation = ConversationFactory(workspace__slug="acme")
    ours = {
        MessageFactory(conversation=conversation, body="refund please").pk,
        MessageFactory(conversation=conversation).pk,
    }
    MessageFactory()
    assert ours <= set(found(browser, type(conversation.messages.first()), conversation.pk))
    assert set(found(browser, type(conversation.messages.first()), "acme")) == ours
    assert len(found(browser, type(conversation.messages.first()), "acme refund")) == 1


# Secrets


def test_saved_secrets_are_never_shown_and_survive_saving(browser):
    organization = OrganizationFactory(provider_keys={"openai": "sk-openai-abcd", "anthropic": "sk-ant-efgh"})
    page = browser.get(url(type(organization), "change", organization.pk)).content.decode()
    assert "sk-openai" not in page and f"{MASK}abcd" in page

    assert not save(browser, organization, name="New name")
    assert organization.name == "New name"
    assert organization.provider_keys == {"openai": "sk-openai-abcd", "anthropic": "sk-ant-efgh"}


def test_one_secret_can_be_replaced_and_another_removed(browser):
    keys = {"openai": "sk-openai-abcd", "anthropic": "sk-ant-efgh", "google": "google-key-1"}
    organization = OrganizationFactory(provider_keys=keys)
    changed = json.dumps({"openai": f"{MASK}abcd", "anthropic": "sk-ant-new"})
    assert not save(browser, organization, provider_keys=changed)
    assert organization.provider_keys == {"openai": "sk-openai-abcd", "anthropic": "sk-ant-new"}


def test_a_half_edited_secret_is_refused(browser):
    workspace = WorkspaceFactory()
    before = workspace.identity_secret
    assert "identity_secret" in save(browser, workspace, identity_secret=f"{MASK}oops")
    assert not save(browser, workspace)
    assert workspace.identity_secret == before
    assert not save(browser, workspace, identity_secret="is_brand_new")
    assert workspace.identity_secret == "is_brand_new"


def test_masks_go_as_deep_as_the_secret():
    secret = {"token": "xoxb-long-token", "teams": [{"key": "another-long-key", "n": 3}], "short": "abc", "none": ""}
    assert "long" not in json.dumps(mask(secret))
    assert "abc" not in json.dumps(mask(secret))
    assert unmask(mask(secret), secret) == secret


# What saving has to keep in step


def test_an_emptied_json_box_is_an_empty_value_and_the_wrong_kind_is_refused(browser):
    conversation = ConversationFactory(tags=["vip"])
    assert "tags" in save(browser, conversation, tags='{"a": 1}')
    assert not save(browser, conversation, tags="")
    assert conversation.tags == []


def test_a_malformed_rule_is_refused(browser):
    rule = RuleFactory()
    assert save(browser, rule, conditions='{"field": "nonsense"}')
    assert Rule.objects.get(pk=rule.pk).conditions == rule.conditions


def test_a_visitors_email_changes_where_the_ai_reads_it_too(browser):
    visitor = VisitorFactory(email="old@example.com", attributes={"plan": {"value": "pro", "source": "host"}})
    assert not save(browser, visitor, email="new@example.com")
    assert visitor.attributes["email"] == {"value": "new@example.com", "source": "agent"}
    assert visitor.attributes["plan"]["value"] == "pro"


def test_a_passage_edited_by_hand_is_searched_by_its_new_words(browser):
    chunk = ArticleFactory(body="Old words.").chunks.get()
    assert not save(browser, chunk, text="Giraffes are tall.")
    assert Chunk.objects.filter(search="giraffe").get() == chunk


def test_a_new_person_can_log_in_to_the_dashboard_with_their_email(browser):
    User = get_user_model()
    person = {
        "username": "Ana@Example.com",
        "usable_password": "true",
        "password1": "long-pass-99",
        "password2": "long-pass-99",
    }
    assert browser.post(url(User, "add"), person).status_code == 302
    ana = User.objects.get(username="ana@example.com")
    assert ana.email == "ana@example.com"

    assert not save(browser, ana, username="ana@new.example.com")
    assert ana.email == "ana@new.example.com"
    login = {"email": "ana@new.example.com", "password": "long-pass-99"}
    assert Client().post("/api/v1/auth/login", login, content_type="application/json").status_code == 200


def test_the_search_box_says_what_it_searches(browser):
    page = browser.get(url(type(WorkspaceFactory()))).content.decode()
    assert re.search(r"ID, slug, name, website.*#42 finds only ID 42", page)


def test_the_admin_is_closed_to_everyone_else():
    client = Client()
    client.force_login(UserFactory())
    assert client.get(url(Rule)).status_code == 302
