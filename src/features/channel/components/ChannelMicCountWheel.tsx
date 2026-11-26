import { useMemo, useRef, useState } from "react";
import { Animated, Pressable, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";

const ITEM_HEIGHT = 48;

type Props = { values: number[]; initial: number; selected: number; onChange: (value: number) => void };

/** 麦位数量滚轮：中间一行是选中项，滚动时两侧逐渐缩小并倾斜。 */
export function ChannelMicCountWheel({ values, initial, selected, onChange }: Props) {
  const initialIndex = Math.max(0, values.indexOf(initial));
  const [scrollY] = useState(() => new Animated.Value(initialIndex * ITEM_HEIGHT));
  const scrollRef = useRef<ScrollView>(null);
  const initialOffset = useMemo(() => ({ x: 0, y: initialIndex * ITEM_HEIGHT }), [initialIndex]);
  return (
    <View style={styles.wheel}>
      <View pointerEvents="none" style={styles.selection} />
      <Animated.ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM_HEIGHT}
        decelerationRate="fast"
        bounces={false}
        contentOffset={initialOffset}
        contentContainerStyle={styles.content}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          useNativeDriver: true,
          listener: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
            const index = Math.max(0, Math.min(values.length - 1, Math.round(event.nativeEvent.contentOffset.y / ITEM_HEIGHT)));
            if (values[index] !== selected) {
              onChange(values[index]);
            }
          },
        })}
      >
        {values.map((value, index) => {
          const range = [(index - 2) * ITEM_HEIGHT, (index - 1) * ITEM_HEIGHT, index * ITEM_HEIGHT, (index + 1) * ITEM_HEIGHT, (index + 2) * ITEM_HEIGHT];
          return <Animated.View key={value} style={[styles.item, { opacity: scrollY.interpolate({ inputRange: range, outputRange: [0.15, 0.55, 1, 0.55, 0.15], extrapolate: "clamp" }), transform: [{ perspective: 300 }, { rotateX: scrollY.interpolate({ inputRange: range, outputRange: ["60deg", "35deg", "0deg", "-35deg", "-60deg"], extrapolate: "clamp" }) }, { scale: scrollY.interpolate({ inputRange: range, outputRange: [0.75, 0.86, 1, 0.86, 0.75], extrapolate: "clamp" }) }] }]}><Pressable accessibilityRole="radio" accessibilityState={{ checked: selected === value }} onPress={() => { scrollRef.current?.scrollTo({ y: index * ITEM_HEIGHT, animated: true }); }} style={styles.press}><Text style={[styles.text, selected === value && styles.active]}>{value}</Text></Pressable></Animated.View>;
        })}
      </Animated.ScrollView>
    </View>
  );
}
const styles = StyleSheet.create({ wheel: { height: 144, overflow: "hidden" }, content: { paddingVertical: 48 }, selection: { position: "absolute", left: 0, right: 0, top: 48, height: 48, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: "#E9E9EB" }, item: { height: ITEM_HEIGHT }, press: { flex: 1, alignItems: "center", justifyContent: "center" }, text: { fontSize: 14, lineHeight: 22, color: "#979799" }, active: { fontSize: 16, lineHeight: 24, fontWeight: "500", color: "#0D0D0F" } });
