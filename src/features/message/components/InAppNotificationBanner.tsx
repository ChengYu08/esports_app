import { SessionUserAvatar as UserAvatar } from "@/shared/ui/SessionUserAvatar";
import { useNotificationNavigation } from "@/shared/navigation/notification-navigation";
import { memo, useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  FadeInDown,
  FadeOutUp,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  useInAppNotification,
} from "../notification-hub";
import { openGrantedProp } from "./PropGrantCard";
import { getConversationAvatarUri, resolveConversationAvatar } from "../message-avatar";

const defaultAvatar = require("../../../../assets/images/avatar_default.webp");
const systemNotificationAvatar = require("../../../../assets/svgs/message-system-notice.svg");
const AUTO_DISMISS_MS = 4000;

function InAppNotificationBannerImpl({ visible = true }: { visible?: boolean }) {
  const insets = useSafeAreaInsets();
  const { openChat } = useNotificationNavigation();
  const notification = useInAppNotification((state) => state.notification);
  const dismiss = useInAppNotification((state) => state.dismiss);
  const [failedAvatarKey, setFailedAvatarKey] = useState<string | null>(null);

  useEffect(() => {
    if (!notification) return;
    const timer = setTimeout(dismiss, AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [notification, dismiss]);

  if (!notification || !visible) return null;

  const handleGrantPress = () => {
    if (!notification.propGrant) {
      return;
    }
    dismiss();
    openGrantedProp(notification.propGrant.propName);
  };

  const handlePress = () => {
    dismiss();
    openChat(notification.peerId, notification.title);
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
      entering={FadeInDown.duration(250)}
      exiting={FadeOutUp.duration(200)}
      pointerEvents="box-none"
      style={[
        styles.overlay,
        { top: insets.top + (Platform.OS === "android" ? 8 : 4) },
      ]}
    >
      <Pressable
        onPress={handlePress}
        style={({ pressed }) => [styles.banner, pressed && styles.bannerPressed]}
        accessibilityRole="alert"
        accessibilityLabel={`${notification.title}：${notification.preview}`}
      >
        <UserAvatar userId={notification.isSystem ? undefined : notification.peerId} source={avatarUri ? (avatarError ? fallback : { uri: avatarUri }) : resolvedAvatar} size={40} imageStyle={styles.avatar} imageProps={{ onError: () => setFailedAvatarKey(notification.key), recyclingKey: notification.key }} />
        <View style={styles.textContainer}>
          <Text style={styles.title} numberOfLines={1}>
            {notification.propGrant?.title ?? notification.title}
          </Text>
          <Text style={[styles.preview, notification.propGrant && styles.grantPreview]} numberOfLines={2}>
            {notification.propGrant?.body ?? notification.preview}
          </Text>
        </View>
        {notification.propGrant ? (
          <Pressable accessibilityRole="button" accessibilityLabel="查看道具" onPress={handleGrantPress} style={styles.grantButton}>
            <Text style={styles.grantButtonText}>查看</Text>
          </Pressable>
        ) : null}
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
  grantButton: { height: 26, paddingHorizontal: 16, borderWidth: 0.5, borderColor: "#CCCCCC", borderRadius: 99, backgroundColor: "#FFFFFF", justifyContent: "center" },
  grantButtonText: { color: "#0A0A0A", fontSize: 12, lineHeight: 18, fontWeight: "500" },
  grantPreview: { fontSize: 11, lineHeight: 16, color: "#7F7F80" },
  bannerPressed: {
    opacity: 0.85,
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
