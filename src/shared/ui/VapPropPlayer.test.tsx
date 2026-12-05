import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import { getAssembledVapResource, peekAssembledVapResource } from "@/shared/prop-resource-cache";
import { VapPropPlayer } from "./VapPropPlayer";

vi.mock("expo", () => ({ requireNativeView: () => "NativeVap", requireOptionalNativeModule: () => ({}) }));
vi.mock("@/shared/prop-resource-cache", () => ({
  getAssembledVapResource: vi.fn(),
  peekAssembledVapResource: vi.fn(),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer | undefined;
afterEach(() => {
  if (renderer) {
    act(() => renderer?.unmount());
  }
  renderer = undefined;
  vi.resetAllMocks();
});

it("命中缓存时直接交给原生，只在首帧后报告加载成功", async () => {
  vi.mocked(peekAssembledVapResource).mockReturnValue("file:///cached.mp4");
  const onLoaded = vi.fn();
  const onFinished = vi.fn();
  await act(async () => {
    renderer = create(<VapPropPlayer source="resource" mode="nineSlice" loops={1} onLoaded={onLoaded} onFinished={onFinished} />);
  });
  const view = renderer!.root.find((node) => String(node.type) === "NativeVap");
  expect(view.props).toMatchObject({ source: "file:///cached.mp4", mode: "nineSlice", loops: 1 });
  expect(getAssembledVapResource).not.toHaveBeenCalled();
  expect(onLoaded).not.toHaveBeenCalled();
  await act(async () => { view.props.onLoad(); view.props.onLoad(); view.props.onFinish(); });
  expect(onLoaded).toHaveBeenCalledTimes(1);
  expect(onFinished).toHaveBeenCalledTimes(1);
});

it("卸载时取消组装订阅，之后的失败不会触发已销毁的调用方", async () => {
  let fail: ((error: Error) => void) | undefined;
  vi.mocked(getAssembledVapResource).mockImplementation(() => new Promise((_, reject) => { fail = reject; }));
  const onError = vi.fn();
  await act(async () => {
    renderer = create(<VapPropPlayer source="resource" onError={onError} />);
  });
  const signal = vi.mocked(getAssembledVapResource).mock.calls[0]?.[1];
  act(() => {
    renderer?.unmount();
    renderer = undefined;
  });
  expect(signal?.aborted).toBe(true);
  await act(async () => { fail?.(new Error("下载被中断")); });
  expect(onError).not.toHaveBeenCalled();
});
