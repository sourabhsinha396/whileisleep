"use client";

import { ArrowDown, ArrowRight } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { GithubLink } from "@/components/github-link";
import { AnswerTrend } from "@/components/landing/answer-trend";
import { Cost } from "@/components/landing/cost";
import { Demo } from "@/components/landing/demo";
import { Faq } from "@/components/landing/faq";
import { HeroVisual } from "@/components/landing/hero-visual";
import { PricingPlans } from "@/components/landing/pricing-plans";
import { Sleeper } from "@/components/landing/sleeper";
import { Tiles } from "@/components/landing/tiles";
import { AuroraText } from "@/components/magicui/aurora-text";
import { Logo, ThemeToggle } from "@/components/ui";
import { isSignedIn } from "@/lib/api";
import { CLOUD_PRICE } from "@/lib/pricing";

const noSubscribe = () => () => {};

const aurora = "font-medium whitespace-nowrap";

const navLink = "rounded-md px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground";

/**
 * The homepage, in few words: the inbox at night, the share it answers growing, the agent at work,
 * the pieces running live, and what it costs. Each part is a sheet on a grey ground.
 * `footer` is rendered on the server; `origin` is where the widget is served from.
 */
export function Home({ footer, origin }: { footer: React.ReactNode; origin: string }) {
  // The hint lives in localStorage: the server renders signed out, the client reads it after hydration.
  const signedIn = useSyncExternalStore(noSubscribe, isSignedIn, () => false);
  const [handoff, setHandoff] = useState(false);
  const start = signedIn ? "/app" : "/login";

  return (
    <div className="min-h-screen overflow-x-hidden bg-[var(--ground)]">
      <header className="mx-auto flex max-w-[88rem] items-center gap-6 px-5 py-3.5 sm:px-7">
        <Logo blink />
        <nav className="hidden items-center sm:flex">
          <a href="#demo" className={navLink}>
            Demo
          </a>
          <Link href="/pricing" className={navLink}>
            Pricing
          </Link>
          <Link href="/docs" className={navLink}>
            Docs
          </Link>
        </nav>
        <div className="ml-auto flex items-center gap-1.5">
          <GithubLink />
          <ThemeToggle />
          {!signedIn && (
            <Link href="/login" className={`hidden sm:block ${navLink}`}>
              Log in
            </Link>
          )}
          <Link href={start} className="btn btn-ink h-8 px-3 text-[13px]">
            {signedIn ? "Open inbox" : "Start free"} <ArrowRight size={14} />
          </Link>
        </div>
      </header>

      <main className="space-y-2 px-2 pb-2 sm:space-y-3 sm:px-3 sm:pb-3">
        {/* Hero */}
        <Sheet className="overflow-hidden pt-16 sm:pt-24">
          <div className="mx-auto max-w-4xl px-5 text-center">
            <h1 className="word-in mt-7 text-[2.75rem] leading-[1.02] font-normal tracking-[-0.055em] text-balance sm:text-6xl lg:text-[4.25rem]">
              Support chat that answers
              <span className="block text-[var(--ink-quiet)]">
                while you <span className="halftone">sleep</span>.
              </span>
            </h1>
            <p className="mx-auto mt-6 max-w-lg text-[17px] leading-relaxed text-muted-foreground">
              One account for every site you&apos;ve shipped. The AI answers using your rules, and wakes you only when it
              should.
            </p>
            <div className="mt-8 flex justify-center gap-2.5">
              <Link href={start} className="btn btn-ink">
                {signedIn ? "Open your inbox" : "Start free"}
              </Link>
              <a href="#demo" className="btn btn-plain">
                Try it live <ArrowDown size={14} />
              </a>
            </div>
            <p className="mt-4 text-[13px] text-muted-foreground">
              <AuroraText className={aurora}>${CLOUD_PRICE.yearlyPerMonth}</AuroraText> for all your sites.{" "}
              <AuroraText className={aurora} offset={3}>
                14 days free
              </AuroraText>
              , no card.{" "}
              <AuroraText className={aurora} offset={6}>
                Open source
              </AuroraText>
              .
            </p>
          </div>

          {/* The product, mounted on the ground */}
          <div className="mx-auto mt-14 max-w-6xl px-3 sm:mt-20 sm:px-8">
            <div className="rounded-t-[22px] bg-[var(--ground)] p-2 pb-0 ring-1 ring-black/[0.04] sm:p-3 sm:pb-0 dark:ring-white/[0.05]">
              <HeroVisual handoff={handoff} />
            </div>
          </div>
        </Sheet>

        <Sheet>
          <Title first="Fewer chats for you," second="every week." />
          <div className="mx-auto mt-14 max-w-5xl">
            <AnswerTrend />
          </div>
        </Sheet>

        <Sheet id="demo">
          <Title first="Be the customer." second="Watch the way it takes." />
          <div className="mt-12">
            <Demo onHandoff={setHandoff} />
          </div>
        </Sheet>

        <Sheet>
          <Title first="Everything it does," second="running live." />
          <div className="mt-12">
            <Tiles origin={origin} />
          </div>
        </Sheet>

        <Sheet>
          <Title first="Pay for the inbox," second="not for every answer." />
          <div className="mx-auto mt-12 max-w-3xl">
            <Cost />
          </div>
        </Sheet>

        <Sheet id="pricing">
          <Title first="One plan." second="Every site you run." />
          <div className="mt-12">
            <PricingPlans heading="h3" />
          </div>
        </Sheet>

        <Sheet>
          <Faq />
        </Sheet>

        <Sheet>
          <div className="text-center">
            <Title first="Set it up tonight." second="Sleep through it." />
            <div className="mt-8 flex justify-center gap-2.5">
              <Link href={start} className="btn btn-ink">
                {signedIn ? "Open your inbox" : "Start free"}
              </Link>
              <Link href="/docs" className="btn btn-plain">
                Read the docs
              </Link>
            </div>
          </div>
        </Sheet>

        {/* The ripples round the sleeper reach past the sheet, so it clips them top and bottom */}
        <Sheet className="overflow-hidden py-12 sm:py-16">
          <div className="flex justify-center">
            <Sleeper />
          </div>
        </Sheet>
      </main>

      {footer}
    </div>
  );
}

function Sheet({ id, className = "py-20 sm:py-28", children }: { id?: string; className?: string; children: React.ReactNode }) {
  return (
    <section id={id} className={`mx-auto max-w-[88rem] scroll-mt-3 rounded-[20px] bg-[var(--sheet)] ring-1 ring-black/[0.04] dark:ring-white/[0.05] ${className}`}>
      <div className="mx-auto max-w-6xl px-5 sm:px-8">{children}</div>
    </section>
  );
}

/** Two lines, the second quieter. */
function Title({ first, second }: { first: string; second: string }) {
  return (
    <h2 className="text-center text-[2.25rem] leading-[1.05] font-normal tracking-[-0.045em] text-balance sm:text-5xl">
      {first}
      <span className="block text-[var(--ink-quiet)]">{second}</span>
    </h2>
  );
}
