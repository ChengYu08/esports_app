import { Image } from "expo-image";
import { router } from "expo-router";
import { memo, useEffect, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import Animated, {
  FadeInDown,
  FadeOutUp,
  ReduceMotion,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  useInAppNotification,
} from "../notification-hub";
import { getConversationAvatarUri, resolveConversationAvatar } from "../message-avatar";

const defaultAvatar = require("../../../../assets/images/icon.png");
const systemNotificationAvatar = require("../../../../assets/svgs/message-system-notice.svg");
const AUTO_DISMISS_MS = 4000;
const BANNER_ENTER = FadeInDown.duration(250).reduceMotion(ReduceMotion.System);
const BANNER_EXIT = FadeOutUp.duration(200).reduceMotion(ReduceMotion.System);

function InAppNotificationBannerImpl({ visible = true }: { visible?: boolean }) {
  const insets = useSafeAreaInsets();
  const notification = useInAppNotification((state) => state.notification);
  const dismiss = useInAppNotification((state) => state.dismiss);
  const [failedAvatarKey, setFailedAvatarKey] = useState<string | null>(null);

  useEffect(() => {
    if (!notification) return;
    const timer = setTimeout(dismiss, AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [notification, dismiss]);

  if (!notification || !visible) return null;

  const handlePress = () => {
    dismiss();
    router.push({
      pathname: "/chat/[id]",
      params: {
        id: notification.peerId,
        title: notification.title,
      },
    });
  };

  const fallback = notification.isSystem ? systemNotificationAvatar : defaultAvatar;
  const resolvedAvatar = resolveConversationAvatar(
    notification.avatar,
    fallback,
    notification.peerId,
  );
  const avatarUri = getConversationAvatarUri(resolvedAvatar);
  const avatarError = failedAvatarKey === notification.key;

  return (
    <Animated.View
      entering={BANNER_ENTER}
      exiting={BANNER_EXIT}
      pointerEvents="box-none"
      style={[
        styles.overlay,
        { top: insets.top + (Platform.OS === "android" ? 8 : 4) },
      ]}
    >
      <Pressable
        feedback="row"
        onPress={handlePress}
        style={styles.banner}
        accessibilityRole="alert"
        accessibilityLabel={`${notification.title}：${notification.preview}`}
      >
        <Image
          source={
            avatarUri
              ? avatarError
                ? fallback
                : { uri: avatarUri }
              : resolvedAvatar
          }
          style={styles.avatar}
          onError={() => setFailedAvatarKey(notification.key)}
          recyclingKey={notification.key}
        />
        <View style={styles.textContainer}>
          <Text style={styles.title} numberOfLines={1}>
            {notification.title}
          </Text>
          <Text style={styles.preview} numberOfLines={2}>
            {notification.preview}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

export const InAppNotificationBanner = memo(InAppNotificationBannerImpl);

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    left: 12,
    right: 12,
    zIndex: 1000,
    elevation: 1000,
  },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.98)",
    borderRadius: 16,
    padding: 12,
    gap: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 12,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  textContainer: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 14,
    fontWeight: "600",
    color: "#1a1a1a",
  },
  preview: {
    fontSize: 13,
    color: "#666",
  },
});
