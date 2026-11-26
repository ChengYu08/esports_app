import { invalidateVoiceRtcOperations } from "@/features/voice-room/voice-room-rtc";

import type { ChannelMediaIntent, ChannelMediaScheduler } from "./channel-media-scheduler";

/**
 * 频道房语音恢复的会话级出口。
 *
 * 退出与切房可能从大厅、悬浮窗、邀请卡等不同入口发起，而恢复任务只认大厅里挂载的调度器。
 * 这里把「停止恢复」收敛为唯一入口：置位退出意图后，所有在途的进房、续期、切角色与重连
 * 在下一次校验时失效，不会在退房过程中更新凭证或重建连接；重新进房或退房失败时复位并唤醒调度器。
 */
let exiting = false;
let scheduler: ChannelMediaScheduler | null = null;

/** 发起退出或切房时立即调用，不等待服务端退房 */
export function beginChannelMediaExit() {
  exiting = true;
  invalidateVoiceRtcOperations();
}

/** 退房未成功、用户仍在房内：恢复调度并立即核对一次连接 */
export function resumeChannelMedia() {
  exiting = false;
  scheduler?.request({ inspect: true });
}

/** 新房间的进房流程开始时复位 */
export function resetChannelMediaExit() {
  exiting = false;
}

export function isChannelMediaExiting() {
  return exiting;
}

/** 大厅为当前房间挂载（传 null 卸载）恢复调度器 */
export function bindChannelMediaScheduler(next: ChannelMediaScheduler | null) {
  scheduler = next;
}

/** 停止当前房间的恢复调度；重新进房时由大厅挂载新的调度器 */
export function stopChannelMediaScheduler() {
  const current = scheduler;
  scheduler = null;
  current?.stop();
}

/**
 * 声网回调与其它入口通过这里唤醒恢复流程，返回的 Promise 在本轮恢复结束（成功或已安排重试）后完成；
 * 没有在房调度器时立即完成。
 */
export function requestChannelMediaSync(intent: Partial<ChannelMediaIntent> = {}, background = false): Promise<void> {
  return scheduler?.request(intent, background) ?? Promise.resolve();
}
