/** Questions on the homepage and the pricing page. Each answer describes what the product does today. */

export interface Question {
  q: string;
  a: string;
}

const AI_COST: Question = {
  q: "What does the AI cost?",
  a: "You add your own OpenAI, Anthropic, Google Gemini or OpenRouter key and pick a model, so you pay your provider directly, at their price. We add nothing on top. Rules and help center answers don't call the model at all.",
};

const SAME_SOFTWARE: Question = {
  q: "Is the cloud version the same software?",
  a: "Yes. It's the same open-source code you can run yourself, hosted, updated and backed up by us.",
};

export const PRICING_QUESTIONS: Question[] = [
  AI_COST,
  SAME_SOFTWARE,
  {
    q: "Is there a free trial?",
    a: "Yes, 14 days, without a card. After that the AI pauses until you pick a plan, and new chats go to you. Your inbox, widget, rules and data stay as they are.",
  },
  { q: "Why is it so cheap?", a: "It's our launch price for the first customers." },
];

export const HOME_QUESTIONS: Question[] = [
  {
    q: "How do I add it to my site?",
    a: "Paste one script tag. The chat, the help center and your colors come with it, and you change them from the dashboard afterwards.",
  },
  {
    q: "I run several sites. Do I pay for each?",
    a: "No. Each site gets its own workspace, with its own chat, help center, rules and inbox, and all of them share one AI key and one bill.",
  },
  {
    q: "Can my AI coding tool install it?",
    a: "Yes. The install page gives you the tag and a ready prompt to paste into your coding assistant, with your key filled in.",
  },
  {
    q: "Do I have to write the help articles myself?",
    a: "No. Give it your site's address and it reads your help pages and FAQ into articles. Run it again when the site changes; articles you edited by hand stay as they are.",
  },
  {
    q: "Where do the answers come from?",
    a: "Your help articles, your playbooks, and the tools you connect: your own HTTP APIs or MCP servers. MCP tools arrive switched off, so the agent only uses the ones you turn on.",
  },
  {
    q: "What happens when the AI can't help?",
    a: "It hands the conversation to you, and stays quiet while a person has it. Visitors can ask for a person too. When you're done, hand the chat back to the AI.",
  },
  AI_COST,
  {
    q: "What if my AI provider is down?",
    a: "Pick a fallback model from another provider and it takes over the reply right away. If that fails too, we retry, and then the visitor gets the best matches from your help center. Either way the reason is left as an internal note.",
  },
  {
    q: "Can the agent show someone else's data?",
    a: "Tools that need a verified visitor only accept details your server has signed. What a visitor types, or what the page claims, doesn't count as proof.",
  },
  SAME_SOFTWARE,
];
