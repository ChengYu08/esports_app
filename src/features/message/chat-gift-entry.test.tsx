import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import React from "react";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";

import { isSelfConversationId, isSystemConversationId } from "./system-conversations";

// 执行聊天页实际的入口条件与面板 JSX，避免单独复制权限规则导致回归漏检。
const source = readFileSync(new URL("./components/ChatConversation.tsx", import.meta.url), "utf8");
const tree = ts.createSourceFile("ChatConversation.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const expressions = new Map<string, string>();
let panel = "";
let composer = "";
function inspect(node: ts.Node) {
  if (ts.isVariableDeclaration(node) && node.initializer && ["isCustomerService", "canSendGift", "giftPanelVisible"].includes(node.name.getText(tree))) {
    expressions.set(node.name.getText(tree), node.initializer.getText(tree));
  }
  if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(tree) === "PrivateGiftSheet") {
    let parent = node.parent;
    while (parent && !ts.isConditionalExpression(parent)) {
      parent = parent.parent;
    }
    panel = parent?.getText(tree) ?? "";
  }
  if (ts.isJsxAttribute(node) && node.name.getText(tree) === "onOpenGift" && node.initializer && ts.isJsxExpression(node.initializer)) {
    composer = node.initializer.expression!.getText(tree);
  }
  ts.forEachChild(node, inspect);
}
inspect(tree);

type Context = {
  customerService?: string;
  conversation?: { isCustomerService?: boolean };
  conversationId: string;
  userId?: string;
  accessToken?: string;
  isSheet: boolean;
  isPeerBlacklisted: boolean;
  giftVisible: boolean;
};
function entry(overrides: Partial<Context> = {}) {
  const values: Context = { customerService: undefined, conversation: undefined, conversationId: "42", userId: "7", accessToken: "token", isSheet: false, isPeerBlacklisted: false, giftVisible: true, ...overrides };
  const toggleGift = vi.fn();
  const context = {
    ...values, React, PrivateGiftSheet: "PrivateGiftSheet",
    isSystemConversation: isSystemConversationId(values.conversationId),
    isSelfConversation: isSelfConversationId(values.conversationId, values.userId),
    toggleGift, giftSheetRef: { current: null }, giftForeground: true, myNickname: "我", conversationBaseTitle: "客服小盼", giftSource: "IM_SESSION",
    closeGift: vi.fn(), openGiftRecharge: vi.fn(), handleGiftSent: vi.fn(), deferGiftEchoes: vi.fn(), prepareGift: vi.fn(),
  };
  expect(expressions.size).toBe(3);
  expect(panel).not.toBe("");
  expect(composer).not.toBe("");
  const code = `${[...expressions].map(([name, expression]) => `const ${name} = ${expression};`).join("\n")}
    ({ isCustomerService, canSendGift, onOpenGift: (${composer}), panel: (${panel}) });`;
  const result = runInNewContext(ts.transpileModule(code, {
    compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, context) as {
    isCustomerService: boolean;
    canSendGift: boolean;
    onOpenGift?: () => void;
    panel: React.ReactElement<{ visible: boolean; receiverId: string; source: string }> | null;
  };
  return { ...result, toggleGift };
}

describe("客服聊天送礼入口", () => {
  it.each([
    { customerService: "1" },
    { conversation: { isCustomerService: true } },
  ])("客服入口或消息列表恢复的会话均可打开当前对端的私聊送礼面板：%j", (context) => {
    const result = entry(context);
    expect(result.isCustomerService).toBe(true);
    expect(result.canSendGift).toBe(true);
    expect(result.onOpenGift).toBe(result.toggleGift);
    result.onOpenGift?.();
    expect(result.toggleGift).toHaveBeenCalledOnce();
    expect(result.panel?.props).toMatchObject({ visible: true, receiverId: "42", source: "IM_SESSION" });
  });

  it("普通私聊继续允许送礼，面板关闭时保留入口", () => {
    const result = entry({ giftVisible: false });
    expect(result.canSendGift).toBe(true);
    expect(result.onOpenGift).toBe(result.toggleGift);
    expect(result.panel?.props.visible).toBe(false);
  });

  it.each([
    { name: "黑名单", isPeerBlacklisted: true },
    { name: "本人", conversationId: "7" },
    { name: "系统通知", conversationId: "50000000" },
    { name: "派单助手", conversationId: "rc_p_50000001" },
    { name: "订单助手", conversationId: "50000002" },
    { name: "无效对端", conversationId: "invalid" },
    { name: "无会话目标", conversationId: "" },
    { name: "未登录", userId: undefined },
    { name: "无有效凭证", accessToken: undefined },
    { name: "嵌入式聊天", isSheet: true },
  ])("保留 $name 的既有入口限制，客服标记不能绕过", (context) => {
    const result = entry({ customerService: "1", ...context });
    expect(result.onOpenGift).toBeUndefined();
    expect(result.panel).toBeNull();
  });
});
