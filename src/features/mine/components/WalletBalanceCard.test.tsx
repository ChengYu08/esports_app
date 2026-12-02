import { createRequire } from "node:module";
import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterAll, afterEach, expect, it, vi } from "vitest";

vi.mock("@fluentui/react-native-icons", () => ({ ChevronRight16Regular: "Icon" }));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("@/shared/theme/typography", () => ({ getDDinProStyle: () => ({ fontFamily: "D-DIN-PRO-600" }) }));
vi.mock("react-native", () => ({
  Pressable: "Pressable", Text: "Text", View: "View",
  StyleSheet: { create: <T,>(styles: T) => styles, absoluteFill: {}, hairlineWidth: 1 },
}));

const nodeRequire = createRequire(import.meta.url);
const assetExtensions = [".png", ".svg"];
const originalLoaders = assetExtensions.map((extension) => nodeRequire.extensions[extension]);
for (const extension of assetExtensions) {
  nodeRequire.extensions[extension] = (module) => { module.exports = 1; };
}
const { WalletBalanceCard } = await import("./WalletBalanceCard");
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer;
afterEach(async () => { await act(async () => { renderer?.unmount(); }); });
afterAll(() => {
  assetExtensions.forEach((extension, index) => {
    if (originalLoaders[index]) {
      nodeRequire.extensions[extension] = originalLoaders[index];
    } else {
      delete nodeRequire.extensions[extension];
    }
  });
});

it.each([
  { pendingBalance: 0, expected: "待结算竹子 0" },
  { pendingBalance: 34.65, expected: "待结算竹子 34.65" },
  { pendingBalance: null, expected: "待结算竹子 --" },
])("待结算余额 $pendingBalance 正确展示并与可用余额分开", async ({ pendingBalance, expected }) => {
  await act(async () => {
    renderer = create(<WalletBalanceCard currency="bamboo" balance={423.5} pendingBalance={pendingBalance} onDetails={vi.fn()} onAction={vi.fn()} />);
  });
  const texts = renderer.root.findAllByType("Text" as ElementType).map((node) => node.props.children);
  expect(texts).toContain(423.5);
  expect(texts).toContain(expected);
});

it("钻石卡片不展示待结算竹子，充值和明细入口保持可用", async () => {
  const onDetails = vi.fn();
  const onAction = vi.fn();
  await act(async () => {
    renderer = create(<WalletBalanceCard currency="diamond" balance={92593} pendingBalance={34.65} onDetails={onDetails} onAction={onAction} />);
  });
  expect(JSON.stringify(renderer.toJSON())).not.toContain("待结算竹子");
  await act(async () => {
    renderer.root.findByProps({ accessibilityLabel: "钻石明细" }).props.onPress();
    renderer.root.findByProps({ accessibilityLabel: "钻石充值" }).props.onPress();
  });
  expect(onDetails).toHaveBeenCalledOnce();
  expect(onAction).toHaveBeenCalledOnce();
});
