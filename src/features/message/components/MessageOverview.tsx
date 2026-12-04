import { Search20Regular } from "@fluentui/react-native-icons";
import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { MotionBadge } from "@/shared/motion/MotionBadge";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";

import { CachedImage } from "@/shared/ui/CachedImage";
import { formatUnreadCount } from "../message-unread";
import type { MessageListItemModel } from "../message.types";

type MessageOverviewProps = {
  shortcuts: readonly [MessageListItemModel, MessageListItemModel];
  onSearch: () => void;
  onShortcutPress: (item: MessageListItemModel) => void;
  showShortcuts?: boolean;
};

export const MessageOverview = memo(function MessageOverview({
  shortcuts,
  onSearch,
  onShortcutPress,
  showShortcuts = true,
}: MessageOverviewProps) {
  return (
    <View style={styles.overview}>
      {showShortcuts ? (
        <MessageShortcuts shortcuts={shortcuts} onShortcutPress={onShortcutPress} />
      ) : null}
      <Pressable
        accessibilityLabel="搜索聊天用户"
        accessibilityRole="button"
        onPress={onSearch}
        style={({ pressed }) => [
          styles.search,
          pressed && styles.searchPressed,
        ]}
      >
        <Search20Regular color="#717887" width={18} height={18} />
        <Text style={styles.searchText}>搜索聊天用户</Text>
      </Pressable>
    </View>
  );
});

export const MessageShortcuts = memo(function MessageShortcuts({
  shortcuts,
  onShortcutPress,
}: Pick<MessageOverviewProps, "shortcuts" | "onShortcutPress">) {
  return (
    <View style={styles.shortcuts}>
      {shortcuts.map((item) => (
        <MessageShortcut key={item.id} item={item} onPress={onShortcutPress} />
      ))}
    </View>
  );
});

const MessageShortcut = memo(function MessageShortcut({
  item,
  onPress,
}: {
  item: MessageListItemModel;
  onPress: (item: MessageListItemModel) => void;
}) {
  const unreadCount = formatUnreadCount(item.unreadCount || 0);
  const handlePress = () => {
    onPress(item);
  };

  return (
    <Pressable
      accessibilityLabel={`${item.title}，${item.preview || "暂无新消息"}`}
      accessibilityRole="button"
      onPress={handlePress}
      style={({ pressed }) => [
        styles.shortcut,
        pressed && styles.shortcutPressed,
      ]}
    >
      <View style={styles.avatarWrap}>
        <CachedImage source={item.avatar} style={styles.avatar} contentFit="cover" />
        <MotionBadge
          label={unreadCount}
          style={styles.badge}
          textStyle={styles.badgeText}
        />
      </View>
      <View style={styles.copy}>
        <Text numberOfLines={1} style={styles.title}>
          {item.title}
        </Text>
        <Text numberOfLines={1} style={styles.preview}>
          {item.preview || "暂无新消息"}
        </Text>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  overview: {
    backgroundColor: "#F6F7F9",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    gap: 12,
  },
  shortcuts: {
    flexDirection: "row",
    gap: 8,
  },
  shortcut: {
    flex: 1,
    minWidth: 0,
    height: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
  },
  shortcutPressed: { opacity: 0.7 },
  avatarWrap: {
    position: "relative",
    width: 40,
    height: 40,
    flexShrink: 0,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#EBEBEB",
  },
  badge: {
    position: "absolute",
    top: -5,
    right: -5,
    minWidth: 18,
    paddingHorizontal: 4,
    paddingVertical: 1,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#FFFFFF",
    borderRadius: 999,
    backgroundColor: "#FF4754",
  },
  badgeText: {
    color: "#FFFFFF",
    fontSize: 11,
    lineHeight: 16,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    color: "#333333",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "600",
  },
  preview: {
    color: "#999999",
    fontSize: 12,
    lineHeight: 18,
  },
  search: {
    height: 38,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: 19,
    backgroundColor: "#E9EDF3",
  },
  searchPressed: { opacity: 0.7 },
  searchText: {
    color: "#717887",
    fontSize: 14,
    lineHeight: 22,
  },
});
