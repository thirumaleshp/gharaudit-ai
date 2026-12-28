import type { PricingStatus } from "@/types/audit";

export function formatINR(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") {
    return "—";
  }
  const num = typeof value === "number" ? value : Number(value);
  if (Number.isNaN(num)) {
    return String(value);
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatINRCompact(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") {
    return "—";
  }
  const num = typeof value === "number" ? value : Number(value);
  if (Number.isNaN(num)) {
    return String(value);
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatSignedINR(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") {
    return "—";
  }
  const num = typeof value === "number" ? value : Number(value);
  if (Number.isNaN(num)) {
    return String(value);
  }
  const sign = num > 0 ? "+" : "";
  return `${sign}${formatINR(num)}`;
}

export function formatSignedPercent(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") {
    return "—";
  }
  const num = typeof value === "number" ? value : Number(value);
  if (Number.isNaN(num)) {
    return String(value);
  }
  const sign = num > 0 ? "+" : "";
  return `${sign}${num.toFixed(1)}%`;
}

export function formatNumber(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") {
    return "—";
  }
  const num = typeof value === "number" ? value : Number(value);
  if (Number.isNaN(num)) {
    return String(value);
  }
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(parsed);
}

export const PRICING_STATUS_META: Record<
  PricingStatus,
  { label: string; shortLabel: string; badgeClass: string; dotClass: string }
> = {
  within_reference_range: {
    label: "Within range",
    shortLabel: "Within range",
    badgeClass: "bg-emerald-50 text-emerald-800 border border-emerald-200",
    dotClass: "bg-emerald-600",
  },
  above_reference_range: {
    label: "Above range",
    shortLabel: "Above range",
    badgeClass: "bg-rose-50 text-rose-800 border border-rose-200",
    dotClass: "bg-rose-600",
  },
  below_reference_range: {
    label: "Below range",
    shortLabel: "Below range",
    badgeClass: "bg-sky-50 text-sky-800 border border-sky-200",
    dotClass: "bg-sky-600",
  },
  needs_clarification: {
    label: "Needs clarification",
    shortLabel: "Clarify",
    badgeClass: "bg-amber-50 text-amber-900 border border-amber-300",
    dotClass: "bg-amber-600",
  },
  unverified: {
    label: "Unverified",
    shortLabel: "Unverified",
    badgeClass: "bg-slate-100 text-slate-700 border border-slate-300",
    dotClass: "bg-slate-500",
  },
};

export function getSeverityBadgeClass(severity: string): string {
  const s = severity.toLowerCase();
  if (s === "critical" || s === "high") {
    return "bg-rose-50 text-rose-800 border border-rose-200";
  }
  if (s === "moderate" || s === "medium") {
    return "bg-amber-50 text-amber-900 border border-amber-300";
  }
  if (s === "unable_to_assess") {
    return "bg-slate-100 text-slate-800 border border-slate-300";
  }
  return "bg-emerald-50 text-emerald-800 border border-emerald-200";
}

export function getHealthBadgeClass(status: string | undefined): string {
  const s = (status ?? "").toLowerCase();
  if (s.includes("attention") || s.includes("review") || s.includes("flag")) {
    return "bg-amber-50 text-amber-900 border border-amber-300";
  }
  if (s.includes("critical") || s.includes("risk")) {
    return "bg-rose-50 text-rose-800 border border-rose-200";
  }
  return "bg-emerald-50 text-emerald-800 border border-emerald-200";
}
