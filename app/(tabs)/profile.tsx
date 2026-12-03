import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, Linking, Pressable, Switch, View } from "react-native";

import { Avatar } from "@/components/Avatar";
import { AppText, Button, Card, Chip, ErrorBlock, LoadingBlock, Screen, useAsync } from "@/components/ui";
import { api } from "@/lib/api";
import { checkAndFetchUpdate, restartApp, runningVersionLabel } from "@/lib/appUpdate";
import { pickAndUploadAvatar } from "@/lib/avatar";
import { MONTHS } from "@/lib/constants";
import {
  checkInLocation,
  getLocationPermission,
  requestLocationPermission,
  type LocationPermission,
} from "@/lib/location";
import {
  isLiveShareActive,
  isOpenEndedShare,
  LIVE_SHARE_DURATIONS,
  LIVE_SHARE_UNTIL_OFF,
  startLiveShare,
  stopLiveShare,
} from "@/lib/liveLocation";
import {
  getPushStatus,
  openSystemSettings,
  registerPushToken,
  requestPushPermission,
  type PushStatus,
} from "@/lib/notifications";
import { getLocationChoice, setLocationChoice } from "@/lib/prefs";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";

function Row({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", minHeight: 40, alignItems: "center", gap: 12 }}>
      <AppText color="muted">{label}</AppText>
      <AppText variant="bodyStrong" style={{ flexShrink: 1, textAlign: "right" }}>{value}</AppText>
    </View>
  );
}

// Stored numbers are a mix of "0823795056" and "27823795056"; show 0xx either way.
function displayCell(raw?: string): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("27")) return "0" + digits.slice(2);
  return digits.startsWith("0") ? digits : "0" + digits;
}

