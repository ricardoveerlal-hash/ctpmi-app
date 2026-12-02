import AsyncStorage from "@react-native-async-storage/async-storage";

// Local, per-device choices. Nothing here leaves the phone.
const K = {
  pushAsked: "ctpmi_push_asked",
  locationChoice: "ctpmi_location_choice", // "yes" | "no"
  locationLastAt: "ctpmi_location_last_at",
  locationLastPos: "ctpmi_location_last_pos", // "lat,lng" of the last logged check-in
  presenceNotice: "ctpmi_presence_notice",
  liveShareId: "ctpmi_live_share_id",
  liveShareUntil: "ctpmi_live_share_until", // epoch ms the current live share expires at
  liveShareWaId: "ctpmi_live_share_wa_id", // background task has no React context, so this is read from storage
} as const;

export type LocationChoice = "yes" | "no" | null;

export async function getPushAsked(): Promise<boolean> {
  return (await AsyncStorage.getItem(K.pushAsked).catch(() => null)) === "1";
}
export async function setPushAsked(): Promise<void> {
  await AsyncStorage.setItem(K.pushAsked, "1").catch(() => {});
}

export async function getLocationChoice(): Promise<LocationChoice> {
  const v = await AsyncStorage.getItem(K.locationChoice).catch(() => null);
  return v === "yes" || v === "no" ? v : null;
}
export async function setLocationChoice(v: "yes" | "no"): Promise<void> {
  await AsyncStorage.setItem(K.locationChoice, v).catch(() => {});
}

export async function getLocationLastAt(): Promise<number> {
  const v = await AsyncStorage.getItem(K.locationLastAt).catch(() => null);
  return v ? Number(v) || 0 : 0;
}
export async function setLocationLastAt(ms: number): Promise<void> {
  await AsyncStorage.setItem(K.locationLastAt, String(ms)).catch(() => {});
}

export async function getLocationLastPos(): Promise<{ lat: number; lng: number } | null> {
  const v = await AsyncStorage.getItem(K.locationLastPos).catch(() => null);
  if (!v) return null;
  const [lat, lng] = v.split(",").map(Number);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}
export async function setLocationLastPos(lat: number, lng: number): Promise<void> {
  await AsyncStorage.setItem(K.locationLastPos, `${lat},${lng}`).catch(() => {});
}

export async function getPresenceNoticeShown(): Promise<boolean> {
  return (await AsyncStorage.getItem(K.presenceNotice).catch(() => null)) === "1";
}
export async function setPresenceNoticeShown(): Promise<void> {
  await AsyncStorage.setItem(K.presenceNotice, "1").catch(() => {});
}

// Live location share: a member-initiated, time-boxed share for transport
// coordination. Separate from the always-foreground suburb check-in above.
export async function getLiveShare(): Promise<{ id: string; until: number; waId: string } | null> {
  const [id, until, waId] = await Promise.all([
    AsyncStorage.getItem(K.liveShareId).catch(() => null),
    AsyncStorage.getItem(K.liveShareUntil).catch(() => null),
    AsyncStorage.getItem(K.liveShareWaId).catch(() => null),
  ]);
  const untilMs = until ? Number(until) || 0 : 0;
  return id && untilMs && waId ? { id, until: untilMs, waId } : null;
}
export async function setLiveShare(id: string, until: number, waId: string): Promise<void> {
  await Promise.all([
    AsyncStorage.setItem(K.liveShareId, id).catch(() => {}),
    AsyncStorage.setItem(K.liveShareUntil, String(until)).catch(() => {}),
    AsyncStorage.setItem(K.liveShareWaId, waId).catch(() => {}),
  ]);
}
export async function clearLiveShare(): Promise<void> {
  await Promise.all([
    AsyncStorage.removeItem(K.liveShareId).catch(() => {}),
    AsyncStorage.removeItem(K.liveShareUntil).catch(() => {}),
    AsyncStorage.removeItem(K.liveShareWaId).catch(() => {}),
  ]);
}
