import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGiftPreload } from "./use-gift-preload";
import type { PrivateGiftShop, ShopGift } from "./gift.api";

const state = vi.hoisted(() => ({
  network: undefined as ((value: unknown) => void) | undefined,
  appState: undefined as ((value: string) => void) | undefined,
  enabled: false, foreground: false, unsubscribe: vi.fn(), prefetch: vi.fn(),
  warmGift: undefined as ShopGift | undefined,
  catalog: { enabled: true, categories: [], quantities: [] } as PrivateGiftShop,
}));
vi.mock("react-native", () => ({ AppState: { currentState: "active", addEventListener: (_: string, fn: typeof state.appState) => {
  state.appState = fn;
  return { remove: vi.fn() };
} } }));
vi.mock("@react-native-community/netinfo", () => ({ default: { addEventListener: (fn: typeof state.network) => {
  state.network = fn;
  return state.unsubscribe;
} } }));
vi.mock("@tanstack/react-query", () => ({ useQuery: ({ enabled }: { enabled: boolean }) => {
  state.enabled = enabled;
  return { data: state.catalog };
} }));
vi.mock("./gift.api", () => ({ fetchGiftShop: vi.fn() }));
vi.mock("./gift-prefetch", () => ({ prefetchGiftCatalog: state.prefetch }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer;
function Harness({ active = true, scopeKey = "chat:1", token = "token" }) {
  const { foreground, warmGift } = useGiftPreload({ active, scopeKey, token, shopType: "IM" });
  useEffect(() => { state.foreground = foreground; state.warmGift = warmGift; }, [foreground, warmGift]);
  return null;
}
const wifi = { type: "wifi", isConnected: true, isInternetReachable: true, details: { isConnectionExpensive: false } };
beforeEach(() => {
  vi.useFakeTimers();
  state.network = undefined;
  state.prefetch.mockReset().mockResolvedValue(undefined);
  state.unsubscribe.mockClear();
});
afterEach(async () => {
  await act(async () => renderer?.unmount());
  vi.useRealTimers();
});
async function mount(props = {}) {
  await act(async () => { renderer = create(<Harness {...props} />); });
}
async function network(value = wifi) {
  await act(async () => { state.network?.(value); });
}
async function idle() {
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
}

describe("礼物空闲预取", () => {
  it("下载完成后提供一份空闲预解码素材，离开和换账号立即释放，晚到结果无效", async () => {
    const gift: ShopGift = { giftId: "1", name: "动效", price: 1, mobileAnimationUrl: "https://test/1.svga" };
    await mount();
    await network();
    await idle();
    const ready = state.prefetch.mock.calls[0][2] as (gift: ShopGift) => void;
    expect(state.warmGift).toBeUndefined();
    await act(async () => { ready(gift); });
    expect(state.warmGift).toBe(gift);
    await act(async () => { renderer.update(<Harness token="another-token" />); });
    expect(state.warmGift).toBeUndefined();
    await act(async () => { ready(gift); });
    expect(state.warmGift).toBeUndefined();
    const nextReady = state.prefetch.mock.calls.at(-1)![2] as (gift: ShopGift) => void;
    await act(async () => { nextReady(gift); });
    expect(state.warmGift).toBe(gift);
    await act(async () => { renderer.update(<Harness active={false} token="another-token" />); });
    expect(state.warmGift).toBeUndefined();
    await act(async () => { nextReady(gift); });
    expect(state.warmGift).toBeUndefined();
  });
  it("前台先等空闲和非计费 Wi-Fi，后台立即取消，回前台重新等待", async () => {
    await mount();
    await network();
    expect(state.enabled).toBe(false);
    await idle();
    expect(state.enabled).toBe(true);
    expect(state.prefetch).toHaveBeenCalledOnce();
    const signal = state.prefetch.mock.calls[0][1] as AbortSignal;
    await act(async () => { state.appState?.("background"); });
    expect(signal.aborted).toBe(true);
    expect(state.foreground).toBe(false);
    expect(state.enabled).toBe(false);
    await act(async () => { state.appState?.("active"); });
    await network();
    expect(state.enabled).toBe(false);
    await idle();
    expect(state.prefetch).toHaveBeenCalledTimes(2);
  });

  it("蜂窝、计费热点、断网均不预取，网络变贵撤销进行中的任务", async () => {
    await mount();
    await idle();
    await network({ ...wifi, type: "cellular" });
    expect(state.enabled).toBe(false);
    await network({ ...wifi, details: { isConnectionExpensive: true } });
    expect(state.enabled).toBe(false);
    await network({ ...wifi, isConnected: false });
    expect(state.prefetch).not.toHaveBeenCalled();
    await network();
    const signal = state.prefetch.mock.calls[0][1] as AbortSignal;
    await network({ ...wifi, type: "cellular" });
    expect(signal.aborted).toBe(true);
  });

  it("页面离开和换房取消旧任务，新房重新等空闲", async () => {
    await mount();
    await network();
    await idle();
    const signal = state.prefetch.mock.calls[0][1] as AbortSignal;
    await act(async () => renderer.update(<Harness scopeKey="chat:2" />));
    expect(signal.aborted).toBe(true);
    expect(state.enabled).toBe(false);
    await network();
    await idle();
    const second = state.prefetch.mock.calls[1][1] as AbortSignal;
    await act(async () => renderer.update(<Harness active={false} scopeKey="chat:2" />));
    expect(second.aborted).toBe(true);
    expect(state.foreground).toBe(false);
  });

  it("未登录或非当前页面不读取网络、不请求商店", async () => {
    await mount({ token: "" });
    await idle();
    expect(state.network).toBeUndefined();
    expect(state.enabled).toBe(false);
    await act(async () => renderer.update(<Harness active={false} />));
    await idle();
    expect(state.network).toBeUndefined();
    expect(state.prefetch).not.toHaveBeenCalled();
  });
});
