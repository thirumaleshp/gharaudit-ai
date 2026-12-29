"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { HealthBadge } from "@/components/StatusPill";
import { createCaretakerInvite, getPropertyDetail } from "@/lib/api";
import { formatDate, formatINR } from "@/lib/format";
import type { CaretakerInvite, PropertyDetail } from "@/types/audit";

export default function PropertyDetailPage() {
  const params = useParams<{ id: string }>();
  const propertyId = decodeURIComponent(params?.id ?? "HYD-001");

  const [property, setProperty] = useState<PropertyDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Invite Caretaker modal state
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteData, setInviteData] = useState<CaretakerInvite | null>(null);
  const [inviteLink, setInviteLink] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getPropertyDetail(propertyId);
      setProperty(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load property details."
      );
    } finally {
      setLoading(false);
    }
  }, [propertyId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  async function handleInviteCaretaker() {
    if (!property) return;
    setShowInviteModal(true);
    setInviteLoading(true);
    setInviteError(null);
    setInviteData(null);
    setInviteLink("");
    setCopiedLink(false);
    try {
      const res = await createCaretakerInvite(property.property_id);
      const url = `${window.location.origin}/walkthrough/${encodeURIComponent(
        res.token
      )}`;
      setInviteData(res);
      setInviteLink(url);
    } catch (err) {
      setInviteError(
        err instanceof Error
          ? err.message
          : "Could not create caretaker invite link."
      );
    } finally {
      setInviteLoading(false);
    }
  }

  async function handleCopyInviteLink() {
    if (!inviteLink) return;
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setInviteError("Could not copy automatically. Please select and copy the link.");
    }
  }

  const whatsappShareUrl =
    property && inviteLink
      ? `https://wa.me/?text=${encodeURIComponent(
          `Namaste! Could you please do a quick live camera walkthrough of ${property.name} (${property.city}) using this GharAudit link?\n\n${inviteLink}\n\nNo login needed — you can speak in English, తెలుగు, हिन्दी, or Hinglish. The photos will come straight to me. Thank you!`
        )}`
      : "";

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Link href="/properties" className="hover:text-[#143A2E] font-medium">
          ← Properties
        </Link>
        <span>/</span>
        <span className="font-mono font-semibold text-[#143A2E]">
          {propertyId}
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <p className="text-sm">{error}</p>
          <button
            type="button"
            onClick={() => void loadDetail()}
            className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white min-h-[44px]"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-4 animate-pulse">
          <div className="h-36 rounded-2xl bg-white border border-[#E2E5DF]" />
          <div className="h-72 rounded-2xl bg-white border border-[#E2E5DF]" />
        </div>
      ) : property ? (
        <>
          {/* Property Header */}
          <section className="rounded-2xl border border-[#E2E5DF] bg-white p-5 sm:p-6 shadow-sm">
            <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-[#143A2E] px-2.5 py-0.5 font-mono text-xs font-semibold text-white">
                    {property.property_id}
                  </span>
                  <span className="rounded-md bg-[#F7F7F4] border border-[#E2E5DF] px-2.5 py-0.5 text-xs font-medium text-slate-700">
                    {property.city} · {property.zone}
                  </span>
                  <HealthBadge status={property.health_status} />
                </div>

                <h1 className="text-xl sm:text-2xl font-semibold text-[#18231F]">
                  {property.name}
                </h1>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {(property.rooms ?? []).map((room) => (
                    <span
                      key={room}
                      className="rounded-full bg-[#F7F7F4] border border-[#E2E5DF] px-3 py-1 text-xs font-medium text-slate-700"
                    >
                      {room}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleInviteCaretaker()}
                  className="inline-flex items-center justify-center rounded-xl border border-[#143A2E]/30 bg-emerald-50/70 px-4 py-2.5 text-sm font-semibold text-[#143A2E] hover:bg-emerald-100/80 transition-colors min-h-[44px]"
                >
                  Invite Caretaker
                </button>
                <Link
                  href={`/audits/new?propertyId=${encodeURIComponent(
                    property.property_id
                  )}`}
                  className="inline-flex items-center justify-center rounded-xl bg-[#143A2E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0F2D24] min-h-[44px]"
                >
                  + Start New Audit
                </Link>
                {property.latest_audit_id && (
                  <Link
                    href={`/audits/${encodeURIComponent(
                      property.latest_audit_id
                    )}`}
                    className="inline-flex items-center justify-center rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-4 py-2.5 text-sm font-semibold text-[#143A2E] hover:bg-emerald-50 min-h-[44px]"
                  >
                    Open Latest Audit
                  </Link>
                )}
              </div>
            </div>
          </section>

          {/* Two Column: Chronological Timeline + Property Audits */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Chronological Inspection & Audit Timeline */}
            <section className="lg:col-span-2 rounded-2xl border border-[#E2E5DF] bg-white p-5 sm:p-6 shadow-sm">
              <div className="pb-4 border-b border-[#E2E5DF]">
                <h2 className="text-base font-semibold text-[#143A2E]">
                  Chronological Inspection &amp; Audit Timeline
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Move-in baseline → current inspection → contractor quotation →
                  Python-verified audit
                </p>
              </div>

              {property.timeline && property.timeline.length > 0 ? (
                <ol className="mt-5 relative border-l-2 border-[#143A2E]/20 ml-3 space-y-6">
                  {property.timeline.map((event, idx) => (
                    <li
                      key={event.event_id ?? `${event.title}-${idx}`}
                      className="pl-6 relative"
                    >
                      <span className="absolute -left-[9px] top-1 h-4 w-4 rounded-full bg-[#143A2E] ring-4 ring-white" />
                      <div className="rounded-xl border border-[#E2E5DF] bg-[#F7F7F4]/60 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            {event.stage && (
                              <span className="rounded bg-[#143A2E]/10 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#143A2E]">
                                {event.stage}
                              </span>
                            )}
                            <h3 className="text-sm font-semibold text-[#18231F]">
                              {event.title}
                            </h3>
                          </div>
                          <span className="text-xs text-slate-500">
                            {formatDate(event.date ?? event.timestamp)}
                          </span>
                        </div>

                        <p className="mt-2 text-xs leading-relaxed text-slate-700">
                          {event.summary}
                        </p>

                        <div className="mt-3 flex flex-wrap gap-2">
                          {event.audit_id && (
                            <Link
                              href={`/audits/${encodeURIComponent(
                                event.audit_id
                              )}`}
                              className="inline-flex items-center rounded-lg bg-[#143A2E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0F2D24] min-h-[44px]"
                            >
                              View Audit {event.audit_id} →
                            </Link>
                          )}
                          {event.media_url && (
                            <a
                              href={event.media_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center rounded-lg border border-[#E2E5DF] bg-white px-3 py-1.5 text-xs font-semibold text-[#143A2E] hover:bg-emerald-50 min-h-[44px]"
                            >
                              View Artifact ↗
                            </a>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <div className="mt-5 rounded-xl border border-dashed border-[#E2E5DF] p-6 text-center">
                  <p className="text-sm font-medium text-slate-700">
                    No timeline events yet
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Start an audit for this property to record baseline &amp;
                    inspection evidence.
                  </p>
                </div>
              )}
            </section>

            {/* Associated Audits */}
            <section className="rounded-2xl border border-[#E2E5DF] bg-white p-5 shadow-sm h-fit">
              <div className="pb-3 border-b border-[#E2E5DF]">
                <h2 className="text-base font-semibold text-[#143A2E]">
                  Verified Audits ({property.audits?.length ?? 0})
                </h2>
                <p className="text-xs text-slate-500">
                  Quotation audits linked to {property.property_id}
                </p>
              </div>

              <div className="mt-4 space-y-3">
                {property.audits && property.audits.length > 0 ? (
                  property.audits.map((a) => (
                    <Link
                      key={a.audit_id}
                      href={`/audits/${encodeURIComponent(a.audit_id)}`}
                      className="block rounded-xl border border-[#E2E5DF] bg-[#F7F7F4]/50 p-3.5 hover:border-[#143A2E]/40 hover:bg-emerald-50/30 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-[#143A2E]">
                          {a.audit_id}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {formatDate(a.created_at)}
                        </span>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2 text-xs tabular-nums">
                        <div>
                          <span className="text-slate-500 block text-[11px]">
                            Quoted
                          </span>
                          <span className="font-semibold text-slate-900">
                            {formatINR(a.quoted_total)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[11px]">
                            Flagged
                          </span>
                          <span className="font-semibold text-amber-700">
                            {formatINR(a.flagged_amount)}
                          </span>
                        </div>
                      </div>
                    </Link>
                  ))
                ) : (
                  <p className="text-xs text-slate-500 py-4 text-center">
                    No audits yet for this property.
                  </p>
                )}
              </div>
            </section>
          </div>

          {/* Invite Caretaker Share Modal */}
          {showInviteModal && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="detail-invite-caretaker-title"
              className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4 backdrop-blur-xs"
            >
              <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl bg-white border border-[#E2E5DF] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:p-6 shadow-xl max-h-[85dvh] overflow-y-auto space-y-4">
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E2E5DF]">
                  <div>
                    <h2
                      id="detail-invite-caretaker-title"
                      className="text-lg font-semibold text-[#143A2E]"
                    >
                      Invite Caretaker for Walkthrough
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {property.name} ({property.property_id}) · Login-free
                      camera link
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowInviteModal(false)}
                    className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 min-h-[44px] min-w-[44px] flex items-center justify-center"
                    aria-label="Close invite modal"
                  >
                    ✕
                  </button>
                </div>

                {inviteLoading ? (
                  <div className="py-6 text-center text-sm text-slate-600">
                    Generating secure walkthrough link...
                  </div>
                ) : inviteError ? (
                  <div className="space-y-3">
                    <div
                      role="alert"
                      className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
                    >
                      {inviteError}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleInviteCaretaker()}
                      className="rounded-xl bg-[#143A2E] px-4 py-2.5 text-xs font-semibold text-white min-h-[44px]"
                    >
                      Retry
                    </button>
                  </div>
                ) : inviteData && inviteLink ? (
                  <div className="space-y-4">
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Share this link with your caretaker or tenant in{" "}
                      {property.city}. They can walk through rooms in English,
                      తెలుగు, हिन्दी, or Hinglish without signing in. Your
                      repair quotes stay completely private.
                    </p>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="detail-caretaker-invite-link"
                        className="block text-xs font-semibold uppercase tracking-wider text-slate-600"
                      >
                        Walkthrough Link
                      </label>
                      <input
                        id="detail-caretaker-invite-link"
                        type="text"
                        readOnly
                        value={inviteLink}
                        onFocus={(e) => e.currentTarget.select()}
                        className="w-full rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-3.5 py-2.5 font-mono text-base sm:text-sm text-[#18231F] focus:border-[#143A2E] focus:outline-none min-h-[44px]"
                      />
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleCopyInviteLink()}
                        className="flex-1 inline-flex items-center justify-center rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-4 py-2.5 text-sm font-semibold text-[#143A2E] hover:bg-emerald-50 transition-colors min-h-[44px]"
                      >
                        {copiedLink ? "Link Copied!" : "Copy Link"}
                      </button>
                      <a
                        href={whatsappShareUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex-1 inline-flex items-center justify-center rounded-xl bg-[#143A2E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0F2D24] transition-colors min-h-[44px]"
                      >
                        Share on WhatsApp ↗
                      </a>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
