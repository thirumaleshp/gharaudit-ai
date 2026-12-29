"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { HealthBadge } from "@/components/StatusPill";
import { createCaretakerInvite, createProperty, getProperties } from "@/lib/api";
import { formatINR } from "@/lib/format";
import type { CaretakerInvite, PropertySummary } from "@/types/audit";

const DEFAULT_ROOMS = ["Bedroom", "Living Room", "Bathroom", "Kitchen"];

export default function PropertiesPage() {
  const [properties, setProperties] = useState<PropertySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add Property modal state
  const [showModal, setShowModal] = useState(false);
  const [name, setName] = useState("");
  const [city, setCity] = useState("Hyderabad");
  const [zone, setZone] = useState<"GHMC" | "Non-GHMC">("GHMC");
  const [roomsInput, setRoomsInput] = useState(DEFAULT_ROOMS.join(", "));
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Invite Caretaker modal state
  const [inviteTarget, setInviteTarget] = useState<PropertySummary | null>(null);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteData, setInviteData] = useState<CaretakerInvite | null>(null);
  const [inviteLink, setInviteLink] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);

  const loadProperties = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getProperties();
      setProperties(res.items ?? []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load properties."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProperties();
  }, [loadProperties]);

  async function handleInviteCaretaker(prop: PropertySummary) {
    setInviteTarget(prop);
    setInviteLoading(true);
    setInviteError(null);
    setInviteData(null);
    setInviteLink("");
    setCopiedLink(false);
    try {
      const res = await createCaretakerInvite(prop.property_id);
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
    inviteTarget && inviteLink
      ? `https://wa.me/?text=${encodeURIComponent(
          `Namaste! Could you please do a quick live camera walkthrough of ${inviteTarget.name} (${inviteTarget.city}) using this GharAudit link?\n\n${inviteLink}\n\nNo login needed — you can speak in English, తెలుగు, हिन्दी, or Hinglish. The photos will come straight to me. Thank you!`
        )}`
      : "";

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    const trimmedCity = city.trim() || "Hyderabad";
    const rooms = roomsInput
      .split(",")
      .map((r) => r.trim())
      .filter(Boolean);

    if (!trimmedName) {
      setFormError("Please enter a property name.");
      return;
    }

    setSubmitting(true);
    try {
      const created = await createProperty({
        name: trimmedName,
        city: trimmedCity,
        zone,
        rooms: rooms.length > 0 ? rooms : ["Bedroom", "Bathroom"],
      });
      setProperties((prev) => [created, ...prev]);
      setShowModal(false);
      setName("");
      setCity("Hyderabad");
      setZone("GHMC");
      setRoomsInput(DEFAULT_ROOMS.join(", "));
      setToast(`Added ${created.name} (${created.property_id})`);
      setTimeout(() => setToast(null), 4000);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Could not create property."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-2xl border border-[#E2E5DF] bg-white p-5 sm:p-6 shadow-sm flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-[#143A2E]">
            Properties Portfolio
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track baseline inspections, current site condition, and verified
            repair quotation audits per property.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setFormError(null);
            setShowModal(true);
          }}
          className="inline-flex items-center justify-center rounded-xl bg-[#143A2E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0F2D24] transition-colors min-h-[44px] shrink-0"
        >
          + Add Property
        </button>
      </section>

      {toast && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
        >
          {toast}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <p className="text-sm">{error}</p>
          <button
            type="button"
            onClick={() => void loadProperties()}
            className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white min-h-[44px]"
          >
            Retry
          </button>
        </div>
      )}

      {/* Property Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
          {[0, 1].map((i) => (
            <div
              key={i}
              className="h-44 rounded-2xl bg-white border border-[#E2E5DF]"
            />
          ))}
        </div>
      ) : properties.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E2E5DF] bg-white p-10 text-center">
          <p className="text-base font-semibold text-[#18231F]">
            No properties registered
          </p>
          <p className="text-sm text-slate-500 mt-1">
            Add a property to start tracking baseline photos and contractor
            quotes.
          </p>
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="mt-4 inline-flex items-center justify-center rounded-xl bg-[#143A2E] px-5 py-2.5 text-sm font-semibold text-white min-h-[44px]"
          >
            + Add Your First Property
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {properties.map((prop) => (
            <article
              key={prop.property_id}
              className="rounded-2xl border border-[#E2E5DF] bg-white p-5 shadow-sm flex flex-col justify-between gap-4 hover:border-[#143A2E]/40 transition-colors"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="rounded-md bg-[#143A2E] px-2 py-0.5 font-mono text-xs font-semibold text-white">
                      {prop.property_id}
                    </span>
                    <span className="rounded-md bg-[#F7F7F4] border border-[#E2E5DF] px-2 py-0.5 text-xs font-medium text-slate-700">
                      {prop.zone}
                    </span>
                    <span className="text-xs text-slate-500">{prop.city}</span>
                  </div>
                  <HealthBadge status={prop.health_status} />
                </div>

                <h2 className="text-base font-semibold text-[#18231F]">
                  {prop.name}
                </h2>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {(prop.rooms ?? []).map((room) => (
                    <span
                      key={room}
                      className="rounded-full bg-[#F7F7F4] border border-[#E2E5DF] px-2.5 py-0.5 text-xs text-slate-700"
                    >
                      {room}
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-[#E2E5DF] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="text-xs text-slate-600 tabular-nums">
                  <span>
                    Audits:{" "}
                    <strong className="text-slate-900">
                      {prop.audit_count ?? 0}
                    </strong>
                  </span>
                  {prop.latest_quoted_total && (
                    <span className="ml-3">
                      Latest Quote:{" "}
                      <strong className="text-[#143A2E]">
                        {formatINR(prop.latest_quoted_total)}
                      </strong>
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleInviteCaretaker(prop)}
                    className="flex-1 sm:flex-initial inline-flex items-center justify-center rounded-xl border border-[#143A2E]/30 bg-emerald-50/70 px-3 py-2 text-xs font-semibold text-[#143A2E] hover:bg-emerald-100/80 transition-colors min-h-[44px] whitespace-nowrap"
                  >
                    Invite Caretaker
                  </button>
                  <Link
                    href={`/properties/${encodeURIComponent(prop.property_id)}`}
                    className="flex-1 sm:flex-initial inline-flex items-center justify-center rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-3.5 py-2 text-xs font-semibold text-[#143A2E] hover:bg-emerald-50 min-h-[44px]"
                  >
                    Timeline
                  </Link>
                  <Link
                    href={`/audits/new?propertyId=${encodeURIComponent(
                      prop.property_id
                    )}`}
                    className="flex-1 sm:flex-initial inline-flex items-center justify-center rounded-xl bg-[#143A2E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0F2D24] min-h-[44px]"
                  >
                    New Audit
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Invite Caretaker Share Modal */}
      {inviteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="invite-caretaker-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4 backdrop-blur-xs"
        >
          <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl bg-white border border-[#E2E5DF] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:p-6 shadow-xl max-h-[85dvh] overflow-y-auto space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E2E5DF]">
              <div>
                <h2
                  id="invite-caretaker-title"
                  className="text-lg font-semibold text-[#143A2E]"
                >
                  Invite Caretaker for Walkthrough
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {inviteTarget.name} ({inviteTarget.property_id}) · Login-free
                  camera link
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInviteTarget(null)}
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
                  onClick={() => void handleInviteCaretaker(inviteTarget)}
                  className="rounded-xl bg-[#143A2E] px-4 py-2.5 text-xs font-semibold text-white min-h-[44px]"
                >
                  Retry
                </button>
              </div>
            ) : inviteData && inviteLink ? (
              <div className="space-y-4">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Share this link with your caretaker or tenant in{" "}
                  {inviteTarget.city}. They can walk through rooms in English,
                  తెలుగు, हिन्दी, or Hinglish without signing in. Your repair
                  quotes stay completely private.
                </p>

                <div className="space-y-1.5">
                  <label
                    htmlFor="caretaker-invite-link"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-600"
                  >
                    Walkthrough Link
                  </label>
                  <input
                    id="caretaker-invite-link"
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

      {/* Add Property Modal */}
      {showModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-property-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4 backdrop-blur-xs"
        >
          <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl bg-white border border-[#E2E5DF] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:p-6 shadow-xl max-h-[85dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E5DF]">
              <h2
                id="add-property-title"
                className="text-lg font-semibold text-[#143A2E]"
              >
                Add New Property
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 min-h-[44px] min-w-[44px] flex items-center justify-center"
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreate} className="mt-4 space-y-4">
              {formError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                  {formError}
                </div>
              )}

              <div>
                <label
                  htmlFor="prop-name"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
                >
                  Property Name
                </label>
                <input
                  id="prop-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Jubilee Hills 3BHK — Flat 302"
                  className="w-full rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-3.5 py-2.5 text-base sm:text-sm focus:border-[#143A2E] focus:bg-white focus:outline-none min-h-[44px]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="prop-city"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
                  >
                    City
                  </label>
                  <input
                    id="prop-city"
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Hyderabad"
                    className="w-full rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-3.5 py-2.5 text-base sm:text-sm focus:border-[#143A2E] focus:bg-white focus:outline-none min-h-[44px]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="prop-zone"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
                  >
                    Telangana SoR Zone
                  </label>
                  <select
                    id="prop-zone"
                    value={zone}
                    onChange={(e) =>
                      setZone(e.target.value as "GHMC" | "Non-GHMC")
                    }
                    className="w-full rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-3.5 py-2.5 text-base sm:text-sm focus:border-[#143A2E] focus:bg-white focus:outline-none min-h-[44px]"
                  >
                    <option value="GHMC">GHMC (+40% Labour)</option>
                    <option value="Non-GHMC">Non-GHMC (Standard Base)</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="prop-rooms"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
                >
                  Rooms (comma-separated)
                </label>
                <input
                  id="prop-rooms"
                  type="text"
                  value={roomsInput}
                  onChange={(e) => setRoomsInput(e.target.value)}
                  placeholder="Bedroom, Living Room, Bathroom, Kitchen"
                  className="w-full rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-3.5 py-2.5 text-base sm:text-sm focus:border-[#143A2E] focus:bg-white focus:outline-none min-h-[44px]"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-xl border border-[#E2E5DF] bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 min-h-[44px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-[#143A2E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0F2D24] disabled:opacity-50 min-h-[44px]"
                >
                  {submitting ? "Saving..." : "Save Property"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
