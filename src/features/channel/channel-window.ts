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
  /**
   * 窗口处于 open 但被房间自己发起的跳转页盖住(查看订单、成员主页、私信等)。
   * 房间没有断开、只是不在屏幕上:悬浮胶囊据此显示,用户随时能点回房间(与点「最小化」同效果)
   */
  covered: boolean;
  open: (params: ChannelWindowParams, origin?: "bottom" | "icon") => void;
  minimize: () => void;
  close: () => void;
  setPoint: (point: Point) => void;
  /** 由窗口宿主维护:路由偏离锚点(被二级页盖住)时置 true,路由归位时置 false */
  setCovered: (covered: boolean) => void;
};

export const useChannelWindow = create<ChannelWindowState>((set) => ({
  params: null,
  mode: "closed",
  origin: "bottom",
  point: null,
  openSeq: 0,
  covered: false,
  open: (params, origin = "bottom") => set((state) => ({
    params: origin === "icon" && state.mode === "minimized" && state.params?.clubId === params.clubId && state.params.channelId === params.channelId ? state.params : params,
    mode: "open",
    origin,
    openSeq: state.openSeq + 1,
    covered: false,
  })),
  minimize: () => set({ mode: "minimized", covered: false }),
  close: () => set({ mode: "closed", params: null, covered: false }),
  setPoint: (point) => set({ point }),
  setCovered: (covered) => set({ covered }),
}));
