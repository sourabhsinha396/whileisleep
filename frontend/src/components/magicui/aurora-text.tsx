import * as React from "react"

import { cn } from "@/lib/utils"

interface AuroraTextProps extends React.HTMLAttributes<HTMLSpanElement> {
  /**
   * Colours the light drifts through
   * @default the three --aurora tokens
   */
  colors?: string[]
  /**
   * Seconds for one pass of the light
   * @default 9
   */
  duration?: number
  /**
   * Seconds to start ahead by, so neighbours are not in step
   * @default 0
   */
  offset?: number
}

/**
 * Aurora Text
 *
 * After Magic UI's aurora text, kept mild: the colours drift through the letters and the
 * letters themselves stay still, so it also works at small sizes. Still for reduced motion.
 */
export function AuroraText({
  colors = ["var(--aurora-1)", "var(--aurora-2)", "var(--aurora-3)"],
  duration = 9,
  offset = 0,
  className,
  style,
  ...props
}: AuroraTextProps) {
  return (
    <span
      style={
        {
          "--duration": `${duration}s`,
          backgroundImage: `linear-gradient(110deg, ${colors.join(", ")}, ${colors[0]})`,
          backgroundSize: "200% 100%",
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          animationDelay: `${-offset}s`,
          ...style,
        } as React.CSSProperties
      }
      className={cn("motion-safe:animate-aurora text-transparent", className)}
      {...props}
    />
  )
}
