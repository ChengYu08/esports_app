import { createRequire } from "node:module";
import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  services: { isFetching: false, isPending: false, isError: false, data: { serviceDetails: [] as { exclusiveServiceMethod: string; qrImageUrl?: string | null }[] }, refetch: vi.fn() },
}));
vi.mock("react-native", () => ({ Pressable: "Pressable", Text: "Text", View: "View", StyleSheet: { absoluteFill: {}, create: (styles: unknown) => styles } }));
vi.mock("@fluentui/react-native-icons", () => ({ Dismiss24Regular: "Dismiss", Phone24Regular: "Phone", Scan24Regular: "Scan" }));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
vi.mock("@/shared/ui/BottomSheet", async () => {
  const React = await import("react");
  return { BottomSheet: ({ children, overlay }: { children: React.ReactNode; overlay: React.ReactNode }) => React.createElement("Sheet", null, children, overlay) };
});
vi.mock("../hooks/use-member-privileges", () => ({ useMemberPrivileges: () => ({
  query: { data: [], isFetching: false, isSuccess: true, isError: false },
  services: mocks.services, mutation: { isPending: false, mutate: vi.fn() },
}) }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const nodeRequire = createRequire(import.meta.url);
nodeRequire.extensions[".png"] = (module) => { module.exports = 1; };
nodeRequire.extensions[".svg"] = (module) => { module.exports = 1; };
const { MemberSettingsSheet } = await import("./MemberSettingsSheet");
const PressableHost = "Pressable" as ElementType;
const ImageHost = "Image" as ElementType;
let renderer: ReactTestRenderer;

beforeEach(() => { mocks.services.data.serviceDetails = []; });
afterEach(() => { act(() => renderer?.unmount()); });

function open(label: string) {
  const button = renderer.root.findAllByType(PressableHost).find((node) => node.findAllByType("Text" as ElementType).some((text) => text.props.children === label));
  expect(button).toBeDefined();
  act(() => button?.props.onPress());
}

describe("会员服务二维码", () => {
  it("未开通时提示，不展示二维码", () => {
    act(() => { renderer = create(<MemberSettingsSheet visible onClose={() => {}} themeKey="gold" />); });
    open("获取靓号");
    expect(renderer.root.findAllByType("Text" as ElementType).some((node) => node.props.children === "当前会员等级未开通该权益")).toBe(true);
    expect(renderer.root.findAllByType(ImageHost).some((image) => image.props.accessibilityLabel === "客服二维码")).toBe(false);
  });

  it.each([
    ["获取靓号", "WECOM"],
    ["去添加", "PRETTY_NUMBER"],
  ])("只开通另一项服务时点击%s显示未开通提示", (label, otherMethod) => {
    mocks.services.data.serviceDetails = [{ exclusiveServiceMethod: otherMethod, qrImageUrl: "https://example.com/other.png" }];
    act(() => { renderer = create(<MemberSettingsSheet visible onClose={() => {}} themeKey="gold" />); });
    open(label);
    expect(renderer.root.findAllByType("Text" as ElementType).some((node) => node.props.children === "当前会员等级未开通该权益")).toBe(true);
    expect(renderer.root.findAllByType(ImageHost).some((image) => image.props.accessibilityLabel === "客服二维码")).toBe(false);
  });

  it("连续点击不同未开通项时展示最新提示", () => {
    act(() => { renderer = create(<MemberSettingsSheet visible onClose={() => {}} themeKey="gold" />); });
    open("获取靓号");
    const switchRow = renderer.root.findAllByType(PressableHost).find((node) => node.props.accessibilityLabel === "财富隐身");
    act(() => switchRow?.props.onPress());
    expect(renderer.root.findAllByType("Text" as ElementType).some((node) => node.props.children === "当前会员等级未开通财富隐身权益")).toBe(true);
  });

  it("根据服务类型展示对应的服务端二维码", () => {
    mocks.services.data.serviceDetails = [{ exclusiveServiceMethod: "PRETTY_NUMBER", qrImageUrl: "https://example.com/number.png" }, { exclusiveServiceMethod: "WECOM", qrImageUrl: "https://example.com/service.png" }];
    act(() => { renderer = create(<MemberSettingsSheet visible onClose={() => {}} themeKey="gold" />); });
    open("去添加");
    const qr = renderer.root.findAllByType(ImageHost).find((image) => image.props.accessibilityLabel === "客服二维码");
    expect(qr?.props.source).toEqual({ uri: "https://example.com/service.png" });
  });

  it("靓号入口显示靓号二维码及对应文案", () => {
    mocks.services.data.serviceDetails = [{ exclusiveServiceMethod: "PRETTY_NUMBER", qrImageUrl: "https://example.com/number.png" }];
    act(() => { renderer = create(<MemberSettingsSheet visible onClose={() => {}} themeKey="gold" />); });
    open("获取靓号");
    const qr = renderer.root.findAllByType(ImageHost).find((image) => image.props.accessibilityLabel === "客服二维码");
    expect(qr?.props.source).toEqual({ uri: "https://example.com/number.png" });
    expect(renderer.root.findAllByType("Text" as ElementType).some((text) => text.props.children === "尊享会员专属靓号")).toBe(true);
  });

  it("已开通但未配置二维码时给出提示", () => {
    mocks.services.data.serviceDetails = [{ exclusiveServiceMethod: "PRETTY_NUMBER", qrImageUrl: " " }];
    act(() => { renderer = create(<MemberSettingsSheet visible onClose={() => {}} themeKey="gold" />); });
    open("获取靓号");
    expect(renderer.root.findAllByType("Text" as ElementType).some((node) => node.props.children === "客服二维码暂未配置，请稍后再试")).toBe(true);
  });
});


describe("未解锁的会员开关", () => {
  it.each(["昵称变色", "财富隐身"])("点击%s提示当前等级未开通", (title) => {
    act(() => { renderer = create(<MemberSettingsSheet visible onClose={() => {}} themeKey="gold" />); });
    const button = renderer.root.findAllByType(PressableHost).find((node) => node.props.accessibilityLabel === title);
    expect(button?.props.disabled).toBe(false);
    act(() => button?.props.onPress());
    expect(renderer.root.findAllByType("Text" as ElementType).some((node) => node.props.children === `当前会员等级未开通${title}权益`)).toBe(true);
  });
});


it("连续点击未解锁权益时不叠加提示", () => {
  act(() => { renderer = create(<MemberSettingsSheet visible onClose={() => {}} themeKey="gold" />); });
  const button = renderer.root.findAllByType(PressableHost).find((node) => node.props.accessibilityLabel === "昵称变色");
  act(() => { button?.props.onPress(); button?.props.onPress(); button?.props.onPress(); });
  expect(renderer.root.findAllByType("Text" as ElementType).filter((node) => node.props.children === "当前会员等级未开通昵称变色权益")).toHaveLength(1);
});
