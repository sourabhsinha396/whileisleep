// The widget's script tag, and the same tag as a prompt for an AI coding tool (Cursor, Claude Code, Lovable and the like).

export const installTag = (origin: string, key: string) => `<script src="${origin}/widget.js" data-workspace="${key}" async></script>`;

// Allows a CSP change, or the agent leaves a blocking policy alone and the widget never shows;
// points to the install page as Markdown for sites with no shared layout in the code.
export const installPrompt = (origin: string, key: string) =>
  `Add the whileisleep chat widget to every page of this site. Put this tag just before </body> in the shared layout, so it loads once on every page:

${installTag(origin, key)}

Change nothing else, except: if the site sets a Content Security Policy, allow ${origin} in script-src and connect-src. If there is no shared layout file, or you're unsure, follow ${origin}/docs/install.md`;

// Names the secret's environment variable and never its value: the prompt goes to an outside AI tool,
// and an agent given the value may write it into the code.
export const identityPrompt = (origin: string) =>
  `Tell the whileisleep chat widget, already on this site, who the signed-in user is.

1. On the server, for a signed-in user, sign a JWT with HS256 and the secret in the environment variable WHILEISLEEP_IDENTITY_SECRET. Claims: sub (the user's id, as text), exp (one hour from now), email and name. Sign a new one on each page load.
2. In the page, for signed-in users only, pass it to the widget: window.whileisleep.identify({ token }). If window.whileisleep isn't there yet, wait for the "whileisleep:ready" event on window.
3. When the user signs out, call window.whileisleep.reset().

Read the secret from the environment only. Never write its value in the code or the page. If the project has an example env file, add WHILEISLEEP_IDENTITY_SECRET to it with no value. Change nothing else. Details and examples: ${origin}/docs/verified-identity.md`;
