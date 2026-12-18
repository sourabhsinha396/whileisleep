# Product decisions

Product decisions made by the project owner, newest first. Each says what was decided and, when
given, why. A reversed decision stays here, marked as replaced, with a link to the new one.
Technical decisions are in [tech-decisions.md](tech-decisions.md).

## 2026-12-18: Cloud costs $9 a month, or $18 a year

**Decision.** The hosted plan is $9 a month paid monthly, or $18 a year paid yearly ($1.50 a month), up from $2 a
month and $12 a year.

## 2026-12-11: A rule can notify the team while the AI keeps answering

**Decision.** In a rule, the team gets nothing, a notification, or the chat. Notify tells them in the inbox and in
everything connected, and the AI keeps answering. There is no choice of integration, and the AI doesn't choose either.

**Why.** Handing off was the only way to get the team's attention, and it stops the AI. Telling everything connected
means a new integration reaches existing rules by itself.

## 2026-12-11: Once a person has a chat, rules stop too

**Decision.** The option to run a rule after a person took over is gone. Once a person has the chat, no rule runs and
the AI stays quiet, until the team hands it back.

**Why.** It is wasteful once a person is assigned the chat, and its wording was confusing.

## 2026-12-08: The About page shows who makes it, and a few decisions

**Decision.** The About page says who is behind whileisleep, with a photo, and quotes three to five of the most
important decisions from these logs, not a long list.

## 2026-12-08: Onboarding speaks in a few words

**Decision.** The onboarding page fits the brand and helps new users without much text: each step is a label, one
short line and one button, and only the step to do next is open.

**Why.** New users are put off when they have to read paragraphs.

## 2026-12-08: Onboarding is a few steps; optional ones are folded away

**Decision.** Onboarding has as few steps as possible. Steps the person setting up can handle on their own, such as
pointing people to the chat from their own pages, are left out. Optional steps are folded away on the page.

**Why.** When people see that many steps, they drop off.

## 2026-12-08: An onboarding page, in the sidebar until every step is ticked

