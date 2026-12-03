import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";

import { WalletTransactionCard, type WalletTransaction } from "./WalletTransactionCard";

vi.mock("react-native", () => ({
  Text: "Text",
  View: "View",
  StyleSheet: { create: <T,>(styles: T) => styles },
}));
vi.mock("@/shared/theme/typography", () => ({ getDDinProStyle: () => ({}) }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer | undefined;

afterEach(async () => {
  await act(async () => { renderer?.unmount(); });
  renderer = undefined;
});

const entry: WalletTransaction = {
  id: "ledger-1",
  amount: -9,
  type: "订单支付",
  sourceInfo: "订单结算",
  timestamp: "2026-12-03 16:10",
};

it.each(["钻石", "竹子"] as const)("%s 明细展示完整订单号并支持选择复制", async (unit) => {
  const orderNo = "000123456789012345678901234567890";
  await act(async () => {
    renderer = create(<WalletTransactionCard entry={{ ...entry, orderNo }} unit={unit} />);
  });
  const texts = renderer!.root.findAllByType("Text" as ElementType);
  const values = texts.map((text) => text.props.children);
  expect(values).toContain("订单号");
  expect(values).not.toContain("订单ID");
  expect(values.indexOf(orderNo)).toBeLessThan(values.indexOf("流水时间"));
  const orderText = texts.find((text) => text.props.children === orderNo);
  expect(orderText?.props.selectable).toBe(true);
  expect(orderText?.props.numberOfLines).toBeUndefined();
  expect(values).toContain("-9");
  expect(values).toContain(entry.timestamp);
});

it.each([undefined, ""])("缺少订单号（%s）时显示无，不用流水ID代替", async (orderNo) => {
  await act(async () => {
    renderer = create(<WalletTransactionCard entry={{ ...entry, orderNo }} unit="钻石" />);
  });
  const texts = renderer!.root.findAllByType("Text" as ElementType).map((text) => text.props.children);
  expect(texts).toContain("订单号");
  expect(texts).toContain("无");
  expect(texts).not.toContain(entry.id);
});
