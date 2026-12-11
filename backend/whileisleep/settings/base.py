"""Shared settings. `local` (Docker dev) and `testing` build on this."""

import os
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

from corsheaders.defaults import default_headers
from dotenv import load_dotenv

from whileisleep.storage import default_storage_config

BASE_DIR = Path(__file__).resolve().parent.parent.parent

# Host runs read .env; in Docker, compose already set these (and they win).
load_dotenv(BASE_DIR / ".env", override=False)

SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "")
DEBUG = os.environ.get("DJANGO_DEBUG", "").lower() == "true"
ALLOWED_HOSTS = [h for h in os.environ.get("ALLOWED_HOSTS", "").split(",") if h]

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.postgres",
    "corsheaders",
    "apps.accounts",
    "apps.workspaces",
    "apps.conversations",
    "apps.knowledge",
    "apps.agent",
    "apps.realtime",
    "apps.billing",
    "apps.integrations",
    "apps.docs",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "whileisleep.urls"
WSGI_APPLICATION = "whileisleep.wsgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": os.environ.get("POSTGRES_DB", "whileisleep"),
        "USER": os.environ.get("POSTGRES_USER", "whileisleep"),
        "PASSWORD": os.environ.get("POSTGRES_PASSWORD", "whileisleep"),
        "HOST": os.environ.get("POSTGRES_HOST", "127.0.0.1"),
        "PORT": os.environ.get("POSTGRES_PORT", "5448"),
    }
}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STORAGES = {
    # Uploaded files: the S3 bucket, if one is configured.
    "default": default_storage_config(os.environ),
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
}
# Logos and photos need a bucket: nothing serves files from the local disk.
UPLOADS_ENABLED = "OPTIONS" in STORAGES["default"]
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# The dashboard and the widget both send bearer tokens, never cookies, so the
# API can answer any origin. The widget runs on customers' own websites.
CORS_ALLOW_ALL_ORIGINS = True
# last-event-id: a live stream resuming after a disconnect (apps.realtime.views).
CORS_ALLOW_HEADERS = (*default_headers, "x-visitor-token", "last-event-id")

# Longest message a visitor can send, and longest free-text form answer. Keeps each AI call
# small; the widget reads it from /widget/{key}/config and stops typing at it.
VISITOR_MESSAGE_MAX_CHARS = 500

# Abuse and cost limits (apps.conversations.limits). Past an AI cap, the conversation goes
# to a person instead of the LLM.
RATE_LIMITS = {
    "messages_per_visitor_per_minute": 10,
    "messages_per_ip_per_minute": 30,
    "new_visitors_per_ip_per_hour": 30,
    "uploads_per_visitor_per_hour": 20,
    "uploads_per_ip_per_hour": 60,
    # Passwords tried, at the dashboard's log-in and the admin's together (apps.accounts.attempts).
    "logins_per_ip_and_email_per_15_minutes": 6,
    "logins_per_email_per_15_minutes": 60,
}

# What the AI sees of a conversation: recent turns up to this many characters (each message
# cut at HISTORY_MESSAGE_CHARS), always at least the last HISTORY_MIN_MESSAGES. Who the
# visitor is and what they came for are pinned in the system prompt instead.
HISTORY_BUDGET_CHARS = 6000
HISTORY_MESSAGE_CHARS = 1500
HISTORY_MIN_MESSAGES = 4

# Working memory the AI carries across the turns of one conversation (apps.agent.memory):
# the tool results it has already gathered, the playbook it loaded, and its own note on
# where things stand. Kept on the Conversation and fed back into the next prompt. The tool
# results are bounded to AGENT_MEMORY_BUDGET_CHARS in all (oldest dropped first), each cut at
# AGENT_MEMORY_RESULT_CHARS; the running note at AGENT_MEMORY_SUMMARY_CHARS.
AGENT_MEMORY_BUDGET_CHARS = 4000
AGENT_MEMORY_RESULT_CHARS = 600
AGENT_MEMORY_SUMMARY_CHARS = 500

# Knowledge base search (apps.knowledge.search). SEARCH_LANGUAGE is a Postgres text search
# configuration: it decides word stemming ("refunds" finds "refund"). Use "simple" for a
# help center in a language Postgres has no configuration for, then run
# `manage.py reindex_knowledge`.
SEARCH_LANGUAGE = "english"
# How much article text one search hands the AI, in characters (about 4 per token).
KNOWLEDGE_BUDGET_CHARS = 5000
# A help center whose text is at most this long is given to the AI whole, in the cached part of
# its prompt, instead of searched: nothing can be missed. About 8,000 tokens.
KNOWLEDGE_WHOLE_CHARS = 30000
# Importing articles from a website (apps.knowledge.website): at most this many pages, for at most
# this long.
KNOWLEDGE_IMPORT_MAX_PAGES = 100
KNOWLEDGE_IMPORT_SECONDS = 600

# A visitor writing after this long a silence starts a new conversation (old ones stay in
# the inbox but stop feeding the AI).
CONVERSATION_IDLE_HOURS = 24

