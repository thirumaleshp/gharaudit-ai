"use client";

import { useParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import LiveInspectorStudio from "@/components/live/LiveInspectorStudio";
import { getCaretakerWalkthrough } from "@/lib/api";
import type { CaretakerInvite } from "@/types/audit";

export default function CaretakerWalkthroughPage() {
  const params = useParams<{ token: string }>();
  const token = decodeURIComponent(params?.token ?? "");

  const [invite, setInvite] = useState<CaretakerInvite | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadInvite = useCallback(async () => {
    if (!token) {
      setError("Invalid walkthrough link.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await getCaretakerWalkthrough(token);
      setInvite(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "This walkthrough link is invalid or has expired."
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadInvite();
  }, [loadInvite]);

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 animate-pulse">
        <div className="h-28 rounded-2xl bg-white border border-[#E2E5DF]" />
        <div className="h-72 rounded-2xl bg-white border border-[#E2E5DF]" />
      </div>
    );
  }

  if (error || !invite) {
    return (
      <div className="mx-auto max-w-lg py-6">
        <section className="rounded-2xl border border-[#E2E5DF] bg-white p-6 sm:p-8 text-center space-y-4 shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-lg font-semibold">
            !
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-semibold text-[#18231F]">
              Walkthrough link not found
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {error ||
                "This remote inspection link is invalid or has expired. Please ask the property owner to share a new link."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadInvite()}
            className="inline-flex items-center justify-center rounded-xl bg-[#143A2E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0F2D24] min-h-[44px]"
          >
            Try again
          </button>
        </section>
      </div>
    );
  }

  const city = invite.city || "Hyderabad";
  const zone = invite.zone || "GHMC";
  const rooms =
    invite.rooms && invite.rooms.length > 0
      ? invite.rooms
      : ["Master Bedroom", "Bathroom", "Living Room", "Kitchen"];

  return (
    <div className="space-y-5">
      {/* Mobile-first Caretaker Banner */}
      <section className="mx-auto max-w-2xl rounded-2xl border border-[#143A2E]/20 bg-white p-4 sm:p-5 shadow-sm space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-[#143A2E] px-2 py-0.5 font-mono text-xs font-semibold text-white">
            {invite.property_id}
          </span>
          <span className="rounded-md bg-[#F7F7F4] border border-[#E2E5DF] px-2 py-0.5 text-xs font-medium text-slate-700">
            {city} · {zone}
          </span>
          <span className="text-xs text-emerald-800 font-medium">
            No login required
          </span>
        </div>

        <h1 className="text-lg sm:text-xl font-semibold text-[#143A2E]">
          Remote Inspection Request for {invite.property_name}
        </h1>

        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
          Choose your preferred language below and walk through the rooms with
          your phone camera. Captured photos go directly to the property owner.
        </p>

        {invite.note && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950">
            <span className="font-semibold">Note from owner: </span>
            {invite.note}
          </div>
        )}
      </section>

      <Suspense
        fallback={
          <div className="mx-auto max-w-2xl h-64 rounded-2xl bg-white border border-[#E2E5DF] animate-pulse" />
        }
      >
        <LiveInspectorStudio
          caretakerMode={{
            token,
            propertyId: invite.property_id,
            propertyName: invite.property_name,
            city,
            zone,
            rooms,
            note: invite.note,
          }}
        />
      </Suspense>
    </div>
  );
}
