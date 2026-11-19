import { describe, expect, it } from "vitest";
import { parseExamNotifyCard } from "./exam-notify-card";

describe("技能考核通知解析", () => {
  it("识别考核通过通知", () => {
    const content = "### 技能考核已通过\n\n恭喜你通过 【三角洲行动端游】-【航天基地技术局】-【黄金】 技能考核，已加入【盼之电竞自营俱乐部】。请联系俱乐部客服，完成接单准备后开始接单。";
    expect(parseExamNotifyCard(content)).toEqual({
      title: "技能考核已通过",
      body: "恭喜你通过 【三角洲行动端游】-【航天基地技术局】-【黄金】 技能考核，已加入【盼之电竞自营俱乐部】。请联系俱乐部客服，完成接单准备后开始接单。",
      passed: true,
    });
  });

  it("识别考核未通过通知并保留正文换行", () => {
    const content = "### 技能考核未通过\n\n很遗憾，你本次 【三角洲行动端游】-【航天基地技术局】-【黄金】 技能考核未通过。\n俱乐部：【盼之电竞自营俱乐部】\n考官备注：【这是一段备注内容】。可前往考核订单查看结果。";
    const parsed = parseExamNotifyCard(content);
    expect(parsed?.title).toBe("技能考核未通过");
    expect(parsed?.passed).toBe(false);
    expect(parsed?.body).toContain("\n");
    expect(parsed?.body).toContain("考官备注：【这是一段备注内容】。可前往考核订单查看结果。");
  });

  it("识别无结果型考核通知（不显示去查看按钮）", () => {
    const parsed = parseExamNotifyCard("### 技能考核通知\n\n时间：2026-11-12 10:00:00");
    expect(parsed?.title).toBe("技能考核通知");
    expect(parsed?.passed).toBeUndefined();
  });

  it("普通通知与其它标题不误伤", () => {
    expect(parseExamNotifyCard("### 俱乐部账单通知\n\n你的账单已生成")).toBeNull();
    expect(parseExamNotifyCard("欢迎使用盼之电竞")).toBeNull();
    expect(parseExamNotifyCard("### 技能考核已通过")).toBeNull();
  });
});