# Live updates (apps.realtime). A visitor is online while their presence key lives; an
# open stream refreshes it on every keep-alive ping, so the TTL must be a few pings long.
PRESENCE_TTL_SECONDS = 45
STREAM_PING_SECONDS = 15
# A stream ends after this long and the browser reconnects at once. Checks the visitor or
# dashboard token again, and spreads connections over restarted stream processes.
STREAM_MAX_SECONDS = 600

# Redis does two jobs: the cache (rate-limit counters and reply locks, which every process
# must share) and the Celery broker (the queue of AI replies waiting for a worker). They
# use different database numbers of the same server, so clearing the cache can't empty
# the queue.
REDIS_URL = os.environ.get("REDIS_URL", "")
if REDIS_URL:
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.redis.RedisCache", "LOCATION": REDIS_URL}}


def redis_database(url: str, number: int) -> str:
    """The same Redis server, another of its numbered databases."""
    parts = urlsplit(url)
    return urlunsplit(parts._replace(path=f"/{number}"))


# --- Celery (whileisleep/celery.py) ---
CELERY_BROKER_URL = os.environ.get("CELERY_BROKER_URL") or (redis_database(REDIS_URL, 1) if REDIS_URL else "")
# Without a broker there is nobody to hand jobs to, so they run inside the request that
# queued them. Fine for trying things on one machine; the visitor's request then waits for
# the AI.
CELERY_TASK_ALWAYS_EAGER = not CELERY_BROKER_URL
# Jobs report by writing to the database (a Turn, a message); nobody waits on a result.
CELERY_TASK_IGNORE_RESULT = True
# A job leaves the queue when it finishes, not when a worker picks it up, so a worker that
# dies mid-reply doesn't take the reply with it.
CELERY_TASK_ACKS_LATE = True
CELERY_TASK_REJECT_ON_WORKER_LOST = True
# Take one job at a time per worker thread instead of reserving a batch that then waits
# behind a slow LLM call.
CELERY_WORKER_PREFETCH_MULTIPLIER = 1
# With Redis, a job a dead worker was holding comes back after this many seconds. Longer
# than any reply can take (REPLY_DEADLINE_SECONDS), or a slow reply would run twice.
CELERY_BROKER_TRANSPORT_OPTIONS = {"visibility_timeout": 900}
CELERY_BROKER_CONNECTION_RETRY_ON_STARTUP = True
CELERY_TIMEZONE = "UTC"
# Integrations wait on outside services that may be slow, so they have queues of their own, and in
# production a worker of their own: an AI reply never waits for one (apps/integrations/tasks.py).
CELERY_TASK_ROUTES = {
    "apps.integrations.tasks.deliver": {"queue": "deliveries"},
    "apps.integrations.tasks.*": {"queue": "integrations"},
    # Emails wait on Brevo.
    "apps.accounts.tasks.*": {"queue": "integrations"},
    # Help center passages wait on the organization's embeddings provider.
    "apps.knowledge.tasks.embed_passages": {"queue": "integrations"},
    "apps.knowledge.tasks.import_website": {"queue": "integrations"},
}
# How many of that worker's threads may be sending events at once; the rest are for replies coming
# in and for the dashboard. Half of its --concurrency.
DELIVERY_THREADS = 8
# Run by `celery beat` (one per installation).
CELERY_BEAT_SCHEDULE = {
    # Picks up visitor messages whose reply job was lost; see apps/agent/tasks.py.
    "sweep-unanswered": {"task": "apps.agent.tasks.sweep_unanswered", "schedule": 60.0},
    # Files visitors and teammates attached but never sent; see apps/conversations/tasks.py.
    "delete-unsent-files": {"task": "apps.conversations.tasks.delete_unsent_files", "schedule": 3600.0},
    # Plans, for whoever paid and never came back, and what changed at Dodo; see apps/billing/tasks.py.
    "find-payments": {"task": "apps.billing.tasks.find_payments", "schedule": 300.0},
    "refresh-subscriptions": {"task": "apps.billing.tasks.refresh_subscriptions", "schedule": 3600.0},
    # Events for integrations that no job is coming for; see apps/integrations/tasks.py.
    "sweep-deliveries": {"task": "apps.integrations.tasks.sweep_deliveries", "schedule": 60.0},
}

# The dashboard's public address, where a payment page sends people back to.
SITE_URL = (os.environ.get("SITE_URL") or "http://localhost:3004").rstrip("/")
# A dashboard login lasts this long; then the person logs in again (apps.accounts.sessions).
DASHBOARD_SESSION_DAYS = 90

