import * as Location from "expo-location";
import { useEffect } from "react";
import { Alert, AppState, Platform } from "react-native";

import { api } from "@/lib/api";
import { getLocationPermission } from "@/lib/location";
import {
  getLocationChoice,
  getPresenceNoticeShown,
  setLocationChoice,
  setPresenceNoticeShown,
} from "@/lib/prefs";

const supported = Platform.OS === "ios" || Platform.OS === "android";
// Heartbeat every minute while the app is open, so "online now" in the portal
// tracks real usage within about a minute.
const BEAT_MS = 60 * 1000;
// Reverse-geocoding is the slow, rate-limited part, so reuse the last place name
// for a few minutes unless the member has moved.
const PLACE_TTL_MS = 10 * 60 * 1000;
const MOVED_KM = 0.5;

let cachedPlace: { suburb: string | null; city: string | null; lat: number; lng: number; at: number } | null = null;

function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

async function beat(waId: string): Promise<void> {
  try {
    if ((await getLocationChoice()) !== "yes") return;
    if ((await getLocationPermission()) !== "granted") return;
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low });
    const here = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    if (!cachedPlace || Date.now() - cachedPlace.at > PLACE_TTL_MS || distanceKm(cachedPlace, here) > MOVED_KM) {
      let place: Location.LocationGeocodedAddress | undefined;
      try {
        [place] = await Location.reverseGeocodeAsync(pos.coords);
      } catch {
        // Best-effort: presence is still useful without a place name.
      }
      cachedPlace = {
        suburb: place?.district ?? place?.subregion ?? null,
        city: place?.city ?? place?.subregion ?? null,
        ...here,
        at: Date.now(),
      };
    }
    await api.sendPresence({
      wa_id: waId,
      suburb: cachedPlace.suburb,
      city: cachedPlace.city,
    });
  } catch {
    // Offline or no fix: try again on the next beat.
  }
}

/**
 * While the app is open and on screen, tell the church "this member is online"
 * every few minutes (suburb only, no coordinates). Stops the moment the app goes
 * to the background. Only runs for members who allowed location sharing.
 */
export function usePresence(waId: string) {
  useEffect(() => {
    if (!supported || !waId) return;
    let timer: ReturnType<typeof setInterval> | null = null;

    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    const start = () => {
      stop();
      void beat(waId);
      timer = setInterval(() => void beat(waId), BEAT_MS);
    };

    // One-time heads-up for members who agreed to location before this existed.
    (async () => {
      if ((await getLocationChoice()) === "yes" && !(await getPresenceNoticeShown())) {
        await setPresenceNoticeShown();
        Alert.alert(
          "Update to location sharing",
          "While the app is open, church leadership can now also see that you are online, and your suburb. Nothing is tracked when the app is closed.",
          [
            { text: "Turn off", style: "destructive", onPress: () => void setLocationChoice("no") },
            { text: "OK" },
          ]
        );
      }
    })();

    if (AppState.currentState === "active") start();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") start();
      else stop();
    });
    return () => {
      sub.remove();
      stop();
    };
  }, [waId]);
}
