"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";

const everyQuarterMinute = (changed: () => void) => {
  const id = setInterval(changed, 15_000);
  return () => clearInterval(id);
};

/** "02:14", on a 24-hour clock. */
const clock = (timeZone: string) => new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());

/**
 * The time where the maker lives, and a guess at whether he is asleep: the product's name, live.
 * Nothing on the server, which can't know when the page will be read.
 */
export function LocalTime({ timeZone, city }: { timeZone: string; city: string }) {
  const time = useSyncExternalStore(everyQuarterMinute, () => clock(timeZone), () => "");
  if (!time) return null;
  const hour = Number(time.slice(0, 2));
  const asleep = hour >= 23 || hour < 7;
  const Icon = asleep ? Moon : Sun;
  return (
    <p className="land-in absolute bottom-3 left-3 flex items-center gap-1.5 rounded-full bg-black/55 py-1.5 pr-3 pl-2.5 text-xs font-medium text-white ring-1 ring-white/15 backdrop-blur-md">
      <Icon size={13} aria-hidden className={asleep ? "text-indigo-200" : "text-amber-300"} />
      <span className="tabular-nums">{time}</span> in {city} · probably {asleep ? "asleep" : "awake"}
    </p>
  );
}
