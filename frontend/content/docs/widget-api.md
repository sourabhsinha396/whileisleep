---
title: Widget in code
description: Say who your users are, open the chat from your own buttons, and say something as visitors are about to leave.
seo_title: Chat widget JavaScript API
seo_description: Identify users, open the chat from your own buttons, send an exit-intent message, and show or hide the whileisleep widget in JavaScript. With examples.
---

The script sets `window.whileisleep`. It loads in the background, so wait for it once:

```js
function whenChatReady(run) {
  if (window.whileisleep) run();
  else window.addEventListener("whileisleep:ready", run, { once: true });
}
```

## Say who the user is

```js
whenChatReady(() => {
  window.whileisleep.identify({
    name: "Maya Rao",
    email: "maya@example.com",
    attributes: { plan: "pro", country: "IN" },
  });
});
```

Your team sees these details next to the chat, and [rules](rules.md) can use them. A country shows as a flag.

> [!WARNING]
> Anyone can type this into a browser console, so it isn't proof. To let the agent look up a user's own data, use [Verified identity](verified-identity.md).

## Open it from your own button

```html
<button onclick="window.whileisleep?.open('I have a question about the Pro plan')">
  Ask us
</button>
```

You can add an intent and data that rules can match:

```js
window.whileisleep.open("Where is my order?", { intent: "order_status", data: { order: "1042" } });
```

When the button already says what the visitor wants, add `{ send: true }` to send the message for them. It reaches your inbox, and your rules and the agent answer it, without the visitor pressing Send:

```js
window.whileisleep.open("I'd like to enroll in the Pro plan.", { intent: "enroll", data: { plan: "pro" } }, { send: true });
```

Pass `null` for the intent when there is none. If the message can't be sent, it stays typed in with the reason under it. A second click while it is being sent does nothing.

## Say something before they leave

`say()` shows your message beside the chat button, as the newest message from your company, with the unread count. Clicking it opens the chat. Your team only sees it if the visitor replies. Then it shows in the inbox, marked From your website, just above their reply.

```js
whenChatReady(() => {
  // On a computer: the pointer leaves the top of the window, towards the tabs and the back button.
  document.addEventListener("mouseout", (event) => {
    if (!event.relatedTarget && event.clientY <= 0) {
      window.whileisleep.say("Leaving already? We can help you pick the right plan in a minute.");
    }
  });
});
```

The same words show once per browser tab, so this can run every time the pointer leaves. Nothing shows while the chat is open. A newer message replaces the one showing. Up to 500 characters.

Write a link as `[Compare our plans](https://example.com/pricing)`. It opens in a new tab. Keep the message short: only the first three lines show beside the button.

> [!TIP]
> Phones have no pointer to leave the window. Call `say()` at another moment there, for example after some time on a pricing page.

## Everything it can do

| Call | What it does |
|---|---|
| `open(message, { intent, data }, { send })` | Opens the chat, with the message typed in. With `{ send: true }`, sends it. All of it is optional. |
| `close()` | Closes it |
| `say(message)` | Shows your message beside the chat button. It is kept only if the visitor replies. |
| `hide()` and `show()` | Removes the button from a page, and brings it back |
| `identify({ name, email, attributes })` | Says who the user is |
| `identify({ token })` | Proves who the user is |
| `restart()` | Clears the chat and starts a new conversation |
| `reset()` | Forgets the visitor. Call it when your user signs out. |
