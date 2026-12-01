import { create } from "zustand";
import type { CompanionProfile } from "../../../src/types/companion";

export type AvatarFrame = {
  propId?: string;
  coverUrl?: string | null;
  animationUrl?: string | null;
  animationType?: string | null;
};

export type AuthUser = {
  id: string;
  nickname?: string;
  headImage?: string;
  avatarFrame?: AvatarFrame | null;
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
    user: session.user.avatarFrame === undefined && state.accessToken === session.accessToken && state.user?.id === session.user.id
      ? { ...session.user, avatarFrame: state.user.avatarFrame }
      : session.user,
    isCompanion: session.user.positions?.some((position) => position.code === "COMPANION") ?? false,
    companionProfile: null,
  })),
  setCompanionStatus: (isCompanion, profile) => set({ isCompanion, companionProfile: profile }),
  clearSession: () => set({ user: null, accessToken: null, isCompanion: false, companionProfile: null }),
}));
