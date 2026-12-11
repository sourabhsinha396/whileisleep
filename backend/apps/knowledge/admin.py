from django.contrib import admin
from django.db import transaction

from whileisleep.admin import Admin, shortened

from . import embedding
from .indexing import search_vector
from .models import Article, ArticleImage, Chunk


@admin.register(Article)
class ArticleAdmin(Admin):
    list_display = ("id", "title", "workspace", "published", "suggested", shortened("source_url", 60), "updated_at")
    list_display_links = ("id", "title")
    list_select_related = ("workspace",)
    search_fields = ("title", "body", "source_url", "workspace__slug", "workspace__name")


@admin.register(ArticleImage)
class ArticleImageAdmin(Admin):
    list_display = ("id", "file", "article", "hosted", "bucket", "created_at")
    list_display_links = ("id", "file")
    list_select_related = ("article", "bucket__organization")
    search_fields = ("article__id__exact", "file", "article__title", "article__workspace__slug")


@admin.register(Chunk)
class ChunkAdmin(Admin):
    """Passages of articles. Saving the article replaces them, and whatever was changed here."""

    list_display = ("id", "article", "position", "heading", shortened("text"), "workspace", "embedded_with")
    list_display_links = ("id", "article")
    list_select_related = ("article", "workspace")
    search_fields = ("article__id__exact", "title", "heading", "text", "workspace__slug")
    exclude = ("search", "embedding", "embedded_with")  # Made from the text.

    def get_queryset(self, request):
        return super().get_queryset(request).defer("search", "embedding")

    def save_model(self, request, obj, form, change):
        obj.embedding, obj.embedded_with = None, ""
        super().save_model(request, obj, form, change)
        Chunk.objects.filter(pk=obj.pk).update(search=search_vector())
        transaction.on_commit(lambda: embedding.queue(obj.workspace_id))
