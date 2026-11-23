import { create } from "zustand";

export type ChannelWindowParams = { clubId: string; channelId: string; roomId?: string };
type Point = { x: number; y: number };
type ChannelWindowState = {
  params: ChannelWindowParams | null;
  mode: "closed" | "open" | "minimized";
  origin: "bottom" | "icon";
  point: Point | null;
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
  open: (params, origin = "bottom") => set((state) => ({
    params: origin === "icon" && state.mode === "minimized" && state.params?.clubId === params.clubId && state.params.channelId === params.channelId ? state.params : params,
    mode: "open",
    origin,
  })),
  minimize: () => set({ mode: "minimized" }),
  close: () => set({ mode: "closed", params: null }),
  setPoint: (point) => set({ point }),
}));
