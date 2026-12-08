"use client";

import clsx from "clsx";
import { ArrowRight, Check, Cloud, Server } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { CLOUD_PRICE, cloudPrice, dollars, REPO_URL, yearlySaving, type Billing } from "@/lib/pricing";

const SELF_HOSTED = [
  "Every feature, nothing held back",
  "Unlimited workspaces, teammates and conversations",
  "Your own AI key, model and fallback",
  "One server of your own",
  "Community support",
];

const CLOUD = [
  "Every site you run, each in its own workspace",
  "Bring your own AI key: OpenAI, Anthropic, Gemini or OpenRouter, at their price",
  "Email support",
];

/** `heading` is the level of the plan names: h3 under a section title. */
export function PricingPlans({ heading: Heading = "h2" }: { heading?: "h2" | "h3" }) {
  const [billing, setBilling] = useState<Billing>("yearly");
  const price = cloudPrice(billing);

  return (
    <div>
      <div className="flex justify-center">
        <div role="radiogroup" aria-label="Billing period" className="inline-flex rounded-full bg-muted p-0.5 text-[13px] ring-1 ring-black/[0.04] dark:ring-white/[0.06]">
          {(["monthly", "yearly"] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={billing === option}
              onClick={() => setBilling(option)}
              className={clsx(
                "flex h-8 items-center gap-2 rounded-full px-3.5 font-medium transition-all duration-200",
                billing === option ? "bg-surface text-foreground shadow-raised" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {option === "monthly" ? "Monthly" : "Yearly"}
              {option === "yearly" && (
                <span className="rounded-full bg-success-soft px-1.5 py-px text-[11px] font-medium text-success">Save {yearlySaving()}%</span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="mx-auto mt-10 grid max-w-4xl gap-3 md:grid-cols-2">
        <section aria-labelledby="plan-self-hosted" className="lit flex flex-col rounded-[20px] bg-surface p-7 ring-1 ring-black/[0.07] dark:ring-white/[0.08]">
          <Heading id="plan-self-hosted" className="flex items-center gap-2 text-[15px] font-medium">
            <Server size={15} className="text-muted-foreground" />
            Self-hosted
          </Heading>
          <p className="mt-1 text-sm text-muted-foreground">Run it on your own server.</p>
          <p className="mt-6 flex items-baseline gap-1.5">
            <span className="text-5xl font-normal tracking-[-0.045em]">$0</span>
            <span className="text-sm text-muted-foreground">forever</span>
          </p>
          <p className="mt-1 text-sm text-muted-foreground">Open source</p>
          <Features items={SELF_HOSTED} />
          {REPO_URL && (
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="btn btn-plain mt-8 w-full">
              Get the code <ArrowRight size={14} />
            </a>
          )}
        </section>

        <section aria-labelledby="plan-cloud" className="lit relative flex flex-col rounded-[20px] bg-surface p-7 ring-1 ring-black/[0.07] dark:ring-white/[0.08]">
          <div className="flex items-center justify-between gap-2">
            <Heading id="plan-cloud" className="flex items-center gap-2 text-[15px] font-medium">
              <Cloud size={15} className="text-primary-text" />
              Cloud
            </Heading>
            <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-medium text-primary-text">Launch price</span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">We host it for you.</p>
          <p className="mt-6 flex items-baseline gap-1.5" aria-live="polite">
            <span className="text-5xl font-normal tracking-[-0.045em]">{dollars(price.perMonth)}</span>
            <span className="text-sm text-muted-foreground">/ month</span>
            {billing === "yearly" && (
              <span className="ml-1 text-lg text-muted-foreground line-through" aria-label={`instead of ${dollars(CLOUD_PRICE.monthly)}`}>
                {dollars(CLOUD_PRICE.monthly)}
              </span>
            )}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">{price.billed}</p>
          <Features items={CLOUD} />
          <Link href="/login" className="btn btn-ink mt-8 w-full">
            Get started <ArrowRight size={14} />
          </Link>
        </section>
      </div>
    </div>
  );
}

function Features({ items }: { items: string[] }) {
  return (
    <ul className="mt-6 flex-1 space-y-2.5 border-t pt-6 text-sm">
      {items.map((item) => (
        <li key={item} className="flex gap-2.5">
          <Check size={15} className="mt-0.5 shrink-0 text-muted-foreground" />
          {item}
        </li>
      ))}
    </ul>
  );
}
