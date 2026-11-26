import { create } from "zustand";

export type ChannelWindowParams = { clubId: string; channelId: string; roomId?: string };
type Point = { x: number, y: number };
type ChannelWindowState = {
  params: ChannelWindowParams | null;
  mode: "closed" | "open" | "minimized";
  origin: "bottom" | "icon";
  point: Point | null;
  /** open 的请求序号:每次显式 open 递增,宿主据此重录路由锚点(含已处于 open 时的再次打开) */
  openSeq: number;
  open: (params: ChannelWindowParams, origin?: "bottom" | "icon") => void;
  minimize: () => void;
  close: () => void;
  setPoint: (point: Point) => void;
};

export const useChannelWindow = create<ChannelWindowState>((set) => ({
  params: null,
  mode: "closed",
  origin: "bottom",
  point: null,
  openSeq: 0,
  open: (params, origin = "bottom") => set((state) => ({
    params: origin === "icon" && state.mode === "minimized" && state.params?.clubId === params.clubId && state.params.channelId === params.channelId ? state.params : params,
    mode: "open",
    origin,
    openSeq: state.openSeq + 1,
  })),
  minimize: () => set({ mode: "minimized" }),
  close: () => set({ mode: "closed", params: null }),
  setPoint: (point) => set({ point }),
}));
