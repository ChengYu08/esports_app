import { create } from "zustand";
import type { CompanionProfile } from "../../../src/types/companion";
import type { AvatarFrame } from "../../../src/types/avatar";
import type { UserBadge } from "../../../src/types/user-badge";

export type { AvatarFrame } from "../../../src/types/avatar";

export type AuthUser = {
  id: string;
  nickname?: string;
  prettyNo?: string | number | null;
  headImage?: string;
  avatarFrame?: AvatarFrame | null;
  chatBubble?: AvatarFrame | null;
  badges?: UserBadge[] | null;
  phone?: string;
  gender?: number;
  birth?: string;
  signature?: string;
  isRealName?: number;
  realName?: string;
  idCardNo?: string;
  clubInfo?: { id: number; clubName: string; logoUrl: string; status: number; memberStatus: number } | null;
  positions?: { code: string; description: string }[];
  /** 服务端下发的我的页功能入口（SidebarMenuEnum code，按展示顺序） */
  sidebarMenus?: string[];
  starBalance?: number | string;
};

type AuthState = {
  user: AuthUser | null;
  accessToken: string | null;
  isCompanion: boolean;
  companionProfile: CompanionProfile | null;
  setSession: (session: { user: AuthUser; accessToken: string }) => void;
  setCompanionStatus: (isCompanion: boolean, profile: CompanionProfile | null) => void;
  clearSession: () => void;
};

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  isCompanion: false,
  companionProfile: null,
  setSession: (session) => set((state) => ({
    ...session,
    user: state.accessToken === session.accessToken && state.user?.id === session.user.id
      ? { ...session.user, prettyNo: session.user.prettyNo === undefined ? state.user.prettyNo : session.user.prettyNo, avatarFrame: session.user.avatarFrame === undefined ? state.user.avatarFrame : session.user.avatarFrame, chatBubble: session.user.chatBubble === undefined ? state.user.chatBubble : session.user.chatBubble, badges: session.user.badges === undefined ? state.user.badges : session.user.badges }
      : session.user,
    isCompanion: session.user.positions?.some((position) => position.code === "COMPANION") ?? false,
    companionProfile: null,
  })),
  setCompanionStatus: (isCompanion, profile) => set({ isCompanion, companionProfile: profile }),
  clearSession: () => set({ user: null, accessToken: null, isCompanion: false, companionProfile: null }),
}));
