import { UserNickname } from "@/features/auth/UserNickname";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { logger } from "@/core/logging/logger";
import { createImagePreviewParams } from "@/features/mine/image-preview.params";
import { SessionUserBadges } from "@/features/auth/SessionUserBadges";
import { ChatBubbleSurface } from "@/features/auth/ChatBubbleBackground";
import type { AvatarFrame } from "@/types/avatar";

import type { VoiceRoomMemberRole, VoiceRoomMessage } from "./voice-room.types";

/** 缺昵称兜底「用户」只打一次，避免 FlatList 重渲染刷屏 */
const loggedFallbackNicknameIds = new Set<string>();
const defaultGiftAvatar = require("../../../assets/images/avatar_default.webp");

/**
 * 图片消息渲染（Figma 551:126993 / 组件 51:16950「种类=图片」）：
 * 灰底胶囊（rgba(255,255,255,0.08)、圆角 8、内边距 4/8），
 * 名字与图片同行垂直居中、间距 4，紧挨不换行；图片 80×73 圆角 8、描边 #49494A。
 */
function ImageMessage({
  message,
  memberRole,
  name,
  bubble,
}: {
  message: VoiceRoomMessage;
  memberRole?: VoiceRoomMemberRole;
  name: string;
  bubble?: AvatarFrame | null;
}) {
  return (
    <ChatBubbleSurface style={styles.imageBubble} userId={message.userId} bubble={bubble} insetDecoration>
      <View style={styles.imageInline}>
        <MessageRoleTag role={memberRole} />
        <SessionUserBadges userId={message.userId} height={10} />
        <UserNickname userId={message.userId} style={styles.chatName}>{`${name}：`}</UserNickname>
        <Pressable
          accessibilityRole="imagebutton"
          accessibilityLabel="查看图片"
          onPress={() =>
            router.push({
              pathname: "/image-preview",
              params: createImagePreviewParams(
                [message.imageUrl as string],
                0,
              ),
            })
          }
        >
          <Image
            source={{ uri: message.imageUrl }}
            style={styles.messageImage}
            contentFit="cover"
            transition={120}
          />
        </Pressable>
      </View>
    </ChatBubbleSurface>
  );
}

export function MessageRoleTag({ role }: { role?: VoiceRoomMemberRole }) {
  if (role === "service") {
    return (
      <View style={[styles.msgRoleTag, styles.msgRoleTagService]}>
        <Text style={styles.msgRoleTagText}>接待</Text>
      </View>
    );
  }
  if (role === "player") {
    return (
      <View style={[styles.msgRoleTag, styles.msgRoleTagPlayer]}>
        <Text style={styles.msgRoleTagText}>陪玩</Text>
      </View>
    );
  }
  return null;
}

