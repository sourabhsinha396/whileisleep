import { describe, expect, it } from "vitest";
import { timeAgo } from "@/lib/format";
import { dollars, niceMax, share } from "@/lib/performance";

describe("performance figures", () => {
  it("show a share as a whole percentage, or a dash with nothing to count", () => {
    expect(share(2, 3)).toBe("67%");
    expect(share(0, 0)).toBe("—");
  });

  it("show small costs with enough digits to mean something", () => {
    expect(dollars(0)).toBe("$0");
    expect(dollars(12.4)).toBe("$12.40");
    expect(dollars(0.42)).toBe("$0.42");
    expect(dollars(0.0031)).toBe("$0.0031");
    expect(dollars(0.5)).toBe("$0.5");
  });

  it("round the chart's scale up to a readable number", () => {
    expect(niceMax(0)).toBe(5);
    expect(niceMax(7)).toBe(10);
    expect(niceMax(13)).toBe(20);
    expect(niceMax(23)).toBe(25);
    expect(niceMax(41)).toBe(50);
    expect(niceMax(120)).toBe(200);
  });
});

describe("timeAgo", () => {
  const now = Date.parse("2026-12-08T12:00:00Z");
  it("reads in a sentence, also once it is a date", () => {
    expect(timeAgo("2026-12-08T11:59:30Z", now)).toBe("just now");
    expect(timeAgo("2026-12-08T11:55:00Z", now)).toBe("5m ago");
    expect(timeAgo("2026-12-06T12:00:00Z", now)).toBe("2d ago");
    expect(timeAgo("2026-11-23T12:00:00Z", now)).toBe(`on ${new Date("2026-11-23T12:00:00Z").toLocaleDateString()}`);
  });
});
