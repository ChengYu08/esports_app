import type { ElementType, ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import { OrderMultiCompanionSheet } from "./OrderMultiCompanionSheet";
import type { MultiCompanionCandidate } from "../order.api";

vi.mock("react-native", () => ({
  View: "View", Text: "Text", Pressable: "Pressable", TextInput: "Input",
  StyleSheet: { create: <T,>(value: T) => value }, useWindowDimensions: () => ({ height: 900 }),
  FlatList: ({ data, renderItem, ListFooterComponent, ListEmptyComponent }: {
    data: MultiCompanionCandidate[]; renderItem: (value: { item: MultiCompanionCandidate }) => ReactNode;
    ListFooterComponent: ReactNode; ListEmptyComponent: ReactNode;
  }) => <>{data.length ? data.map((item) => <section key={item.userId}>{renderItem({ item })}</section>) : ListEmptyComponent}{ListFooterComponent}</>,
}));
vi.mock("@fluentui/react-native-icons", () => ({ Checkmark16Regular: "Icon", ErrorCircle16Regular: "Icon", Search24Regular: "Icon" }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
vi.mock("@/shared/theme/typography", () => ({ SYSTEM_FONT: "System" }));
vi.mock("@/shared/ui/AppPrompt", () => ({ AppPrompt: "Prompt" }));
vi.mock("@/shared/ui/BottomSheet", () => ({ BottomSheet: "Sheet" }));
vi.mock("@/shared/ui/CachedImage", () => ({ CachedImage: "Image" }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer;
const candidates = [{ userId: 2, nickname: "陪玩甲" }, { userId: 3, nickname: "陪玩乙" }, { userId: 4, nickname: "陪玩丙" }];
const button = (label: string) => renderer.root.findByProps({ accessibilityLabel: label });
const checkbox = (index: number) => renderer.root.findAllByProps({ accessibilityRole: "checkbox" })[index];
afterEach(async () => { await act(async () => { renderer?.unmount(); }); });

it("选满人数才可接单，搜索时保留选择且可以移除", async () => {
  const confirm = vi.fn();
  await act(async () => { renderer = create(<OrderMultiCompanionSheet visible needSelect={2} candidates={candidates} onClose={vi.fn()} onConfirm={confirm} />); });
  expect(button("确认并接单").props.disabled).toBe(true);
  await act(async () => { checkbox(0).props.onPress(); });
  await act(async () => { checkbox(1).props.onPress(); });
  expect(button("确认并接单").props.disabled).toBe(false);
  expect(checkbox(2).props.disabled).toBe(true);
  await act(async () => { renderer.root.findByType("Input" as ElementType).props.onChangeText("丙"); });
  expect(button("移除陪玩 陪玩甲")).toBeDefined();
  await act(async () => { button("移除陪玩 陪玩甲").props.onPress(); });
  expect(button("确认并接单").props.disabled).toBe(true);
  await act(async () => { checkbox(0).props.onPress(); });
  await act(async () => { await button("确认并接单").props.onPress(); });
  expect(confirm).toHaveBeenCalledExactlyOnceWith([3, 4]);
});

it("确认请求期间关闭和连续提交都被拦截，失败后仍可重试", async () => {
  let reject!: (error: Error) => void;
  const confirm = vi.fn().mockReturnValueOnce(new Promise<void>((_, fail) => { reject = fail; }));
  const close = vi.fn();
  await act(async () => { renderer = create(<OrderMultiCompanionSheet visible needSelect={1} candidates={candidates} onClose={close} onConfirm={confirm} />); });
  await act(async () => { checkbox(0).props.onPress(); });
  let pending!: Promise<void>;
  await act(async () => {
    pending = button("确认并接单").props.onPress();
    button("确认并接单").props.onPress();
    button("取消选人").props.onPress();
    button("关闭选人弹窗").props.onPress();
  });
  expect(confirm).toHaveBeenCalledOnce();
  expect(close).not.toHaveBeenCalled();
  await act(async () => { reject(new Error("已被其他人接单")); await pending; });
  const overlay = renderer.root.findByType("Sheet" as ElementType).props.overlay;
  expect(overlay.props.message).toBe("已被其他人接单");
  expect(button("确认并接单").props.disabled).toBe(false);
  await act(async () => { button("取消选人").props.onPress(); });
  await act(async () => { button("取消选人").props.onPress(); });
  expect(close).toHaveBeenCalledOnce();
});

it("搜索候选由服务端筛选，靓号匹配结果不会被昵称过滤掉", async () => {
  const search = vi.fn();
  await act(async () => { renderer = create(<OrderMultiCompanionSheet visible needSelect={1} candidates={candidates} onSearchChange={search} onClose={vi.fn()} onConfirm={vi.fn()} />); });
  await act(async () => { renderer.root.findByType("Input" as ElementType).props.onChangeText("88888"); });
  expect(search).toHaveBeenCalledWith("88888");
  expect(renderer.root.findAllByProps({ accessibilityRole: "checkbox" })).toHaveLength(3);
});
