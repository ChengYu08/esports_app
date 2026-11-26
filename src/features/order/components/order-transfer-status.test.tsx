import { createRequire } from "node:module";
import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import { OrderCard } from "./OrderCard";
import { OrderTransferInfoBlock } from "./OrderTransferInfoBlock";
import type { OrderItemModel } from "../order.types";
import type { OrderTransferInfo } from "../order-transfer";

vi.mock("react-native", () => ({
  View: "View", Text: "Text", Pressable: "Pressable", AppState: { currentState: "active" },
  StyleSheet: { create: <T,>(value: T) => value },
}));
vi.mock("@fluentui/react-native-icons", () => ({ Copy16Regular: "Icon" }));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
vi.mock("@/shared/ui/app-toast", () => ({ showToast: vi.fn() }));
vi.mock("@/shared/ui/CachedImage", () => ({ CachedImage: "Image" }));
vi.mock("@/shared/theme/typography", () => ({ SYSTEM_FONT: "System" }));
const nodeRequire = createRequire(import.meta.url);
for (const extension of [".svg", ".webp"]) {
  nodeRequire.extensions[extension] = (module) => { module.exports = 1; };
}
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer;
afterEach(async () => { await act(async () => renderer.unmount()); });
const base: OrderItemModel = {
  id: "42", status: "inService", statusLabel: "服务中", sellerName: "老板", sellerAvatar: 1,
  serviceName: "陪玩", gameName: "游戏", unitPrice: "30", quantity: 1, totalPrice: "30", actions: [],
};

it.each(["列表", "详情"])("%s 中已转出陪玩只显示已转出，不显示下一轮撤销状态", async (surface) => {
  const info: OrderTransferInfo = { status: "REVOKED", viewerTransferredOut: true };
  await act(async () => {
    renderer = create(surface === "列表"
      ? <OrderCard item={{ ...base, statusLabel: "已转出", orderTransferInfo: info }} scope="accept" onAction={vi.fn()} />
      : <OrderTransferInfoBlock info={info} />);
  });
  const text = renderer.root.findAllByType("Text" as unknown as ElementType).map((node) => node.children.join("")).join("|");
  expect(text).toContain("已转出");
  expect(text).not.toContain("已撤销");
});

it.each(["列表", "详情"])("%s 中当前承接陪玩仍显示本轮已撤销", async (surface) => {
  const info: OrderTransferInfo = { status: "REVOKED", viewerIsCurrentReceiver: true };
  await act(async () => {
    renderer = create(surface === "列表"
      ? <OrderCard item={{ ...base, orderTransferInfo: info }} scope="accept" onAction={vi.fn()} />
      : <OrderTransferInfoBlock info={info} />);
  });
  const text = renderer.root.findAllByType("Text" as unknown as ElementType).map((node) => node.children.join("")).join("|");
  expect(text).toContain("已撤销");
  expect(text).not.toContain("已转出");
});
