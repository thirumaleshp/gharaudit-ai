"use client";

import { useRouter, useSearchParams } from "next/navigation";
import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { LiveAudioEngine } from "@/components/live/audioEngine";
import { SeverityPill } from "@/components/StatusPill";
import { createProperty, getProperties } from "@/lib/api";
import { getStoredOwner } from "@/lib/auth";
import { formatINRCompact } from "@/lib/format";
import type {
  LiveCaptionEntry,
  LiveEvidenceItem,
  LiveExecutionMode,
  LiveLanguage,
  LiveServerMessage,
  LiveSoRBenchmark,
  PropertySummary,
} from "@/types/audit";

const ROOM_OPTIONS = [
  "Master Bedroom",
  "Bathroom",
  "Living Room",
  "Kitchen",
] as const;

const LANGUAGE_OPTIONS: ReadonlyArray<{ value: LiveLanguage; label: string }> = [
  { value: "en", label: "English" },
  { value: "te", label: "తెలుగు" },
  { value: "hi", label: "हिन्दी" },
  { value: "hinglish", label: "Hinglish" },
];

const DEMO_FEED_URL = "/api/media/demo/hyd001_current_wall.png";

type FeedMode = "camera" | "demo";
type SessionPhase = "gate" | "connecting" | "active" | "completed";

export interface CaretakerModeConfig {
  token: string;
  propertyId: string;
  propertyName: string;
  city: string;
  zone: string;
  rooms: string[];
  note?: string | null;
}

export interface LiveInspectorStudioProps {
  caretakerMode?: CaretakerModeConfig;
}

function buildLiveWsUrl(
  propertyId: string,
  options: {
    language: LiveLanguage;
    caretakerToken?: string;
    caretakerName?: string;
    ownerId?: string;
  }
): string {
  const encoded = encodeURIComponent(propertyId);
  const params = new URLSearchParams();
  params.set("lang", options.language);
  if (options.caretakerToken) {
    params.set("token", options.caretakerToken);
    if (options.caretakerName?.trim()) {
      params.set("caretaker_name", options.caretakerName.trim());
    }
  } else if (options.ownerId) {
    params.set("owner_id", options.ownerId);
  }
  const query = `?${params.toString()}`;

  const envBase = process.env.NEXT_PUBLIC_WS_BASE_URL?.trim();
  if (envBase) {
    return `${envBase.replace(/\/+$/, "")}/api/v1/live/inspect/${encoded}${query}`;
  }
  const { protocol, hostname, port, host } = window.location;
  if (port === "3000" && protocol === "http:") {
    return `ws://${hostname}:8000/api/v1/live/inspect/${encoded}${query}`;
  }
  const wsProto = protocol === "https:" ? "wss:" : "ws:";
  return `${wsProto}//${host}/api/v1/live/inspect/${encoded}${query}`;
}

function asString(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return fallback;
}

function asBoolean(value: unknown, fallback = true): boolean {
  if (typeof value === "boolean") return value;
  return fallback;
}

