"use client";

import { Bell, Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Popover } from "radix-ui";
import { useRef, useState } from "react";

import { accountDestination } from "@/lib/account-destination";
import { cn } from "@/lib/utils";
import type { Account } from "@/server/auth/access";

import { SignOutButton } from "./account-controls";
import { NavigationPending } from "./navigation-pending";

type Destination = { href: string; label: string; section?: string };

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";
const linkClass = "relative inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold whitespace-nowrap text-slate-700 hover:bg-emerald-50 hover:text-emerald-900";
const activeClass = "bg-emerald-100 text-emerald-950";

function PageLink({ destination, pathname, onSelect }: {
  destination: Destination;
  pathname: string;
  onSelect?: () => void;
}) {
  const current = pathname === destination.href;
  const section = destination.section ?? destination.href;
  const active = current || pathname.startsWith(section + "/");

  return (
    <Link
      href={destination.href}
      aria-current={current ? "page" : undefined}
      data-active={active || undefined}
      onClick={onSelect}
      className={cn(linkClass, focus, active && activeClass)}
    >
      {destination.label}
      <NavigationPending />
    </Link>
  );
}

function AlertsLink({ pathname, count, compact }: { pathname: string; count: number; compact?: boolean }) {
  const current = pathname === "/alerts";

  return (
    <Link
      href="/alerts"
      aria-current={current ? "page" : undefined}
      aria-label={`Alerts, ${count} active or unread ${count === 1 ? "alert" : "alerts"}`}
      className={cn(linkClass, focus, current && activeClass, compact && "border border-slate-200")}
    >
      {compact ? <Bell aria-hidden="true" className="size-4" /> : "Alerts"}
      <span
        aria-hidden="true"
        className={cn(
          "min-w-5 rounded-full px-1.5 py-0.5 text-center text-xs tabular-nums",
          count > 0 ? "bg-amber-100 text-amber-950" : "bg-slate-100 text-slate-700",
        )}
      >
        {count}
      </span>
      <NavigationPending />
    </Link>
  );
}

export function SiteNavigation({ account, alertCount }: {
  account?: Pick<Account, "name" | "role">;
  alertCount: number;
}) {
  const pathname = usePathname();
  const dashboard = pathname === "/dashboard";
  const [menuOpen, setMenuOpen] = useState(false);
  const menuLinks = useRef<HTMLDivElement>(null);

  if (!account) {
    return (
      <nav aria-label="Main navigation" className="flex shrink-0 items-center gap-1 sm:gap-2">
        <PageLink destination={{ href: "/login", label: "Sign in" }} pathname={pathname} />
        <Link
          href="/register"
          aria-current={pathname === "/register" ? "page" : undefined}
          className={cn(
            "inline-flex min-h-11 items-center rounded-lg bg-emerald-800 px-2.5 text-sm font-semibold text-white hover:bg-emerald-900 sm:px-3",
            focus,
            pathname === "/register" && "underline underline-offset-4",
          )}
        >
          Register
        </Link>
      </nav>
    );
  }

  const destinations = [
    { href: "/dashboard", label: "Dashboard" },
    {
      href: accountDestination(account.role),
      label: account.role === "volunteer" ? "My Programs" : "Programs",
      section: "/programs",
    },
    { href: "/shifts", label: "Shifts" },
  ];

  return (
    <>
      <div data-dashboard-navigation={dashboard || undefined} className="hidden items-center gap-3 lg:flex">
        <nav aria-label="Main navigation" className="flex items-center gap-1">
          <div className={cn("flex items-center gap-1", dashboard && "xl:hidden")}>
            {destinations.map(destination => (
              <PageLink key={destination.href} destination={destination} pathname={pathname} />
            ))}
          </div>
          <AlertsLink pathname={pathname} count={alertCount} />
        </nav>
        <div className="flex items-center gap-3 border-l border-slate-200 pl-3">
          <span className="max-w-36 truncate text-sm text-slate-600">{account.name}</span>
          <SignOutButton />
        </div>
      </div>

      <nav aria-label="Main navigation" className="flex shrink-0 items-center gap-2 lg:hidden">
        <AlertsLink pathname={pathname} count={alertCount} compact />
        <Popover.Root open={menuOpen} onOpenChange={setMenuOpen}>
          <Popover.Trigger asChild>
            <button
              type="button"
              aria-label="Navigation menu"
              className={cn(
                "grid size-11 place-items-center rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-emerald-50 aria-expanded:bg-emerald-100",
                focus,
              )}
            >
              <Menu aria-hidden="true" className="size-5" />
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              aria-label="Navigation"
              align="end"
              sideOffset={10}
              collisionPadding={12}
              onOpenAutoFocus={event => {
                event.preventDefault();
                menuLinks.current?.querySelector("a")?.focus();
              }}
              className="z-40 max-h-[var(--radix-popover-content-available-height)] w-64 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-lg lg:hidden"
            >
              <div ref={menuLinks} className="grid gap-1">
                {destinations.map(destination => (
                  <PageLink
                    key={destination.href}
                    destination={destination}
                    pathname={pathname}
                    onSelect={() => setMenuOpen(false)}
                  />
                ))}
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-200 px-2 pt-2">
                <span className="min-w-0 flex-1 wrap-break-word text-sm text-slate-600">{account.name}</span>
                <SignOutButton />
              </div>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      </nav>
    </>
  );
}
