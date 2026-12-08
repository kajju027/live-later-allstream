import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { useState } from "react";
import { StatusChip } from "@/components/MatchCard";
import { ShakaPlayer, type PlayerState } from "@/components/ShakaPlayer";
import { SiteFooter, SiteHeader, TeamBadge } from "@/components/SiteHeader";
import { useNow } from "@/hooks/use-now";
import {
  formatClock,
  formatDay,
  formatSpan,
  isSingleSide,
  matchStatus,
  matchesQuery,
  tidy,
  type Match,
} from "@/lib/matches";

const WHATSAPP_URL = "https://whatsapp.com/channel/0029VaeylYYBPzjVNomWuZ0T";

const matchName = (m: Match) =>
  isSingleSide(m) ? tidy(m.teamA) : `${tidy(m.teamA)} vs ${tidy(m.teamB)}`;

export const Route = createFileRoute("/watch/$id")({
  loader: async ({ context, params }) => {
    const all = await context.queryClient.ensureQueryData(matchesQuery);
    const match = all.find((m) => m.id === params.id);
    if (!match) throw notFound();
    return { name: matchName(match), league: tidy(match.league || match.title) };
  },
  head: ({ params, loaderData }) => {
    if (!loaderData) {
      return { meta: [{ title: "Match unavailable — CnpTV Live" }, { name: "robots", content: "noindex" }] };
    }
    const title = `${loaderData.name} Live Stream — ${loaderData.league} | CnpTV Live`;
    const description = `Watch ${loaderData.name} (${loaderData.league}) live. Several HD streams to choose from, with quality, captions and audio language in the player settings.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "video.other" },
        { property: "og:url", content: `/watch/${params.id}` },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
      ],
      links: [{ rel: "canonical", href: `/watch/${params.id}` }],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: "/" },
              { "@type": "ListItem", position: 2, name: loaderData.name, item: `/watch/${params.id}` },
            ],
          }),
        },
      ],
    };
  },
  notFoundComponent: MissingMatch,
  component: WatchPage,
});

function WatchPage() {
  const { id } = Route.useParams();
  const { data } = useSuspenseQuery(matchesQuery);
  const match = data.find((m) => m.id === id);
  const now = useNow();
  const [current, setCurrent] = useState(0);
  const [state, setState] = useState<PlayerState>("loading");
  const [failed, setFailed] = useState<Set<number>>(new Set());

  if (!match) return <MissingMatch />;

  const status = matchStatus(match, now ?? Date.now());
  const stream = match.streams[current] ?? null;

  const choose = (i: number) => {
    setCurrent(i);
    setFailed((f) => {
      const next = new Set(f);
      next.delete(i);
      return next;
    });
  };

  const onState = (s: PlayerState) => {
    setState(s);
    if (s === "failed") setFailed((f) => new Set(f).add(current));
  };

  let when = `${formatDay(match.start, now ?? undefined)} · ${formatClock(match.start)} IST`;
  if (now && match.start && status === "live") when = `Started ${formatSpan(now - match.start)} ago`;
  if (now && match.start && status === "upcoming" && match.start > now) when += ` · in ${formatSpan(match.start - now)}`;

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader>
        <Link
          to="/"
          aria-label="Back to all matches"
          className="grid size-9 shrink-0 place-items-center rounded-xl border bg-surface transition hover:bg-surface-2"
        >
          <ArrowLeft className="size-4" />
        </Link>
      </SiteHeader>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 sm:px-6">
        <div className="overflow-hidden rounded-2xl border bg-card">
          {match.streams.length ? (
            <ShakaPlayer stream={stream} onStateChange={onState} />
          ) : (
            <div className="player-frame">
              <div className="player-message">
                <p>
                  {status === "upcoming"
                    ? "Streams usually go up a few minutes before the start. Check back closer to the time."
                    : "No streams listed for this match yet."}
                </p>
              </div>
            </div>
          )}
        </div>

        <section className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="eyebrow flex items-center gap-2 text-muted-foreground">
              {tidy(match.league || match.title)} · {match.category}
            </p>
            <h1 className="mt-1.5 font-display text-3xl leading-tight tracking-wide uppercase sm:text-4xl">
              {matchName(match)}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">{when}</p>
          </div>
          <div className="flex items-center gap-3">
            <TeamBadge src={match.logoA} name={match.teamA} size="sm" />
            {!isSingleSide(match) ? <TeamBadge src={match.logoB} name={match.teamB} size="sm" /> : null}
            <StatusChip status={status} />
          </div>
        </section>

        {match.streams.length ? (
          <section className="mt-6 rounded-2xl border bg-card p-4 sm:p-5">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
              <h2 className="font-display text-2xl tracking-wide uppercase">Streams</h2>
              <span className="text-xs text-muted-foreground">
                If one stutters, switch — they're all the same match.
              </span>
            </div>

            <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {match.streams.map((s, i) => {
                const active = i === current;
                const broken = failed.has(i);
                return (
                  <button
                    key={`${s.id}-${i}`}
                    type="button"
                    onClick={() => choose(i)}
                    aria-pressed={active}
                    className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition ${
                      active ? "border-primary/60 bg-accent" : "bg-surface-2/50 hover:bg-surface-2"
                    } ${broken && !active ? "opacity-50" : ""}`}
                  >
                    <span className={`w-6 font-mono text-sm tabular-nums ${active ? "text-primary" : "text-muted-foreground"}`}>
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="h-5 w-px bg-border" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-sm font-bold">{tidy(s.title)}</span>
                    <span className="eyebrow shrink-0 rounded-md border px-2 py-1 text-clock">
                      {active && state === "playing" ? "On air" : broken ? "Down" : s.kind}
                    </span>
                  </button>
                );
              })}
            </div>

            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="group mt-5 flex items-center gap-4 rounded-xl border bg-surface-2/50 p-3.5 transition hover:bg-surface-2"
            >
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-whatsapp text-background">
                <svg viewBox="0 0 24 24" className="size-5 fill-current" aria-hidden="true">
                  <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.3-.5 0-1 .2-3.3-.7-2.8-1.1-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.4.6-.4.4c-.1.2-.3.3-.1.6.2.3.8 1.4 1.8 2.2 1.2 1.1 2.2 1.4 2.5 1.6.3.1.5.1.7-.1l.9-1.1c.2-.3.4-.2.7-.1l1.9.9c.3.1.5.2.5.3.1.2.1.7-.1 1.3Z" />
                </svg>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold">WhatsApp channel</span>
                <span className="block text-xs text-muted-foreground">We post a message when a big match goes live.</span>
              </span>
              <ArrowUpRight className="size-4 text-whatsapp transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </a>
          </section>
        ) : null}
      </main>

      <SiteFooter />
    </div>
  );
}

function MissingMatch() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="mx-auto grid w-full max-w-6xl flex-1 place-items-center px-4 text-center">
        <div>
          <p className="font-display text-3xl tracking-wide uppercase">Match not found</p>
          <p className="mt-2 text-sm text-muted-foreground">It may have finished and dropped off the schedule.</p>
          <Link
            to="/"
            className="mt-6 inline-flex h-10 items-center rounded-full bg-foreground px-5 text-sm font-semibold text-background"
          >
            See today's matches
          </Link>
        </div>
      </main>
    </div>
  );
}
