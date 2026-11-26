import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AfterSaleCardMessage } from "../chat-message";
import { AfterSaleOrderCard } from "./AfterSaleOrderCard";

vi.mock("@fluentui/react-native-icons", () => ({ HeadphonesRegular: "Icon" }));
vi.mock("react-native", () => ({
  Pressable: "Pressable", Text: "Text", View: "View",
  StyleSheet: { create: <T,>(value: T) => value, hairlineWidth: 1 },
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer;
afterEach(async () => { await act(async () => renderer.unmount()); });
const item: AfterSaleCardMessage = {
  id: "sale-1", kind: "afterSale", title: "订单服务不满意，申请售后～", time: "12:00", isMine: false,
  payload: { orderId: 42, orderNo: "DJ42", remark: "请协助换陪玩" },
};
const buttons = () => renderer.root.findAllByType("Pressable" as unknown as ElementType);

describe("售后卡片客服处理入口", () => {
  it("收到的售后卡片传订单标识给共用后台跳转", async () => {
    const open = vi.fn();
    await act(async () => { renderer = create(<AfterSaleOrderCard item={item} onOpenManage={open} />); });
    expect(buttons()).toHaveLength(1);
    await act(async () => { buttons()[0].props.onPress(); });
    expect(open).toHaveBeenCalledWith({ orderId: "42", orderNo: "DJ42" });
  });

  it.each([true, false])("本人发送=%s 时，有订单号才显示接收方处理按钮", async (isMine) => {
    await act(async () => { renderer = create(<AfterSaleOrderCard item={{ ...item, isMine, payload: { orderId: 42 } }} onOpenManage={vi.fn()} />); });
    expect(buttons()).toHaveLength(0);
  });

  it("老板发送的本人卡片保持只读", async () => {
    await act(async () => { renderer = create(<AfterSaleOrderCard item={{ ...item, isMine: true }} onOpenManage={vi.fn()} />); });
    expect(buttons()).toHaveLength(0);
  });
});
