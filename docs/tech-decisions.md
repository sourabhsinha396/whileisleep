# Tech decisions

Technical decisions made by the project owner, newest first. Each says what was decided and, when
given, why. A reversed decision stays here, marked as replaced, with a link to the new one.
Product decisions are in [product-decisions.md](product-decisions.md).

## 2026-12-10: Everything can be edited in Django's admin, and lists have search instead of filters

**Decision.** Every model is in Django's admin and nothing there is view-only. Related rows are picked by typing (a
workspace by its slug), lists are searched by ID and text, and there are no filters.

## 2026-12-10: Six password tries in 15 minutes, at the app's log-in and the admin's

**Decision.** One email can be tried 6 times in 15 minutes from one address. The dashboard's log-in and Django's
admin count together.

**Why.** Both open the same accounts, so a limit on the admin alone could be dodged at the other. Counting by address
and email means a stranger failing on purpose doesn't lock the owner out.

## 2026-12-08: Dashboard logins in an httpOnly cookie, tokens hashed

**Decision.** The dashboard's login is an httpOnly, SameSite=Lax cookie instead of a token in
localStorage, and the database keeps only a SHA-256 of each token. Changes made on the cookie must
come from our own site (Origin or Referer). A login lasts 90 days. Logins from before move into the
cookie by themselves on the next visit, so nobody is logged out.

**Why.** A script slipped into the page could read localStorage and carry the login off; it can't read
an httpOnly cookie. A copy of the database (a backup, a leak) shouldn't log anyone in. Owner: important
before real growth.

## 2026-12-08: Help center search by meaning, with pgvector and the customer's own key

**Decision.** Postgres runs the `pgvector/pgvector:pg17-trixie` image. Passages of help centers too big to read
whole are embedded with the organization's own OpenAI, OpenRouter or Gemini key, and search merges meaning with
word search. Small help centers are not embedded. There is no vector index: each search scans one workspace's
passages exactly. The `trixie` tag matches the Debian, and so the text collation, of the `postgres:17` image the
existing data was made with.

**Why.** Customers pay $1, so no AI cost may fall on us: embeddings use the customer's key and cost them
fractions of a cent. It must suit any company's help center, not a test set. The plain `pg17` tag is on an older
Debian, and Postgres refuses to make databases from data made with a newer collation.

## 2026-11-25: pm2 runs the frontend, and Docker Compose is in backend/

**Decision.** The frontend is not in Docker Compose: pm2 runs it in production. `docker-compose.yaml` is in `backend/` and reads only
`backend/.env`.

**Why.** The owner already runs frontends with pm2, and a Compose deploy without `--build` silently left the old
frontend running.

## 2026-11-24: A2UI stays, with our own catalog and blocks

**Decision.** A2UI stays in the chat. The AI doesn't write layouts: it picks from a few blocks (details, list,
timeline, later choices and confirmations) that the server checks and builds, from a small catalog of our own.
Values come from the tool's real result. A button with consequences carries only a reference, and the server
checks permission again.

**Why.** The AI can't make up an order number or an amount, and the chat stays reliable and on brand.

## 2026-11-24: One Docker Compose file, behind a Cloudflare tunnel

**Decision.** `docker-compose.yaml`, at the top of the repository because it is not only for the backend, runs development
and production, and picks the commands by the settings in `backend/.env`, which stays with the backend. There is no second stack in `deploy/`. Our own server is reached through a Cloudflare Tunnel instead of Caddy.

**Why.** The tunnel is managed from Cloudflare's dashboard, which is simple.

The file's place, and the frontend in it, are replaced by [pm2 runs the frontend](#2026-11-25-pm2-runs-the-frontend-and-docker-compose-is-in-backend).
The rest stands.

## 2026-11-24: No references to the owner's other projects

**Decision.** Code and docs don't mention the owner's other projects.

**Why.** whileisleep is open source.

## 2026-11-24: Payments work without webhooks

**Decision.** Payments work without a webhook key, locally and in production. When someone comes back from checkout, we ask
Dodo. Webhooks are only for odd cases, such as a lost connection after paying.

**Why.** Depending completely on webhooks is not good.

## 2026-11-24: Country flags load from flagcdn.com

**Decision.** The flag images come from flagcdn.com, instead of copies on our own server.

## 2026-11-24: Slow services never block our threads

**Decision.** If many requests to Slack, or any outside service, are slow, they must not block our threads. No blocking
call runs inside async code.

## 2026-11-24: Integrations are plugins

**Decision.** The code is kept so that other people can build plugins, and we can add integrations easily when needed.

## 2026-11-24: Payments go through Dodo Payments

**Decision.** The hosted plans are sold with Dodo Payments.

## 2026-11-24: Decisions are in two files

**Decision.** Tech decisions are in this file, and product decisions in [product-decisions.md](product-decisions.md).

## 2026-11-24: Uploaded images are kept in folders

**Decision.** A workspace's images are arranged in folders and subfolders in Cloudflare R2, not all in one place.

## 2026-11-24: The deploy guide is for any VM

**Decision.** The guide is "Deploy on a VM (before your Noodles is ready)" (`frontend/content/docs/self-hosting.md`), not tied to Hetzner.

## 2026-11-24: Technical decisions are kept in this file

**Decision.** Technical decisions the owner gives are recorded in `docs/decision.md`.

Replaced by [Decisions are in two files](#2026-11-24-decisions-are-in-two-files).

## 2026-11-24: `main` is the only long-lived branch

**Decision.** `master` became `main`, the v1 revamp was brought into it, and the old branches were deleted.

## 2026-11-23: Celery and Redis run the background jobs

**Decision.** The job queue is Celery on Redis, chosen over a Postgres queue (Procrastinate).

**Why.** The owner already runs Celery in other projects.

## 2026-11-23: Deploy to one Hetzner server

**Decision.** Production is Docker Compose on a single Hetzner server, not Kubernetes.

The frontend now runs with pm2: [pm2 runs the frontend](#2026-11-25-pm2-runs-the-frontend-and-docker-compose-is-in-backend).

## 2026-11-23: The backend is Django with Django Ninja

**Decision.** The backend stays Django, and APIs use Django Ninja.

## 2026-11-23: Small commits, and tests with every change

**Decision.** One understandable change per commit, each with its tests.
