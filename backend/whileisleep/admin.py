"""What every page of Django's admin here has in common (each app's admin.py registers its models).

Everything can be edited, except dates the database sets by itself. Related rows are picked by typing
(a workspace by its slug, say), and lists are searched, not filtered: by ID and by each model's
`search_fields`. "#42" finds the row with ID 42 and nothing else.
"""

import json
import re

from django import forms
from django.contrib import admin
from django.contrib.admin.widgets import AdminTextareaWidget, AdminTextInputWidget
from django.core.exceptions import ValidationError
from django.db import models
from django.template.defaultfilters import truncatechars

from .fields import EncryptedJSONField, EncryptedTextField

JSON_FIELDS = (models.JSONField, EncryptedJSONField)
SECRET_FIELDS = (EncryptedTextField, EncryptedJSONField)
MASK = "••••"


def mask(secret):
    """A secret as a page may show it: its last characters, and only of a long one."""
    if isinstance(secret, dict):
        return {key: mask(value) for key, value in secret.items()}
    if isinstance(secret, list):
        return [mask(value) for value in secret]
    if isinstance(secret, str) and secret:
        return MASK + (secret[-4:] if len(secret) > 8 else "")
    return secret


def unmask(typed, secret):
    """What was typed, with the secrets that were left as `mask` showed them."""
    if isinstance(typed, dict):
        known = secret if isinstance(secret, dict) else {}
        return {key: unmask(value, known.get(key)) for key, value in typed.items()}
    if isinstance(typed, list):
        known = secret if isinstance(secret, list) else []
        return [unmask(value, known[n] if n < len(known) else None) for n, value in enumerate(typed)]
    if isinstance(typed, str) and typed.startswith(MASK):
        if not isinstance(secret, str) or typed != mask(secret):
            raise ValidationError("Type the whole secret, or leave it as it was shown.")
        return secret
    return typed


class IndentedJSONField(forms.JSONField):
    def prepare_value(self, value):
        if isinstance(value, dict | list):
            return json.dumps(value, indent=2, ensure_ascii=False)
        return super().prepare_value(value)


class AdminForm(forms.ModelForm):
    """Never sends a saved secret to the browser, and reads an emptied JSON box as {} or []."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.secrets = {}
        if self.instance.pk is None:
            return
        for field in self._meta.model._meta.fields:
            if isinstance(field, SECRET_FIELDS) and field.name in self.fields:
                secret = getattr(self.instance, field.name)
                self.secrets[field.name] = secret
                self.initial[field.name] = mask(secret)

    def clean(self):
        super().clean()
        data = self.cleaned_data
        for field in self._meta.model._meta.fields:
            if field.name not in data:
                continue
            if isinstance(field, JSON_FIELDS) and not field.null:
                empty = field.get_default()
                if data[field.name] is None:
                    data[field.name] = empty
                elif type(data[field.name]) is not type(empty):
                    kind = "a list: [...]" if isinstance(empty, list) else "an object: {...}"
                    self.add_error(field.name, f"This has to be {kind}")
                    continue
            if field.name in self.secrets:
                try:
                    data[field.name] = unmask(data[field.name], self.secrets[field.name])
                except ValidationError as error:
                    self.add_error(field.name, error)
        return data


class SearchById:
    """Finds rows by ID besides the model's `search_fields`; "#42" finds only the row with ID 42."""

    def __init__(self, model, admin_site):
        super().__init__(model, admin_site)
        names = [re.sub(r"__exact$", "", name) for name in self.search_fields]
        readable = ", ".join(dict.fromkeys(re.sub(r"_+", " ", name) for name in names))
        self.search_help_text = f"ID, {readable}. #42 finds only ID 42."

    def get_search_fields(self, request):
        return ("id__exact", *self.search_fields)

    def get_search_results(self, request, queryset, search_term):
        if only_id := re.fullmatch(r"\s*#([0-9]+)\s*", search_term):
            return queryset.filter(pk=int(only_id[1])), False
        return super().get_search_results(request, queryset, search_term)


class Admin(SearchById, admin.ModelAdmin):
    form = AdminForm
    ordering = ("-id",)
    list_per_page = 50
    # Counting a whole table is slow once it is big, and tells little.
    show_full_result_count = False
    save_on_top = True
    formfield_overrides = {
        models.JSONField: {"form_class": IndentedJSONField},
        EncryptedJSONField: {"form_class": IndentedJSONField, "widget": AdminTextareaWidget},
        EncryptedTextField: {"widget": AdminTextInputWidget},
    }

    def get_queryset(self, request):
        """With the rows its names are made of, for the list and for picking one."""
        queryset = super().get_queryset(request)
        return queryset.select_related(*self.list_select_related) if self.list_select_related else queryset

    def get_autocomplete_fields(self, request):
        return [
            field.name
            for field in self.opts.fields
            if field.remote_field and self.admin_site.is_registered(field.remote_field.model)
        ]

    def get_readonly_fields(self, request, obj=None):
        """The dates Django sets by itself, which no form can change; and the ID, to copy."""
        automatic = [field.name for field in self.opts.fields if not field.editable]
        return (*self.readonly_fields, *(["id"] if obj else []), *automatic)

    def get_exclude(self, request, obj=None):
        """Someone who may only look gets no secrets: Django would print them as plain text."""
        exclude = list(super().get_exclude(request, obj) or [])
        if not self.has_change_permission(request, obj):
            exclude += [field.name for field in self.opts.fields if isinstance(field, SECRET_FIELDS)]
        return exclude

    def formfield_for_dbfield(self, db_field, request, **kwargs):
        # What the code may leave empty, the admin may too.
        if db_field.null or isinstance(db_field, JSON_FIELDS):
            kwargs.setdefault("required", False)
        return super().formfield_for_dbfield(db_field, request, **kwargs)


def shortened(field: str, length: int = 80):
    """A `list_display` column with the beginning of a long text."""

    @admin.display(description=field.replace("_", " "), ordering=field)
    def column(row):
        return truncatechars(getattr(row, field), length)

    return column
