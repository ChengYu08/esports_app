/**
 * 频道密码房校验失败的结构化解析（迁移 PC 端 ChannelPasswordDialog + useChannelRoomEntry 的文案解析）。
 * 后端错误文案（pzdj-service ChannelVoiceRoomStrategy）：
 * - 请输入房间密码 / 房间密码错误，连续错误5次将锁定10分钟
 * - 密码错误，您还有(N)次机会（N = 5 次上限减已错次数）
 * - 密码错误，请10分钟后再试（第 5 次输错触发锁定的即时文案）
 * - 房间密码已锁定，剩余N秒（锁内再次尝试）
 * - 密码错误次数已达5次，请稍后重试（锁内 TTL 缺失的兜底）
 */
export type ChannelPasswordRejection =
  | { kind: "wrong"; message: string }
  | { kind: "locked"; message: string; /** 剩余锁定秒数；0 表示服务端未下发时长，弹窗保持锁定直到关闭 */ secondsLeft: number };

/** 后端密码锁定固定 10 分钟（ChannelConstant.PASSWORD_LOCK_MINUTES），次数已达兜底文案按此展示 */
const LOCK_MINUTES = 10;

export function parseChannelPasswordRejection(rawMessage: string): ChannelPasswordRejection {
  const countdown = /^房间密码已锁定，剩余(\d+)秒$/.exec(rawMessage);
  if (countdown) {
    const secondsLeft = Number(countdown[1]);
    return { kind: "locked", secondsLeft, message: `密码错误，请 ${Math.max(1, Math.ceil(secondsLeft / 60))} 分钟后再试` };
  }
  // 第 5 次输错的即时锁定文案，换算成秒做倒计时解锁（对齐设计稿 3308-140574）
  const lockedNow = /^密码错误，请(\d+)分钟后再试$/.exec(rawMessage);
  if (lockedNow) {
    const secondsLeft = Number(lockedNow[1]) * 60;
    return { kind: "locked", secondsLeft, message: `密码错误，请 ${lockedNow[1]} 分钟后再试` };
  }
  if (rawMessage.startsWith("密码错误次数已达")) {
    // 服务端未下发剩余时长，按固定锁长展示并保持锁定直到弹窗关闭（对齐 PC 端 unknownLock）
    return { kind: "locked", secondsLeft: 0, message: `密码错误，请 ${LOCK_MINUTES} 分钟后再试` };
  }
  // 设计稿 3308-140567：后端带括号的剩余次数换行成「您还有 N 次机会」
  const withCount = /^密码错误，您还有\((\d+)\)次机会$/.exec(rawMessage);
  if (withCount) {
    return { kind: "wrong", message: `密码错误，您还有 ${withCount[1]} 次机会` };
  }
  return { kind: "wrong", message: rawMessage };
}

/** 密码锁定登记表：roomId → 解锁时间戳（毫秒）。跨弹窗开关保持，锁定期间重开弹窗直接进锁定态 */
const lockUntilByRoomId = new Map<string, number>();

/** 登记密码锁定：secondsLeft 为服务端下发剩余秒数；0（未下发时长）按后端固定锁长 10 分钟兜底 */
export function rememberChannelPasswordLock(roomId: string, secondsLeft: number): void {
  const seconds = secondsLeft > 0 ? secondsLeft : LOCK_MINUTES * 60;
  lockUntilByRoomId.set(roomId, Date.now() + seconds * 1000);
}

/** 查询房间剩余锁定秒数：未锁定或已到点返回 0（到点顺带清掉登记） */
export function channelPasswordLockRemaining(roomId: string): number {
  const unlockAt = lockUntilByRoomId.get(roomId);
  if (!unlockAt) {
    return 0;
  }
  const remaining = Math.ceil((unlockAt - Date.now()) / 1000);
  if (remaining <= 0) {
    lockUntilByRoomId.delete(roomId);
    return 0;
  }
  return remaining;
}
