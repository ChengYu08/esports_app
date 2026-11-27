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
vi.mock("@/shared/theme/typography", () => ({ SYSTEM_FONT: "PingFang SC" }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const PressableHost = "Pressable" as unknown as ElementType;
const TextHost = "Text" as unknown as ElementType;
const ImageHost = "Image" as unknown as ElementType;
const ScrollViewHost = "ScrollView" as unknown as ElementType;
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

describe("支付方式固定展示顺序", () => {
  it.each([
    [100, false],
    [0, true],
  ])("余额为 %s 时保留背景和底部余额，不展示提示行，并保持禁选状态正确", async (balance, insufficient) => {
    await act(async () => {
      renderer = create(
        <CardPaymentOptions
          cards={[{ ...cards[0], balance, discountText: "下单享受9折优惠", bgUrl: "https://example.com/card.png" }]}
          diamondPayableAmount={50}
          selectedKey="DIAMOND"
          onSelect={vi.fn()}
        />,
        renderOptions,
      );
    });
    const [diamondOption, cardOption] = renderer.root.findAllByType(PressableHost);
    const text = cardOption.findAllByType(TextHost).map((node) => node.children.join(""));
    expect(text).toEqual([
      "第一张", "下单享受9折优惠",
      `余额 ${balance} 钻石`,
    ]);
    expect(cardOption.findByType(ImageHost).props.source).toBe("https://example.com/card.png");
    expect(cardOption.props.accessibilityLabel).toBe([
      "第一张", "下单享受9折优惠", ...(insufficient ? ["余额不足"] : []), `余额 ${balance} 钻石`,
    ].join("，"));
    expect(cardOption.props.accessibilityLabel).not.toContain("应付");
    expect(cardOption.props.disabled).toBe(insufficient);
    expect(diamondOption.props.accessibilityLabel).toBe("账户钻石，应付 50 钻石");
    expect(diamondOption.findAllByType(TextHost).map((node) => node.children.join(""))).toEqual(["账户钻石", "应付 50 钻石"]);
  });

  it.each([
    ["28", ["账户钻石", "第一张", "第二张", "第三张"]],
    ["29", ["账户钻石", "第一张", "第二张", "第三张"]],
    ["9007199254740993", ["账户钻石", "第一张", "第二张", "第三张"]],
    ["DIAMOND", ["账户钻石", "第一张", "第二张", "第三张"]],
    ["missing-card", ["账户钻石", "第一张", "第二张", "第三张"]],
  ])("选中 %s 时账户钻石始终第一，其余卡保持原顺序", async (selectedKey, expected) => {
    await act(async () => {
      renderer = create(<CardPaymentOptions cards={cards} selectedKey={selectedKey} onSelect={vi.fn()} />, renderOptions);
    });
    expect(optionNames()).toEqual(expected);
    expect(cards.map((card) => card.userCardId)).toEqual([28, "29", "9007199254740993"]);
  });

  it("连续切换卡和账户钻石时只更新选中态，不重排或滚回开头", async () => {
    const onSelect = vi.fn();
    function Harness() {
      const [selectedKey, setSelectedKey] = useState("28");
      return <CardPaymentOptions cards={cards} selectedKey={selectedKey} onSelect={(key) => { onSelect(key); setSelectedKey(key); }} />;
    }
    await act(async () => { renderer = create(<Harness />, renderOptions); });
    const scrollView = renderer.root.findByType(ScrollViewHost);
    scrollTo.mockClear();
    await act(async () => { renderer.root.findAllByType(PressableHost)[3].props.onPress(); });
    expect(onSelect).toHaveBeenLastCalledWith("9007199254740993");
    expect(optionNames()).toEqual(["账户钻石", "第一张", "第二张", "第三张"]);
    expect(renderer.root.findAllByType(PressableHost)[3].props.accessibilityState.checked).toBe(true);
    expect(renderer.root.findAllByType(PressableHost)[1].props.accessibilityState.checked).toBe(false);
    expect(renderer.root.findByType(ScrollViewHost)).toBe(scrollView);
    expect(scrollTo).not.toHaveBeenCalled();
    await act(async () => { renderer.root.findAllByType(PressableHost)[2].props.onPress(); });
    expect(onSelect).toHaveBeenLastCalledWith("29");
    expect(optionNames()).toEqual(["账户钻石", "第一张", "第二张", "第三张"]);
    expect(renderer.root.findAllByType(PressableHost)[2].props.accessibilityState.checked).toBe(true);
    await act(async () => { renderer.root.findAllByType(PressableHost)[0].props.onPress(); });
    expect(onSelect).toHaveBeenLastCalledWith("DIAMOND");
    expect(optionNames()).toEqual(["账户钻石", "第一张", "第二张", "第三张"]);
    expect(renderer.root.findAllByType(PressableHost)[0].props.accessibilityState.checked).toBe(true);
    expect(renderer.root.findByType(ScrollViewHost)).toBe(scrollView);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("接口刷新时采用新的卡片顺序，不将选中卡移到前面", async () => {
    await act(async () => {
      renderer = create(<CardPaymentOptions cards={cards} selectedKey="29" onSelect={vi.fn()} />, renderOptions);
    });
    await act(async () => {
      renderer.update(<CardPaymentOptions cards={[cards[2], cards[0], cards[1]]} selectedKey="29" onSelect={vi.fn()} />);
    });
    expect(optionNames()).toEqual(["账户钻石", "第三张", "第一张", "第二张"]);
    expect(renderer.root.findAllByType(PressableHost)[3].props.accessibilityState.checked).toBe(true);
  });

  it("余额不足的卡仍不可选", async () => {
    await act(async () => {
      renderer = create(<CardPaymentOptions cards={[...cards, { userCardId: "insufficient", cardName: "不足卡", balance: 1, payableAmount: 50 }]} selectedKey="29" onSelect={vi.fn()} />, renderOptions);
    });
    expect(optionNames()).toEqual(["账户钻石", "第一张", "第二张", "第三张", "不足卡"]);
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
