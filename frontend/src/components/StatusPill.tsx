import type { PricingStatus } from "@/types/audit";
import {
  PRICING_STATUS_META,
  getHealthBadgeClass,
  getSeverityBadgeClass,
} from "@/lib/format";

export function StatusPill({
  status,
  compact = false,
}: {
  status: PricingStatus;
  compact?: boolean;
}) {
  const meta = PRICING_STATUS_META[status] ?? PRICING_STATUS_META.unverified;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap ${meta.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
}

export function SeverityPill({ severity }: { severity: string }) {
  const label = severity.replaceAll("_", " ");
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize whitespace-nowrap ${getSeverityBadgeClass(
        severity
      )}`}
    >
      {label}
    </span>
  );
}

export function HealthBadge({ status }: { status?: string }) {
  const label = status || "Monitored";
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${getHealthBadgeClass(
        label
      )}`}
    >
      {label}
    </span>
  );
}
