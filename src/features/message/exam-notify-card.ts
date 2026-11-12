/**
 * 技能考核平台通知的识别与解析。
 *
 * 后端 ExamNotifyServiceImpl.buildContent 以 markdown 发送：
 * `### 技能考核已通过` / `### 技能考核未通过` / `### 技能考核通知` + 空行 + 正文。
 * 移动端按标题前缀识别考核通知，命中后按设计稿渲染成卡片；
 * 未通过的通知附「去查看」按钮，跳转考核订单页。
 */
export type ExamNotifyCardData = {
  /** 「### 」后的标题，如「技能考核已通过」 */
  title: string;
  /** 标题行之后的正文（保留换行） */
  body: string;
  /** true=已通过 false=未通过 undefined=其它考核通知（无法判定结果） */
  passed?: boolean;
};

const EXAM_NOTIFY_TITLE_PATTERN = /^###\s*(技能考核[^\n]*)\s*\n/;

export function parseExamNotifyCard(content: string): ExamNotifyCardData | null {
  const match = content.match(EXAM_NOTIFY_TITLE_PATTERN);
  if (!match) {
    return null;
  }
  const title = match[1].trim();
  const body = content.slice(match[0].length).trim();
  if (!body) {
    return null;
  }
  if (title.includes("未通过")) {
    return { title, body, passed: false };
  }
  if (title.includes("已通过")) {
    return { title, body, passed: true };
  }
  return { title, body };
}
