import { ChristmasGreeting } from "@/components/Christmas";
import { isXmas } from "@/lib/xmas";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Linking, Pressable, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import { ImageViewer } from "@/components/ImageViewer";
import { AppText, Button, Card, ErrorBlock, LOGO, LoadingBlock, Screen, useAsync } from "@/components/ui";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default function Today() {
  const router = useRouter();
  const { theme } = useTheme();
  const { session } = useSession();
  const waId = session?.waId ?? "";

  const verse = useAsync(() => api.getVerse(waId), [waId]);
  const quiz = useAsync(() => api.getQuizToday(waId), [waId]);
  const news = useAsync(() => api.getLatest(), []);

  const [devoOpen, setDevoOpen] = useState(false);
  const [flyerOpen, setFlyerOpen] = useState(false);
  const [flyerRatio, setFlyerRatio] = useState<number | null>(null);

  const v = verse.data;
  const q = quiz.data;
  const n = news.data;
  const today = new Date().toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long" });

  return (
    <Screen bell>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginRight: 104 }}>
        <Image source={LOGO} style={{ width: 44, height: 44, borderRadius: 22 }} accessibilityLabel="CTPMI logo" />
        <View style={{ flex: 1 }}>
          <AppText variant="small" color="muted">{today}</AppText>
          <AppText variant="h2" numberOfLines={1}>
            {greeting()}, {session?.firstName || "friend"}
          </AppText>
        </View>
      </View>
      {isXmas() && <ChristmasGreeting />}

      <Card style={{ backgroundColor: theme.teal, borderColor: theme.teal, gap: 10 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
          <AppText variant="h2" color="onAccent">Bible Quiz</AppText>
          {q && <AppText variant="bodyStrong" color="onAccent">{q.tierName}</AppText>}
        </View>
        <AppText variant="small" color="onAccent">
          {q?.alreadyPlayed
            ? `You've played today: ${q.totalCorrect} correct across ${q.totalPlayed} quizzes. See you tomorrow!`
            : q
            ? `${q.questions.length} questions today · answer fast for bonus points`
            : "Checking today's quiz…"}
        </AppText>
        {!q?.alreadyPlayed && (
          <Button label="Start today's quiz" onPress={() => router.push("/(tabs)/quiz")} style={{ marginTop: 4 }} />
        )}
      </Card>

      {!!v?.title && !!v.body?.length && (
        <Card>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: devoOpen }}
            onPress={() => setDevoOpen((o) => !o)}
            style={{ minHeight: 44 }}
          >
            <AppText variant="label">Today&apos;s devotional</AppText>
            <AppText variant="h3" style={{ marginTop: 4 }}>{v.title}</AppText>
            {!!v.readMinutes && <AppText variant="small" color="muted">{v.readMinutes} min read</AppText>}
          </Pressable>
          {devoOpen && (
            <Animated.View entering={FadeIn.duration(350)} style={{ gap: 10, marginTop: 12 }}>
              {v.body!.map((p, i) => (
                <AppText key={i} color="muted">{p}</AppText>
              ))}
              {!!v.prayer && <AppText variant="bodyStrong">{v.prayer}</AppText>}
            </Animated.View>
          )}
        </Card>
      )}

      {n?.active && !!n.imageUrl && (
        <Card style={{ padding: 0, overflow: "hidden" }}>
          <Pressable accessibilityRole="imagebutton" accessibilityLabel={`${n.title ?? "Latest news"}. Tap to enlarge`} onPress={() => setFlyerOpen(true)}>
            <Image
              source={{ uri: n.imageUrl }}
              style={{ width: "100%", aspectRatio: flyerRatio ?? 16 / 9 }}
              contentFit="contain"
              onLoad={(e) => {
                const { width, height } = e.source;
                if (width && height) setFlyerRatio(width / height);
              }}
              accessibilityLabel={n.title ?? "Latest news"}
            />
          </Pressable>
          <ImageViewer uri={n.imageUrl} visible={flyerOpen} onClose={() => setFlyerOpen(false)} label={n.title ?? "Latest news"} />
          <View style={{ padding: 16, gap: 6 }}>
            <AppText variant="label">Latest news</AppText>
            <AppText variant="small" color="muted">Tap the picture to see it in full</AppText>
            <AppText variant="h3">{n.title ?? "From the church office"}</AppText>
            {!!n.caption && <AppText color="muted">{n.caption}</AppText>}
            {!!n.linkUrl && /^https?:/i.test(n.linkUrl) && (
              <Button label={n.linkLabel ?? "Learn more"} kind="ghost" onPress={() => Linking.openURL(n.linkUrl!)} style={{ marginTop: 6 }} />
            )}
          </View>
        </Card>
      )}
    </Screen>
  );
}
