import type { ImageSource } from "expo-image";
import type { UserAppearance } from "@/types/user-appearance";

export type MessageListItemModel = {
  id: string;
  kind: "system" | "conversation";
  title: string;
  preview: string;
  time: string;
  avatar: ImageSource | number;
  appearance?: UserAppearance | null;
  unreadCount?: number;
  isOnline?: boolean;
  isPinned?: boolean;
  /** 官方客服会话：昵称右侧展示「官方客服」标签 */
  isCustomerService?: boolean;
  clubId?: string;
  note?: string;
};
