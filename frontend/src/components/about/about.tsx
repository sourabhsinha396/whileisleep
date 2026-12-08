import { ArrowUpRight, Database, GitBranch, KeyRound, UserRound } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { LocalTime } from "@/components/about/local-time";
import { Sheet, Title } from "@/components/landing/sheet";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { DECISIONS, LOGS, MAKER, REPO, decisionUrl, logUrl, type Decision, type Log } from "@/lib/about";
import type { Operator } from "@/lib/operator";
import type { SitePage } from "@/lib/site-pages";

const CARES = [
  { icon: Database, name: "Answers from real data", text: "The agent reads your articles and calls your APIs and MCP servers, so it looks things up instead of guessing." },
  { icon: UserRound, name: "A person is always possible", text: "Visitors can ask for one, and the AI stays quiet while your team has the chat." },
  { icon: KeyRound, name: "Your own AI key", text: "You pay OpenAI, Anthropic, Google or OpenRouter directly, at their price. We add nothing on top." },
  { icon: GitBranch, name: "Open source", text: "Run it on your own server for free, with every feature, or let us host it." },
];

const outside = { target: "_blank", rel: "noopener noreferrer" };

const day = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/**
 * The About page, in the homepage's sheets: why it exists, what we care about, who makes it,
 * and a few entries of the decision logs. `by` runs this installation, who need not be the maker.
 */
