import {
  Flag24Regular,
  PersonProhibited24Regular,
} from "@fluentui/react-native-icons";
import { useEffect, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";

import { BottomSheet } from "@/shared/ui/BottomSheet";

type ProfileActionsSheetProps = {
  visible: boolean;
  bottomInset: number;
  isBlacklisted: boolean;
  onClose: () => void;
  onReportRequest: () => void;
  onBlockRequest: () => void;
};

export function ProfileActionsSheet({
  visible,
  bottomInset,
  isBlacklisted,
  onClose,
  onReportRequest,
  onBlockRequest,
}: ProfileActionsSheetProps) {
  const pendingActionRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (visible) {
      pendingActionRef.current = null;
    }
  }, [visible]);

  function requestAction(action: () => void) {
    pendingActionRef.current = action;
    onClose();
  }

  function handleExited() {
    const action = pendingActionRef.current;
    pendingActionRef.current = null;
    action?.();
  }

  return (
    <BottomSheet
      enablePanDownToClose
      visible={visible}
      onClose={onClose}
      onExited={handleExited}
      contentStyle={[
        styles.profileActionsSheet,
        { paddingBottom: Math.max(bottomInset, 16) },
      ]}
    >
      <Pressable
        accessibilityLabel="举报"
        accessibilityRole="button"
        feedback="row"
        onPress={() => requestAction(onReportRequest)}
        style={({ pressed }) => [
          styles.profileActionRow,
          pressed && styles.profileActionRowPressed,
        ]}
      >
        <Flag24Regular color="#333" height={24} width={24} />
        <Text style={styles.profileActionLabel}>举报</Text>
      </Pressable>
      <View style={styles.profileActionsDivider} />
      <Pressable
        accessibilityLabel={isBlacklisted ? "取消拉黑" : "拉黑"}
        accessibilityRole="button"
        feedback="row"
        onPress={() => requestAction(onBlockRequest)}
        style={({ pressed }) => [
          styles.profileActionRow,
          pressed && styles.profileActionRowPressed,
        ]}
      >
        <PersonProhibited24Regular color="#333" height={24} width={24} />
        <Text style={styles.profileActionLabel}>
          {isBlacklisted ? "取消拉黑" : "拉黑"}
        </Text>
      </Pressable>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  profileActionsSheet: {
    paddingTop: 0,
    paddingHorizontal: 16,
    backgroundColor: "#fff",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  profileActionRow: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 4,
  },
  profileActionRowPressed: { opacity: 0.6 },
  profileActionLabel: {
    marginLeft: 12,
    color: "#222",
    fontSize: 16,
  },
  profileActionsDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 40,
    backgroundColor: "#EEEEEE",
  },
});
