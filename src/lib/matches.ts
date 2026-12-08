/**
 * Match feed: fetching, normalising and classifying events.
 * The feed is an external JSON file; every field is treated as optional.
 */

export const FEED_URL = "https://sonujson-v6.pages.dev/Data/events/allinone.json";
export const STREAM_PROXY = "https://stream-sprout-proxy.lovable.app/api/proxy?u=";

/** A match with no end time is treated as finished this long after kick-off. */
export const LIVE_MAX_MS = 12 * 60 * 60 * 1000;

export type MatchStatus = "live" | "upcoming" | "ended";

export interface Stream {
  id: string;
  title: string;
  kind: "DASH" | "HLS";
  url: string;
  kid: string;
  key: string;
  headers: Record<string, string> | null;
}

export interface Match {
  id: string;
  title: string;
  league: string;
  leagueLogo: string;
  category: string;
  teamA: string;
  teamB: string;
  logoA: string;
  logoB: string;
  start: number | null;
  end: number | null;
  feedStatus: string;
  streams: Stream[];
}

type Raw = Record<string, unknown>;

const str = (v: unknown) => (v == null ? "" : String(v).trim());

const safeUrl = (v: unknown) => {
  try {
    const u = new URL(str(v));
    return /^https?:$/.test(u.protocol) ? u.href : "";
  } catch {
    return "";
  }
};

const hex32 = (v: unknown) => {
  const h = str(v).replace(/[^0-9a-f]/gi, "").toLowerCase();
  return h.length === 32 ? h : "";
};

/** Accepts "2026-12-08 20:00:48 IST", ISO strings, or strings with an offset. */
export function parseTime(value: unknown, fallbackOffset: string): number | null {
  const t = str(value).replace(/\s*IST$/i, "").replace(" ", "T");
  if (!t) return null;
  const hasZone = /Z$|[+-]\d\d:?\d\d$/i.test(t);
  const ms = Date.parse(hasZone ? t : t + fallbackOffset);
  return Number.isNaN(ms) ? null : ms;
}

export function parseStream(input: unknown, index: number): Stream | null {
  const s: Raw = typeof input === "string" ? { link: input } : (input as Raw) ?? null;
  if (!s || typeof s !== "object") return null;

  let url = str(s["link"] ?? s["url"] ?? s["src"] ?? s["mpd"] ?? s["m3u8"]);
  if (!url) return null;

  // Some links carry "url|kid:key" in a single string.
  let suffix = "";
  if (url.includes("|")) {
    const [head, ...rest] = url.split("|");
    url = str(head);
    suffix = rest.join("|");
  }

  const type = str(s["type"]).toLowerCase();
  const isDash = type === "7" || type === "mpd" || type === "dash" || /\.mpd/i.test(url);

  let kid = "";
  let key = "";
  const pair = str(s["api"]) || str(s["keys"]) || (suffix.includes(":") ? suffix : "");
  if (pair.includes(":")) {
    const [a, b] = pair.split(":");
    kid = hex32(a);
    key = hex32(b);
  }
  if (!kid || !key) {
    kid = hex32(s["kid"] ?? s["keyId"]);
    key = hex32(s["key"] ?? s["clearKey"]);
  }
  if (!kid || !key) {
    kid = "";
    key = "";
  }

  const headers: Record<string, string> = {};
  if (s["headers"] && typeof s["headers"] === "object") {
    for (const [k, v] of Object.entries(s["headers"] as Raw)) headers[k] = str(v);
  }
  const referer = str(s["referer"] ?? s["referrer"]);
  if (referer) headers["Referer"] = referer;

  return {
    id: str(s["id"]) || String(index + 1),
    title: str(s["title"] ?? s["name"]) || `Channel ${index + 1}`,
    kind: isDash ? "DASH" : "HLS",
    url,
    kid,
    key,
    headers: Object.keys(headers).length ? headers : null,
  };
}

