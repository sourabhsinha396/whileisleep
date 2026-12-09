// The widget's script tag, and the same tag as a prompt for an AI coding tool (Cursor, Claude Code, Lovable and the like).

export const installTag = (origin: string, key: string) => `<script src="${origin}/widget.js" data-workspace="${key}" async></script>`;

// Allows a CSP change, or the agent leaves a blocking policy alone and the widget never shows;
// points to the install page as Markdown for sites with no shared layout in the code.
export const installPrompt = (origin: string, key: string) =>
  `Add the whileisleep chat widget to every page of this site. Put this tag just before </body> in the shared layout, so it loads once on every page:

${installTag(origin, key)}

Change nothing else, except: if the site sets a Content Security Policy, allow ${origin} in script-src and connect-src. If there is no shared layout file, or you're unsure, follow ${origin}/docs/install.md`;
