import type { ComponentProps, ElementType, Ref } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ChannelGiftNotice } from "../channel-gift-feedback";
import { ChannelGiftRecordList } from "./ChannelGiftRecordList";

const { scrollToEnd } = vi.hoisted(() => ({ scrollToEnd: vi.fn() }));
vi.mock("./ChannelGiftRecordCard", () => ({ ChannelGiftRecordCard: "GiftRecordCard" }));
vi.mock("react-native", async () => {
  const { createElement, useImperativeHandle } = await import("react");
  return {
    Text: "Text", StyleSheet: { create: <T,>(styles: T) => styles },
    FlatList: ({ ref, ...props }: { ref: Ref<unknown> }) => {
      useImperativeHandle(ref, () => ({ scrollToEnd }));
      return createElement("FlatList", props);
    },
  };
});
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const FlatList = "FlatList" as ElementType;
const record: ChannelGiftNotice = { id: "1", sender: { userId: "1", nickname: "A" },
  recipients: [{ userId: "2", nickname: "B" }], gift: { giftId: "gift", name: "花", price: 1 }, quantity: 1, sentAt: 1 };
let renderer: ReactTestRenderer | undefined;
let props: ComponentProps<typeof ChannelGiftRecordList>;
let frames: Map<number, FrameRequestCallback>;
let frameId: number;

async function flushFrame() {
  await act(async () => {
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach(callback => callback(0));
  });
}
function list() { return renderer!.root.findByType(FlatList); }
async function update(changes: Partial<typeof props>) {
  props = { ...props, ...changes };
  await act(async () => { renderer!.update(<ChannelGiftRecordList {...props} />); });
}
function scrollEvent(y: number) {
  return { nativeEvent: { contentOffset: { y }, contentSize: { height: 2000 }, layoutMeasurement: { height: 500 } } };
}

beforeEach(() => {
  scrollToEnd.mockClear();
  frames = new Map();
  frameId = 0;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frames.set(++frameId, callback); return frameId; });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => { frames.delete(id); });
  props = { active: true, records: [record], loading: false, failed: false, refreshing: false, onRefresh: vi.fn(), onLoadMore: vi.fn() };
});
afterEach(async () => {
  await act(async () => { renderer?.unmount(); });
  renderer = undefined;
  vi.unstubAllGlobals();
});

describe("送礼记录自动定位", () => {
  it("首次进入及异步记录排版完成后都定位到底部，多次布局合并到一帧", async () => {
    props = { ...props, records: [], loading: true };
    await act(async () => { renderer = create(<ChannelGiftRecordList {...props} />); });
    await flushFrame();
    expect(scrollToEnd).toHaveBeenLastCalledWith({ animated: false });
    scrollToEnd.mockClear();
    await update({ records: [record], loading: false });
    list().props.onLayout();
    list().props.onContentSizeChange(300, 2000);
    list().props.onContentSizeChange(300, 2100);
    expect(frames.size).toBe(1);
    await flushFrame();
    expect(scrollToEnd).toHaveBeenCalledOnce();
  });

  it("用户上翻后不被新记录拉走，切走再回来重新定位最新记录", async () => {
    await act(async () => { renderer = create(<ChannelGiftRecordList {...props} />); });
    await flushFrame();
    scrollToEnd.mockClear();
    list().props.onScrollBeginDrag();
    list().props.onScrollEndDrag(scrollEvent(200));
    await update({ records: [record, { ...record, id: "2", sentAt: 2 }] });
    list().props.onContentSizeChange(300, 2100);
    await flushFrame();
    expect(scrollToEnd).not.toHaveBeenCalled();
    await update({ active: false });
    list().props.onContentSizeChange(300, 2200);
    await flushFrame();
    expect(scrollToEnd).not.toHaveBeenCalled();
    await update({ active: true });
    await flushFrame();
    expect(scrollToEnd).toHaveBeenCalledOnce();
  });

  it("手动回到底部后继续跟随新记录，拖动和惯性滚动期间暂停自动定位", async () => {
    await act(async () => { renderer = create(<ChannelGiftRecordList {...props} />); });
    list().props.onScrollBeginDrag();
    await flushFrame();
    expect(scrollToEnd).not.toHaveBeenCalled();
    list().props.onScrollEndDrag(scrollEvent(1500));
    list().props.onMomentumScrollBegin();
    list().props.onContentSizeChange(300, 2100);
    await flushFrame();
    expect(scrollToEnd).not.toHaveBeenCalled();
    list().props.onMomentumScrollEnd(scrollEvent(1500));
    list().props.onContentSizeChange(300, 2200);
    await flushFrame();
    expect(scrollToEnd).toHaveBeenCalledOnce();
  });

  it("自动定位不加载更早历史，手动上翻才分页并保持可见记录位置", async () => {
    await act(async () => { renderer = create(<ChannelGiftRecordList {...props} />); });
    list().props.onStartReached();
    expect(props.onLoadMore).not.toHaveBeenCalled();
    expect(list().props.onEndReached).toBeUndefined();
    expect(list().props.maintainVisibleContentPosition).toEqual({ minIndexForVisible: 0 });
    list().props.onScrollBeginDrag();
    list().props.onStartReached();
    expect(props.onLoadMore).toHaveBeenCalledOnce();
  });

  it("离开页签或卸载后取消等待中的滚动", async () => {
    await act(async () => { renderer = create(<ChannelGiftRecordList {...props} />); });
    expect(frames.size).toBe(1);
    await update({ active: false });
    expect(frames.size).toBe(0);
    await update({ active: true });
    expect(frames.size).toBe(1);
    await act(async () => { renderer!.unmount(); });
    renderer = undefined;
    await flushFrame();
    expect(scrollToEnd).not.toHaveBeenCalled();
  });
});
