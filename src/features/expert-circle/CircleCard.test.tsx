import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Club } from "@/features/home/api/home.types";
import { CircleCard } from "./CircleCard";

const mocks = vi.hoisted(() => ({
  enabled: false,
  isError: false,
  isPending: false,
  refetch: vi.fn(),
  push: vi.fn(),
}));
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  StyleSheet: { create: (value: unknown) => value, hairlineWidth: 1 },
}));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
vi.mock("@fluentui/react-native-icons", () => ({
  PeopleCommunity24Regular: "PeopleIcon", ChevronRight20Regular: "ArrowIcon",
}));
vi.mock("expo-router", () => ({ router: { push: mocks.push } }));
vi.mock("@/shared/ui/FadeInImage", () => ({ FadeInImage: "Image" }));
vi.mock("@/shared/motion/MotionPressable", () => ({
  MotionPressable: "Pressable",
}));
vi.mock("./circle.api", () => ({ fetchCircleChannel: vi.fn() }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({
    data: mocks.enabled ? { enabled: true } : null,
    isPending: mocks.isPending,
    isError: mocks.isError,
    refetch: mocks.refetch,
  }),
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer | undefined;
const club: Club = {
  id: "12",
  name: "测试圈子",
  description: "禁止展示公告",
  clubTag: "禁止展示标签",
  coverUrl: "https://example.com/cover.png",
  memberCount: 12,
  onlineCount: 3,
  clubCode: "10001",
};
function renderCard() {
  act(() => {
    renderer = create(<CircleCard club={club} active />);
  });
}
function press(label: string) {
  const button = renderer!.root.findByProps({ accessibilityLabel: label });
  act(() => button.props.onPress());
}
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = undefined;
  mocks.enabled = false;
  mocks.isError = false;
  mocks.isPending = false;
  vi.clearAllMocks();
});

describe("原型圈子卡片", () => {
  it("不渲染公告或俱乐部标签，并准确区分成员人数", () => {
    renderCard();
    const text = renderer!.root
      .findAllByType("Text" as unknown as ElementType)
      .map((node) => node.props.children)
      .flat()
      .join("");
    expect(text).not.toContain("禁止展示");
    expect(text).toContain("12位圈友");
    expect(text).not.toContain("3位圈友");
    const cover = renderer!.root.findByProps({ testID: "circle-card-cover" });
    expect(cover.findByProps({ accessibilityLabel: "圈子成员 12人" })).toBeTruthy();
    expect(text).toContain("10001");
  });
  it("无大厅时直接查看圈内大神", () => {
    renderCard();
    press("查看测试圈子圈内大神");
    expect(mocks.push).toHaveBeenCalledWith({
      pathname: "/club/[id]",
      params: { id: "12" },
    });
  });
  it("没有配置游戏图标时仍保留可识别的游戏入口标识", () => {
    act(() => {
      renderer = create(<CircleCard club={{ ...club, games: [{ id: 1, name: "三角洲行动" }] }} active />);
    });
    const game = renderer!.root.findByProps({ accessibilityLabel: "三角洲行动" });
    expect(game.findByType("Text" as unknown as ElementType).props.children).toBe("三");
  });
  it("已开启大厅时进入真实目录路由", () => {
    mocks.enabled = true;
    renderCard();
    press("进入测试圈子互动大厅");
    expect(mocks.push).toHaveBeenCalledWith({
      pathname: "/club/circle-lobby",
      params: { clubId: "12", name: "测试圈子" },
    });
  });
  it("目录请求失败提供重试，不误判为没有大厅", () => {
    mocks.isError = true;
    renderCard();
    press("重试获取大厅");
    expect(mocks.refetch).toHaveBeenCalledOnce();
    expect(mocks.push).not.toHaveBeenCalled();
  });
  it("加载大厅期间仍可从封面浏览圈子资料", () => {
    mocks.isPending = true;
    renderCard();
    press("查看测试圈子");
    expect(mocks.push).toHaveBeenCalledWith({
      pathname: "/club/[id]",
      params: { id: "12" },
    });
  });
});
