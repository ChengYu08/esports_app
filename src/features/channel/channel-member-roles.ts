import { getRongCloudEngine } from "@/features/message/rongcloud-im";

type ChannelMemberRole = { code: string; name: string; weight: number };
const ROLE_CODES = new Set(["CLUB_OWNER", "MANAGER", "AFTER_SALE", "CLUB_SERVICE", "EXAMINER", "COMPANION"]);

/** 岗位 tag 配色（对齐设计稿 L2 Tag/bold：会长橙/管理青/售后绿/接待红/考官紫/陪玩蓝），供成员列表、连麦弹窗等复用 */
export const ROLE_TAG_COLORS: Record<string, { bg: string; text: string }> = {
  CLUB_OWNER: { bg: "#FFF4EB", text: "#FF943D" },
  MANAGER: { bg: "#E3F8FA", text: "#13AEBD" },
  AFTER_SALE: { bg: "#E6FAEF", text: "#2FC273" },
  CLUB_SERVICE: { bg: "#FFE5EB", text: "#FE1F4C" },
  EXAMINER: { bg: "#F1EBFF", text: "#7D47FC" },
  COMPANION: { bg: "#E5EDFF", text: "#1E5EFF" },
};

/** 解析聊天室岗位属性，相同用户保留权重最高的岗位。 */
export function parseChannelMemberRoles(entries: Iterable<[string, string]>): Record<string, ChannelMemberRole> {
  const result: Record<string, ChannelMemberRole> = {};
  for (const [key, value] of entries) {
    if (!key.startsWith("member_role_")) {
      continue;
    }
    try {
      const role = JSON.parse(value) as { code?: unknown; name?: unknown; weight?: unknown; userIds?: unknown };
      if (typeof role.code !== "string" || !ROLE_CODES.has(role.code) || typeof role.name !== "string" || !role.name.trim() || typeof role.weight !== "number" || !Number.isFinite(role.weight) || role.weight <= 10 || !Array.isArray(role.userIds)) {
        continue;
      }
      for (const userId of role.userIds) {
        if (typeof userId === "string" && /^\d{1,19}$/.test(userId) && (!result[userId] || result[userId].weight < role.weight)) {
          result[userId] = { code: role.code, name: role.name, weight: role.weight };
        }
      }
    } catch {
      // 无效或已删除的属性不影响其余岗位。
    }
  }
  return result;
}

/** 加入聊天室后读取岗位属性；失败由调用方决定是否重试。 */
export async function fetchChannelMemberRoles(chatroomId: string) {
  const engine = getRongCloudEngine();
  if (!engine) {
    throw new Error("融云服务不可用");
  }
  return new Promise<Record<string, ChannelMemberRole>>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => finish(new Error("岗位加载超时")), 15000);
    function finish(value: Record<string, ChannelMemberRole> | Error) {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      if (value instanceof Error) {
        reject(value);
      } else {
        resolve(value);
      }
    }
    engine.getChatRoomAllEntries(chatroomId, {
      onSuccess: (entries) => finish(parseChannelMemberRoles(entries instanceof Map ? entries : Object.entries(entries ?? {}))),
      onError: () => finish(new Error("岗位加载失败")),
    }).then((code) => {
      if (code !== 0) {
        finish(new Error("岗位加载失败"));
      }
    }).catch((error: unknown) => finish(error instanceof Error ? error : new Error("岗位加载失败")));
  });
}
