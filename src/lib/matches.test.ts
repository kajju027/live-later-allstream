import { describe, expect, it } from "vitest";
import { LIVE_MAX_MS, matchStatus, normalizeMatch, parseStream, parseTime } from "./matches";

const base = (over: Record<string, unknown> = {}) =>
  normalizeMatch({
    id: 1,
    event: { teamA: "India", teamB: "Australia", ...over },
  })!;

describe("match status", () => {
  const start = parseTime("2026-12-08 20:00:00 IST", "+05:30")!;

  it("is upcoming before the start time", () => {
    expect(matchStatus(base({ startTimeIST: "2026-12-08 20:00:00 IST" }), start - 1000)).toBe("upcoming");
  });

  it("is live between start and end", () => {
    const m = base({ startTimeIST: "2026-12-08 20:00:00 IST", endTimeIST: "2026-12-09 00:00:00 IST" });
    expect(matchStatus(m, start + 60_000)).toBe("live");
  });

  it("is finished once the end time passes", () => {
    const m = base({ startTimeIST: "2026-12-08 20:00:00 IST", endTimeIST: "2026-12-09 00:00:00 IST" });
    expect(matchStatus(m, start + 5 * 3600_000)).toBe("ended");
  });

  it("is finished 12 hours after start when no end time is given", () => {
    const m = base({ startTimeIST: "2026-12-08 20:00:00 IST" });
    expect(matchStatus(m, start + LIVE_MAX_MS + 1)).toBe("ended");
  });
});

describe("stream parsing", () => {
  it("reads clear keys from the api field", () => {
    const s = parseStream(
      { title: "X", type: "mpd", link: "https://a.b/c.mpd", api: "03e3c4d6053722cedb12cbb75b3c8c31:1487b40442c425cd7d691740fedbc36f" },
      0,
    )!;
    expect(s.kind).toBe("DASH");
    expect(s.kid).toBe("03e3c4d6053722cedb12cbb75b3c8c31");
    expect(s.key).toBe("1487b40442c425cd7d691740fedbc36f");
  });

  it("treats m3u8 links as HLS without keys", () => {
    const s = parseStream({ type: "m3u8", link: "https://a.b/master.m3u8", api: "" }, 0)!;
    expect(s.kind).toBe("HLS");
    expect(s.kid).toBe("");
  });
});
