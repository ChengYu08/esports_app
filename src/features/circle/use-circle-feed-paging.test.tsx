import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useCircleFeedPaging } from "./use-circle-feed-paging";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const scrollEvent = (y: number) => ({ nativeEvent: { contentOffset: { y } } }) as Parameters<ReturnType<typeof useCircleFeedPaging>["onScroll"]>[0];

async function advanceTime(ms: number) {
  await act(async () => { vi.advanceTimersByTime(ms); });
}

describe("视频列表吸附", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  async function setup() {
    const scrollToOffset = vi.fn();
    const onPageChange = vi.fn();
    const listRef = { current: { scrollToOffset } };
    let paging: ReturnType<typeof useCircleFeedPaging>;
    function Harness({ feedKey, height }: { feedKey: string; height: number }) {
      paging = useCircleFeedPaging({ listRef, feedKey, height, count: 4, activeIndex: 1, onPageChange });
      return null;
    }
    let renderer: ReactTestRenderer;
    await act(async () => { renderer = create(<Harness feedKey="latest" height={800} />); });
    return {
      get paging() { return paging; },
      scrollToOffset,
      onPageChange,
      async update(feedKey: string, height = 800) {
        await act(async () => renderer.update(<Harness feedKey={feedKey} height={height} />));
      },
      async unmount() { await act(async () => renderer.unmount()); },
    };
  }

  it("慢拖没有惯性事件时，静止后也会落在整页", async () => {
    const view = await setup();
    view.paging.onScrollBeginDrag();
    view.paging.onScrollEndDrag(scrollEvent(1450));
    await advanceTime(200);
    expect(view.scrollToOffset).toHaveBeenCalledWith({ offset: 1600, animated: false });
    expect(view.onPageChange).toHaveBeenCalledWith(2);
    await view.unmount();
  });

  it("惯性滚动期间不抢滚动，结束后校正位置", async () => {
    const view = await setup();
    view.paging.onScrollBeginDrag();
    view.paging.onScrollEndDrag(scrollEvent(1200));
    view.paging.onMomentumScrollBegin();
    await advanceTime(300);
    expect(view.scrollToOffset).not.toHaveBeenCalled();
    view.paging.onMomentumScrollEnd(scrollEvent(1590));
    expect(view.scrollToOffset).toHaveBeenCalledWith({ offset: 1600, animated: false });
    await view.unmount();
  });

  it("连续滚动和重新按下手指时，不让旧定时器打断手势", async () => {
    const view = await setup();
    view.paging.onScrollBeginDrag();
    view.paging.onScrollEndDrag(scrollEvent(1200));
    await advanceTime(100);
    view.paging.onScroll(scrollEvent(1300));
    await advanceTime(100);
    expect(view.scrollToOffset).not.toHaveBeenCalled();
    view.paging.onScrollBeginDrag();
    view.paging.onMomentumScrollEnd(scrollEvent(1300));
    await advanceTime(300);
    expect(view.scrollToOffset).not.toHaveBeenCalled();
    expect(view.onPageChange).not.toHaveBeenCalled();
    await view.unmount();
  });

  it("切换内容流和卸载时取消旧吸附任务", async () => {
    const view = await setup();
    view.paging.onScrollEndDrag(scrollEvent(1450));
    await view.update("hot");
    await advanceTime(200);
    expect(view.scrollToOffset).not.toHaveBeenCalled();
    view.paging.onScrollEndDrag(scrollEvent(1450));
    await view.unmount();
    await advanceTime(200);
    expect(view.scrollToOffset).not.toHaveBeenCalled();
  });

  it("可视高度改变后按新高度保持当前视频", async () => {
    const view = await setup();
    await view.update("latest", 760);
    expect(view.scrollToOffset).toHaveBeenCalledWith({ offset: 760, animated: false });
    await view.unmount();
  });
});
