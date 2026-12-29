import type { OwnerProfile } from "@/types/audit";

export const OWNER_STORAGE_KEY = "gharaudit_owner_v1";
export const OWNER_CHANGED_EVENT = "gharaudit:owner-changed";

export const DEMO_OWNER: OwnerProfile = {
  owner_id: "demo-owner",
  name: "Demo Owner (NRI)",
  email: "demo@gharaudit.ai",
  is_demo: true,
};

export function getStoredOwner(): OwnerProfile {
  if (typeof window === "undefined") {
    return DEMO_OWNER;
  }
  try {
    const raw = window.localStorage.getItem(OWNER_STORAGE_KEY);
    if (!raw) return DEMO_OWNER;
    const parsed = JSON.parse(raw) as Partial<OwnerProfile> | null;
    if (
      parsed &&
      typeof parsed.owner_id === "string" &&
      parsed.owner_id.trim().length > 0
    ) {
      return {
        owner_id: parsed.owner_id.trim(),
        name:
          typeof parsed.name === "string" && parsed.name.trim()
            ? parsed.name.trim()
            : DEMO_OWNER.name,
        email:
          typeof parsed.email === "string" && parsed.email.trim()
            ? parsed.email.trim()
            : DEMO_OWNER.email,
        is_demo: Boolean(parsed.is_demo),
      };
    }
  } catch {
    // Ignore corrupted storage and fall back to Demo Owner
  }
  return DEMO_OWNER;
}

export function setStoredOwner(owner: OwnerProfile): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(OWNER_STORAGE_KEY, JSON.stringify(owner));
    window.dispatchEvent(new CustomEvent(OWNER_CHANGED_EVENT, { detail: owner }));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetToDemoOwner(): OwnerProfile {
  setStoredOwner(DEMO_OWNER);
  return DEMO_OWNER;
}
