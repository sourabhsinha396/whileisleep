from django.contrib import admin

from whileisleep.admin import Admin, shortened

from .models import DocPage


@admin.register(DocPage)
class DocPageAdmin(Admin):
    list_display = ("id", "page", shortened("body"), "youtube_id", "updated_at")
    list_display_links = ("id", "page")
    search_fields = ("page", "body", "youtube_id")
