import { useCallback, useEffect, useState, type ElementType } from "react";
import type { View } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RoomGiftOrder } from "../gift.api";
import { useRoomGiftPreview } from "../use-room-gift-preview";
import { measureGiftPoint, RoomGiftPlayback, type RoomGiftPlaybackEntry } from "./RoomGiftPlayback";

vi.mock("react-native", () => ({ View: "View", StyleSheet: { create: <T,>(value: T) => value } }));
vi.mock("./GiftAnimation", () => ({ GiftAnimation: "GiftAnimation" }));
vi.mock("./RoomGiftFlight", () => ({ RoomGiftFlight: "Flight" }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const Flight = "Flight" as ElementType;
const Stage = "GiftAnimation" as ElementType;
const onFinished = vi.fn();
const micIds = new Set(["71", "82"]);
let renderer: ReactTestRenderer | undefined;

function measuredView(x: number, y: number, width = 48, height = 48): View {
  return { measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) => callback(x, y, width, height) } as View;
}
const seats = new Map([["71", measuredView(70, 90)], ["82", measuredView(230, 90)]]);
const getSeat = vi.fn((id: string) => seats.get(id));
const giftButtonRef = { current: measuredView(300, 650) };
const giftOriginRef = { current: measuredView(166, 526) };
let previewApi: ReturnType<typeof useRoomGiftPreview>;

function entry(id: string, fields: Partial<RoomGiftOrder> = {}): RoomGiftPlaybackEntry {
  return {
    origin: Promise.resolve({ x: 190, y: 550 }),
    order: {
      id, sender: { userId: "52", nickname: "小泽" },
      recipients: [{ userId: "71", nickname: "小菲" }, { userId: "82", nickname: "小周" }],
      gift: { giftId: "42", name: "玫瑰", price: 50, iconUrl: "gift.png" }, quantity: 1, sentAt: 1000, ...fields,
    },
  };
}

function Harness({ entries, micRecipientIds = micIds, panelVisible = true }: {
  entries: RoomGiftPlaybackEntry[]; micRecipientIds?: ReadonlySet<string>; panelVisible?: boolean;
}) {
  const [finished, setFinished] = useState<ReadonlySet<string>>(() => new Set());
  const finish = useCallback((id: string) => {
    onFinished(id);
    setFinished((previous) => new Set(previous).add(id));
  }, []);
  return <RoomGiftPlayback
    entries={entries.filter(({ order }) => !finished.has(order.id))} scene="voice-room" viewport={{ top: 40, height: 500 }}
    senderId="52" getSeat={getSeat} micRecipientIds={micRecipientIds} giftButtonRef={giftButtonRef}
    panelVisible={panelVisible} onFinished={finish}
  />;
}

async function mount(entries: RoomGiftPlaybackEntry[], panelVisible = true) {
  await act(async () => {
    renderer = create(<Harness entries={entries} panelVisible={panelVisible} />, {
      createNodeMock: () => measuredView(10, 20, 390, 780),
    });
  });
}

function PreviewHarness({ entries, roomKey = "room:0" }: { entries: RoomGiftPlaybackEntry[]; roomKey?: string }) {
  const preview = useRoomGiftPreview(roomKey, giftOriginRef);
  const [finished, setFinished] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => { previewApi = preview; }, [preview]);
  const finish = useCallback((id: string) => {
    onFinished(id);
    setFinished((previous) => new Set(previous).add(id));
  }, []);
  return <RoomGiftPlayback
    entries={entries.filter(({ order }) => !finished.has(order.id))} previewEntries={preview.entries}
    previewedIds={preview.ids} previewedEffectIds={preview.effectIds}
    onPreviewStarted={preview.markStarted} onPreviewEffectFinished={preview.markEffectFinished}
    onPreviewFinished={preview.finish} scene="voice-room" viewport={{ top: 40, height: 500 }}
    senderId="52" getSeat={getSeat} micRecipientIds={micIds} giftButtonRef={giftButtonRef} panelVisible onFinished={finish}
  />;
}

