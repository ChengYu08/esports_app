type RoomOrderEnvelope = {
  text?: unknown;
  content?: unknown;
  rawData?: unknown;
  fields?: unknown;
  data?: unknown;
  msgFields?: unknown;
  name?: unknown;
  msgType?: unknown;
  identifier?: unknown;
  messageIdentifier?: unknown;
  objectName?: unknown;
};

/** 兼容融云原生消息、未注册消息及 PC 文本格式，只提取邀请编号。 */
export function parseRoomOrderMessage(message: RoomOrderEnvelope): { inviteId: string; summary?: string } | null {
  const queue: unknown[] = [message];
  let recognized = false;
  let inviteId = "";
  let summary: string | undefined;
  for (let index = 0; index < queue.length && index < 20; index += 1) {
    let value = queue[index];
    if (typeof value === "string") {
      const match = /^【代客下单】(\d+)(?:\||$)/.exec(value);
      if (match) {
        return { inviteId: match[1], summary: value.split("|")[2] || undefined };
      }
      try { value = JSON.parse(value); } catch { continue; }
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      continue;
    }
    const fields = value as Record<string, unknown>;
    if ([fields.name, fields.msgType, fields.identifier, fields.messageIdentifier, fields.objectName, fields.commandName].includes("ROOM_ORDER_INVITE")) {
      recognized = true;
    }
    if (/^\d+$/.test(String(fields.inviteId ?? ""))) {
      inviteId = String(fields.inviteId);
    }
    if (typeof fields.summary === "string" && fields.summary) {
      summary = fields.summary;
    }
    for (const key of ["rawData", "fields", "msgFields", "data", "content", "text"]) {
      if (fields[key] != null) {
        queue.push(fields[key]);
      }
    }
  }
  return recognized && inviteId ? { inviteId, summary } : null;
}
