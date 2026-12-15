# How whileisleep works

The technical reference: integration, security and internals. For what the product is, see the [README](../README.md).

## What it does

- **Workspaces**: one per website, each with its own inbox, team, help center, AI tools and widget.
- **Inbox**: conversations from the widget; reply, add internal notes, resolve, hand back to the AI. Replies can have
  bold, italic, links and lists, stored as Markdown (`frontend/src/lib/chat-text.ts`). What a visitor types is shown as typed.
  **Saved replies** are the team's ready answers: `/` and a shortcut in the reply box puts one in, to edit before sending.
  **Search** looks through message text (notes too), the visitor's name and email, and tags; a result opens the chat at the message that matched.
  **Spam** (`apps/conversations/blocking.py`): marking a chat as spam moves the visitor's chats to the Spam list, blocks the
  visitor, and blocks their IP address for new visitors for 30 days. Every widget call from a blocked visitor or address
  gets a 403, so the widget doesn't load and no AI reply is spent. "Not spam" undoes it.
  **Ratings**: the widget asks "Did this help?" under the AI's latest answer while it is the last word; the thumbs go
  to `Message.rating` (1 or -1) and show on the reply in the inbox, live.
- **AI performance** (`apps/agent/performance_apis.py`, AI agent › Performance): over 7, 30 or 90 days, chats handled by
  the AI alone vs handed to the team (human_requested or a teammate wrote), ratings, cost from Turns, a daily chart, and
  the latest unhelpful answers and hand-offs, each linking to the chat and to a new article titled with the question.
- **Files in chats**: pictures (checked and saved again), PDF, text, CSV, Word and Excel, up to 10 MB and five to a
  message, from both sides. Only with your own storage connected. A file's address is random but public, so anyone who
  has the link can open it. Documents open as downloads. One that is never sent is deleted after a day. The AI sees
  a visitor's newest four pictures (`backend/apps/agent/vision.py`); of any other file it is told the name and that
  it can't open it. A model that refuses pictures answers without them, and the team gets an internal note.
- **Widget appearance**: color, logo, header pattern, and light, dark or the visitor's own mode. The header shows
  the logo and up to three teammates who have a photo, owners first.
- **Visitors**: who's on your site now, and what page they're on; message them first.
- **Knowledge base**: articles in the widget's Help tab. They are split into passages and indexed with
  Postgres full-text search, so the AI reads the section that answers a question, not whole articles.
  A small help center (up to `KNOWLEDGE_WHOLE_CHARS` of text) isn't searched: the AI reads all of it.
  In a bigger one, passages are also embedded (pgvector, 768 numbers each) with the organization's own
  OpenAI, OpenRouter or Gemini key, by a Celery job after an article is saved, so search matches meaning
  as well as words. An organization with only Anthropic keys searches by words: Anthropic has no embeddings.
  A failed or missing embedding never blocks search; the next search queues the job again.
  Written in a small visual editor and stored as Markdown; the AI reads a picture's description.
  **Import from website**: a Celery job reads the pages under an address (same site, same path, robots.txt
  respected, through `outbound` like tools, capped by `KNOWLEDGE_IMPORT_MAX_PAGES` and
  `KNOWLEDGE_IMPORT_SECONDS`) and turns each page's main part into a Markdown article with Python's own
  HTML parser. `Article.source_url` makes a new import update instead of copy; an article edited by hand
  (`edited_by_hand`) is left alone. Progress lives in the cache for a day.
- **Images**: the workspace's logo and teammates' photos, in the server's S3-compatible bucket, and article pictures,
  in the customer's own. Every upload is checked and saved again as an image, in folders:
  `workspaces/<id>/logo`, `workspaces/<id>/articles/<article id>` and `users/<id>/photo`.
- **Your own storage** (optional): an organization connects its S3-compatible bucket in Settings › Storage, and its
  articles' images and its chats' files go there, under `whileisleep/`. Without one, both are text. Connecting tries the bucket first
  (write, open the public address, delete). Disconnecting leaves the files where they are.
