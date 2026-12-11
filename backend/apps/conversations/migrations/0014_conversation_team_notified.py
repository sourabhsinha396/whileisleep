from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("conversations", "0013_message_from_page"),
    ]

    operations = [
        migrations.AddField(
            model_name="conversation",
            name="team_notified",
            field=models.BooleanField(db_default=False, default=False),
        ),
    ]
