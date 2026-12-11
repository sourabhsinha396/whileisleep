from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ('agent', '0009_tool_confirm_first'),
    ]

    operations = [
        migrations.RemoveField(
            model_name='rule',
            name='also_when_human',
        ),
    ]
