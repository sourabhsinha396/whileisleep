import logging

from django.contrib.postgres.indexes import GinIndex
from django.contrib.postgres.search import SearchVectorField
from django.db import models, transaction
from django.db.models.signals import post_delete
from django.dispatch import receiver
from pgvector.django import VectorField

from apps.agent.embeddings import DIMENSIONS
from apps.workspaces.models import Bucket, Workspace
from whileisleep import images
from whileisleep.folders import article_image

logger = logging.getLogger(__name__)


# How many articles the owner can pick to show under the widget's greeting.
MAX_SUGGESTED = 3


class Article(models.Model):
    """Knowledge base article. Shown in the widget and given to the AI agent as context."""

    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name="articles")
    title = models.CharField(max_length=200)
    body = models.TextField(help_text="Markdown")
    published = models.BooleanField(default=True)
    # Picked by the team to show under the greeting of an empty chat (at most MAX_SUGGESTED).
    suggested = models.BooleanField(default=False, db_default=False)
    # The page it was imported from (apps.knowledge.website); a new import refreshes it from there,
    # unless the team has since changed it in the editor.
    source_url = models.CharField(max_length=1000, blank=True, default="")
    edited_by_hand = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["title"]

    def __str__(self):
        return self.title

    def save(self, *args, **kwargs):
        """Saving an article re-indexes it for search, so the two can't drift apart."""
        super().save(*args, **kwargs)
        from .indexing import index_article

        index_article(self)


class ArticleImage(models.Model):
    """A picture uploaded for an article. The article shows it with Markdown: ![alt](url)."""

    article = models.ForeignKey(Article, on_delete=models.CASCADE, related_name="images")
    file = models.FileField(upload_to=article_image, max_length=200)
    # In the server's storage, where images were kept before customers brought their own. Otherwise
    # `file` is only a name, in the customer's bucket.
    hosted = models.BooleanField(default=True, db_default=True)
    # The bucket it is in; empty once that bucket is disconnected.
    bucket = models.ForeignKey(Bucket, on_delete=models.SET_NULL, null=True, blank=True, related_name="article_images")
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.file.name


@receiver(post_delete, sender=ArticleImage)
def delete_image_file(sender, instance, **kwargs):
    """Unless the text was copied into another article, which then shows the picture too."""
    copies = Article.objects.filter(
        workspace_id=instance.article.workspace_id, body__contains=instance.file.name
    ).exclude(pk=instance.article_id)
    if copies.exists():
        return
    if instance.hosted:
        images.delete_later(instance.file.name)
    elif instance.bucket_id:
        delete_from_bucket_later(instance.bucket_id, instance.file.name)


def delete_from_bucket_later(bucket_id: int, name: str) -> None:
    from .tasks import delete_from_bucket

    def queue():
        try:
            delete_from_bucket.delay(bucket_id, name)
        except Exception:  # No queue: an unused file is not worth failing the person's request for.
            logger.warning("Could not queue deleting %s", name, exc_info=True)

    transaction.on_commit(queue)


class Chunk(models.Model):
    """One passage of an article: what search finds and what the AI reads.

    Rebuilt from the article whenever it is saved (apps.knowledge.indexing); never edited
    by hand. `workspace` and `title` repeat the article's so a search needs no join.
    """

    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name="+")
    article = models.ForeignKey(Article, on_delete=models.CASCADE, related_name="chunks")
    # Order within the article.
    position = models.PositiveIntegerField()
    title = models.CharField(max_length=200)
    # The headings above the passage, e.g. "Refunds > Digital products".
    heading = models.CharField(max_length=500, blank=True)
    text = models.TextField(blank=True)
    # Postgres full-text vector of title and heading (weighted high) and text.
    search = SearchVectorField(null=True)
    # Its meaning as a vector (apps.knowledge.embedding), and the model that made it: vectors
    # from different models don't compare. Empty until embedded, and for a help center small
    # enough to be read whole.
    embedding = VectorField(dimensions=DIMENSIONS, null=True, blank=True)
    embedded_with = models.CharField(max_length=100, blank=True, default="")

    class Meta:
        ordering = ["article_id", "position"]
        indexes = [GinIndex(fields=["search"], name="chunk_search_gin")]

    def __str__(self):
        return f"{self.title} #{self.position}"
