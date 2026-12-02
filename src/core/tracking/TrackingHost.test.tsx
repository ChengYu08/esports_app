import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TrackingHost } from "./TrackingHost.android";
import { TrackingHost as IosHost } from "./TrackingHost.ios";

const mocks = vi.hoisted(() => ({ pathname: "/", key: "", init: vi.fn(), destroy: vi.fn(), visitPage: vi.fn() }));
vi.mock("expo-router", () => ({
  usePathname: () => mocks.pathname,
  useRootNavigationState: () => mocks.key ? { key: mocks.key } : undefined,
}));
vi.mock("./tracker", () => ({ tracker: mocks }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.pathname = "/";
  mocks.key = "";
});
afterEach(async () => {
  await act(async () => renderer?.unmount());
  renderer = undefined;
});

it("导航就绪后报告首屏和路由切换，卸载时清理", async () => {
  await act(async () => { renderer = create(<TrackingHost />); });
  expect(mocks.init).toHaveBeenCalledOnce();
  expect(mocks.visitPage).not.toHaveBeenCalled();
  mocks.key = "navigation";
  await act(async () => renderer?.update(<TrackingHost />));
  expect(mocks.visitPage).toHaveBeenCalledExactlyOnceWith("/");
  await act(async () => renderer?.update(<TrackingHost />));
  expect(mocks.visitPage).toHaveBeenCalledOnce();
  mocks.pathname = "/mine";
  await act(async () => renderer?.update(<TrackingHost />));
  expect(mocks.visitPage).toHaveBeenLastCalledWith("/mine");
  await act(async () => renderer?.unmount());
  renderer = undefined;
  expect(mocks.destroy).toHaveBeenCalledOnce();
});

it("iOS 不初始化或监听埋点", async () => {
  await act(async () => { renderer = create(<IosHost />); });
  expect(mocks.init).not.toHaveBeenCalled();
  expect(mocks.visitPage).not.toHaveBeenCalled();
});
