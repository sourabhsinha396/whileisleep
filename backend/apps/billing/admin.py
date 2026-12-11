from django.contrib import admin

from whileisleep.admin import Admin

from .models import BillingAccount, Subscription


@admin.register(BillingAccount)
class BillingAccountAdmin(Admin):
    list_display = ("id", "organization", "trial_ends_at", "customer_id", "reference", "last_checkout_at", "created_at")
    list_display_links = ("id", "organization")
    list_select_related = ("organization",)
    search_fields = ("organization__name", "organization__owner__username", "customer_id", "reference")


@admin.register(Subscription)
class SubscriptionAdmin(Admin):
    """Our copy of what Dodo says, which the next refresh writes over again."""

    list_display = (
        "id",
        "provider_id",
        "account",
        "status",
        "interval",
        "paid_until",
        "cancels_at_period_end",
        "updated_at",
    )
    list_display_links = ("id", "provider_id")
    list_select_related = ("account__organization",)
    search_fields = (
        "provider_id",
        "status",
        "account__customer_id",
        "account__organization__name",
        "account__organization__owner__username",
    )
