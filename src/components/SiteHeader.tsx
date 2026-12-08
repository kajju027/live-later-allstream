import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ThemeToggle } from "./ThemeToggle";

export function SiteHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 pt-5 pb-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        {children}
        <Link to="/" className="font-display text-3xl leading-none tracking-wide uppercase sm:text-4xl">
          CnpTV <span className="text-primary">Live</span>
        </Link>
      </div>
      <ThemeToggle />
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mx-auto mt-16 w-full max-w-6xl border-t px-4 py-6 sm:px-6">
      <p className="eyebrow text-muted-foreground">
        <span className="text-foreground">CnpTV</span> / Cricket · Times shown in IST
      </p>
    </footer>
  );
}

export function TeamBadge({ src, name, size = "md" }: { src: string; name: string; size?: "sm" | "md" }) {
  const box = size === "sm" ? "size-10" : "size-14";
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0] ?? "").join("").toUpperCase();
  return (
    <span className={`relative grid ${box} shrink-0 place-items-center overflow-hidden rounded-full border bg-surface-2 text-xs font-bold text-muted-foreground`}>
      {initials || "?"}
      {src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={(e) => e.currentTarget.remove()}
          className="absolute inset-0 size-full bg-surface object-cover"
        />
      ) : null}
    </span>
  );
}
