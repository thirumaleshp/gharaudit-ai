"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import AuthBar from "@/components/AuthBar";

interface NavItem {
  href: string;
  label: string;
  mobileLabel: string;
  highlight?: boolean;
  match: (pathname: string) => boolean;
  icon: (active: boolean) => ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/",
    label: "Dashboard",
    mobileLabel: "Dashboard",
    match: (p) => p === "/",
    icon: (active) => (
      <svg
        className="h-5 w-5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 2.1 : 1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="3" y="3" width="7" height="9" rx="1.5" />
        <rect x="14" y="3" width="7" height="5" rx="1.5" />
        <rect x="14" y="12" width="7" height="9" rx="1.5" />
        <rect x="3" y="16" width="7" height="5" rx="1.5" />
      </svg>
    ),
  },
  {
    href: "/live",
    label: "Live inspect",
    mobileLabel: "Live",
    highlight: true,
    match: (p) => p.startsWith("/live"),
    icon: (active) => (
      <svg
        className="h-5 w-5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 2.1 : 1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="2.5" y="6" width="14" height="12" rx="2" />
        <path d="M16.5 10l5-2.5v9l-5-2.5" />
        <circle cx="7" cy="10" r="1" fill="currentColor" />
      </svg>
    ),
  },
  {
    href: "/properties",
    label: "Properties",
    mobileLabel: "Properties",
    match: (p) => p.startsWith("/properties"),
    icon: (active) => (
      <svg
        className="h-5 w-5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 2.1 : 1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 10.5L12 3l9 7.5" />
        <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
        <path d="M9.5 21v-6h5v6" />
      </svg>
    ),
  },
  {
    href: "/audits/new",
    label: "New audit",
    mobileLabel: "New Audit",
    match: (p) => p.startsWith("/audits"),
    icon: (active) => (
      <svg
        className="h-5 w-5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 2.1 : 1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v8" />
        <path d="M8 12h8" />
      </svg>
    ),
  },
  {
    href: "/rates",
    label: "SoR rates",
    mobileLabel: "Rates",
    match: (p) => p.startsWith("/rates"),
    icon: (active) => (
      <svg
        className="h-5 w-5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? 2.1 : 1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 6h16" />
        <path d="M4 12h16" />
        <path d="M4 18h10" />
        <circle cx="18" cy="18" r="2.5" />
      </svg>
    ),
  },
];

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";
  const isCaretakerWalkthrough = pathname.startsWith("/walkthrough/");

  if (isCaretakerWalkthrough) {
    return (
      <div className="min-h-screen flex flex-col bg-[#F7F7F4] text-[#18231F] overflow-x-clip">
        <header className="sticky top-0 z-40 bg-[#143A2E] text-white border-b border-[#0E2B22]">
          <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 border border-white/15">
                <svg
                  className="h-4 w-4 text-white"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.9}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 10.5L12 3l9 7.5" />
                  <path d="M5 9.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
                  <path d="M9.5 14.5L11.2 16.2L14.8 12.5" />
                </svg>
              </span>
              <span className="text-sm font-semibold tracking-normal truncate">
                GharAudit AI
              </span>
            </div>
            <span className="rounded-full bg-white/10 border border-white/20 px-3 py-1 text-xs font-medium text-emerald-100 whitespace-nowrap">
              <span className="sm:hidden">Caretaker Mode</span>
              <span className="hidden sm:inline">Remote Caretaker Walkthrough</span>
            </span>
          </div>
        </header>

        <main className="flex-1 w-full mx-auto max-w-5xl px-4 pt-5 pb-12 sm:px-6">
          {children}
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F7F4] text-[#18231F] overflow-x-clip">
      {/* Persistent Top Header */}
      <header className="sticky top-0 z-40 bg-[#143A2E] text-white border-b border-[#0E2B22]">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="flex items-center gap-2.5 min-w-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 rounded-lg"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 border border-white/15">
              <svg
                className="h-5 w-5 text-white"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.9}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 10.5L12 3l9 7.5" />
                <path d="M5 9.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
                <path d="M9.5 14.5L11.2 16.2L14.8 12.5" />
              </svg>
            </span>
            <span className="text-base font-semibold tracking-normal truncate sm:text-[17px]">
              GharAudit AI
            </span>
          </Link>

          {/* Desktop Navigation */}
          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-1"
          >
            {NAV_ITEMS.map((item) => {
              const active = item.match(pathname);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-[15px] font-medium tracking-normal transition-colors min-h-[44px] ${
                    active
                      ? "bg-white text-[#143A2E]"
                      : "text-emerald-100/90 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {item.icon(active)}
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Quick Live, Demo Audit & Owner Workspace */}
          <div className="flex items-center gap-2">
            <Link
              href="/live"
              className="hidden sm:inline-flex items-center justify-center rounded-lg bg-emerald-500/20 px-3 py-2 text-sm font-semibold tracking-normal text-white border border-emerald-300/35 hover:bg-emerald-500/30 transition-colors min-h-[44px] whitespace-nowrap"
            >
              Live inspect
            </Link>
            <Link
              href="/audits/hyd-001"
              className="hidden xl:inline-flex items-center justify-center rounded-lg bg-white/10 px-3 py-2 text-sm font-medium tracking-normal text-white border border-white/20 hover:bg-white/20 transition-colors min-h-[44px] whitespace-nowrap"
            >
              Open HYD-001 audit
            </Link>
            <AuthBar />
          </div>
        </div>
      </header>

      {/* Main Content with safe bottom padding for mobile bottom nav */}
      <main className="flex-1 w-full mx-auto max-w-7xl px-4 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] sm:px-6 md:pb-12 lg:px-8">
        {children}
      </main>

      {/* Sticky Thumb-Friendly Mobile Bottom Navigation (< md) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[#E2E5DF] bg-white/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-5 h-16 max-w-lg mx-auto px-1">
          {NAV_ITEMS.map((item) => {
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium tracking-normal transition-colors min-h-[44px] min-w-0 ${
                  active
                    ? "text-[#143A2E] font-semibold"
                    : item.highlight
                    ? "text-[#143A2E]"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <span
                  className={`flex items-center justify-center rounded-full px-2.5 py-1 transition-colors ${
                    active
                      ? "bg-[#143A2E] text-white"
                      : item.highlight
                      ? "bg-[#143A2E]/10 text-[#143A2E]"
                      : ""
                  }`}
                >
                  {item.icon(active)}
                </span>
                <span className="truncate max-w-full px-0.5">
                  {item.mobileLabel}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