export default function LiveInspectorStudio({
  caretakerMode,
}: LiveInspectorStudioProps = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialPropId =
    caretakerMode?.propertyId || searchParams.get("propertyId") || "HYD-001";

  const [properties, setProperties] = useState<PropertySummary[]>([]);
  const [propertyId, setPropertyId] = useState(initialPropId);
  const [room, setRoom] = useState<string>(
    caretakerMode?.rooms?.[0] || ROOM_OPTIONS[0]
  );
  const [language, setLanguage] = useState<LiveLanguage>("en");
  const [caretakerName, setCaretakerName] = useState("");
  const [completedFrameCount, setCompletedFrameCount] = useState<number>(0);
  const [customRooms, setCustomRooms] = useState<string[]>([]);
  const [newRoomInput, setNewRoomInput] = useState("");
  const [showAddRoom, setShowAddRoom] = useState(false);

  // Quick inline Add Property form
  const [showAddProperty, setShowAddProperty] = useState(false);
  const [newPropName, setNewPropName] = useState("");
  const [newPropCity, setNewPropCity] = useState("Hyderabad");
  const [newPropZone, setNewPropZone] = useState<"GHMC" | "Non-GHMC">("GHMC");
  const [newPropRooms, setNewPropRooms] = useState(
    "Master Bedroom, Living Room, Bathroom, Kitchen"
  );
  const [creatingProp, setCreatingProp] = useState(false);

  const [phase, setPhase] = useState<SessionPhase>("gate");
  const [feedMode, setFeedMode] = useState<FeedMode>("camera");
  const [facingMode, setFacingMode] = useState<"environment" | "user">(
    "environment"
  );
  const [muted, setMuted] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isInspecting, setIsInspecting] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [shutterFlash, setShutterFlash] = useState(false);

  const [executionMode, setExecutionMode] =
    useState<LiveExecutionMode>("live_gemini");
  const [modelName, setModelName] = useState<string>("");
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [captions, setCaptions] = useState<LiveCaptionEntry[]>([]);
  const [evidenceItems, setEvidenceItems] = useState<LiveEvidenceItem[]>([]);
  const [sorBenchmarks, setSorBenchmarks] = useState<LiveSoRBenchmark[]>([]);
  const [baselineHint, setBaselineHint] = useState<string | null>(null);
  const [textInput, setTextInput] = useState("");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const demoImgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const audioEngineRef = useRef<LiveAudioEngine | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const frameIntervalRef = useRef<number | null>(null);
  const lastFrameDataUrlRef = useRef<string | null>(null);
  const captionsEndRef = useRef<HTMLDivElement | null>(null);
  const feedModeRef = useRef<FeedMode>("camera");
  const evidenceCountRef = useRef<number>(0);

  useEffect(() => {
    feedModeRef.current = feedMode;
  }, [feedMode]);

  useEffect(() => {
    evidenceCountRef.current = evidenceItems.length;
  }, [evidenceItems.length]);

  useEffect(() => {
    if (caretakerMode) {
      setPropertyId(caretakerMode.propertyId);
      if (caretakerMode.rooms?.length) {
        setRoom(caretakerMode.rooms[0]);
      }
      return;
    }
    getProperties()
      .then((res) => {
        setProperties(res.items ?? []);
        if (
          res.items?.length &&
          !res.items.some((p) => p.property_id === initialPropId)
        ) {
          setPropertyId(res.items[0].property_id);
        }
      })
      .catch(() => undefined);
  }, [caretakerMode, initialPropId]);

  useEffect(() => {
    captionsEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [captions]);

  const stopCameraTracks = useCallback(() => {
    if (cameraStreamRef.current) {
      for (const track of cameraStreamRef.current.getTracks()) {
        track.stop();
      }
      cameraStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const cleanupSession = useCallback(async () => {
    if (frameIntervalRef.current !== null) {
      window.clearInterval(frameIntervalRef.current);
      frameIntervalRef.current = null;
    }

    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      if (
        ws.readyState === WebSocket.OPEN ||
        ws.readyState === WebSocket.CONNECTING
      ) {
        ws.close();
      }
    }

    stopCameraTracks();

    if (audioEngineRef.current) {
      const engine = audioEngineRef.current;
      audioEngineRef.current = null;
      await engine.stop();
    }

    setMicActive(false);
    setIsSpeaking(false);
    setIsInspecting(false);
    setFinalizing(false);
  }, [stopCameraTracks]);

  useEffect(() => {
    return () => {
      void cleanupSession();
    };
  }, [cleanupSession]);

  const sendJson = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  const captureCurrentFrameBase64 = useCallback((): string | null => {
    let canvas = canvasRef.current;
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvasRef.current = canvas;
    }

    let source: HTMLVideoElement | HTMLImageElement | null = null;
    let srcWidth = 0;
    let srcHeight = 0;

    if (feedModeRef.current === "camera") {
      const video = videoRef.current;
      if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
        return null;
      }
      if (video.paused && video.srcObject) {
        void video.play().catch(() => undefined);
      }
      source = video;
      srcWidth = video.videoWidth;
      srcHeight = video.videoHeight;
    } else {
      const img = demoImgRef.current;
      if (!img || !img.complete || img.naturalWidth === 0) {
        return null;
      }
      source = img;
      srcWidth = img.naturalWidth;
      srcHeight = img.naturalHeight;
    }

    const maxWidth = 768;
    const scale = srcWidth > maxWidth ? maxWidth / srcWidth : 1;
    const width = Math.max(1, Math.round(srcWidth * scale));
    const height = Math.max(1, Math.round(srcHeight * scale));

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.drawImage(source, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
    lastFrameDataUrlRef.current = dataUrl;
    const commaIdx = dataUrl.indexOf(",");
    return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  }, []);

  const startCameraStream = useCallback(
    async (facing: "environment" | "user") => {
      stopCameraTracks();
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        throw new Error("Camera access is not supported in this browser.");
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch {
        // Fallback for desktops that reject facingMode constraints
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      cameraStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
    },
    [stopCameraTracks]
  );

  // Attach camera stream to <video> once the active viewfinder mounts
  useEffect(() => {
    if (
      phase === "active" &&
      feedMode === "camera" &&
      videoRef.current &&
      cameraStreamRef.current &&
      videoRef.current.srcObject !== cameraStreamRef.current
    ) {
      videoRef.current.srcObject = cameraStreamRef.current;
      void videoRef.current.play().catch(() => undefined);
    }
  }, [phase, feedMode]);

  const handleServerMessage = useCallback(
    (msg: LiveServerMessage) => {
      switch (msg.type) {
        case "session_status": {
          setExecutionMode(msg.execution_mode || "unavailable");
          if (msg.model) setModelName(msg.model);
          setStatusMessage(msg.message || "");
          break;
        }
        case "audio": {
          audioEngineRef.current?.enqueuePcm24k(msg.data);
          break;
        }
        case "interrupted": {
          audioEngineRef.current?.flushPlayback();
          setIsSpeaking(false);
          break;
        }
        case "transcript": {
          const text = msg.text ?? "";
          if (!text.trim()) return;
          setIsInspecting(false);
          setCaptions((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.role === msg.role && !last.finished) {
              const updated: LiveCaptionEntry = {
                ...last,
                text: last.text
                  ? `${last.text}${text.startsWith(" ") ? "" : " "}${text}`
                  : text,
                finished: Boolean(msg.finished),
              };
              return [...prev.slice(0, -1), updated];
            }
            const next: LiveCaptionEntry = {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              role: msg.role,
              text,
              finished: Boolean(msg.finished),
            };
            return [...prev.slice(-19), next];
          });
          break;
        }
        case "tool_event": {
          setIsInspecting(false);
          const p = msg.payload ?? {};

          if (msg.tool === "capture_evidence_frame") {
            if (p.status === "no_frame") {
              setErrorMessage(asString(p.error, "No camera frame available yet."));
              return;
            }
            const sharpnessOk = asBoolean(
              p.sharpness_ok ?? p.image_quality_ok ?? (p.is_blurry === undefined ? true : !p.is_blurry),
              true
            );
            const rawImageUrl = asString(
              p.image_url ?? p.thumbnail_url ?? p.media_url
            );
            const cacheBustedUrl = rawImageUrl
              ? `${rawImageUrl}${rawImageUrl.includes("?") ? "&" : "?"}t=${Date.now()}`
              : lastFrameDataUrlRef.current;
            const item: LiveEvidenceItem = {
              id: asString(
                p.finding_id ?? p.evidence_id ?? p.frame_id ?? p.id,
                `ev-${Date.now()}`
              ),
              room: asString(p.room_name ?? p.room, room),
              defect_type: asString(
                p.defect_type ?? p.finding_type,
                "surface_check"
              ),
              severity: asString(p.severity, sharpnessOk ? "moderate" : "unable_to_assess"),
              sharpness_ok: sharpnessOk,
              sharpness_label: asString(
                p.sharpness_label,
                sharpnessOk ? "Sharp" : "Blurry — retake"
              ),
              image_url: cacheBustedUrl,
              note: asString(p.note ?? p.summary ?? p.description ?? p.visible_change) || null,
              captured_at: new Date().toLocaleTimeString("en-IN", {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              }),
            };
            setEvidenceItems((prev) => [item, ...prev]);
          } else if (msg.tool === "lookup_live_sor_benchmark") {
            if (p.status && p.status !== "ok") {
              return;
            }
            const bench: LiveSoRBenchmark = {
              id: `${asString(p.item_code ?? p.sor_item_code, "SOR")}-${Date.now()}`,
              item_code: asString(p.item_code ?? p.sor_item_code, "TS-SoR"),
              description: asString(
                p.description ?? p.official_description ?? p.item_name,
                "Telangana SoR item"
              ),
              unit: asString(p.unit, "unit"),
              band_low: (p.band_low ?? p.low ?? p.reference_low ?? 0) as
                | string
                | number,
              band_high: (p.band_high ?? p.high ?? p.reference_high ?? 0) as
                | string
                | number,
              effective_rate: (p.effective_unit_rate ??
                p.effective_rate ??
                p.effective_sor_unit_rate ??
                null) as string | number | null,
              zone: asString(p.zone, "GHMC"),
              record_status: asString(
                p.record_status,
                "synthetic_mvp_benchmark"
              ),
            };
            setSorBenchmarks((prev) => [bench, ...prev]);
          } else if (msg.tool === "get_baseline_context") {
            const summary = asString(
              p.baseline_summary ?? p.summary ?? p.message ?? p.baseline_note
            );
            if (summary) setBaselineHint(summary);
          } else if (msg.tool === "finalize_live_inspection") {
            if (caretakerMode) {
              const reportedFrames =
                typeof p.captured_count === "number"
                  ? p.captured_count
                  : typeof p.frames_captured === "number"
                  ? p.frames_captured
                  : typeof p.evidence_count === "number"
                  ? p.evidence_count
                  : evidenceCountRef.current;
              setCompletedFrameCount(reportedFrames);
              void cleanupSession().then(() => {
                setPhase("completed");
              });
            } else {
              const auditId = asString(p.audit_id);
              if (auditId) {
                void cleanupSession().then(() => {
                  router.push(`/audits/${encodeURIComponent(auditId)}`);
                });
              } else {
                setFinalizing(false);
              }
            }
          }
          break;
        }
        case "error": {
          setErrorMessage(msg.message || "Live session error.");
          setIsInspecting(false);
          setFinalizing(false);
          break;
        }
      }
    },
    [caretakerMode, cleanupSession, room, router]
  );

  const startSession = async (mode: FeedMode) => {
    await cleanupSession();
    setErrorMessage(null);
    setFeedMode(mode);
    feedModeRef.current = mode;
    setPhase("connecting");
    setCaptions([]);
    setEvidenceItems([]);
    setSorBenchmarks([]);
    setBaselineHint(null);
    setMuted(false);

    const engine = new LiveAudioEngine();
    audioEngineRef.current = engine;

    try {
      await engine.startSpeaker((playing) => {
        setIsSpeaking(playing);
      });

      if (mode === "camera") {
        await startCameraStream(facingMode);
      }

      // Open WebSocket to backend live gateway
      const ownerId = caretakerMode ? undefined : getStoredOwner().owner_id;
      const wsUrl = buildLiveWsUrl(propertyId, {
        language,
        caretakerToken: caretakerMode?.token,
        caretakerName: caretakerMode ? caretakerName : undefined,
        ownerId,
      });
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      await new Promise<void>((resolve, reject) => {
        const timeout = window.setTimeout(() => {
          reject(
            new Error(
              "Could not connect to the live inspection server. Check that the backend is running."
            )
          );
        }, 8000);

        ws.onopen = () => {
          window.clearTimeout(timeout);
          resolve();
        };
        ws.onerror = () => {
          window.clearTimeout(timeout);
          reject(
            new Error(
              "WebSocket connection failed. Verify the backend live endpoint is reachable."
            )
          );
        };
      });

      ws.onmessage = (event: MessageEvent) => {
        try {
          const parsed = JSON.parse(String(event.data)) as LiveServerMessage;
          handleServerMessage(parsed);
        } catch {
          // Ignore non-JSON frames
        }
      };

      ws.onclose = () => {
        if (frameIntervalRef.current !== null) {
          window.clearInterval(frameIntervalRef.current);
          frameIntervalRef.current = null;
        }
      };

      // Start mic (required in camera mode; optional in demo mode for silent desktop testing)
      try {
        await engine.startMic((base64Pcm16k) => {
          sendJson({ type: "audio", data: base64Pcm16k });
        });
        setMicActive(true);
      } catch (micErr) {
        setMicActive(false);
        setMuted(true);
        if (mode === "camera") {
          setErrorMessage(
            micErr instanceof Error
              ? `${micErr.message} You can still use the text prompt below.`
              : "Microphone unavailable. You can still use the text prompt below."
          );
        }
      }

      // Stream 1 FPS JPEG frames over WebSocket
      frameIntervalRef.current = window.setInterval(() => {
        const b64 = captureCurrentFrameBase64();
        if (b64) {
          sendJson({ type: "video", data: b64 });
        }
      }, 1000);

      setPhase("active");
    } catch (err) {
      await cleanupSession();
      setPhase("gate");
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Unable to start live inspection session."
      );
    }
  };

  const handleFlipCamera = async () => {
    if (feedMode !== "camera") return;
    const nextFacing = facingMode === "environment" ? "user" : "environment";
    setFacingMode(nextFacing);
    try {
      await startCameraStream(nextFacing);
    } catch {
      setErrorMessage("Could not switch camera on this device.");
    }
  };

  const handleToggleMute = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    audioEngineRef.current?.setMuted(nextMuted);
  };

  const handleManualCapture = () => {
    setShutterFlash(true);
    window.setTimeout(() => setShutterFlash(false), 180);
    if (feedMode === "camera" && videoRef.current?.paused) {
      void videoRef.current.play().catch(() => undefined);
    }
    const b64 = captureCurrentFrameBase64();
    setIsInspecting(true);
    sendJson({
      type: "capture_manual",
      room_name: room,
      ...(b64 ? { data: b64 } : {}),
    });
  };

  const handleAddAnotherIssue = () => {
    if (feedMode === "camera" && videoRef.current) {
      if (cameraStreamRef.current && videoRef.current.srcObject !== cameraStreamRef.current) {
        videoRef.current.srcObject = cameraStreamRef.current;
      }
      void videoRef.current.play().catch(() => undefined);
    }
    setIsInspecting(false);
    setStatusMessage(`Ready for next issue in ${room}. Point camera and capture or speak.`);
    setCaptions((prev) => [
      ...prev.slice(-19),
      {
        id: `issue-${Date.now()}`,
        role: "user",
        text: `Starting next issue in ${room}.`,
        finished: true,
      },
    ]);
    const b64 = captureCurrentFrameBase64();
    if (b64) {
      sendJson({ type: "video", data: b64 });
    }
    sendJson({ type: "new_issue", room_name: room });
  };

  const handleSendText = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed) return;
    setTextInput("");
    setIsInspecting(true);
    setCaptions((prev) => [
      ...prev.slice(-19),
      {
        id: `local-${Date.now()}`,
        role: "user",
        text: trimmed,
        finished: true,
      },
    ]);
    sendJson({ type: "text", text: trimmed });
  };

  const handleFinalize = () => {
    if (finalizing) return;
    setFinalizing(true);
    const summary = `Live inspection for ${propertyId} (${room}) with ${evidenceItems.length} captured frame(s) and ${sorBenchmarks.length} SoR check(s).`;
    const sent = sendJson({ type: "finalize", summary });
    if (!sent) {
      setFinalizing(false);
      setErrorMessage("Live connection is closed. Reconnect before finalizing.");
    }
  };

  const handleEndSession = async () => {
    await cleanupSession();
    setPhase("gate");
  };

  const selectedProperty = properties.find((p) => p.property_id === propertyId);
  const activePropertyName =
    caretakerMode?.propertyName ?? selectedProperty?.name ?? "Banjara Hills 2BHK";
  const activeLanguageLabel =
    LANGUAGE_OPTIONS.find((l) => l.value === language)?.label ?? "English";

  const availableRooms = Array.from(
    new Set([
      ...(caretakerMode?.rooms ?? []),
      ...(selectedProperty?.rooms ?? []),
      ...ROOM_OPTIONS,
      ...customRooms,
      ...(room ? [room] : []),
    ])
  );

  const handleAddCustomRoom = () => {
    const trimmed = newRoomInput.trim();
    if (!trimmed) return;
    setCustomRooms((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
    setRoom(trimmed);
    setNewRoomInput("");
    setShowAddRoom(false);
  };

  const handleQuickCreateProperty = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = newPropName.trim();
    if (!trimmedName) {
      setErrorMessage("Please enter a property name.");
      return;
    }
    setCreatingProp(true);
    setErrorMessage(null);
    try {
      const parsedRooms = newPropRooms
        .split(",")
        .map((r) => r.trim())
        .filter(Boolean);
      const created = await createProperty({
        name: trimmedName,
        city: newPropCity.trim() || "Hyderabad",
        zone: newPropZone,
        rooms: parsedRooms.length > 0 ? parsedRooms : [...ROOM_OPTIONS],
      });
      setProperties((prev) => [created, ...prev]);
      setPropertyId(created.property_id);
      if (created.rooms?.length) {
        setRoom(created.rooms[0]);
      }
      setNewPropName("");
      setShowAddProperty(false);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not create property."
      );
    } finally {
      setCreatingProp(false);
    }
  };

  const activityLabel =
    phase === "connecting"
      ? "Connecting"
      : isSpeaking
      ? "Speaking"
      : isInspecting
      ? "Inspecting"
      : "Listening";

  const activityDotClass =
    phase === "connecting"
      ? "bg-slate-400"
      : isSpeaking
      ? "bg-emerald-400 animate-pulse"
      : isInspecting
      ? "bg-amber-400 animate-pulse"
      : "bg-emerald-400";

  // Caretaker completion screen (keeps owner quotes private)
  if (phase === "completed" && caretakerMode) {
    return (
      <div className="mx-auto max-w-xl">
        <section className="rounded-2xl border border-[#E2E5DF] bg-white p-6 sm:p-8 text-center space-y-5 shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-[#143A2E]">
            <svg
              className="h-7 w-7"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M20 6L9 17l-5-5" />
            </svg>
          </div>

          <div className="space-y-2">
            <h2 className="text-xl sm:text-2xl font-semibold text-[#143A2E]">
              Walkthrough Sent to Property Owner!
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Thank you
              {caretakerName.trim() ? `, ${caretakerName.trim()}` : ""}. Your
              inspection walkthrough for{" "}
              <span className="font-semibold text-[#18231F]">
                {caretakerMode.propertyName}
              </span>{" "}
              has been saved and sent to the property owner.
            </p>
          </div>

          <div className="rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] p-4 grid grid-cols-2 gap-3 text-left">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                Frames captured
              </p>
              <p className="mt-0.5 text-lg font-semibold text-[#143A2E] tabular-nums">
                {completedFrameCount}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                Property
              </p>
              <p className="mt-0.5 text-sm font-semibold text-[#18231F] truncate">
                {caretakerMode.propertyName}
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            The property owner will review your captured photos and notes in
            their private dashboard. You can close this page now.
          </p>

          <button
            type="button"
            onClick={() => {
              setEvidenceItems([]);
              setCaptions([]);
              setPhase("gate");
            }}
            className="inline-flex items-center justify-center rounded-xl border border-[#E2E5DF] bg-white px-5 py-2.5 text-sm font-semibold text-[#143A2E] hover:bg-[#F7F7F4] transition-colors min-h-[44px]"
          >
            Inspect another room
          </button>
        </section>
      </div>
    );
  }

  // Pre-session consent gate
  if (phase === "gate" || phase === "connecting") {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        {!caretakerMode && (
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-[#143A2E]">
              Live property inspection
            </h1>
            <p className="text-sm text-slate-600">
              Walk through rooms with real-time voice guidance, frame capture,
              and Telangana SoR rate checks.
            </p>
          </div>
        )}

        <section className="rounded-2xl border border-[#E2E5DF] bg-white p-5 sm:p-6 space-y-5">
          {/* Language Switcher Pill */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-600">
              Voice &amp; guidance language
            </span>
            <div
              role="radiogroup"
              aria-label="Live inspection language"
              className="grid grid-cols-2 sm:grid-cols-4 gap-2"
            >
              {LANGUAGE_OPTIONS.map((opt) => {
                const selected = language === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={phase === "connecting"}
                    onClick={() => setLanguage(opt.value)}
                    className={`rounded-xl border px-3 py-2 text-xs sm:text-sm font-semibold transition-colors min-h-[44px] ${
                      selected
                        ? "border-[#143A2E] bg-[#143A2E] text-white"
                        : "border-[#E2E5DF] bg-[#F7F7F4] text-[#18231F] hover:bg-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {caretakerMode ? (
              <div className="space-y-1.5">
                <label
                  htmlFor="caretaker-name"
                  className="block text-xs font-medium text-slate-600"
                >
                  Your name (optional)
                </label>
                <input
                  id="caretaker-name"
                  type="text"
                  value={caretakerName}
                  onChange={(e) => setCaretakerName(e.target.value)}
                  disabled={phase === "connecting"}
                  placeholder="e.g., Ramesh (Caretaker)"
                  className="w-full rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-3.5 py-2.5 text-base sm:text-sm focus:border-[#143A2E] focus:bg-white focus:outline-none min-h-[44px]"
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="live-property"
                    className="block text-xs font-medium text-slate-600"
                  >
                    Property
                  </label>
                  <button
                    type="button"
                    disabled={phase === "connecting"}
                    onClick={() => setShowAddProperty((v) => !v)}
                    className="inline-flex items-center text-xs font-semibold text-[#143A2E] hover:underline min-h-[44px] px-1"
                  >
                    {showAddProperty ? "Cancel" : "+ Add property"}
                  </button>
                </div>
                <select
                  id="live-property"
                  value={propertyId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setPropertyId(nextId);
                    const found = properties.find(
                      (p) => p.property_id === nextId
                    );
                    if (found?.rooms?.length) {
                      setRoom(found.rooms[0]);
                    }
                  }}
                  disabled={phase === "connecting"}
                  className="w-full rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-3.5 py-2.5 text-base sm:text-sm focus:border-[#143A2E] focus:bg-white focus:outline-none min-h-[44px]"
                >
                  {properties.length === 0 ? (
                    <option value="HYD-001">
                      HYD-001 — Banjara Hills 2BHK (GHMC)
                    </option>
                  ) : (
                    properties.map((p) => (
                      <option key={p.property_id} value={p.property_id}>
                        {p.property_id} — {p.name} ({p.zone})
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="live-room"
                  className="block text-xs font-medium text-slate-600"
                >
                  Starting room
                </label>
                <button
                  type="button"
                  disabled={phase === "connecting"}
                  onClick={() => setShowAddRoom((v) => !v)}
                  className="inline-flex items-center text-xs font-semibold text-[#143A2E] hover:underline min-h-[44px] px-1"
                >
                  {showAddRoom ? "Cancel" : "+ Add room"}
                </button>
              </div>
              <select
                id="live-room"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                disabled={phase === "connecting"}
                className="w-full rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] px-3.5 py-2.5 text-base sm:text-sm focus:border-[#143A2E] focus:bg-white focus:outline-none min-h-[44px]"
              >
                {availableRooms.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              {showAddRoom && (
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={newRoomInput}
                    onChange={(e) => setNewRoomInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddCustomRoom();
                      }
                    }}
                    placeholder="e.g. Balcony, Pooja Room"
                    className="flex-1 min-w-0 rounded-xl border border-[#E2E5DF] bg-white px-3 py-2 text-base sm:text-sm focus:border-[#143A2E] focus:outline-none min-h-[44px]"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomRoom}
                    disabled={!newRoomInput.trim()}
                    className="rounded-xl bg-[#143A2E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0F2D24] disabled:opacity-50 min-h-[44px] shrink-0"
                  >
                    Add
                  </button>
                </div>
              )}
            </div>
          </div>

          {!caretakerMode && showAddProperty && (
            <form
              onSubmit={(e) => void handleQuickCreateProperty(e)}
              className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3"
            >
              <p className="text-xs font-semibold text-[#143A2E]">
                Add a new property
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={newPropName}
                  onChange={(e) => setNewPropName(e.target.value)}
                  placeholder="Property name (e.g. Jubilee Hills 3BHK)"
                  required
                  className="rounded-xl border border-[#E2E5DF] bg-white px-3 py-2 text-base sm:text-sm focus:border-[#143A2E] focus:outline-none min-h-[44px]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newPropCity}
                    onChange={(e) => setNewPropCity(e.target.value)}
                    placeholder="City"
                    className="rounded-xl border border-[#E2E5DF] bg-white px-3 py-2 text-base sm:text-sm focus:border-[#143A2E] focus:outline-none min-h-[44px]"
                  />
                  <select
                    value={newPropZone}
                    onChange={(e) =>
                      setNewPropZone(e.target.value as "GHMC" | "Non-GHMC")
                    }
                    className="rounded-xl border border-[#E2E5DF] bg-white px-2.5 py-2 text-base sm:text-sm focus:border-[#143A2E] focus:outline-none min-h-[44px]"
                  >
                    <option value="GHMC">GHMC</option>
                    <option value="Non-GHMC">Non-GHMC</option>
                  </select>
                </div>
              </div>
              <input
                type="text"
                value={newPropRooms}
                onChange={(e) => setNewPropRooms(e.target.value)}
                placeholder="Rooms (comma-separated, e.g. Hall, Balcony, Pooja Room)"
                className="w-full rounded-xl border border-[#E2E5DF] bg-white px-3 py-2 text-base sm:text-sm focus:border-[#143A2E] focus:outline-none min-h-[44px]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddProperty(false)}
                  className="rounded-xl border border-[#E2E5DF] bg-white px-3.5 py-2 text-xs font-medium text-slate-700 min-h-[44px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingProp}
                  className="rounded-xl bg-[#143A2E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0F2D24] disabled:opacity-60 min-h-[44px]"
                >
                  {creatingProp ? "Saving..." : "Save property"}
                </button>
              </div>
            </form>
          )}

          <div className="rounded-xl border border-[#E2E5DF] bg-[#F7F7F4] p-4 text-sm text-slate-700 leading-relaxed">
            <p className="font-medium text-[#18231F]">Privacy notice</p>
            <p className="mt-1 text-xs sm:text-sm text-slate-600">
              Camera and microphone stream only while this session is active.
              You decide when to save frames or create an audit.
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900"
            >
              {errorMessage}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <button
              type="button"
              disabled={phase === "connecting"}
              onClick={() => void startSession("camera")}
              className="flex-1 inline-flex items-center justify-center rounded-xl bg-[#143A2E] px-5 py-3 text-sm font-semibold text-white hover:bg-[#0F2D24] disabled:opacity-60 transition-colors min-h-[48px]"
            >
              {phase === "connecting" && feedMode === "camera"
                ? "Starting camera..."
                : "Start live inspection"}
            </button>

            <button
              type="button"
              disabled={phase === "connecting"}
              onClick={() => void startSession("demo")}
              className="flex-1 inline-flex items-center justify-center rounded-xl border border-[#E2E5DF] bg-white px-5 py-3 text-sm font-semibold text-[#143A2E] hover:bg-[#F7F7F4] disabled:opacity-60 transition-colors min-h-[48px]"
            >
              {phase === "connecting" && feedMode === "demo"
                ? "Connecting feed..."
                : "Stream HYD-001 demo feed"}
            </button>
          </div>
        </section>
      </div>
    );
  }

  // Active live inspection studio
  const visibleCaptions = captions.slice(-3);

  return (
    <div className="space-y-4">
      {/* Compact Session Context Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span className="font-mono font-semibold text-[#143A2E]">
              {propertyId}
            </span>
            <span>·</span>
            <span className="truncate">{activePropertyName}</span>
            <span className="rounded-full bg-[#143A2E]/10 px-2 py-0.5 text-[11px] font-semibold text-[#143A2E]">
              {activeLanguageLabel}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="active-room-select" className="sr-only">
            Active room
          </label>
          <select
            id="active-room-select"
            value={room}
            onChange={(e) => setRoom(e.target.value)}
            className="rounded-lg border border-[#E2E5DF] bg-white px-2.5 py-1.5 text-base sm:text-sm font-medium text-[#18231F] focus:border-[#143A2E] focus:outline-none min-h-[44px]"
          >
            {availableRooms.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowAddRoom((v) => !v)}
            className="rounded-lg border border-[#E2E5DF] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#143A2E] hover:bg-[#F7F7F4] min-h-[44px]"
          >
            + Room
          </button>
        </div>
      </div>

      {showAddRoom && (
        <div className="flex gap-2 rounded-xl border border-[#E2E5DF] bg-white p-2.5">
          <input
            type="text"
            value={newRoomInput}
            onChange={(e) => setNewRoomInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddCustomRoom();
              }
            }}
            placeholder="Add custom room (e.g. Balcony, Pooja Room, Terrace)"
            className="flex-1 min-w-0 rounded-lg border border-[#E2E5DF] bg-[#F7F7F4] px-3 py-1.5 text-base sm:text-sm focus:border-[#143A2E] focus:bg-white focus:outline-none min-h-[44px]"
          />
          <button
            type="button"
            onClick={handleAddCustomRoom}
            disabled={!newRoomInput.trim()}
            className="rounded-lg bg-[#143A2E] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0F2D24] disabled:opacity-50 min-h-[44px] shrink-0"
          >
            Add
          </button>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 flex items-center justify-between gap-3"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="font-semibold underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Split: Dark Viewfinder (left) + Evidence & SoR Rail (right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Viewfinder & Controls */}
        <section className="lg:col-span-7 space-y-3">
          <div className="rounded-2xl overflow-hidden bg-[#0E1613] border border-[#1E2E28] text-white">
            {/* Top Viewfinder Status Bar */}
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-[#111B17] border-b border-white/10">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${activityDotClass}`}
                />
                <span className="text-xs font-semibold tracking-normal">
                  {activityLabel}
                </span>
                <span className="text-white/30">·</span>
                <span className="text-xs text-white/75 truncate">{room}</span>
              </div>

              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${
                  executionMode === "live_gemini"
                    ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/30"
                    : "bg-amber-500/20 text-amber-200 border border-amber-400/30"
                }`}
              >
                {executionMode === "live_gemini"
                  ? "Live Gemini 4"
                  : "Fallback mode"}
              </span>
            </div>

            {/* Live Video / Demo Surface */}
            <div className="relative aspect-[4/3] sm:aspect-video w-full bg-black overflow-hidden">
              {feedMode === "camera" ? (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-full w-full object-cover"
                />
              ) : (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    ref={demoImgRef}
                    src={DEMO_FEED_URL}
                    alt="HYD-001 synthetic damp wall live demo feed"
                    crossOrigin="anonymous"
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute top-3 left-3 rounded-md bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white/90 border border-white/15">
                    HYD-001 demo feed · 1 FPS
                  </span>
                </>
              )}

              {shutterFlash && (
                <div className="pointer-events-none absolute inset-0 bg-white/50 transition-opacity" />
              )}
            </div>

            {/* Rolling Captions Bar */}
            <div className="px-3.5 py-3 bg-[#111B17] border-t border-white/10 min-h-[76px] flex flex-col justify-end gap-1.5">
              {visibleCaptions.length === 0 ? (
                <p className="text-xs text-white/60">
                  {statusMessage ||
                    (micActive
                      ? "Speak naturally to inspect this room, or type a question below."
                      : "Type a question below or capture a frame to begin.")}
                </p>
              ) : (
                visibleCaptions.map((entry) => (
                  <p
                    key={entry.id}
                    className="text-xs leading-relaxed text-white/90"
                  >
                    <span
                      className={`font-semibold mr-1.5 ${
                        entry.role === "assistant"
                          ? "text-emerald-300"
                          : "text-white/70"
                      }`}
                    >
                      {entry.role === "assistant" ? "Inspector:" : "You:"}
                    </span>
                    <span>{entry.text}</span>
                  </p>
                ))
              )}
              <div ref={captionsEndRef} />
            </div>
          </div>

          {/* Compact Control Bar (44px+ tap targets) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {feedMode === "camera" ? (
              <button
                type="button"
                onClick={() => void handleFlipCamera()}
                className="inline-flex items-center justify-center rounded-xl border border-[#E2E5DF] bg-white px-3 py-2.5 text-xs font-semibold text-[#18231F] hover:bg-[#F7F7F4] transition-colors min-h-[44px]"
              >
                Flip camera
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startSession("camera")}
                className="inline-flex items-center justify-center rounded-xl border border-[#E2E5DF] bg-white px-3 py-2.5 text-xs font-semibold text-[#18231F] hover:bg-[#F7F7F4] transition-colors min-h-[44px]"
              >
                Use camera
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleMute}
              disabled={!micActive}
              className={`inline-flex items-center justify-center rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors min-h-[44px] disabled:opacity-50 ${
                muted
                  ? "border-amber-300 bg-amber-50 text-amber-950"
                  : "border-[#E2E5DF] bg-white text-[#18231F] hover:bg-[#F7F7F4]"
              }`}
            >
              {muted ? "Unmute mic" : "Mute mic"}
            </button>

            <button
              type="button"
              onClick={handleManualCapture}
              className="inline-flex items-center justify-center rounded-xl bg-[#143A2E] px-3 py-2.5 text-xs font-semibold text-white hover:bg-[#0F2D24] transition-colors min-h-[44px]"
            >
              Capture & check
            </button>

            <button
              type="button"
              onClick={handleAddAnotherIssue}
              className="inline-flex items-center justify-center rounded-xl border border-[#143A2E] bg-emerald-50/70 px-3 py-2.5 text-xs font-semibold text-[#143A2E] hover:bg-emerald-100 transition-colors min-h-[44px]"
            >
              + Add issue
            </button>

            <button
              type="button"
              onClick={() => void handleEndSession()}
              className="col-span-2 sm:col-span-4 inline-flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 transition-colors min-h-[44px]"
            >
              End session
            </button>
          </div>

          {/* Optional Silent/Desktop Text Prompt Bar */}
          <form onSubmit={handleSendText} className="flex gap-2">
            <label htmlFor="live-text-prompt" className="sr-only">
              Ask inspector or check a rate
            </label>
            <input
              id="live-text-prompt"
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="Ask inspector or check a rate..."
              className="flex-1 min-w-0 rounded-xl border border-[#E2E5DF] bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#18231F] placeholder:text-slate-400 focus:border-[#143A2E] focus:outline-none min-h-[44px]"
            />
            <button
              type="submit"
              disabled={!textInput.trim()}
              className="inline-flex items-center justify-center rounded-xl bg-[#143A2E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0F2D24] disabled:opacity-50 transition-colors min-h-[44px] shrink-0"
            >
              Send
            </button>
          </form>

          {baselineHint && (
            <div className="rounded-xl border border-[#E2E5DF] bg-white px-4 py-3 text-xs text-slate-700">
              <span className="font-semibold text-[#143A2E]">
                Baseline context:{" "}
              </span>
              {baselineHint}
            </div>
          )}
        </section>

        {/* Live Evidence & SoR Rail */}
        <aside className="lg:col-span-5 space-y-4">
          {/* Captured Evidence */}
          <section className="rounded-2xl border border-[#E2E5DF] bg-white p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#143A2E]">
                Captured evidence
              </h2>
              <span className="rounded-full bg-[#F7F7F4] border border-[#E2E5DF] px-2.5 py-0.5 text-xs font-medium text-slate-700 tabular-nums">
                {evidenceItems.length}
              </span>
            </div>

            {evidenceItems.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#E2E5DF] px-3.5 py-5 text-center text-xs text-slate-500">
                Captured frames appear here during your walkthrough.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-0.5">
                {evidenceItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex gap-3 rounded-xl border border-[#E2E5DF] bg-[#F7F7F4]/60 p-2.5"
                  >
                    {item.image_url ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={item.image_url}
                        alt={`${item.room} — ${item.defect_type}`}
                        className="h-16 w-20 rounded-lg object-cover border border-[#E2E5DF] shrink-0"
                      />
                    ) : (
                      <div className="h-16 w-20 rounded-lg bg-[#E2E5DF]/60 shrink-0" />
                    )}

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-semibold text-[#18231F] truncate">
                          {item.room}
                        </span>
                        <SeverityPill severity={item.severity} />
                      </div>
                      <p className="text-xs text-slate-700 capitalize truncate">
                        {item.defect_type.replaceAll("_", " ")}
                      </p>
                      <div className="flex items-center gap-2 text-[11px]">
                        <span
                          className={`rounded-full px-2 py-0.5 font-medium ${
                            item.sharpness_ok
                              ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                              : "bg-amber-50 text-amber-900 border border-amber-300"
                          }`}
                        >
                          {item.sharpness_label ||
                            (item.sharpness_ok ? "Sharp" : "Blurry")}
                        </span>
                        <span className="text-slate-500 tabular-nums">
                          {item.captured_at}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Telangana SoR Benchmarks (Owner mode only — kept private in Caretaker mode) */}
          {!caretakerMode && (
            <section className="rounded-2xl border border-[#E2E5DF] bg-white p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#143A2E]">
                  Telangana SoR benchmarks
                </h2>
                <span className="rounded-full bg-[#F7F7F4] border border-[#E2E5DF] px-2.5 py-0.5 text-xs font-medium text-slate-700 tabular-nums">
                  {sorBenchmarks.length}
                </span>
              </div>

              {sorBenchmarks.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#E2E5DF] px-3.5 py-5 text-center text-xs text-slate-500">
                  Ask about any repair rate to see Telangana SoR bands.
                </p>
              ) : (
                <div className="space-y-2.5 max-h-64 overflow-y-auto pr-0.5">
                  {sorBenchmarks.map((b) => (
                    <div
                      key={b.id}
                      className="rounded-xl border border-[#E2E5DF] bg-[#F7F7F4]/60 p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-[#143A2E]">
                          {b.item_code}
                        </span>
                        <span className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5">
                          {b.record_status}
                        </span>
                      </div>
                      <p className="text-xs text-[#18231F] leading-snug">
                        {b.description}
                      </p>
                      <div className="flex items-baseline justify-between gap-2 pt-1 border-t border-[#E2E5DF]/70 tabular-nums">
                        <span className="text-sm font-semibold text-[#143A2E]">
                          {formatINRCompact(b.band_low)} –{" "}
                          {formatINRCompact(b.band_high)}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          per {b.unit}
                          {b.zone ? ` · ${b.zone}` : ""}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Finalize CTA */}
          <div className="rounded-2xl border border-[#E2E5DF] bg-white p-4 space-y-2.5">
            <button
              type="button"
              disabled={finalizing}
              onClick={handleFinalize}
              className="w-full inline-flex items-center justify-center rounded-xl bg-[#143A2E] px-5 py-3 text-sm font-semibold text-white hover:bg-[#0F2D24] disabled:opacity-60 transition-colors min-h-[48px]"
            >
              {caretakerMode
                ? finalizing
                  ? "Sending to owner..."
                  : "Finish & send to owner"
                : finalizing
                ? "Creating audit..."
                : "Finish & create audit"}
            </button>
            <p className="text-[11px] text-slate-500 text-center">
              {caretakerMode
                ? "Sends your captured room frames directly to the property owner."
                : "Converts captured frames and SoR checks into a saved property audit."}
              {modelName ? ` Model: ${modelName}.` : ""}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