export function displayMessage(
  message: VoiceRoomMessage,
  memberRole?: VoiceRoomMemberRole,
  bubble?: AvatarFrame | null,
) {
  if (message.kind === "gift" && message.gift) {
    const { sender, recipients, gift, quantity } = message.gift;
    const recipientNames = recipients.map((recipient) => recipient.nickname).join("、");
    const avatar = sender.avatar?.trim();
    return (
      <View accessible accessibilityLabel={`${sender.nickname}送给${recipientNames}${quantity}份${gift.name}`} style={styles.giftBubble}>
        <Image source={avatar ? { uri: avatar.startsWith("//") ? `https:${avatar}` : avatar } : defaultGiftAvatar} style={styles.giftAvatar} />
        <Text numberOfLines={1} style={styles.giftName}>{sender.nickname}</Text>
        <Text style={styles.giftLabel}>送给</Text>
        <Text numberOfLines={1} style={styles.giftName}>{recipientNames}</Text>
        <Image source={gift.iconUrl} style={styles.giftIcon} contentFit="contain" />
        <Text style={styles.giftQuantity}>×{quantity}</Text>
      </View>
    );
  }
  if (message.kind === "notice") {
    return (
      <View style={styles.noticeBubble}>
        <Text style={styles.noticeText}>{message.text}</Text>
      </View>
    );
  }
  if (message.kind === "system") {
    return (
      <View style={styles.systemBubble}>
        {message.nickname ? (
          <UserNickname userId={message.userId} style={styles.systemName}>{message.nickname}</UserNickname>
        ) : null}
        <Text style={styles.systemText}>{message.text}</Text>
      </View>
    );
  }
  const isPlatformNotice = String(message.userId) === "50000000";
  const name =
    message.nickname || (isPlatformNotice ? "平台通知" : "用户");
  if (!message.nickname && !loggedFallbackNicknameIds.has(message.id)) {
    loggedFallbackNicknameIds.add(message.id);
    logger.info("voice_room.message_fallback_nickname", {
      userId: message.userId,
      messageId: message.id,
      kind: message.kind,
      displayName: name,
      text: message.text?.slice(0, 40),
      hasImage: Boolean(message.imageUrl),
    });
  }
  // 图片消息独立样式（Figma 51:16950）；纯文本按原有行内布局
  if (message.imageUrl) {
    return (
      <ImageMessage
        message={message}
        memberRole={memberRole}
        name={name}
        bubble={bubble}
      />
    );
  }
  return (
    <ChatBubbleSurface style={styles.chatBubble} userId={message.userId} bubble={bubble} insetDecoration backgroundDark>
      {(color) => <View style={styles.chatInline}>
        <MessageRoleTag role={memberRole} />
        <SessionUserBadges userId={message.userId} height={10} />
        <Text style={styles.chatCombined}>
          <UserNickname userId={message.userId} style={styles.chatName}>{`${name}：`}</UserNickname>
          <Text style={[styles.chatBody, color ? { color } : undefined]}>{message.text}</Text>
        </Text>
      </View>}
    </ChatBubbleSurface>
  );
}

export const messageKeyExtractor = (item: VoiceRoomMessage) => item.id;

const styles = StyleSheet.create({
  giftBubble: {
    alignSelf: "flex-start", maxWidth: "100%", flexDirection: "row", alignItems: "center",
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, gap: 4, backgroundColor: "#FFFFFF1A",
  },
  giftAvatar: { width: 20, height: 20, borderRadius: 10 },
  giftName: { minWidth: 20, flexShrink: 1, color: "#FFC0CD", fontSize: 12, lineHeight: 18 },
  giftLabel: { color: "#FFFFFF", fontSize: 12, lineHeight: 18 },
  giftIcon: { width: 22, height: 22 },
  giftQuantity: { color: "#FF6686", fontSize: 12, fontWeight: "600" },
  noticeBubble: {
    alignSelf: "stretch",
    backgroundColor: "rgba(255,255,255,0.08)",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  noticeText: {
    color: "#55C9D4",
    fontSize: 12,
    fontWeight: "500",
    lineHeight: 18,
  },
  systemBubble: {
    alignSelf: "flex-start",
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  systemName: {
    color: "#55C9D4",
    fontSize: 12,
    fontWeight: "500",
    lineHeight: 18,
  },
  systemText: {
    color: "#979799",
    fontSize: 12,
    fontWeight: "400",
    lineHeight: 18,
  },
  chatBubble: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    backgroundColor: "rgba(255,255,255,0.08)",
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  chatInline: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  /** Figma 51:16950「种类=图片」：灰底胶囊内边距 4/8、圆角 8 */
  imageBubble: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    backgroundColor: "rgba(255,255,255,0.08)",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  /** 名字与图片同行顶部对齐、间距 4，紧挨不换行 */
  imageInline: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 4,
    flexWrap: "nowrap",
  },
  chatCombined: {
    flexShrink: 1,
    fontSize: 12,
    lineHeight: 18,
  },
  chatName: {
    color: "#55C9D4",
    fontSize: 12,
    fontWeight: "500",
    lineHeight: 18,
  },
  chatBody: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "400",
    lineHeight: 18,
  },
  msgRoleTag: {
    borderRadius: 52,
    paddingHorizontal: 3,
    paddingVertical: 1,
  },
  msgRoleTagService: { backgroundColor: "#B81636" },
  msgRoleTagPlayer: { backgroundColor: "#1540AD" },
  msgRoleTagText: {
    color: "#FFFFFF",
    fontSize: 8,
    fontWeight: "600",
    lineHeight: 12,
  },
  messageImage: {
    width: 80,
    height: 73,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#49494A",
  },
});
