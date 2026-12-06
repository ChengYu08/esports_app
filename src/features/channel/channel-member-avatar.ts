import type { AvatarFrame } from "@/types/avatar";
import type { ChannelMemberSnapshot } from "./api/channel.api";

/** 保留失败或缺失的装扮信息，只有明确返回空头像框才清除。 */
export function mergeChannelMemberFrames(
  ids: readonly string[],
  previous: ReadonlyMap<string, AvatarFrame | null>,
  snapshot: readonly ChannelMemberSnapshot[] | null,
): Map<string, AvatarFrame | null> {
  const next = new Map<string, AvatarFrame | null>();
  const byId = new Map(snapshot?.map((item) => [String(item.userId), item]) ?? []);
  for (const id of ids) {
    const frame = byId.get(id)?.appearance?.avatarFrame;
    if (frame !== undefined) {
      next.set(id, frame);
    } else if (previous.has(id)) {
      next.set(id, previous.get(id) ?? null);
    }
  }
  return next;
}

/** 资料失败或字段缺失时保留气泡，明确返回空值时卸下。 */
export function mergeChannelMemberBubbles(
  ids: readonly string[],
  previous: ReadonlyMap<string, AvatarFrame | null>,
  snapshot: readonly ChannelMemberSnapshot[] | null,
): Map<string, AvatarFrame | null> {
  const next = new Map<string, AvatarFrame | null>();
  const byId = new Map(snapshot?.map((item) => [String(item.userId), item]) ?? []);
  for (const id of ids) {
    const bubble = byId.get(id)?.appearance?.chatBubble;
    if (bubble !== undefined) {
      next.set(id, bubble);
    } else if (previous.has(id)) {
      next.set(id, previous.get(id) ?? null);
    }
  }
  return next;
}

