/**
 * 俱乐部页面配置链接工具（对齐 PC 端 utils/pageConfigLink.ts）。
 * 下单须知等页面配置以链接形式配置在俱乐部上（形如 /page-config?groupId=xxx），
 * 客户端从中解析 groupId 后走 clubPageConfig 接口拉取内容展示。
 */

/** 从页面配置链接中解析 groupId；链接为空或未携带 groupId 时返回 null */
export function extractGroupIdFromPageUrl(pageUrl?: string | null): string | null {
  const raw = (pageUrl || "").trim();
  if (!raw) { return null; }
  try {
    // 无 base 的相对链接仅用于取 query 参数，host 用占位值
    const url = new URL(raw, "http://local.invalid");
    const groupId = (url.searchParams.get("groupId") || "").trim();
    return groupId || null;
  } catch {
    return null;
  }
}
