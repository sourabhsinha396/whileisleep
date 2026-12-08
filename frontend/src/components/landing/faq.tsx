import { Plus } from "lucide-react";
import { HOME_QUESTIONS } from "@/lib/faq";

/** Native `details`: opens without JavaScript and brings its own keyboard behaviour. */
export function Faq() {
  return (
    <div id="faq" className="mx-auto max-w-3xl scroll-mt-6">
      <h2 className="text-center text-[2.25rem] leading-[1.05] font-normal tracking-[-0.045em] sm:text-5xl">
        Questions,
        <span className="block text-[var(--ink-quiet)]">answered.</span>
      </h2>
      <div className="mt-12 divide-y border-y">
        {HOME_QUESTIONS.map(({ q, a }) => (
          <details key={q} className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-[15px] font-medium [&::-webkit-details-marker]:hidden">
              {q}
              <Plus size={16} aria-hidden className="shrink-0 text-muted-foreground transition-transform duration-300 ease-[var(--ease-out)] group-open:rotate-45" />
            </summary>
            <p className="max-w-2xl pb-5 text-[15px] leading-relaxed text-muted-foreground">{a}</p>
          </details>
        ))}
      </div>
    </div>
  );
}
