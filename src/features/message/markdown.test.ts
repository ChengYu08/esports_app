import { describe, expect, it } from "vitest";

import { parseMarkdown, parseMarkdownInline } from "./markdown";

describe("parseMarkdownInline", () => {
  it("parses bold, italic, strike and code spans with plain text in between", () => {
    expect(parseMarkdownInline("加粗**重要**斜体*注意*删除~~废弃~~代码`QM123`")).toEqual([
      { text: "加粗" },
      { text: "重要", bold: true },
      { text: "斜体" },
      { text: "注意", italic: true },
      { text: "删除" },
      { text: "废弃", strike: true },
      { text: "代码" },
      { text: "QM123", code: true },
    ]);
  });

  it("returns the raw text when no markers are present", () => {
    expect(parseMarkdownInline("普通通知内容")).toEqual([{ text: "普通通知内容" }]);
  });

  it("盼享卡审核状态保留加粗和虚线下划线，不显示 HTML 标签", () => {
    expect(parseMarkdownInline('您俱乐部申请的无限畅玩卡<u style="text-decoration: underline dashed;"><strong>已通过审核</strong></u>，您可以前往俱乐部后台上架销售。')).toEqual([
      { text: "您俱乐部申请的无限畅玩卡" },
      { text: "已通过审核", bold: true, underline: true, underlineStyle: "dashed" },
      { text: "，您可以前往俱乐部后台上架销售。" },
    ]);
  });

  it("反向嵌套及连续标签不丢失前后文字", () => {
    expect(parseMarkdownInline('<STRONG><U>未通过审核</U></STRONG>，原因：<b>信息不完整</b>。')).toEqual([
      { text: "未通过审核", bold: true, underline: true },
      { text: "，原因：" },
      { text: "信息不完整", bold: true },
      { text: "。" },
    ]);
  });

  it("HTML 与 Markdown 强调可嵌套，行内代码中的标签保持字面量", () => {
    expect(parseMarkdownInline('**<u>审核状态</u>**：<u>~~已撤销~~</u>，`<strong>示例</strong>`')).toEqual([
      { text: "审核状态", bold: true, underline: true },
      { text: "：" },
      { text: "已撤销", strike: true, underline: true },
      { text: "，" },
      { text: "<strong>示例</strong>", code: true },
    ]);
  });

  it("正确识别带单引号、换行和大于号的属性", () => {
    expect(parseMarkdownInline("<u title='1 > 0'\nstyle='text-decoration-style: dashed'><strong>已通过\n审核</strong></u>")).toEqual([
      { text: "已通过\n审核", bold: true, underline: true, underlineStyle: "dashed" },
    ]);
  });
});

describe("parseMarkdown", () => {
  it("盼享卡通知保留 Markdown 标题、正文及时间", () => {
    expect(parseMarkdown('### 盼享卡通知\n\n盼享卡<u style="text-decoration: underline dashed;"><strong>已通过审核</strong></u>。\n\n时间：2026-12-03 15:02:49')).toEqual([
      { type: "heading", level: 3, inlines: [{ text: "盼享卡通知" }] },
      { type: "paragraph", inlines: [
        { text: "盼享卡" },
        { text: "已通过审核", bold: true, underline: true, underlineStyle: "dashed" },
        { text: "。" },
      ] },
      { type: "paragraph", inlines: [{ text: "时间：2026-12-03 15:02:49" }] },
    ]);
  });

  it("parses the quick match cancellation notice into heading and paragraphs", () => {
    const content = "### 快速匹配取消通知\n\n您发起的快速匹配，因30分钟未确认自动取消。\n\n开始匹配单号: QM2114996677449506818\n时间: 2026-10-27 16:54:37";
    expect(parseMarkdown(content)).toEqual([
      { type: "heading", level: 3, inlines: [{ text: "快速匹配取消通知" }] },
      { type: "paragraph", inlines: [{ text: "您发起的快速匹配，因30分钟未确认自动取消。" }] },
      {
        type: "paragraph",
        inlines: [{ text: "开始匹配单号: QM2114996677449506818\n时间: 2026-10-27 16:54:37" }],
      },
    ]);
  });

  it("groups consecutive bullet lines into one unordered list", () => {
    expect(parseMarkdown("- 第一条\n- 第二条\n* 第三条")).toEqual([
      {
        type: "list",
        ordered: false,
        items: [
          { marker: "•", inlines: [{ text: "第一条" }] },
          { marker: "•", inlines: [{ text: "第二条" }] },
          { marker: "•", inlines: [{ text: "第三条" }] },
        ],
      },
    ]);
  });

  it("groups numbered lines into one ordered list keeping the numbers", () => {
    expect(parseMarkdown("1. 第一步\n2. 第二步")).toEqual([
      {
        type: "list",
        ordered: true,
        items: [
          { marker: "1.", inlines: [{ text: "第一步" }] },
          { marker: "2.", inlines: [{ text: "第二步" }] },
        ],
      },
    ]);
  });

  it("folds quoted lines into a paragraph without the marker", () => {
    expect(parseMarkdown("> 引用第一行\n> 引用第二行")).toEqual([
      { type: "paragraph", inlines: [{ text: "引用第一行\n引用第二行" }] },
    ]);
  });

  it("returns an empty block list for blank content", () => {
    expect(parseMarkdown("")).toEqual([]);
    expect(parseMarkdown("\n\n")).toEqual([]);
  });

  it("keeps heading levels between 1 and 6", () => {
    const blocks = parseMarkdown("## 标题二\n###### 标题六");
    expect(blocks).toEqual([
      { type: "heading", level: 2, inlines: [{ text: "标题二" }] },
      { type: "heading", level: 6, inlines: [{ text: "标题六" }] },
    ]);
  });
});
