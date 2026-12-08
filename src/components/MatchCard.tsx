import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import {
  formatClock,
  formatDay,
  formatSpan,
  isSingleSide,
  tidy,
  type Match,
  type MatchStatus,
} from "@/lib/matches";
import { TeamBadge } from "./SiteHeader";

export function StatusChip({ status }: { status: MatchStatus }) {
  if (status === "live") {
    return (
      <span className="eyebrow inline-flex items-center gap-1.5 rounded-md bg-live px-2 py-1 text-live-foreground">
        <i className="live-dot size-1.5 rounded-full bg-live-foreground" aria-hidden="true" />
        Live
      </span>
    );
  }
  return (
    <span className="eyebrow rounded-md border px-2 py-1 text-muted-foreground">
      {status === "upcoming" ? "Upcoming" : "Finished"}
    </span>
  );
}

export function MatchCard({ match, status, now }: { match: Match; status: MatchStatus; now: number | null }) {
  const single = isSingleSide(match);
  const league = tidy(match.league || match.title || match.category);

  let note = "";
  if (now && match.start) {
    if (status === "live") note = `On for ${formatSpan(now - match.start)}`;
    else if (status === "upcoming") note = match.start > now ? `Starts in ${formatSpan(match.start - now)}` : "Starting now";
  }

  return (
    <Link
      to="/watch/$id"
      params={{ id: match.id }}
      className="group flex min-w-0 flex-col rounded-2xl border bg-card transition hover:-translate-y-0.5 hover:border-primary/40"
    >
      <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
        <span className="eyebrow flex min-w-0 items-center gap-2 text-muted-foreground">
          {match.leagueLogo ? (
            <img
              src={match.leagueLogo}
              alt=""
              referrerPolicy="no-referrer"
              onError={(e) => e.currentTarget.remove()}
              className="size-4 shrink-0 rounded-full object-cover"
            />
          ) : null}
          <span className="truncate">
            {league} · {match.category}
          </span>
        </span>
        <StatusChip status={status} />
      </div>

      <div className="flex flex-1 flex-col items-center px-4 pt-5 pb-4 text-center">
        <p className="font-display text-4xl leading-none text-clock">{formatClock(match.start)}</p>
        <p className="eyebrow mt-1.5 text-muted-foreground">{formatDay(match.start, now ?? undefined)}</p>

        {single ? (
          <div className="mt-5 flex flex-col items-center gap-2">
            <TeamBadge src={match.logoA} name={match.teamA} />
            <span className="font-display text-xl tracking-wide">{tidy(match.teamA)}</span>
          </div>
        ) : (
          <div className="mt-5 grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2">
            <Team name={match.teamA} logo={match.logoA} />
            <span className="eyebrow mt-4 rounded-md border px-1.5 py-1 text-[0.55rem] text-muted-foreground">vs</span>
            <Team name={match.teamB} logo={match.logoB} />
          </div>
        )}

        <p className="mt-4 min-h-4 text-xs text-muted-foreground">{note}</p>
      </div>

      <div className="flex items-center justify-between border-t px-4 py-3 text-sm font-semibold">
        <span className="text-muted-foreground">
          {match.streams.length} {match.streams.length === 1 ? "stream" : "streams"}
        </span>
        <span className="inline-flex items-center gap-1 text-primary">
          {status === "live" ? "Watch" : "Open"}
          <ArrowUpRight className="size-4 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </span>
      </div>
    </Link>
  );
}

function Team({ name, logo }: { name: string; logo: string }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-2">
      <TeamBadge src={logo} name={name} />
      <span className="font-display text-lg leading-tight tracking-wide break-words">{tidy(name)}</span>
    </div>
  );
}