async function mountPreview(root = measuredView(10, 20, 390, 780)) {
  await act(async () => {
    renderer = create(<PreviewHarness entries={[]} />, { createNodeMock: () => root });
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  onFinished.mockClear();
  getSeat.mockClear();
});
afterEach(async () => {
  await act(async () => { renderer?.unmount(); });
  renderer = undefined;
  vi.useRealTimers();
});

describe("房间送礼飞行与素材舞台", () => {
  it("首帧尺寸为零时重测，真正挂载飞行后才记录已播放", async () => {
    const measure = vi.fn()
      .mockImplementationOnce((callback) => callback(0, 0, 0, 0))
      .mockImplementation((callback) => callback(10, 20, 390, 780));
    await mountPreview({ measureInWindow: measure } as unknown as View);
    await act(async () => { previewApi.start(entry("a").order); });
    expect(previewApi.ids.has("a")).toBe(false);
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(0);
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(2);
    expect(previewApi.ids.has("a")).toBe(true);
    expect(measure).toHaveBeenCalledTimes(2);
  });

  it("预览布局失败不会吞掉成功订单，没有 SVGA 的礼物仍会补播飞行", async () => {
    let ready = false;
    const root = { measureInWindow: (callback: (x: number, y: number, w: number, h: number) => void) => callback(10, 20, ready ? 390 : 0, ready ? 780 : 0) } as View;
    await mountPreview(root);
    const item = entry("a");
    await act(async () => { previewApi.start(item.order); });
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(previewApi.entries).toEqual([]);
    expect(previewApi.ids.has("a")).toBe(false);
    ready = true;
    await act(async () => { renderer!.update(<PreviewHarness entries={[item]} />); });
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(2);
    expect(onFinished).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(2400); });
    expect(onFinished).toHaveBeenCalledExactlyOnceWith("a");
  });

  it("确认先于预览测量完成时等待同一条轨迹，不丢动画也不重复", async () => {
    let ready = false;
    const root = { measureInWindow: (callback: (x: number, y: number, w: number, h: number) => void) => callback(10, 20, ready ? 390 : 0, ready ? 780 : 0) } as View;
    await mountPreview(root);
    const item = entry("a");
    await act(async () => { previewApi.start(item.order); });
    await act(async () => { renderer!.update(<PreviewHarness entries={[item]} />); });
    expect(onFinished).not.toHaveBeenCalled();
    ready = true;
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(2400); });
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(0);
    expect(onFinished).toHaveBeenCalledExactlyOnceWith("a");
  });

  it("确认等待中的预览失败后转为补播，取消未启动预览也允许同号重试", async () => {
    let ready = false;
    const root = { measureInWindow: (callback: (x: number, y: number, w: number, h: number) => void) => callback(10, 20, ready ? 390 : 0, ready ? 780 : 0) } as View;
    await mountPreview(root);
    const item = entry("a");
    let cancel: (() => void) | undefined;
    await act(async () => { cancel = previewApi.start(item.order); });
    await act(async () => { cancel?.(); });
    await act(async () => { previewApi.start(item.order); });
    expect(previewApi.entries).toHaveLength(1);
    await act(async () => { renderer!.update(<PreviewHarness entries={[item]} />); });
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(onFinished).not.toHaveBeenCalled();
    expect(previewApi.ids.has("a")).toBe(false);
    ready = true;
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(2400); });
    expect(onFinished).toHaveBeenCalledExactlyOnceWith("a");
  });

  it("慢接口返回前同步播放特效与飞行，确认后两者都不重播", async () => {
    await mountPreview();
    const item = entry("a");
    item.order.gift.mobileAnimationUrl = "gift.svga";
    await act(async () => { previewApi.start(item.order); });
    expect(renderer!.root.findByType(Stage).props.gift.id).toBe("a");
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(0);
    await act(async () => { renderer!.root.findByType(Stage).props.onStarted(); });
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(2);
    expect(onFinished).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(3600); });
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(0);
    expect(previewApi.ids.has("a")).toBe(true);
    await act(async () => { renderer!.root.findByType(Stage).props.onFinished(); });
    expect(previewApi.effectIds.has("a")).toBe(true);
    expect(previewApi.entries).toEqual([]);
    await act(async () => { renderer!.update(<PreviewHarness entries={[item]} />); });
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(0);
    expect(renderer!.root.findAllByType(Stage)).toHaveLength(0);
    expect(onFinished).toHaveBeenCalledExactlyOnceWith("a");
  });

  it("接口快速确认不重复飞行，跳过成功动效也不提前中断点击反馈", async () => {
    await mountPreview();
    const item = entry("a");
    item.order.gift.mobileAnimationUrl = "gift.svga";
    await act(async () => { previewApi.start(item.order); });
    const stage = renderer!.root.findByType(Stage);
    await act(async () => { renderer!.update(<PreviewHarness entries={[item]} />); });
    expect(renderer!.root.findByType(Stage)).toBe(stage);
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(0);
    await act(async () => { stage.props.onStarted(); });
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(2);
    await act(async () => { renderer!.root.findByType(Stage).props.onFinished(); });
    expect(onFinished).toHaveBeenCalledExactlyOnceWith("a");
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(2400); });
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(0);
    expect(onFinished).toHaveBeenCalledOnce();
  });

  it("素材加载期间轨迹等待首帧，失败撤掉整个预览且不污染成功记录", async () => {
    await mountPreview();
    const item = entry("a");
    item.order.gift.mobileAnimationUrl = "gift.svga";
    let cancel: (() => void) | undefined;
    await act(async () => { cancel = previewApi.start(item.order); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    expect(renderer!.root.findAllByType(Stage)).toHaveLength(1);
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(0);
    await act(async () => { cancel?.(); });
    expect(renderer!.root.findAllByType(Stage)).toHaveLength(0);
    expect(previewApi.effectIds.size).toBe(0);
    expect(previewApi.ids.size).toBe(0);
    expect(onFinished).not.toHaveBeenCalled();
    await act(async () => { previewApi.start(item.order); });
    await act(async () => { renderer!.root.findByType(Stage).props.onStarted(); });
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(2);
    await act(async () => { cancel?.(); });
    expect(renderer!.root.findAllByType(Stage)).toHaveLength(0);
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(0);
  });

  it("连送排队时每笔轨迹跟随自己的特效开始，回包不会换掉当前舞台", async () => {
    await mountPreview();
    const a = entry("a");
    const b = entry("b");
    a.order.gift.mobileAnimationUrl = b.order.gift.mobileAnimationUrl = "gift.svga";
    await act(async () => { previewApi.start(a.order); });
    await act(async () => { renderer!.root.findByType(Stage).props.onStarted(); });
    await act(async () => { previewApi.start(b.order); });
    expect(renderer!.root.findByType(Stage).props.gift.id).toBe("a");
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(2);
    await act(async () => { renderer!.update(<PreviewHarness entries={[b, a]} />); });
    expect(renderer!.root.findByType(Stage).props.gift.id).toBe("a");
    await act(async () => { renderer!.root.findByType(Stage).props.onFinished(); });
    expect(renderer!.root.findByType(Stage).props.gift.id).toBe("b");
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(2);
    await act(async () => { renderer!.root.findByType(Stage).props.onStarted(); });
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(4);
    await act(async () => { renderer!.root.findByType(Stage).props.onFinished(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2400); });
    expect(renderer!.root.findAllByType(Stage)).toHaveLength(0);
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(0);
    expect(onFinished.mock.calls.flat().sort()).toEqual(["a", "b"]);
  });

  it("关闭播放层后晚到确认仍不重播已经完成的预览特效", async () => {
    await mountPreview();
    const item = entry("a");
    item.order.gift.mobileAnimationUrl = "gift.svga";
    await act(async () => { previewApi.start(item.order); });
    await act(async () => { renderer!.root.findByType(Stage).props.onStarted(); });
    await act(async () => { renderer!.root.findByType(Stage).props.onFinished(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2400); });
    expect(previewApi.effectIds.has("a")).toBe(true);
    const finishedEffectIds = previewApi.effectIds;
    await act(async () => { renderer!.unmount(); });
    await act(async () => {
      renderer = create(<RoomGiftPlayback entries={[item]} previewedIds={new Set(["a"])} previewedEffectIds={finishedEffectIds}
        scene="voice-room" viewport={{ top: 40, height: 500 }} senderId="52" getSeat={getSeat} micRecipientIds={micIds}
        giftButtonRef={giftButtonRef} panelVisible={false} onFinished={onFinished} />);
    });
    expect(renderer!.root.findAllByType(Stage)).toHaveLength(0);
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(0);
    expect(onFinished).toHaveBeenCalledExactlyOnceWith("a");
  });

  it("失败取消反馈，同请求号重试不重复飞行，新请求仍可触发", async () => {
    await mountPreview();
    const item = entry("a");
    let cancel: (() => void) | undefined;
    await act(async () => { cancel = previewApi.start(item.order); });
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(2);
    await act(async () => { cancel?.(); });
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(0);
    await act(async () => { previewApi.start(item.order); });
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(0);
    await act(async () => { previewApi.start(entry("b").order); });
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(2);
    expect(renderer!.root.findAllByType(Stage)).toHaveLength(0);
    expect(onFinished).not.toHaveBeenCalled();
  });

  it("失焦或换房清理预览，返回原房间不会复活旧飞行", async () => {
    await mountPreview();
    await act(async () => { previewApi.start(entry("a").order); });
    await act(async () => { renderer!.update(<PreviewHarness roomKey="" entries={[]} />); });
    expect(previewApi.entries).toEqual([]);
    expect(previewApi.ids.size).toBe(0);
    await act(async () => { renderer!.update(<PreviewHarness entries={[]} />); });
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(0);
    await act(async () => { previewApi.start(entry("a").order); });
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(2);
  });

  it("同笔多人赠送同时飞向头像，数量不放大轨迹次数且没有额外中央静态动画", async () => {
    const item = entry("a", { quantity: 99 });
    item.order.recipients.push(item.order.recipients[0]);
    await mount([item]);
    const flights = renderer!.root.findAllByType(Flight);
    expect(flights).toHaveLength(2);
    expect(flights.map(({ props }) => ({ from: props.from, to: props.to }))).toEqual([
      { from: { x: 180, y: 530 }, to: { x: 84, y: 94 } },
      { from: { x: 180, y: 530 }, to: { x: 244, y: 94 } },
    ]);
    expect(renderer!.root.findAllByType(Stage)).toHaveLength(0);
    await act(async () => { await vi.advanceTimersByTimeAsync(2399); });
    expect(onFinished).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(onFinished).toHaveBeenCalledExactlyOnceWith("a");
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(0);
  });

  it("每笔飞行等素材首帧而不等播完，两部分都完成才清理订单", async () => {
    const animated = { giftId: "42", name: "玫瑰", price: 50, iconUrl: "gift.png", mobileAnimationUrl: "gift.svga" };
    await mount([entry("a", { gift: animated }), entry("b", { gift: animated })]);
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(0);
    expect(renderer!.root.findByType(Stage).props.gift.id).toBe("a");
    await act(async () => { renderer!.root.findByType(Stage).props.onStarted(); });
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(2);
    await act(async () => { renderer!.root.findByType(Stage).props.onFinished(); });
    expect(renderer!.root.findByType(Stage).props.gift.id).toBe("b");
    await act(async () => { renderer!.root.findByType(Stage).props.onStarted(); });
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(4);
    expect(onFinished).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(2400); });
    expect(onFinished).toHaveBeenCalledExactlyOnceWith("a");
    expect(renderer!.root.findByType(Stage).props.gift.id).toBe("b");
    await act(async () => { renderer!.root.findByType(Stage).props.onFinished(); });
    expect(onFinished.mock.calls).toEqual([["a"], ["b"]]);
    expect(renderer!.root.findAllByType(Stage)).toHaveLength(0);
  });

  it("别人送礼不从本机礼物面板飞出，但仍播放成功订单的素材", async () => {
    const item = entry("remote", { sender: { userId: "99", nickname: "其他人" } });
    item.order.gift.mobileAnimationUrl = "gift.svga";
    await mount([item]);
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(0);
    expect(getSeat).not.toHaveBeenCalled();
    await act(async () => { renderer!.root.findByType(Stage).props.onFinished(); });
    expect(onFinished).toHaveBeenCalledExactlyOnceWith("remote");
  });

  it("赠送后收起面板仍播完轨迹，下一笔从工具栏按钮位置飞出", async () => {
    const items = [entry("a")];
    await mount(items);
    const firstPosition = renderer!.root.findAllByType(Flight)[0].props.from;
    await act(async () => { renderer!.update(<Harness entries={[...items, entry("b")]} panelVisible={false} />); });
    const flights = renderer!.root.findAllByType(Flight);
    expect(flights).toHaveLength(4);
    expect(flights[0].props.from).toEqual(firstPosition);
    expect(flights[2].props.from).toEqual({ x: 314, y: 654 });
  });

  it("麦下收礼人不画轨迹，飞行中下麦立即隐藏对应效果", async () => {
    const item = entry("a");
    item.order.recipients.push({ userId: "not-on-mic", nickname: "麦下用户" });
    await mount([item]);
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(2);
    await act(async () => { renderer!.update(<Harness entries={[item]} micRecipientIds={new Set(["82"])} />); });
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(1);
    expect(renderer!.root.findByType(Flight).props.to).toEqual({ x: 244, y: 94 });
  });

  it("部分头像尚无尺寸时，其他有效麦位仍正常播放", async () => {
    const original = seats.get("71")!;
    seats.set("71", measuredView(0, 0, 0, 0));
    try {
      await mount([entry("a")]);
      expect(renderer!.root.findAllByType(Flight)).toHaveLength(1);
      expect(renderer!.root.findByType(Flight).props.to).toEqual({ x: 244, y: 94 });
    } finally {
      seats.set("71", original);
    }
  });

  it("无可用素材或头像时直接结束，不留下阻塞播放的订单", async () => {
    const missing = entry("missing-image");
    missing.order.gift.iconUrl = undefined;
    await mount([missing, entry("missing-seat", { recipients: [{ userId: "gone", nickname: "离房用户" }] })]);
    expect(renderer!.root.findAllByType(Flight)).toHaveLength(0);
    expect(onFinished.mock.calls).toEqual([["missing-image"], ["missing-seat"]]);
  });

  it("离开场景取消飞行及清理定时器", async () => {
    await mount([entry("a")]);
    await act(async () => { renderer!.unmount(); });
    renderer = undefined;
    await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
    expect(onFinished).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("原生节点不返回布局时测量超时，避免飞行队列永久等待", async () => {
    const result = measureGiftPoint({ measureInWindow: () => undefined } as unknown as View);
    await vi.advanceTimersByTimeAsync(100);
    await expect(result).resolves.toBeNull();
  });
});
