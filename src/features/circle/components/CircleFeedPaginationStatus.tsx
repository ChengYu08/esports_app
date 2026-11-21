import { StyleSheet, Text, View } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";

const TAB_CONTENT_HEIGHT = 58;

type CircleFeedPaginationStatusProps = {
  bottomInset: number;
  failed: boolean;
  hasMore: boolean;
  pageCount: number;
  onRetry: () => void;
};

export function CircleFeedPaginationStatus({
  bottomInset,
  failed,
  hasMore,
  pageCount,
  onRetry,
}: CircleFeedPaginationStatusProps) {
  const positionStyle = { bottom: bottomInset + TAB_CONTENT_HEIGHT + 12 };

  if (failed) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={onRetry}
        style={[styles.notice, positionStyle]}
      >
        <Text style={styles.text}>加载失败，轻触重试</Text>
      </Pressable>
    );
  }

  if (!hasMore && pageCount > 1) {
    return (
      <View pointerEvents="none" style={[styles.notice, positionStyle]}>
        <Text style={styles.text}>暂时刷到底了</Text>
      </View>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  notice: {
    position: "absolute",
    alignSelf: "center",
    zIndex: 2,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: "rgba(24, 24, 27, 0.78)",
  },
  text: {
    color: "rgba(255, 255, 255, 0.88)",
    fontSize: 12,
    lineHeight: 18,
  },
});
