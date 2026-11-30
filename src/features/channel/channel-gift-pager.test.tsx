import fs from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import React from "react";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const options = { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, esModuleInterop: true };

function compile(source: string, context: Record<string, unknown>) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: options }).outputText, { exports, ...context });
  return exports as { childrenWithOverriddenStyle: (children: React.ReactNode) => React.ReactElement[] };
}

// 执行页面真实的条件分支和已安装的原始 PagerView 转换函数，不能把 PagerView mock 成字符串掩盖红屏。
const file = fs.readFileSync(new URL("./screens/ChannelLobbyScreen.tsx", import.meta.url), "utf8");
const tree = ts.createSourceFile("screen.tsx", file, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let expression = "";
function findPage(node: ts.Node) {
  if (ts.isJsxElement(node) && node.openingElement.tagName.getText(tree) === "AnimatedPagerView") {
    for (const child of node.children) {
      if (ts.isJsxExpression(child) && child.expression?.getText(tree).startsWith("giftRoomKey ?")) {
        expression = child.expression.getText(tree);
      }
    }
  }
  ts.forEachChild(node, findPage);
}
findPage(tree);

function giftPage(giftRoomKey: string) {
  expect(expression).not.toBe("");
  const context = {
    React, View: "View", ChannelGiftRecordList: "ChannelGiftRecordList", giftRoomKey,
    styles: { pagerPage: {} }, isGiftVisible: true, tab: "gifts", giftRecordNotices: [],
    loadMoreGiftRecords: () => {}, giftRecords: { refetch: () => {} }, result: undefined,
  };
  vm.runInNewContext(ts.transpileModule(`result = (${expression});`, { compilerOptions: options }).outputText, context);
  return context.result;
}

describe.each(["utils.ios.tsx", "utils.tsx"])("频道礼物分页 %s", (name) => {
  const path = require.resolve(`react-native-pager-view/src/${name}`);
  const { childrenWithOverriddenStyle } = compile(fs.readFileSync(path, "utf8"), {
    require: (id: string) => id === "react" ? React : { View: "View", StyleSheet: { absoluteFill: {} } },
  });

  it("房间尚未就绪、就绪、退出时分别为两页、三页、两页且不崩溃", () => {
    for (const key of ["", "room:version", ""]) {
      const pages = childrenWithOverriddenStyle([
        <div key="chat" />, <div key="orders" />, giftPage(key),
      ]);
      expect(pages).toHaveLength(key ? 3 : 2);
      expect(pages.map((page) => (page.props as { children: React.ReactElement }).children.type))
        .toEqual(key ? ["div", "div", "View"] : ["div", "div"]);
    }
  });
});
