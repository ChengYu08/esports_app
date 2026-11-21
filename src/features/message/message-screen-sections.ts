import type { MessageListItemModel } from "./message.types";
import {
  isOrderAssistantConversationId,
  isPlatformNotificationConversationId,
} from "./system-conversations";

export type MessageScreenSections = {
  platform: MessageListItemModel | undefined;
  order: MessageListItemModel | undefined;
  conversations: MessageListItemModel[];
};

/** 将两个固定系统入口从普通会话列表中分离，其他会话顺序保持不变。 */
export function partitionMessageScreenItems(
  items: MessageListItemModel[],
): MessageScreenSections {
  let platform: MessageListItemModel | undefined;
  let order: MessageListItemModel | undefined;
  const conversations: MessageListItemModel[] = [];

  items.forEach((item) => {
    if (isPlatformNotificationConversationId(item.id)) {
      platform = item;
      return;
    }
    if (isOrderAssistantConversationId(item.id)) {
      order = item;
      return;
    }
    conversations.push(item);
  });

  return { platform, order, conversations };
}
