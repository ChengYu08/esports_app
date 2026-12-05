/** 识别服务端发送的道具到账平台通知。 */
export function parsePropGrantNotification(text: string): { title: string; body: string; propName: string } | null {
  const match = text.replace(/\r\n/g, "\n").trim().match(/^###\s*道具发放通知\s*\n+([\s\S]+)$/);
  if (!match) {
    return null;
  }
  const body = match[1].trim();
  const name = body.match(/^恭喜您获得「([^」]+)」，道具已发放至您的账户/);
  if (!name) {
    return null;
  }
  // 服务端合并发放时使用顿号连接名称，按第一件道具定位背包分类。
  const firstPropName = name[1].split("、", 1)[0].trim();
  if (!firstPropName) {
    return null;
  }
  return { title: "道具发放通知", body, propName: firstPropName };
}
