import { useAuthStore } from "@esports/auth";
import { useEffect, useMemo } from "react";
import { FlatList, type FlatListProps } from "react-native";

import { preloadChatBubble } from "@/features/auth/chat-bubble-preload";
import type { MessageListItemModel } from "../message.types";
import { ChatBubbleThemePreloader } from "./ChatBubbleThemePreloader";

/** 普通消息页与语聊房共用会话列表，按完整数据预加载气泡而非只处理可见行。 */
export function MessageConversationList(props: FlatListProps<MessageListItemModel>) {
  const ownBubble = useAuthStore((state) => state.user?.chatBubble);
  const items = props.data;
  const bubbles = useMemo(() => [ownBubble, ...Array.from(items ?? [], (item) => item.appearance?.chatBubble)], [items, ownBubble]);
  useEffect(() => {
    const controller = new AbortController();
    bubbles.forEach((bubble) => preloadChatBubble(bubble, controller.signal));
    return () => controller.abort();
  }, [bubbles]);
  return <><FlatList {...props} /><ChatBubbleThemePreloader bubbles={bubbles} /></>;
}
