"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SUMMARY } from "@/lib/naming";

const NAV = [
  { href: "/medications", label: "My list", match: ["/medications", "/add", "/extract"] },
  { href: "/sheet", label: SUMMARY.nav, match: ["/sheet"] },
] as const;

/**
 * Persistent app bar (§5.4 "entry flows always visibly feed the artifact").
 * Every screen can reach the list and the summary. Hidden in print.
 */
export function AppHeader() {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur print:hidden">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:ring-2 focus:ring-ring"
      >
        Skip to content
      </a>
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link
          href="/medications"
          className="flex min-h-11 items-center gap-2 text-base font-semibold tracking-tight text-foreground"
        >
          <span
            aria-hidden
            className="grid size-7 place-items-center rounded-md bg-primary text-sm font-bold text-primary-foreground"
          >
            m
          </span>
          medtracker
        </Link>
        <nav aria-label="Main" className="flex items-center gap-1">
          {NAV.map((item) => {
            const current = item.match.some((m) => pathname?.startsWith(m));
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={current ? "page" : undefined}
                className={
                  "inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
                  (current
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground")
                }
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
