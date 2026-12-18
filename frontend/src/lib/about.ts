import { slug } from "github-slugger";

/** What the About page says about who makes whileisleep, and the decisions it quotes. */

export const REPO = "https://github.com/sourabhsinha396/whileisleep";

/** The person who writes the software, on every installation. Who runs one is its operator. */
export const MAKER = {
  name: "Sourabh Sinha",
  role: "Software developer",
  place: "Pune, India",
  /** For the clock under the photo. */
  timeZone: "Asia/Kolkata",
  photo: "/sourabh.jpg",
  profile: "https://github.com/sourabhsinha396",
};

/** The two logs in the repository's docs folder. */
export const LOGS = {
  product: { label: "Product", file: "product-decisions.md" },
  tech: { label: "Tech", file: "tech-decisions.md" },
} as const;

export type Log = keyof typeof LOGS;

export const logUrl = (log: Log) => `${REPO}/blob/main/docs/${LOGS[log].file}`;

export interface Decision {
  log: Log;
  date: string;
  /** The entry's heading in the log, after its date. */
  heading: string;
  /** Word for word from the entry. */
  quote: string;
  /** What it led to in the product. */
  so: string;
}

/** The entry itself, on GitHub. */
export const decisionUrl = ({ log, date, heading }: Decision) => `${logUrl(log)}#${slug(`${date}: ${heading}`)}`;

/** Only the few that matter most to a customer, each with a reason that is about the customer. */
export const DECISIONS: Decision[] = [
  {
    log: "product",
    date: "2026-12-08",
    heading: "Tools that change data ask the visitor first; no procedures, no AI grading",
    quote: "Customers pay a small flat price and bring their own AI key, so every extra model call is their money, and the product should stay simple.",
    so: "No model grades your chats in the background. Anything that costs money per use is a switch, and it starts off.",
  },
  {
    log: "tech",
    date: "2026-11-24",
    heading: "A2UI stays, with our own catalog and blocks",
    quote: "The AI can't make up an order number or an amount, and the chat stays reliable and on brand.",
    so: "Cards in the chat are built by the server from what your API returned. The AI only picks which one.",
  },
  {
    log: "product",
    date: "2026-11-24",
    heading: "Several AI providers, and one fallback model",
    quote: "When the chosen model is down, say OpenAI's, another one such as Anthropic's Haiku should answer.",
    so: "Connect OpenAI, Anthropic, Google or OpenRouter, and pick one fallback model from any of them.",
  },
];
