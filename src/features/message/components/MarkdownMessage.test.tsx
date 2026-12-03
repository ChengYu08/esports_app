import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";

import { MarkdownMessage } from "./MarkdownMessage";

vi.mock("react-native", () => ({
  Text: "Text",
  View: "View",
  StyleSheet: { create: <T,>(styles: T) => styles },
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer | undefined;

afterEach(async () => {
  await act(async () => { renderer?.unmount(); });
  renderer = undefined;
});

it("审核通知显示正常正文并突出审核结果，不暴露 HTML 标签", async () => {
  await act(async () => {
    renderer = create(
      <MarkdownMessage content={'### 盼享卡通知\n\n您的盼享卡<u style="text-decoration: underline dashed;"><strong>已通过审核</strong></u>，请前往后台上架。'} />,
    );
  });
  const textNodes = renderer!.root.findAllByType("Text" as ElementType);
  const visibleText = textNodes
    .map((node) => node.props.children)
    .filter((child): child is string => typeof child === "string")
    .join("");
  expect(visibleText).toBe("盼享卡通知您的盼享卡已通过审核，请前往后台上架。");
  const result = textNodes.find((node) => node.props.children === "已通过审核");
  expect(result?.props.style.flat(Infinity)).toEqual(expect.arrayContaining([
    { fontWeight: "700" },
    { textDecorationLine: "underline", textDecorationStyle: "dashed" },
  ]));
});
