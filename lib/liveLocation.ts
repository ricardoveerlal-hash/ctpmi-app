import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";

import { api } from "@/lib/api";
import { clearLiveShare, getLiveShare, setLiveShare } from "@/lib/prefs";

const supported = Platform.OS === "ios" || Platform.OS === "android";
const TASK_NAME = "ctpmi-live-location-task";

export type LiveSharePermission = "granted" | "foreground-only" | "denied" | "unsupported";

// Minutes a member can choose. 0 means "until I turn off": the share has no
// time limit (the server returns an expiry years away).
export const LIVE_SHARE_UNTIL_OFF = 0;
export const LIVE_SHARE_DURATIONS = [60, 120, 240, LIVE_SHARE_UNTIL_OFF] as const;

export function isOpenEndedShare(until: number): boolean {
  return until - Date.now() > 365 * 24 * 60 * 60 * 1000;
}

async function stopLocationTask(): Promise<void> {
  try {
    if (await Location.hasStartedLocationUpdatesAsync(TASK_NAME)) {
      await Location.stopLocationUpdatesAsync(TASK_NAME);
    }
  } catch {
    // Already stopped, or the task was never registered on this launch.
  }
}

// Defined at module scope so it is re-registered every time the app (or its
// background JS context) starts, which expo-task-manager requires in order
// to deliver updates while the app is backgrounded or not running.
TaskManager.defineTask(TASK_NAME, async ({ data, error }) => {
  if (error) return;
  const share = await getLiveShare();
  if (!share) {
    await stopLocationTask();
    return;
  }
  if (Date.now() > share.until) {
    await stopLocationTask();
    await api.stopLiveShare({ wa_id: share.waId, shareId: share.id }).catch(() => {});
    await clearLiveShare();
    return;
  }
  const locations = (data as { locations?: Location.LocationObject[] } | undefined)?.locations;
  const last = locations && locations[locations.length - 1];
  if (!last) return;
  try {
    const res = await api.sendLiveSharePing({
      wa_id: share.waId,
      shareId: share.id,
      latitude: last.coords.latitude,
      longitude: last.coords.longitude,
      capturedAt: new Date(last.timestamp).toISOString(),
    });
    if (res?.stopped) {
      await stopLocationTask();
      await clearLiveShare();
    }
  } catch {
    // Offline: the next ping, or the local expiry check above, will catch up.
  }
});

async function startLocationTask(): Promise<void> {
  await Location.startLocationUpdatesAsync(TASK_NAME, {
    accuracy: Location.Accuracy.Balanced,
    timeInterval: 60 * 1000,
    distanceInterval: 50,
    foregroundService: {
      notificationTitle: "CTPMI",
      notificationBody: "Sharing your live location with the church for transport coordination",
    },
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
  });
}

export async function getLiveSharePermission(): Promise<LiveSharePermission> {
  if (!supported) return "unsupported";
  try {
    const fg = await Location.getForegroundPermissionsAsync();
    if (fg.status !== "granted") return "denied";
    const bg = await Location.getBackgroundPermissionsAsync();
    return bg.status === "granted" ? "granted" : "foreground-only";
  } catch {
    return "unsupported";
  }
}

export async function requestLiveSharePermission(): Promise<LiveSharePermission> {
  if (!supported) return "unsupported";
  try {
    const fg = await Location.requestForegroundPermissionsAsync();
    if (fg.status !== "granted") return "denied";
    const bg = await Location.requestBackgroundPermissionsAsync();
    return bg.status === "granted" ? "granted" : "foreground-only";
  } catch {
    return "unsupported";
  }
}

export async function isLiveShareActive(): Promise<{ active: boolean; until: number | null }> {
  const share = await getLiveShare();
  if (!share) return { active: false, until: null };
  if (Date.now() > share.until) {
    await stopLiveShare(share.waId);
    return { active: false, until: null };
  }
  // A reboot or force-stop ends the OS task while the share is still on.
  try {
    if (supported && !(await Location.hasStartedLocationUpdatesAsync(TASK_NAME))) await startLocationTask();
  } catch {
    // Permission was removed or the OS refused; try again on the next open.
  }
  return { active: true, until: share.until };
}

/**
 * Starts a member-chosen, live location share for transport
 * coordination. Degrades to foreground-only tracking (stops the moment the
 * app is backgrounded) if background permission isn't granted.
 */
export async function startLiveShare(
  waId: string,
  minutes: number
): Promise<{ ok: true; until: number; foregroundOnly: boolean } | { ok: false; reason: LiveSharePermission }> {
  if (!supported || !waId) return { ok: false, reason: "unsupported" };
  const perm = await requestLiveSharePermission();
  if (perm === "denied" || perm === "unsupported") return { ok: false, reason: perm };

  const res = await api.startLiveShare({ wa_id: waId, minutes });
  const until = Date.parse(res.expiresAt) || Date.now() + (minutes || 60) * 60 * 1000;
  await setLiveShare(res.shareId, until, waId);

  await stopLocationTask();
  await startLocationTask();

  return { ok: true, until, foregroundOnly: perm === "foreground-only" };
}

export async function stopLiveShare(waId: string): Promise<void> {
  const share = await getLiveShare();
  await stopLocationTask();
  if (share) {
    await api.stopLiveShare({ wa_id: waId, shareId: share.id }).catch(() => {});
  }
  await clearLiveShare();
}
