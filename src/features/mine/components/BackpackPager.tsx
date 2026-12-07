import { useRef, type ReactNode } from "react";
import { View } from "react-native";
import PagerView from "react-native-pager-view";
import Animated, { useEvent, useSharedValue } from "react-native-reanimated";

import { BackpackTabs } from "./BackpackTabs";

const AnimatedPager = Animated.createAnimatedComponent(PagerView);

export function BackpackPager<T extends string>({ options, value, onChange, renderPage, scrollEnabled = true }: {
  options: readonly { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
  renderPage: (key: T) => ReactNode;
  scrollEnabled?: boolean;
}) {
  const pager = useRef<PagerView>(null);
  const initialIndex = Math.max(0, options.findIndex((option) => option.key === value));
  const progress = useSharedValue(initialIndex);
  const onPageScroll = useEvent<{ eventName: string; position: number; offset: number }>((event) => {
    "worklet";
    if (event.eventName.endsWith("onPageScroll")) {
      progress.value = event.position + event.offset;
    }
  }, ["onPageScroll"]);
  return (
    <>
      <BackpackTabs options={options} value={value} progress={progress} onChange={(key) => {
        if (!scrollEnabled) {
          return;
        }
        const index = options.findIndex((option) => option.key === key);
        if (index >= 0) {
          pager.current?.setPage(index);
        }
      }} />
      <AnimatedPager ref={pager} style={{ flex: 1 }} initialPage={initialIndex} scrollEnabled={scrollEnabled} onPageScroll={onPageScroll as unknown as NonNullable<React.ComponentProps<typeof PagerView>["onPageScroll"]>} onPageSelected={(event) => {
        const option = options[event.nativeEvent.position];
        if (option) {
          onChange(option.key);
        }
      }}>
        {options.map((option) => <View key={option.key} style={{ flex: 1 }} collapsable={false}>{option.key === value ? renderPage(option.key) : null}</View>)}
      </AnimatedPager>
    </>
  );
}
