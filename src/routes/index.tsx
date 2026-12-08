import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { MatchCard } from "@/components/MatchCard";
import { SiteFooter, SiteHeader } from "@/components/SiteHeader";
import { useNow } from "@/hooks/use-now";
import { matchStatus, matchesQuery, type Match, type MatchStatus } from "@/lib/matches";

const TITLE = "CnpTV Live — Watch Live Cricket Streams in HD";
const DESCRIPTION =
  "Today's live and upcoming cricket: IPL, ILT20, BBL, T20 and ODI internationals. Pick a match, pick a stream, press play.";

export const Route = createFileRoute("/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(matchesQuery),
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { name: "keywords", content: "live cricket, cricket streaming, IPL live, T20 live, ODI live, CnpTV Live" },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "/" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
    ],
    links: [{ rel: "canonical", href: "/" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: "CnpTV Live",
          description: DESCRIPTION,
          inLanguage: "en",
        }),
      },
    ],
  }),
  component: HomePage,
});

type Filter = "live" | "upcoming" | "all";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "live", label: "Live" },
  { id: "upcoming", label: "Upcoming" },
  { id: "all", label: "All" },
];

function HomePage() {
  const { data } = useSuspenseQuery(matchesQuery);
  const now = useNow();
  const [filter, setFilter] = useState<Filter>("all");

  const groups = useMemo(() => {
    const t = now ?? Date.now();
    const g: Record<MatchStatus, Match[]> = { live: [], upcoming: [], ended: [] };
    for (const m of data) g[matchStatus(m, t)].push(m);
    const byStart = (a: Match, b: Match) => (a.start ?? 9e15) - (b.start ?? 9e15);
    g.live.sort(byStart);
    g.upcoming.sort(byStart);
    return g;
    // Re-group once a minute is plenty; cards tick on their own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, now ? Math.floor(now / 60_000) : 0]);

  const counts: Record<Filter, number> = {
    live: groups.live.length,
    upcoming: groups.upcoming.length,
    all: groups.live.length + groups.upcoming.length,
  };

  const list: { match: Match; status: MatchStatus }[] = [
    ...(filter !== "upcoming" ? groups.live.map((match) => ({ match, status: "live" as const })) : []),
    ...(filter !== "live" ? groups.upcoming.map((match) => ({ match, status: "upcoming" as const })) : []),
  ];

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 sm:px-6">
        <h1 className="sr-only">Live cricket streams</h1>

        <nav aria-label="Filter matches" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-2 sm:mx-0 sm:px-0">
          {FILTERS.map((f) => {
            const active = f.id === filter;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                aria-pressed={active}
                className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition ${
                  active
                    ? "border-transparent bg-foreground text-background"
                    : "bg-surface text-foreground hover:bg-surface-2"
                }`}
              >
                {f.id === "live" ? (
                  <i className={`live-dot size-1.5 rounded-full ${active ? "bg-background" : "bg-live"}`} aria-hidden="true" />
                ) : null}
                {f.label}
                <span className={`text-xs tabular-nums ${active ? "opacity-70" : "text-muted-foreground"}`}>
                  {counts[f.id]}
                </span>
              </button>
            );
          })}
        </nav>

        {list.length ? (
          <section className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {list.map(({ match, status }) => (
              <MatchCard key={match.id} match={match} status={status} now={now} />
            ))}
          </section>
        ) : (
          <div className="mt-6 rounded-2xl border border-dashed px-6 py-16 text-center">
            <p className="font-display text-2xl tracking-wide">
              {filter === "live" ? "Nothing live right now" : "No matches scheduled"}
            </p>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
              {filter === "live" && counts.upcoming
                ? "Next game is on the Upcoming tab. This page refreshes by itself."
                : "Fixtures show up here as soon as they're announced. This page refreshes by itself."}
            </p>
          </div>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