export function normalizeMatch(item: Raw): Match | null {
  const id = str(item["id"] ?? item["matchId"] ?? item["slug"]);
  if (!id) return null;
  const e = (item["event"] as Raw) ?? {};

  const streams: Stream[] = [];
  for (const group of [item["streams"], item["dashStreams"], item["sources"], e["streams"]]) {
    if (!Array.isArray(group)) continue;
    for (const raw of group) {
      const s = parseStream(raw, streams.length);
      if (s) streams.push(s);
    }
  }

  return {
    id,
    title: str(item["title"]),
    league: str(e["type"] ?? e["league"]),
    leagueLogo: safeUrl(e["logo"]),
    category: str(e["category"] ?? item["cat"]) || "Cricket",
    teamA: str(e["teamA"]) || "Team A",
    teamB: str(e["teamB"]) || "Team B",
    logoA: safeUrl(e["teamAFlag"] ?? e["teamALogo"]),
    logoB: safeUrl(e["teamBFlag"] ?? e["teamBLogo"]),
    start: parseTime(e["startTimeIST"], "+05:30") ?? parseTime(e["startTimeUTC"], "Z"),
    end: parseTime(e["endTimeIST"], "+05:30") ?? parseTime(e["endTimeUTC"], "Z"),
    feedStatus: str(item["status"] ?? e["status"]).toLowerCase(),
    streams,
  };
}

export function matchStatus(m: Match, now = Date.now()): MatchStatus {
  if (/end|finish|complete/.test(m.feedStatus)) return "ended";
  if (m.end && now >= m.end) return "ended";
  if (m.start && now >= m.start) {
    return !m.end && now - m.start > LIVE_MAX_MS ? "ended" : "live";
  }
  return /live|progress/.test(m.feedStatus) ? "live" : "upcoming";
}

/** Same pair of teams on both sides means the feed is describing a whole tournament. */
export const isSingleSide = (m: Match) => m.teamA.toLowerCase() === m.teamB.toLowerCase();

export async function fetchMatches(): Promise<Match[]> {
  try {
    const res = await fetch(FEED_URL, { cache: "no-store" });
    if (!res.ok) return [];
    const data = (await res.json()) as unknown;
    const list = Array.isArray(data)
      ? data
      : ((data as Raw)["events"] ?? (data as Raw)["matches"] ?? []);
    if (!Array.isArray(list)) return [];
    return list
      .filter((x): x is Raw => !!x && typeof x === "object")
      .map(normalizeMatch)
      .filter((m): m is Match => m !== null);
  } catch {
    return [];
  }
}

export const matchesQuery = {
  queryKey: ["matches"],
  queryFn: fetchMatches,
  staleTime: 30_000,
  refetchInterval: 60_000,
} as const;

/* ---------- formatting ---------- */

const TZ = "Asia/Kolkata";
const dayKey = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(ms);

export function formatClock(ms: number | null) {
  if (!ms) return "TBC";
  return new Date(ms)
    .toLocaleTimeString("en-IN", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true })
    .toUpperCase();
}

export function formatDay(ms: number | null, now = Date.now()) {
  if (!ms) return "Date to be confirmed";
  const k = dayKey(ms);
  if (k === dayKey(now)) return "Today";
  if (k === dayKey(now + 864e5)) return "Tomorrow";
  return new Date(ms).toLocaleDateString("en-IN", {
    timeZone: TZ,
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

export function formatSpan(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m}m ${String(s % 60).padStart(2, "0")}s`;
}

const ACRONYMS = /\b(icc|ipl|odi|t20|t10|u19|psl|bbl|wbbl|cpl|lpl|ilt|sa20|usa|uae|ind|aus|nz|eng|pak|sl|ban|wi|afg|hd|fhd|sd|aq|alt|in)\b/gi;

/** Feed names arrive in ALL CAPS; make them readable while keeping acronyms. */
export function tidy(name: string) {
  if (!name || /[a-z]/.test(name)) return name;
  return name
    .toLowerCase()
    .replace(/(^|[\s/·(–—-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase())
    .replace(ACRONYMS, (m) => m.toUpperCase());
}

export const initials = (n: string) =>
  n.trim().split(/\s+/).slice(0, 2).map((w) => w[0] ?? "").join("").toUpperCase() || "?";
