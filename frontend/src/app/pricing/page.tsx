import { PricingPlans } from "@/components/landing/pricing-plans";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { PRICING_QUESTIONS } from "@/lib/faq";
import { publicMetadata } from "@/lib/seo";

export const generateMetadata = () =>
  publicMetadata({
    title: "Pricing: free to self-host, or hosted",
    description: "Self-host whileisleep for free, or let us host it from $1.50 a month with a 14-day trial. Your AI runs on your own key, with no markup.",
    path: "/pricing",
  });

export default function PricingPage() {
  return (
    <div className="min-h-screen overflow-x-hidden">
      <SiteHeader />

      <main className="px-4 pt-8 pb-20 sm:px-6 lg:pt-14">
        <div className="mx-auto max-w-2xl text-center">
          <h1 className="text-[2.5rem] leading-[1.05] font-normal tracking-[-0.045em] text-balance sm:text-5xl">
            Pay for the inbox, <span className="block text-[var(--ink-quiet)]">not for every answer.</span>
          </h1>
          <p className="mt-5 text-[17px] leading-relaxed text-muted-foreground">
            Your AI runs on your own key, at your provider&apos;s price. Host it yourself for free, or let us run it.
          </p>
        </div>

        <div className="mt-12">
          <PricingPlans />
        </div>

        <section aria-labelledby="questions" className="mx-auto mt-20 max-w-2xl">
          <h2 id="questions" className="text-[1.6rem] leading-[1.2] font-normal tracking-[-0.035em]">
            Questions
          </h2>
          <dl className="mt-6 divide-y border-y">
            {PRICING_QUESTIONS.map(({ q, a }) => (
              <div key={q} className="py-5">
                <dt className="text-[15px] font-medium">{q}</dt>
                <dd className="mt-1.5 text-[15px] leading-relaxed text-muted-foreground">{a}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