export default function Profile() {
  const router = useRouter();
  const { theme, isDark, toggle } = useTheme();
  const { session, clearSession } = useSession();
  const waId = session?.waId ?? "";
  const profile = useAsync(() => api.getProfile(waId), [waId]);
  const p = profile.data;

  // Pick up changes made on the Edit screen when coming back.
  const reloadProfile = profile.reload;
  useFocusEffect(
    useCallback(() => {
      reloadProfile();
    }, [reloadProfile])
  );

  const [localAvatar, setLocalAvatar] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [push, setPush] = useState<PushStatus>("undetermined");
  const [locPerm, setLocPerm] = useState<LocationPermission>("undetermined");
  const [locChoice, setLocChoice] = useState<"yes" | "no" | null>(null);
  const [checking, setChecking] = useState(false);
  const [updateMsg, setUpdateMsg] = useState("");
  const [liveUntil, setLiveUntil] = useState<number | null>(null);
  const [liveBusy, setLiveBusy] = useState(false);
  const [livePickingMinutes, setLivePickingMinutes] = useState(false);
  const [liveMsg, setLiveMsg] = useState("");

  async function checkForUpdate() {
    if (checking) return;
    setChecking(true);
    setUpdateMsg("Checking...");
    const r = await checkAndFetchUpdate();
    setChecking(false);
    if (r.kind === "ready") {
      setUpdateMsg("Update downloaded. Restart to use it.");
      Alert.alert("Update ready", "A new version of the app has been downloaded. Restart now to use it?", [
        { text: "Later", style: "cancel" },
        { text: "Restart", onPress: restartApp },
      ]);
    } else if (r.kind === "latest") {
      setUpdateMsg("You are on the latest version.");
    } else if (r.kind === "unsupported") {
      setUpdateMsg("Updates are not available in this build.");
    } else {
      setUpdateMsg("Could not check. Check your internet and try again.");
    }
  }

  const loadPrefs = useCallback(async () => {
    setPush(await getPushStatus());
    setLocPerm(await getLocationPermission());
    setLocChoice(await getLocationChoice());
    const live = await isLiveShareActive();
    setLiveUntil(live.active ? live.until : null);
  }, []);
  useEffect(() => {
    loadPrefs();
  }, [loadPrefs]);

  const name = p?.fullName || session?.fullName || session?.firstName || "Member";
  const birthday = p?.birthDay && p?.birthMonth ? `${p.birthDay} ${MONTHS[p.birthMonth - 1]}` : null;

  async function signOut() {
    // An open-ended share must not keep tracking after the member signs out.
    await stopLiveShare(waId).catch(() => {});
    await clearSession();
    router.replace("/");
  }

  async function changePhoto() {
    if (uploading || !waId) return;
    setUploading(true);
    const res = await pickAndUploadAvatar(waId);
    setUploading(false);
    if (res.ok) {
      setLocalAvatar(res.localUri);
      profile.reload();
    } else if (res.reason === "failed") {
      Alert.alert("Couldn't update your photo", "Please check your connection and try again.");
    }
  }

  async function toggleNotifications() {
    if (push === "granted" || push === "denied") {
      // The OS owns this switch once the question has been answered.
      openSystemSettings();
      return;
    }
    const next = await requestPushPermission();
    setPush(next);
    if (next === "granted") await registerPushToken(waId);
  }

  async function toggleLocation(on: boolean) {
    if (!on) {
      await setLocationChoice("no");
      setLocChoice("no");
      return;
    }
    await setLocationChoice("yes");
    setLocChoice("yes");
    let perm = await getLocationPermission();
    if (perm !== "granted") perm = await requestLocationPermission();
    setLocPerm(perm);
    if (perm === "granted") await checkInLocation(waId, { force: true });
    else if (perm === "denied") openSystemSettings();
  }

  async function pickLiveDuration(minutes: number) {
    if (liveBusy || !waId) return;
    setLivePickingMinutes(false);
    setLiveBusy(true);
    setLiveMsg("Starting...");
    const res = await startLiveShare(waId, minutes);
    setLiveBusy(false);
    if (!res.ok) {
      setLiveMsg("");
      if (res.reason === "denied") {
        Alert.alert(
          "Location permission needed",
          "To share your live location, CTPMI needs location access. Enable it in system settings.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Open settings", onPress: openSystemSettings },
          ]
        );
      } else {
        Alert.alert("Couldn't start sharing", "Please check your connection and try again.");
      }
      return;
    }
    setLiveUntil(res.until);
    setLiveMsg(
      res.foregroundOnly
        ? "Sharing started, but only while the app is open — background access wasn't granted."
        : ""
    );
  }

  async function onToggleLive(on: boolean) {
    if (!on) {
      setLiveBusy(true);
      await stopLiveShare(waId);
      setLiveBusy(false);
      setLiveUntil(null);
      setLiveMsg("");
      return;
    }
    setLivePickingMinutes(true);
  }

  function liveUntilLabel(): string {
    if (!liveUntil) return "";
    const until = new Date(liveUntil);
    const time = until.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const now = new Date();
    const sameDay =
      until.getFullYear() === now.getFullYear() &&
      until.getMonth() === now.getMonth() &&
      until.getDate() === now.getDate();
    // A timed share can run past midnight: say "tomorrow" so it is unambiguous.
    return sameDay ? time : `tomorrow ${time}`;
  }

  function deleteAccount() {
    Alert.alert(
      "Delete account",
      "In-app deletion arrives with the new API. For now, send a deletion request to the church office on WhatsApp and we will remove your data.",
      [
        { text: "Open WhatsApp", onPress: () => Linking.openURL("https://wa.me/27834834334") },
        { text: "Cancel", style: "cancel" },
      ]
    );
  }

  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginRight: 52 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change profile picture"
          onPress={changePhoto}
          style={{ opacity: uploading ? 0.6 : 1 }}
        >
          <Avatar uri={localAvatar ?? p?.avatarUrl} name={name} size={72} />
          <View
            style={{
              position: "absolute",
              right: -2,
              bottom: -2,
              minWidth: 26,
              height: 26,
              borderRadius: 13,
              paddingHorizontal: 6,
              backgroundColor: theme.gold,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <AppText variant="small" color="onAccent" style={{ lineHeight: 16 }}>{uploading ? "…" : "✎"}</AppText>
          </View>
        </Pressable>
        <View style={{ flex: 1 }}>
          <AppText variant="h2" numberOfLines={1}>{name}</AppText>
          <AppText color="muted" numberOfLines={1}>{p?.zone || session?.zone || "Zone not set"}</AppText>
        </View>
      </View>

      {profile.loading && <LoadingBlock label="Loading your profile" />}
      {profile.error && <ErrorBlock message="Couldn't load your profile." onRetry={profile.reload} />}

      {p?.found && (
        <Card>
          <Row label="Cell number" value={displayCell(p.cellNumber)} />
          <Row label="Email" value={p.email} />
          <Row label="Birthday" value={birthday} />
          <Row label="CTPMI member" value={p.isCtpmiMember === undefined ? null : p.isCtpmiMember ? "Yes" : "No"} />
          <Button label="Edit my details" kind="ghost" onPress={() => router.push("/edit-profile")} style={{ marginTop: 6 }} />
        </Card>
      )}

      <Card style={{ gap: 14 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong">Notifications</AppText>
            <AppText variant="small" color="muted">
              {push === "granted" ? "On. Change in system settings." : push === "denied" ? "Off in system settings." : "Church updates and reminders."}
            </AppText>
          </View>
          <Switch
            accessibilityLabel="Notifications"
            value={push === "granted"}
            onValueChange={toggleNotifications}
            trackColor={{ true: theme.teal, false: theme.line }}
            thumbColor="#ffffff"
          />
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong">Share where I log in from</AppText>
            <AppText variant="small" color="muted">
              Your suburb and online status, only while the app is open. Never in the background.
            </AppText>
          </View>
          <Switch
            accessibilityLabel="Share where I log in from"
            value={locChoice === "yes" && locPerm === "granted"}
            onValueChange={toggleLocation}
            trackColor={{ true: theme.teal, false: theme.line }}
            thumbColor="#ffffff"
          />
        </View>
      </Card>

      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong">Share live location</AppText>
            <AppText variant="small" color="muted">
              {liveUntil
                ? `${isOpenEndedShare(liveUntil) ? "Sharing until you turn it off" : `Sharing until ${liveUntilLabel()}`}. Tracks in the background for transport coordination.`
                : "Turn on when you need the church to coordinate a lift or pickup. You choose how long, and can stop anytime."}
            </AppText>
          </View>
          <Switch
            accessibilityLabel="Share live location"
            value={!!liveUntil}
            disabled={liveBusy}
            onValueChange={onToggleLive}
            trackColor={{ true: theme.teal, false: theme.line }}
            thumbColor="#ffffff"
          />
        </View>
        {livePickingMinutes && (
          <View style={{ gap: 8 }}>
            <AppText variant="small" color="muted">Share for how long?</AppText>
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
              {LIVE_SHARE_DURATIONS.map((m) => (
                <Chip
                  key={m}
                  label={m === LIVE_SHARE_UNTIL_OFF ? "Until I turn off" : m < 120 ? `${m} min` : `${m / 60} hr`}
                  onPress={() => pickLiveDuration(m)}
                />
              ))}
              <Chip label="Cancel" onPress={() => setLivePickingMinutes(false)} />
            </View>
          </View>
        )}
        {!!liveMsg && <AppText variant="small" color="muted">{liveMsg}</AppText>}
      </Card>

      <Card style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <AppText variant="bodyStrong">Light mode</AppText>
        <Switch
          accessibilityLabel="Light mode"
          value={!isDark}
          onValueChange={toggle}
          trackColor={{ true: theme.teal, false: theme.line }}
          thumbColor="#ffffff"
        />
      </Card>

      <Card style={{ gap: 8 }}>
        <AppText variant="bodyStrong">App updates</AppText>
        <AppText variant="small" color="muted">
          The app updates itself when you open it. If something looks out of date, check here. Version: {runningVersionLabel()}
        </AppText>
        <Button label="Check for updates" kind="ghost" loading={checking} onPress={checkForUpdate} />
        {!!updateMsg && <AppText variant="small" color="muted">{updateMsg}</AppText>}
      </Card>

      <Button label="Give" kind="gold" onPress={() => router.push("/(tabs)/give")} />
      <Button label="Sign out" kind="ghost" onPress={signOut} />
      <Button label="Delete account" kind="danger" onPress={deleteAccount} />
    </Screen>
  );
}
