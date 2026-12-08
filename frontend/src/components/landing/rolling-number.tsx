/**
 * A number whose digits roll to their new value, like a counter, instead of jumping.
 * Each digit is a column of 0-9 that slides; other characters ($ , .) sit still.
 * Screen readers get the plain text.
 */
export function RollingNumber({ value, className = "" }: { value: string; className?: string }) {
  const chars = [...value];
  return (
    <span className={`relative inline-flex tabular-nums ${className}`} style={{ height: "1.15em", lineHeight: "1.15em" }}>
      <span className="sr-only">{value}</span>
      {chars.map((c, i) => {
        // Keyed from the right, so units stay units when the number grows a digit.
        const key = chars.length - i;
        return /\d/.test(c) ? (
          <span key={key} aria-hidden className="relative inline-block w-[1ch] overflow-hidden" style={{ height: "1.15em" }}>
            <span
              className="absolute inset-x-0 top-0 flex flex-col items-center transition-transform duration-500 ease-[var(--ease-out)] motion-reduce:transition-none"
              style={{ transform: `translateY(${-Number(c) * 10}%)` }}
            >
              {Array.from({ length: 10 }, (_, n) => (
                <span key={n} className="block" style={{ height: "1.15em" }}>
                  {n}
                </span>
              ))}
            </span>
          </span>
        ) : (
          <span key={`${key}${c}`} aria-hidden className="whitespace-pre">
            {c}
          </span>
        );
      })}
    </span>
  );
}