**Decision.** Onboarding gets a page of its own, in Settings › Workspace › Onboarding, where people see which
steps they have done. A step we can detect ticks itself; steps we can't verify are ticked by hand. The row at
the bottom of the sidebar keeps showing until every step is ticked, and the page stays in Settings afterwards,
so someone who ticked something by hand can come back to it. This replaces the
[sidebar guide's panel and its "Hide" button](#2026-11-24-customers-bring-their-own-integrations-and-the-sidebar-guides-them).

**Why.** Onboarding is essential.

*Since [the next decision](#2026-12-08-onboarding-is-a-few-steps-optional-ones-are-folded-away), the sidebar row
counts only the steps that aren't optional.*

## 2026-12-08: 10 free AI chats before a customer adds a key

**Decision.** An organization that hasn't added its own AI key gets its first 10 chats answered by Claude
Haiku on our OpenRouter key. A chat counts from its first AI reply, across all the organization's
workspaces, and has at most 20 AI replies. After that the help center answers by keyword, as before.
Customers still bring their own key for everything else: this only lets them see the AI work first.
Servers without our key (self-hosted) have no free chats. This adds to the
[14-day trial](#2026-11-24-the-ai-pauses-after-a-14-day-trial); it doesn't replace it.

## 2026-12-08: Tools that change data ask the visitor first; no procedures, no AI grading

**Decision.** A tool can be marked "Ask the visitor first" (on by default for new POST tools): the AI
says what it will do, and the tool runs only after the visitor presses Yes. There is no step-by-step
procedure builder: playbooks, working memory, rules and choice buttons already cover it. There is no
automatic quality score that sends each conversation to a model; the performance page uses free signals.
A feature that costs customers real money per use must be off by default, behind a toggle.

**Why.** Customers pay a small flat price and bring their own AI key, so every extra model call is their money, and
the product should stay simple. Before building a feature, check whether what exists already covers it.

## 2026-12-08: The AI agent remembers a conversation across its turns

**Decision.** Within one conversation the AI carries what it has already learned to the visitor's
next message: the tool results it gathered, the playbook it loaded, and a short note on where things
stand. So a multi-step task (look up the order, ask the visitor why, then act) no longer restarts
from scratch each message, re-calling tools or re-asking what it already knows. A quiet gap still
starts a new conversation, which begins fresh.

**Why.** This is how a capable support agent (Fin, Crisp, Decagon) feels: it keeps the thread of a
task instead of treating every message as a cold start.

## 2026-12-08: The AI reads the pictures a visitor sends

**Decision.** The AI looks at screenshots and photos from visitors, as the agents of Intercom and Crisp do.
Documents stay closed to it. For now the product is the website chat only: no other channels yet.

**Why.** whileisleep has no production users yet, so this is the moment to bring the agent up to theirs.

## 2026-11-25: People with a password can log in with Google too

**Decision.** An account made with a password can also be logged into with social login.

## 2026-11-25: The dashboard alerts you when someone needs a person

**Decision.** With the website open on a laptop, a chat that needs a person makes a sound and can show a desktop notification.
The sound, its volume and some other settings are chosen in the organization's settings.

## 2026-11-25: Admins are not recorded

**Decision.** PostHog doesn't track the sessions of admin users (superusers of the installation).

## 2026-11-25: Google logs people in and signs them up

**Decision.** The same "Continue with Google" button logs someone in, and makes an account if they have none.

## 2026-11-25: The Sustainable Use License, and still "open source"

**Decision.** The code is under the Sustainable Use License, chosen over AGPL. The site and docs keep saying "open source".

**Why.** People can use it for themselves but can't resell it. The code is open and public, and everybody calls other
products with this license open source.

## 2026-11-25: Refunds only for duplicates and the rest of a year

**Decision.** A month is never refunded, except a duplicate payment. The remaining months of a yearly plan can be
refunded.

**Why.** The software is open source, so people can try it and understand it before they buy.

## 2026-11-25: The footer has groups of links

**Decision.** The footer is columns of links under headings, not one row.

**Why.** Lots of options will be added to it later.

## 2026-11-24: Workspaces and organizations set their own AI limits

**Decision.** The daily limits of AI replies, per visitor and for all visitors together, are settings of the workspace
in the dashboard, so people can decide for themselves. An organization can also limit all its workspaces together.

## 2026-11-24: The docs are easy to give to an LLM

**Decision.** Each page of the docs has a "Copy page" button, and the site has `llms.txt` and the basics of SEO.

**Why.** People can just copy a page and give it to their LLM.

## 2026-11-24: Docs with videos, edited in place by a superuser

**Decision.** The product has basic docs of how the platform works, with code snippets. A superuser can put a YouTube
video on a page by pasting its link, and edit a page's text in a simple what-you-see-is-what-you-get editor. The text
is written first; the owner makes and uploads the videos later.

## 2026-11-24: A visitor's country comes from the website

**Decision.** The country is the `country` attribute the website sends with identify(); unsigned is fine. The inbox shows
a small flag, as Crisp does, and the panel on the right shows the flag and the country's name.

**Why.** It isn't a big feature, and a paid lookup would add to expenses. The right panel has more space.

## 2026-11-24: Slack and webhooks are the first integrations

**Decision.** Slack comes first, then webhooks: like Slack, but general, for any system. No Telegram. Later ones are
chosen by what is used most at Fin, Intercom and Crisp.

## 2026-11-24: Billing is in the main sidebar

**Decision.** Billing gets its own entry in the main sidebar, above Settings.

## 2026-11-24: Integrations are in the main sidebar

**Decision.** Integrations get their own entry in the main sidebar, not one under Settings.

**Why.** They belong to one workspace, like everything else in that sidebar.

## 2026-11-24: Answers from real data work with any system

**Decision.** Integrations don't supply customer data, so there is no Shopify or Stripe plugin for it. Questions such as
"where is my order?" and "why was I charged?" are answered by the agent's tools, rules, playbooks and later features,
with A2UI, from any system.

**Why.** That is the whole point of the chatbot and A2UI.

## 2026-11-24: The widget has a background and a color mode

**Decision.** Owners pick the chatbox background, as in Crisp, and one more important option. Color mode (light, dark
or the visitor's own) was chosen for it. The pattern is only on the header, not behind the messages, and is a drawn
design rather than plain dots or a grid.

## 2026-11-24: The widget is clean, with minimal text

**Decision.** The header shows the workspace's logo and the team's photos, overlapping and centered, without the
workspace's name or a line of text. The bot icon alone marks the AI's messages: no "AI" label beside the name.

**Why.** People already understand what the bot icon means.

## 2026-11-24: A small editor in the inbox, files in the widget

**Decision.** Teammates write replies in a minimal what-you-see-is-what-you-get box that takes less height, without
hints such as "Enter to send". Visitors get file upload, and no formatting.

**Why.** People know how Enter works.

## 2026-11-24: Short, opinionated lists of models

**Decision.** The OpenRouter dropdown offers at most 20 models, low and mid tier, with one high-tier model each from
OpenAI, Anthropic and Gemini. The lists of OpenAI, Anthropic and Gemini themselves are shortened the same way.

**Why.** The full list is very long.

## 2026-11-24: The AI pauses after a 14-day trial

**Decision.** On the hosted version the AI pauses after 14 days if the customer doesn't pay. Customers bring their
own AI API keys.

## 2026-11-24: Several AI providers, and one fallback model

**Decision.** Customers can use OpenAI, Anthropic, OpenRouter and one more provider (Google Gemini was chosen), not
only OpenRouter. They can also pick a fallback model, from any provider. There is never more than one fallback.

**Why.** When the chosen model is down, say OpenAI's, another one such as Anthropic's Haiku should answer.

## 2026-11-24: Images in articles are only ever in the customer's own bucket

**Decision.** A help article's images go to the bucket the customer connected, never to ours. Until they connect one,
articles are text, which is enough to get started.

## 2026-11-24: Customers bring their own integrations, and the sidebar guides them

**Decision.** Services that cost money with use (the AI, file storage such as S3 or R2) are integrations the customer
connects. None is mandatory: the product works without storage. A "Get started" guide shows the next step until
they are done: one slim row with a progress bar in the sidebar, which opens a panel, not a card. *The panel was
replaced on 2026-12-08 by [an onboarding page](#2026-12-08-an-onboarding-page-in-the-sidebar-until-every-step-is-ticked);
the slim row stays.*

**Why.** The price is too low to carry a large customer's usage, such as 100,000 photos a month in our storage.

## 2026-11-24: Help articles are written in a small visual editor

**Decision.** A minimal what-you-see-is-what-you-get editor, from a popular toolkit, with only 5 or 6 controls.
It is Tiptap, with bold, heading, bullet list, numbered list, link and image.

## 2026-11-24: The README has one GIF and two images

**Decision.** At most one GIF (or interactive demo) and two images, with the inbox captured on a large screen.

**Why.** On a small screen the chat looked narrow.

## 2026-11-24: One Settings entry with groups inside it

**Decision.** The sidebar holds the daily work (inbox, visitors, knowledge base, AI agent), and everything set up
once sits behind one Settings entry, in groups with sub-settings the way Crisp does it. Related settings are merged.

**Why.** The sidebar was not arranged well: organization and LLM settings sat beside the daily pages.

## 2026-11-24: The README is for visitors, not a code reference

**Decision.** The README shows what whileisleep does and how the UI looks, and lets the reader explore.
It has no references to code, and at most 10 important commands (ideally 5).

**Why.** Nobody reads code today, so code references in the README don't help the people who land on
the GitHub page.

## 2026-12-09: No "Powered by" line on a paid plan

**Decision.** The widget's "Powered by whileisleep" line shows during the trial and on servers without billing,
and goes away while the organization's plan is active. It comes back if the plan ends.

**Why.** Paying customers get the widget with only their own name on it.

## 2026-12-09: New widgets are Ocean with triangles

**Decision.** A new workspace's widget starts in the Ocean color with the triangles header pattern.
Existing workspaces keep what they have.

**Why.** It is the look we want people to see first.

## 2026-12-09: Calmer header patterns, a white header, and a welcome screen

**Decision.** The header patterns are geometric: triangles, leaves, dots, grid, lines, waves, honeycomb, arcs, cubes
and circuit. Stars, night, chat, confetti, bubbles, petals, hexagons and diamonds are gone; workspaces that had one
get the nearest new pattern. A Minimal option makes the header white, with the color kept for the logo, the send
button and the visitor's words. An empty chat offers up to three help articles under the
greeting. The AI's messages carry the workspace's logo instead of a robot icon. The header shows the
workspace's name and a short line: "Questions? Chat with us.", or who replies when the AI is off. Messages sit on white, the AI's in soft grey bubbles without outlines. The message
box gives the text its own line, with emoji, files and send below it. Five muted colors (slate teal, ink, sage,
mulberry, clay) join the list.

**Why.** The widget should look as finished as the site it sits on. Playful shapes such as a heart suit few
businesses, and a robot icon says less than the company's own mark. Visitors expect a chat to be answered by AI
now, so the messages don't label it.

## 2026-12-09: The team picks the articles shown in a new chat

**Decision.** An article can be set to **Show in the chat**; up to three show under the greeting before a visitor
writes. With none picked, nothing shows there.

**Why.** The team knows which articles answer the first questions. A list we chose for them, such as the first three
by title, would be a guess.

## 2026-12-09: The newest unread message shows beside the chat button, and sites can say() one

**Decision.** While the chat is closed, the newest unread message from the company shows beside the button, with
the count of all unread messages on it. Only one message shows, however many there are. The visitor can open the chat
from it or dismiss it. The host site can show its own message there with `whileisleep.say()`, for example when a
visitor is about to leave. That message is saved only if the visitor replies. Then it goes into the conversation
before their reply, marked as from the website.

**Why.** A visitor who leaves without replying has nothing the team needs to see. When they do reply, the team and
the AI need the message they replied to.
