/** The public pages are sheets on a grey ground: one per part of the page. */
export function Sheet({ id, className = "py-20 sm:py-28", children }: { id?: string; className?: string; children: React.ReactNode }) {
  return (
    <section id={id} className={`mx-auto max-w-[88rem] scroll-mt-3 rounded-[20px] bg-[var(--sheet)] ring-1 ring-black/[0.04] dark:ring-white/[0.05] ${className}`}>
      <div className="mx-auto max-w-6xl px-5 sm:px-8">{children}</div>
    </section>
  );
}

/** Two lines, the second quieter. */
export function Title({ first, second }: { first: string; second: string }) {
  return (
    <h2 className="text-center text-[2.25rem] leading-[1.05] font-normal tracking-[-0.045em] text-balance sm:text-5xl">
      {first}
      <span className="block text-[var(--ink-quiet)]">{second}</span>
    </h2>
  );
}
