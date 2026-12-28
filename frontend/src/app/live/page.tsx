import { Suspense } from "react";
import LiveInspectorStudio from "@/components/live/LiveInspectorStudio";

export default function LiveInspectionPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-2xl rounded-2xl border border-[#E2E5DF] bg-white p-6 text-sm text-slate-600">
          Loading live inspection studio...
        </div>
      }
    >
      <LiveInspectorStudio />
    </Suspense>
  );
}
