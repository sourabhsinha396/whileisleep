---
title: Rules
description: Exact replies, tags and hand-offs that run before the AI.
seo_title: Chat automation rules
seo_description: Send exact replies, tag chats and hand off to a person with rules that run before the AI. Conditions, actions and ready-made examples.
---

A rule says **when** it applies and **what** to do. Rules are checked on every visitor message, in order, before the AI. The first match wins. Once a person has the chat, rules stop too, so nothing automatic interrupts your team.

## Make a rule

1. Open **AI agent › Rules** and press **Add rule**.
2. Under **When**, add conditions.
3. Under **Then**, choose what happens.
4. Check how many recent messages it would have matched, then save.

## When

Conditions can look at:

- the message: its text, and whether it is the first one
- the page the visitor is on: its address and title
- what you know about the visitor, like their plan, and whether they are verified
- the conversation: its tags and attributes
- the time: the hour and weekday in your workspace's timezone

## Then

| Action | What happens |
|---|---|
| **Reply** | Sends your exact text. The AI stays quiet. |
| **Instruction for the AI** | The AI answers, with one extra instruction for this message |
| **Tag** | Labels the chat, so you can search for it |
| **Your team: Notify** | Tells your team in the inbox and everything connected, like [Slack](slack.md) and [webhooks](webhooks.md). The AI keeps answering. |
| **Your team: Take over** | Tells your team the same way, and the AI stops answering the chat |
| **Remember** | Saves an attribute that later rules and tools can use |

Use **Notify** when you want to know, such as a pre-order, but the AI can carry on. Every match tells your team, so keep its conditions narrow. When a teammate replies, from the inbox or Slack, the chat becomes theirs and the AI stops.

**Take over** never leaves the visitor waiting in silence:

- With a **reply**, they get your text.
- With an **instruction for the AI**, the AI writes that one reply, then your team has the chat.
- With neither, they read that a teammate will reply soon, and are asked for an email if you don't have it.

Replies can include what you know: `We're back at 9:00, {contact.name}.`

## Examples

| Goal | When | Then |
|---|---|---|
| Set expectations at night | Hour is at least 18 | Instruction: say that the team replies in the morning |
| Send legal questions to a person | Message has any of the words: lawyer, lawsuit, court | Your team: Take over, tag `legal` |
| Hear about every sale | Message contains any of: like to enroll, want to buy | Instruction: ask for their email. Your team: Notify |
| Look after paying customers | Visitor attribute `plan` is `pro` | Tag `pro` |
| A fixed answer about prices | Message contains any of: discount, coupon | Reply with your exact policy |

> [!TIP]
> Use a rule when the answer must never vary. For everything that needs judgement, use a [playbook](playbooks.md).