export function About({ page, by }: { page: SitePage; by: Operator | null }) {
  // The line under the title, with all after its first comma quieter.
  const cut = page.intro.indexOf(",") + 1 || page.intro.length;

  return (
    <div className="min-h-screen overflow-x-hidden bg-[var(--ground)]">
      <SiteHeader />

      <main className="space-y-2 px-2 pb-2 sm:space-y-3 sm:px-3 sm:pb-3">
        <Sheet className="py-16 sm:py-24">
          <div className="mx-auto max-w-3xl text-center">
            <h1 className="text-sm font-medium text-primary-text">{page.title}</h1>
            <p className="word-in mt-5 text-[2.5rem] leading-[1.04] font-normal tracking-[-0.05em] text-balance sm:text-6xl">
              {page.intro.slice(0, cut)}
              <span className="block text-[var(--ink-quiet)]">{page.intro.slice(cut).trim()}</span>
            </p>
            <p className="mx-auto mt-7 max-w-xl text-[17px] leading-relaxed text-muted-foreground">
              Customers ask at any hour. Most questions have an answer already: in a help article, in an order system, in
              someone&apos;s head. whileisleep gives that answer right away, and wakes you only for the chats that need a
              person.
            </p>
          </div>
        </Sheet>

        <Sheet>
          <Title first="What we care about." second="It fits on four cards." />
          <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {CARES.map(({ icon: Icon, name, text }) => (
              <li key={name} className="rounded-[20px] bg-muted p-6 ring-1 ring-black/[0.03] dark:ring-white/[0.04]">
                <span className="grid size-9 place-items-center rounded-xl bg-surface text-primary-text shadow-raised">
                  <Icon size={16} aria-hidden />
                </span>
                <h3 className="mt-10 text-[15px] font-medium">{name}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </li>
            ))}
          </ul>
        </Sheet>

        <Sheet>
          <div className="mx-auto grid max-w-5xl items-center gap-10 lg:grid-cols-[22rem_1fr] lg:gap-16">
            <figure className="mx-auto w-full max-w-sm">
              <div className="relative aspect-[4/5] overflow-hidden rounded-[24px] bg-muted shadow-float">
                <Image src={MAKER.photo} alt={`${MAKER.name}, who makes whileisleep`} fill sizes="(min-width: 1024px) 352px, (min-width: 640px) 384px, 92vw" className="object-cover" />
                <LocalTime timeZone={MAKER.timeZone} city={MAKER.place.split(",")[0]} />
              </div>
              <figcaption className="mt-4 flex items-center gap-3 px-1 text-sm">
                <span>
                  <span className="block font-medium">{MAKER.name}</span>
                  <span className="block text-muted-foreground">
                    {MAKER.role} · {MAKER.place}
                  </span>
                </span>
                <a href={MAKER.profile} {...outside} className="ml-auto btn btn-plain h-8 px-3 text-[13px]">
                  GitHub <ArrowUpRight size={13} aria-hidden />
                </a>
              </figcaption>
            </figure>

            <div>
              <h2 className="text-[2.25rem] leading-[1.05] font-normal tracking-[-0.045em] text-balance sm:text-5xl">
                Made by one developer,
                <span className="block text-[var(--ink-quiet)]">in the open.</span>
              </h2>
              <div className="mt-8 max-w-xl space-y-5 text-[17px] leading-[1.65]">
                <p>
                  I&apos;m Sourabh, a software developer in Pune, India. I&apos;ve built software for more than six years,
                  including at three early-stage startups.
                </p>
                <p className="text-muted-foreground">
                  whileisleep is the support chat I wanted for a small product: one inbox for every site, an AI that looks
                  things up instead of guessing, and a price that doesn&apos;t grow with every answer.
                </p>
                <p className="text-muted-foreground">
                  I build it in the open. The code is public, and the decisions behind it are written down with their
                  reasons, so you can read how it works before you trust it with your customers.
                </p>
                <p className="text-muted-foreground">
                  Found something broken or missing?{" "}
                  <a href={`${REPO}/issues`} {...outside} className="text-primary-text underline underline-offset-4">
                    Open an issue on GitHub
                  </a>
                  .
                </p>
                <p className="font-medium">Sourabh</p>
              </div>
            </div>
          </div>
        </Sheet>

        <Sheet>
          <Title first="Every decision is written down," second="with the reason." />
          <p className="mx-auto mt-5 max-w-md text-center text-muted-foreground">Both logs are in the repository. Here are the ones that matter most, word for word.</p>
          <ul className="mt-12 grid gap-4 lg:grid-cols-3">
            {DECISIONS.map((decision) => (
              <DecisionCard key={decision.heading} decision={decision} />
            ))}
          </ul>
          <div className="mt-8 flex flex-wrap justify-center gap-2.5">
            {(Object.keys(LOGS) as Log[]).map((log) => (
              <a key={log} href={logUrl(log)} {...outside} className="btn btn-plain">
                {LOGS[log].label} decisions <ArrowUpRight size={14} aria-hidden />
              </a>
            ))}
          </div>
        </Sheet>

        <Sheet>
          <div className="text-center">
            <Title first="Read the code." second="Or just try it." />
            <div className="mt-8 flex justify-center gap-2.5">
              <Link href="/login" className="btn btn-ink">
                Start free
              </Link>
              <a href={REPO} {...outside} className="btn btn-plain">
                Read the code <ArrowUpRight size={14} aria-hidden />
              </a>
            </div>
            {by && (
              <p className="mt-8 text-sm text-muted-foreground">
                This site is run by {by.name}. Say hello on the{" "}
                <Link href="/contact" className="text-primary-text underline underline-offset-4">
                  contact page
                </Link>
                .
              </p>
            )}
          </div>
        </Sheet>
      </main>

      <SiteFooter />
    </div>
  );
}

/** One entry of a log: its reason in its own words, what came of it, and a link to the entry. */
function DecisionCard({ decision }: { decision: Decision }) {
  return (
    <li>
      <a
        href={decisionUrl(decision)}
        {...outside}
        className="group flex h-full flex-col rounded-[20px] bg-muted p-6 ring-1 ring-black/[0.03] transition-[background-color,box-shadow] duration-200 hover:bg-surface hover:shadow-raised dark:ring-white/[0.04]"
      >
        <p className="flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
          <span className="rounded-full bg-surface px-2 py-0.5 text-foreground shadow-raised">{LOGS[decision.log].label}</span>
          <time dateTime={decision.date}>{day(decision.date)}</time>
          <ArrowUpRight size={14} aria-hidden className="ml-auto text-[var(--ink-quiet)] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" />
        </p>
        <blockquote className="mt-10 text-[1.35rem] leading-[1.3] tracking-[-0.02em] text-pretty">“{decision.quote}”</blockquote>
        <p className="mt-auto pt-8 text-sm leading-relaxed text-muted-foreground">{decision.so}</p>
      </a>
    </li>
  );
}
