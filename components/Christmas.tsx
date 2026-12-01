import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { fonts, useTheme } from "@/lib/theme";

const BULBS = ["#ff4d4d", "#ffd24d", "#4dff88", "#4db8ff"];

// Fixed positions so the snow looks the same on every launch.
const FLAKES = Array.from({ length: 22 }, (_, i) => ({
  x: (i * 37 + 11) % 100,
  size: 3 + (i % 4),
  dur: 7000 + ((i * 911) % 6000),
  delay: (i * 653) % 7000,
  drift: ((i % 5) - 2) * 12,
}));

function Bulb({ index }: { index: number }) {
  const o = useSharedValue(1);
  const still = useReducedMotion();
  useEffect(() => {
    if (still) return;
    o.value = withDelay(
      (index % 4) * 260,
      withRepeat(withSequence(withTiming(0.3, { duration: 600 }), withTiming(1, { duration: 600 })), -1)
    );
  }, [o, index, still]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  const color = BULBS[index % BULBS.length];
  return (
    <Animated.View style={[{ alignItems: "center", marginTop: index % 2 ? 4 : 0 }, style]}>
      <View style={{ width: 3, height: 3, backgroundColor: "#2c5a3f" }} />
      <View style={{ width: 7, height: 10, borderRadius: 4, backgroundColor: color }} />
    </Animated.View>
  );
}

function Flake({ f, width, height }: { f: (typeof FLAKES)[number]; width: number; height: number }) {
  const { isDark } = useTheme();
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(f.delay, withRepeat(withTiming(1, { duration: f.dur, easing: Easing.linear }), -1));
  }, [p, f]);
  const style = useAnimatedStyle(() => ({
    opacity: p.value === 0 ? 0 : 0.65,
    transform: [{ translateY: p.value * (height + 20) }, { translateX: p.value * f.drift }],
  }));
  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          top: -10,
          left: (f.x / 100) * width,
          width: f.size,
          height: f.size,
          borderRadius: f.size,
          backgroundColor: isDark ? "#ffffff" : "#8fb5c9",
        },
        style,
      ]}
    />
  );
}

const VERSE =
  "⭐🎄 “Today in the town of David a Savior has been born to you; he is the Messiah, the Lord.” — Luke 2:11 ✨👑🕊️🎁";

// Scrolls right to left at a steady reading speed.
function VerseBanner({ top, width }: { top: number; width: number }) {
  const [textWidth, setTextWidth] = useState(0);
  const p = useSharedValue(0);
  useEffect(() => {
    if (!textWidth) return;
    p.value = 0;
    p.value = withRepeat(
      withTiming(1, { duration: ((width + textWidth) / 55) * 1000, easing: Easing.linear }),
      -1
    );
  }, [p, textWidth, width]);
  const style = useAnimatedStyle(() => ({
    opacity: textWidth ? 1 : 0,
    transform: [{ translateX: width - p.value * (width + textWidth) }],
  }));
  return (
    <Animated.View style={[{ position: "absolute", top, left: 0, width: 1600, flexDirection: "row" }, style]}>
      <View
        onLayout={(e) => setTextWidth(e.nativeEvent.layout.width)}
        style={{
          paddingVertical: 6,
          paddingHorizontal: 14,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: "rgba(242,213,138,0.55)",
          backgroundColor: "rgba(7,23,15,0.9)",
        }}
      >
        <Text numberOfLines={1} style={{ color: "#f2d58a", fontSize: 14 }}>
          {VERSE}
        </Text>
      </View>
    </Animated.View>
  );
}

/** Twinkling lights, falling snow and a scrolling verse. Never blocks touches. */
export function ChristmasOverlay({ top }: { top: number }) {
  const { width, height } = useWindowDimensions();
  const still = useReducedMotion();
  const bulbs = useMemo(() => Array.from({ length: Math.ceil(width / 28) }, (_, i) => i), [width]);
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}
    >
      <View style={{ position: "absolute", top: Math.max(top - 4, 0), left: 0, right: 0, height: 1, backgroundColor: "#2c5a3f" }} />
      <View style={{ position: "absolute", top: Math.max(top - 4, 0), left: 0, right: 0, flexDirection: "row", justifyContent: "space-around" }}>
        {bulbs.map((i) => (
          <Bulb key={i} index={i} />
        ))}
      </View>
      {!still && (
        <>
          {FLAKES.map((f, i) => (
            <Flake key={i} f={f} width={width} height={height} />
          ))}
          <VerseBanner top={top + 16} width={width} />
        </>
      )}
    </View>
  );
}

export function ChristmasGreeting() {
  const { theme } = useTheme();
  return (
    <Text style={{ fontFamily: fonts.display, fontSize: 18, textAlign: "center", color: theme.goldText }}>
      🎄 Merry Christmas 🎄
    </Text>
  );
}