# Selling the hosted plan (apps.billing). Off unless all of it is set: on your own server
# everything is free. Only the webhook key is optional: payments work without it.
PAYMENT_PROVIDER = os.environ.get("PAYMENT_PROVIDER", "")
DODO_BASE_URL = os.environ.get("DODO_BASE_URL", "")
DODO_API_KEY = os.environ.get("DODO_API_KEY", "")
DODO_PRODUCT_MONTHLY = os.environ.get("DODO_PRODUCT_MONTHLY", "")
DODO_PRODUCT_YEARLY = os.environ.get("DODO_PRODUCT_YEARLY", "")
DODO_WEBHOOK_KEY = os.environ.get("DODO_WEBHOOK_KEY", "")
BILLING_MISSING = [
    name
    for name in ("DODO_BASE_URL", "DODO_API_KEY", "DODO_PRODUCT_MONTHLY", "DODO_PRODUCT_YEARLY")
    if not globals()[name]
]
BILLING_ENABLED = PAYMENT_PROVIDER == "dodo" and not BILLING_MISSING
# How long the AI answers before an organization has to pay.
TRIAL_DAYS = 14

# Free AI chats: until an organization adds its own provider key, its first chats are answered
# by this model on our OpenRouter key, so the AI can be seen working before any setup. No key
# here (a server of your own): no free chats, the help center answers.
FREE_AI_KEY = os.environ.get("OPENROUTER_API_KEY", "").strip()
FREE_AI_MODEL = os.environ.get("FREE_AI_MODEL", "").strip() or "anthropic/claude-haiku-5.5"
FREE_AI_CHATS = 10
# A free chat's AI replies, at most: one long chat can't use up much of our key.
FREE_AI_REPLIES_PER_CHAT = 20

# Integrations (apps.integrations): the plugins this server has, as importable modules. Add your
# own with EXTRA_PLUGINS, comma-separated; docs/plugins.md shows how to write one.
PLUGINS = [
    "plugins.slack",
    "plugins.webhooks",
    *(path.strip() for path in os.environ.get("EXTRA_PLUGINS", "").split(",") if path.strip()),
]
# What plugins need from whoever runs the server: PLUGIN_SLACK_CLIENT_ID...
PLUGIN_OPTIONS = {
    key: value.strip() for key, value in os.environ.items() if key.startswith("PLUGIN_") and value.strip()
}

# Whether anyone can create an account (and with it an organization). Turn it off on a
# private installation once your own accounts exist.
SIGNUP_ENABLED = os.environ.get("SIGNUP_ENABLED", "true").lower() != "false"

# Google's reCAPTCHA v2 checkbox at log-in and sign-up. Off unless both are set.
RECAPTCHA_SITE_KEY = os.environ.get("RECAPTCHA_SITE_KEY", "").strip()
RECAPTCHA_SECRET_KEY = os.environ.get("RECAPTCHA_SECRET_KEY", "").strip()
RECAPTCHA_ENABLED = bool(RECAPTCHA_SITE_KEY and RECAPTCHA_SECRET_KEY)

# Logging in with Google. Off unless both are set.
GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
GOOGLE_CLIENT_SECRET = os.environ.get("GOOGLE_CLIENT_SECRET", "").strip()
GOOGLE_ENABLED = bool(GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET)

# Emails, through Brevo. Off unless the key and a sender that Brevo has verified are set.
BREVO_API_KEY = os.environ.get("BREVO_API_KEY", "").strip()
MAIL_FROM = os.environ.get("MAIL_FROM", "").strip()
MAIL_FROM_NAME = os.environ.get("MAIL_FROM_NAME", "").strip() or "whileisleep"
MAIL_ENABLED = bool(BREVO_API_KEY and MAIL_FROM)
# The link in the email about a forgotten password.
PASSWORD_RESET_TIMEOUT = 3600

# Fernet keys for secrets stored in the database (whileisleep.encryption): the first encrypts,
# all decrypt. Empty derives one from SECRET_KEY, which is fine for development only.
# Make one with: python manage.py generate_encryption_key
ENCRYPTION_KEYS = [k.strip() for k in os.environ.get("ENCRYPTION_KEYS", "").split(",") if k.strip()]

# Reverse proxies between the internet and Django (a tunnel, a load balancer...). Rate limits
# read the visitor's address from X-Forwarded-For only as far as these can vouch for it
# (whileisleep.client_ip). 0 ignores the header.
TRUSTED_PROXY_COUNT = 0

# Tools call URLs that workspace owners typed in. Unless this is on, whileisleep.outbound
# refuses any that resolve to a private address (this server's own network).
OUTBOUND_ALLOW_PRIVATE_NETWORKS = False

# How long the AI waits before answering, in case the visitor is sending several short
# messages in a row; the last one's turn answers them all (apps.agent.pipeline).
REPLY_DEBOUNCE_SECONDS = 1.5
# The most time one reply may spend calling the model and tools before giving up and
# falling back to a help center search. Worker threads can't be interrupted from outside,
# so the loop checks this itself.
REPLY_DEADLINE_SECONDS = 120
# How long a reply job may hold its conversation's lock. Longer than the deadline plus one
# last model call, so a lock never expires under a reply that is still being written.
REPLY_LOCK_SECONDS = 300

# The AI agent's provider keys and models are per organization, set in the dashboard.
