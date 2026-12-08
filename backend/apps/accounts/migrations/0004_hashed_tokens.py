"""Login tokens are kept as SHA-256 hashes. Existing logins keep working: their tokens are hashed
in place."""

import hashlib

from django.db import migrations, models


def hash_keys(apps, schema_editor):
    AuthToken = apps.get_model("accounts", "AuthToken")
    for token in AuthToken.objects.all():
        token.key_hash = hashlib.sha256(token.key.encode()).hexdigest()
        token.save(update_fields=["key_hash"])


class Migration(migrations.Migration):
    dependencies = [("accounts", "0003_profile_google_id")]

    operations = [
        migrations.AddField(model_name="authtoken", name="key_hash", field=models.CharField(max_length=64, null=True)),
        migrations.RunPython(hash_keys, migrations.RunPython.noop),
        migrations.RemoveField(model_name="authtoken", name="key"),
        migrations.AlterField(
            model_name="authtoken", name="key_hash", field=models.CharField(max_length=64, unique=True)
        ),
    ]