- **Onboarding**: a checklist in Settings › Onboarding with four steps (help articles, a test chat, installing the
  chat, connecting the AI) and the rest folded under Optional, out of the count. A row at the bottom of the sidebar
  shows the next step until the four are done. A step we can see ticks itself when the thing is there; an owner ticks
  the rest by hand (or before we see it). Ticks are per workspace.
- **Organizations**: own workspaces and the LLM settings. In Settings › AI model the owner adds a key for
  **OpenAI, Anthropic, Google Gemini or OpenRouter** (write-only, and encrypted in the database) and picks
  the **model** that answers, and optionally one **fallback** model. When a call to the model fails, for any
  reason, the fallback takes over that reply from the same point; tools that ran aren't run again, and the
  team gets an internal note. The next reply starts with the main model. If both fail in a way that may
  pass, they are tried again after a few seconds, and then the help center answers.
- **AI agent and tools**: the LLM answers visitors. Each workspace adds **tools** (HTTP endpoints on its
  own systems: product search, stock, order status…) so the agent looks facts up instead of guessing.
  Built in: `search_knowledge_base`, `handoff_to_human`, and `reply_to_visitor` (how the model finishes).
  A tool marked **ask the visitor first** (`Tool.confirm_first`) isn't run when the model calls it: the
  call is kept on the reply, which gets Yes/No buttons, and the reply job after a Yes runs that kept call,
  once (taken before it runs, so a redelivered job can't repeat it). Typing "yes" doesn't count.
- **MCP servers**: connect a Model Context Protocol server and its tools are imported next to your own.
  They arrive switched off; you turn on the ones the agent may use, and a tool whose description the
  server later changes is paused until you approve it again.
- **Rules** run in code on each visitor message, before the AI; the first match wins. None run once a
  person has the conversation.
  - *Conditions* are a tree of tests joined by all / any / not, over the message, the page, attributes,
    tags and the workspace's local time: `contact.plan is pro`, `time.hour is at least 18`.
  - *Actions*: an exact reply (the AI stays quiet), a one-off instruction for the AI, a tag, a hand-off,
    a notification (the team hears of it in the inbox and every integration, and the AI goes on),
    or an attribute to remember, which later rules can test.
  - *Try before saving*: the editor shows how many recent messages a rule would have matched.
- **Attributes** are what you know about a visitor (email, plan) or one conversation (order number),
  each with its *source*: `verified`, `agent`, `rule`, `host`, `visitor` or `ai`. A less trusted
  source never overwrites a more trusted one. Rules, reply templates, tools and the AI all read them.
- **Playbooks**: plain-language procedures. The AI sees each title and "when to use" line and loads the
  full text with the `read_playbook` tool when a conversation matches.
- **Turns**: every visitor message leaves a record of the stage that answered it (rule, limit, AI or
  fallback), the model, tokens, cost, duration and each tool call. `GET /turns/summary` shows how much
  of your traffic never needed the model.
- **Integrations**: plugins that connect a workspace to an outside service. [Slack](../frontend/content/docs/slack.md): a chat that needs a
  person is a thread, and replies there reach the visitor. [Webhooks](../frontend/content/docs/webhooks.md): signed events to any system, which can
  answer. [Build your own](plugins.md).
- **A2UI**: bot replies carry [A2UI](https://a2ui.org) v1.0 surfaces (article buttons, "Talk to a person",
  forms, cards, choices). The server builds them from templates, with only the components in
  [our catalog](../frontend/public/a2ui/v1/catalog.json); the widget renders them with a small safe renderer
  (`frontend/src/lib/a2ui`), and button events come back to `POST /api/v1/widget/{key}/actions`.
- **Cards**: details, a list or a timeline from a tool's JSON result. The model names the result and where each
  value is; the server reads the values from what the tool returned, so the model can't make one up. The
  text reply makes sense without the card, as Slack shows only the text.
- **Choices**: buttons that answer the question the AI just asked. A press carries only a position; the server sends
  the words it kept as the visitor's message, through the same limits and rules as typing. They end when the visitor or
  a teammate writes.

## The reply pipeline (`backend/apps/agent/pipeline.py`)

1. **Rules.** A rule with a fixed reply answers on its own: no model call.
2. **Nobody replies** if the AI is off or a person has the conversation. A rule is the exception: the AI still
   writes the one reply a rule instructs, also when that rule hands the conversation off. A rule that hands off
   with nothing to say, or whose AI reply can't be written, tells the visitor that a teammate will reply.
3. **Limits.** Past the daily AI cap the conversation goes to a person.
4. **The AI.** A burst of quick messages is answered once, by the newest. A small help center goes
   into the prompt whole. A bigger one is searched first, twice: with the visitor's message, and
   with the message rewritten by one short model call into a full question in the help center's
   language, with the words its pages likely use ("and for Europe?" becomes "Is the B2 pack sold in
   Europe? shipping countries"). With embeddings, the rewritten question is also embedded and the
   nearest passages by meaning make a third list. The lists are merged by reciprocal rank fusion, and the
   best passages go into the prompt, so a question the help center answers takes one model call.
   If the model is unavailable, a help center search answers instead.

Stages 1 to 3 run inside the visitor's request. The AI stage is a **Celery job** on Redis
(`backend/apps/agent/tasks.py`), so the request returns at once and a worker writes the reply:

- a reply survives a restart (jobs are acknowledged when they finish);
- one reply at a time per conversation (a lock), and a burst of messages gets one answer;
- a provider hiccup (timeout, rate limit, 5xx) is retried after 3 and 10 seconds before the
  help center fallback answers, unless a tool has already run;
- once a minute a sweep re-runs the pipeline for any message whose job was lost.

The prompt is ordered from what never changes (the business's instructions) to what changes every
message (passages, a rule's instruction), so providers can cache its beginning. A small help
center read whole is part of that cached beginning. Anthropic models, direct or through OpenRouter,
and Gemini models through OpenRouter get the cached part marked; the others cache by themselves.

## Live updates (`backend/apps/realtime`)

The widget and the inbox get new messages, what the AI is doing ("Searching the help center", from
the steps its Turn records), "is typing" and who is online as they happen, over **server-sent
events**. No WebSockets: sending stays plain REST.

- Whatever changes something (the API, the Celery worker) publishes it on **Redis pub/sub**: one
  channel per visitor (never notes or system messages) and one per workspace.
- **Async Django views on an ASGI process** (uvicorn, the `stream` service) hold the open
  connections: `GET /api/v1/widget/{key}/stream` and `GET /api/v1/workspaces/{id}/stream`.
- Browsers read them with `fetch`, not `EventSource`, so the visitor and dashboard tokens go in
  headers, never the URL. A reconnect sends `Last-Event-ID` (the newest message id the page has)
  and gets what it missed first.
- Typing is a POST (`/widget/{key}/typing`, `.../conversations/{id}/typing`) sent at most every
  3 seconds; only who is typing goes out, never the draft.
- **Presence** is a Redis key per visitor with a 45-second TTL, refreshed by the open stream.
- While a stream is down the page polls the REST endpoints, as often as it used to.

## Integrations (`backend/apps/integrations`)

- Conversations **announce** what happens (`apps/conversations/signals.py`) and know nothing about integrations. For each
  connected plugin that wants the event, a **Delivery** is written to Postgres, and a worker sends it.
- One conversation's events go out in order, one at a time. A failed one is tried again, up to about 2.5 hours, and the rest
  wait behind it. A sweep sends what the queue lost.
- **A slow service holds nobody up.** Integrations have their own queues and, in production, their own worker (the
  `integrations` service), so AI replies keep theirs. Deliveries may use half of its threads, and one integration two of
  them; a job that finds no room gives its thread back. Every call has a deadline for all of it (8 seconds), and after five
  without an answer the service counts as down for 30 seconds, when calls fail at once.
- **No web request calls a service.** Connecting, listing choices and saving are jobs (encrypted in the queue), and the page
  asks how they went. Webhooks are checked, queued and answered.
- Live streams are the only async code. They use async Redis and the async ORM, and Ruff's `ASYNC` rules refuse blocking
  calls there.

## Identifying visitors

```js
// What the page says. Useful for display; not proof.
window.whileisleep.identify({ name, email, attributes: { plan: "pro" } });
```

Anything from the page can be typed into a browser console, so a tool that returns someone's data
(`/orders?email={visitor.email}`) only accepts **verified** values. Your server signs a short-lived
token with the workspace's identity secret (Settings › Verified identity) and the page passes it on:

```python
import jwt, time
token = jwt.encode(
    {"sub": str(user.id), "email": user.email, "plan": "pro", "exp": int(time.time()) + 3600},
    WHILEISLEEP_IDENTITY_SECRET, algorithm="HS256",
)
```

```js
window.whileisleep.identify({ token });
```

`sub` ties the visitor to your user, so they keep their conversations across devices; the other
claims become verified attributes.

## Limits and context (`backend/whileisleep/settings/base.py`)

- Visitor messages: 500 characters (`VISITOR_MESSAGE_MAX_CHARS`), enforced in the widget and the API.
- `RATE_LIMITS`: messages per visitor and per IP per minute, new visitors per IP per hour. Daily
  AI replies are limited by the workspace (per visitor, and in all) and, optionally, by the organization. Counters live in Django's cache, which is Redis whenever
  `REDIS_URL` is set (Docker Compose sets it, in development and production).
- What the AI sees: recent messages up to `HISTORY_BUDGET_CHARS`, an "About this conversation" block
  built from stored data (name, attributes, current page, tags), a "Working memory" block (below), and
  up to `KNOWLEDGE_BUDGET_CHARS` of help center text per search.
- A visitor writing after `CONVERSATION_IDLE_HOURS` (24) of quiet starts a new conversation.

### Working memory across turns (`backend/apps/agent/memory.py`)

Every visitor message is answered by a fresh reply job that rebuilds the whole prompt, so a
multi-step task (look up the order, ask the visitor why, then act on it) used to forget between
messages what it had already learned and would re-call tools or re-ask the visitor. Each
conversation now keeps a small working memory on `Conversation.agent_memory` and feeds it back in:

- **tool results** it has already gathered this conversation, so it needn't re-call a tool (a
  repeated call replaces its older result);
- **the active playbook** — the one `read_playbook` loaded — so its full instructions stay in force
  across turns until the conversation moves on;
- **a running note** the model writes to itself (`state_note` on `reply_to_visitor`) on what's
  established and what's still open; the visitor never sees it.

It is a flat JSON blob, not a new store. The tool results are bounded to `AGENT_MEMORY_BUDGET_CHARS`
in all (oldest dropped first), each cut at `AGENT_MEMORY_RESULT_CHARS`, and the note at
`AGENT_MEMORY_SUMMARY_CHARS`. It is injected as its own "Working memory" block, after the cached
shared prefix and the per-conversation facts, marked as reference rather than fresh tool calls, and
kept out of the cached-prefix length because it changes every message. A new conversation starts
empty (the field defaults to `{}`), so an idle visitor's next message begins fresh for free.

## Security

- Tools can't call private network addresses (`whileisleep/outbound.py`); set
  `OUTBOUND_ALLOW_PRIVATE_NETWORKS` only if yours live there.
- LLM keys and tool headers are encrypted at rest with `ENCRYPTION_KEYS`.
- Dashboard logins are an httpOnly, SameSite=Lax cookie on `/api/` (`apps/accounts/sessions.py`), so page
  scripts can't read them. A request that changes something is accepted on the cookie only when its
  Origin (or Referer) is `SITE_URL`. The database keeps only each token's SHA-256, and a login lasts
  `DASHBOARD_SESSION_DAYS` (90). `Authorization: Bearer` still works for scripts and tests.
- Rate limits read the client address only from proxies you declare (`TRUSTED_PROXY_COUNT`).
- Passwords can be tried 6 times in 15 minutes for one email from one address, at the dashboard's log-in and
  `/admin/` together (`apps/accounts/attempts.py`), and 60 times for one email from anywhere. The right password
  starts the count of 6 again.
- With reCAPTCHA keys set, log-in and sign-up need Google's checkbox (`apps/accounts/captcha.py`). While Google can't
  be reached nobody gets in, and after five calls without an answer no request waits for it.
- Logging in with Google (`apps/accounts/google.py`) makes the account when there is none. With a password account of
  the same email it is linked, and that password and its logins end, as nobody checked whose email it was. Staff and
  superusers keep theirs, and are linked only for a mailbox that Google runs.
- A forgotten password (`apps/accounts/passwords.py`) is a link by email, good once and for an hour. Using it ends all
  logins. The answer never says who has an account, and the link's secret is after its `#`, so no server logs it.
- `SIGNUP_ENABLED=false` closes account creation on a private installation.
- Plans (only where they are sold) are paid on Dodo Payments' own pages; no card detail reaches this server. A
  plan's state is always read from Dodo: when someone comes back from checkout or opens Billing, every 5 minutes for anyone
  who paid and never came back, and at least once a day. A signed webhook is optional; it only says which plan changed.

## Layout

- `backend/`: Django + django-ninja, Postgres, uv. Apps in `backend/apps/`:
  `accounts` (token auth), `workspaces` (organizations, workspaces, members),
  `conversations` (visitors, conversations, messages, attributes, identity, widget API),
  `knowledge` (articles, passages, search),
  `integrations` (plugins, deliveries, webhooks), `agent` (pipeline, rules and conditions, the OpenRouter tool loop, the Celery tasks, HTTP and MCP
  tools, turns, A2UI), `realtime` (Redis pub/sub, presence, the live streams).
  Plugins in `backend/plugins/`. Tests in `backend/tests/`, with factories in `tests/factories.py`.
- `frontend/`: Next.js App Router dashboard, plus the widget (`src/widget`, built by esbuild into
  `public/widget.js`). Tests in `frontend/tests/`.
- `backend/docker-compose.yaml`: the backend's Docker Compose stack, for development and production. The frontend
  runs beside it: `pnpm dev`, or pm2 in production (`frontend/ecosystem.config.cjs`). [The self-hosting guide](../frontend/content/docs/self-hosting.md) walks through it.

## The widget

Add the widget to any site (Settings › Install shows the snippet):

```html
<script src="http://localhost:3004/widget.js" data-workspace="ws_..." async></script>
```

The script sets `window.whileisleep` and fires `whileisleep:ready` on `window`:
`open(message?, { intent, data }, { send })` (opens with the message typed in, or sends it with
`{ send: true }`; rules can match the intent),
`close()`, `hide()` / `show()`, `identify(...)` (above), `restart()` to clear the chat and start a new
conversation (also a button in the chat header), and `reset()` on sign-out.

## Test

Backend tests run on Postgres with pgvector (the `db` service from `docker compose up -d db` in `backend/`);
they need no `.env` and make no network calls (embeddings are faked).

```sh
cd backend && uv run pytest -n 4 && uv run ruff check . && uv run ruff format --check .
cd frontend && pnpm test && pnpm lint && pnpm typecheck
```

CI (`.github/workflows/ci.yml`) runs the same, checks that every model change has a migration, and
builds the production images.

## Next

- Emails about new conversations.
- Exact answers: human-approved snippets sent verbatim when a question matches.
- The inbox showing each reply's Turn (rule, passages, tools, tokens, cost) and the attributes panel.
- Tool result shaping (keep only named fields).
