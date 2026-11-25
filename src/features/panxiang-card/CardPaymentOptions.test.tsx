import { useState, type ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CardPaymentOptions } from "./CardPaymentOptions";
import type { CardPayment } from "./panxiang-card";

vi.mock("react-native", () => ({
  Pressable: "Pressable", ScrollView: "ScrollView", Text: "Text", View: "View",
  StyleSheet: { create: <T,>(styles: T) => styles },
}));
vi.mock("@/shared/ui/CachedImage", () => ({ CachedImage: "Image" }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const PressableHost = "Pressable" as unknown as ElementType;
const scrollTo = vi.fn();
const cards: CardPayment[] = [
  { userCardId: 28, cardName: "第一张", balance: 100, payableAmount: 45 },
  { userCardId: "29", cardName: "第二张", balance: 100, payableAmount: 47.5 },
  { userCardId: "9007199254740993", cardName: "第三张", balance: 100, payableAmount: 49 },
];
cards.forEach(Object.freeze);
Object.freeze(cards);
let renderer: ReactTestRenderer;

beforeEach(() => { vi.clearAllMocks(); });
afterEach(async () => {
  if (renderer) {
    await act(async () => renderer.unmount());
  }
});

function optionNames() {
  return renderer.root.findAllByType(PressableHost).map((node) => node.props.accessibilityLabel.split("，")[0]);
}

const renderOptions = {
  createNodeMock: (element: { type: unknown }) => element.type === "ScrollView" ? { scrollTo } : null,
};

describe("支付方式选中卡置顶", () => {
  it.each([
    ["28", ["账户钻石", "第一张", "第二张", "第三张"]],
    ["29", ["账户钻石", "第二张", "第一张", "第三张"]],
    ["9007199254740993", ["账户钻石", "第三张", "第一张", "第二张"]],
    ["DIAMOND", ["账户钻石", "第一张", "第二张", "第三张"]],
    ["missing-card", ["账户钻石", "第一张", "第二张", "第三张"]],
  ])("选中 %s 时账户钻石始终第一，其余卡保持原顺序", async (selectedKey, expected) => {
    await act(async () => {
      renderer = create(<CardPaymentOptions cards={cards} selectedKey={selectedKey} onSelect={vi.fn()} />, renderOptions);
    });
    expect(optionNames()).toEqual(expected);
    expect(cards.map((card) => card.userCardId)).toEqual([28, "29", "9007199254740993"]);
  });

  it("切换卡后立即排到钻石后并滚回开头，切回钻石恢复原卡顺序", async () => {
    const onSelect = vi.fn();
    function Harness() {
      const [selectedKey, setSelectedKey] = useState("28");
      return <CardPaymentOptions cards={cards} selectedKey={selectedKey} onSelect={(key) => { onSelect(key); setSelectedKey(key); }} />;
    }
    await act(async () => { renderer = create(<Harness />, renderOptions); });
    scrollTo.mockClear();
    await act(async () => { renderer.root.findAllByType(PressableHost)[3].props.onPress(); });
    expect(onSelect).toHaveBeenLastCalledWith("9007199254740993");
    expect(optionNames()).toEqual(["账户钻石", "第三张", "第一张", "第二张"]);
    expect(renderer.root.findAllByType(PressableHost)[1].props.accessibilityState.checked).toBe(true);
    expect(scrollTo).toHaveBeenLastCalledWith({ x: 0, animated: false });
    await act(async () => { renderer.root.findAllByType(PressableHost)[0].props.onPress(); });
    expect(onSelect).toHaveBeenLastCalledWith("DIAMOND");
    expect(optionNames()).toEqual(["账户钻石", "第一张", "第二张", "第三张"]);
    expect(renderer.root.findAllByType(PressableHost)[0].props.accessibilityState.checked).toBe(true);
  });

  it("接口刷新改变卡顺序后仍保持选中卡紧邻钻石", async () => {
    await act(async () => {
      renderer = create(<CardPaymentOptions cards={cards} selectedKey="29" onSelect={vi.fn()} />, renderOptions);
    });
    await act(async () => {
      renderer.update(<CardPaymentOptions cards={[cards[2], cards[0], cards[1]]} selectedKey="29" onSelect={vi.fn()} />);
    });
    expect(optionNames()).toEqual(["账户钻石", "第二张", "第三张", "第一张"]);
  });

  it("余额不足的卡仍不可选", async () => {
    await act(async () => {
      renderer = create(<CardPaymentOptions cards={[...cards, { userCardId: "insufficient", cardName: "不足卡", balance: 1, payableAmount: 50 }]} selectedKey="29" onSelect={vi.fn()} />, renderOptions);
    });
    expect(optionNames()).toEqual(["账户钻石", "第二张", "第一张", "第三张", "不足卡"]);
    expect(renderer.root.findAllByType(PressableHost)[4].props.disabled).toBe(true);
  });

  it("没有卡时隐藏选项，加载一张卡后保持钻石在前", async () => {
    await act(async () => {
      renderer = create(<CardPaymentOptions cards={[]} selectedKey="28" onSelect={vi.fn()} />, renderOptions);
    });
    expect(renderer.toJSON()).toBeNull();
    await act(async () => {
      renderer.update(<CardPaymentOptions cards={[cards[0]]} selectedKey="28" onSelect={vi.fn()} />);
    });
    expect(optionNames()).toEqual(["账户钻石", "第一张"]);
  });
});
