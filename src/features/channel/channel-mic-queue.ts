import type { ChannelMicQueueEntry, ChannelMicState } from "./api/channel.api";

/** 麦序队列条目是否处于待审批状态（管理端此时可同意/拒绝，对齐 PC 端 isPending） */
export function isPendingMicApproval(entry: ChannelMicQueueEntry): boolean {
  return entry.type === "APPLY" && entry.state === "WAIT_APPROVAL";
}

/** 非待审批条目的展示文案（对齐 PC 端 ChannelMicManagementDialog：确认中/满麦等待） */
export function micQueueStatusText(entry: ChannelMicQueueEntry): string {
  if (entry.state === "WAIT_CONFIRM") {
    return "等待本人确认";
  }
  return "等待空位";
}

/**
 * 是否存在可安排的空麦位（对齐 PC 端 useChannelMicAction.hasAvailableSeat）：
 * 席位未被占用，也没有被 WAIT_CONFIRM 条目的预留席位占住；
 * 申请人指定了席位时只看该席位
 */
export function hasAvailableChannelSeat(state: ChannelMicState | null, requestedSeatNo?: number): boolean {
  if (!state) {
    return false;
  }
  for (let seatNo = 1; seatNo <= state.micCount; seatNo++) {
    if (state.seats.some((seat) => seat.seatNo === seatNo)) {
      continue;
    }
    if (state.queue.some((entry) => entry.offerSeatNo === seatNo && entry.state === "WAIT_CONFIRM")) {
      continue;
    }
    if (!requestedSeatNo || requestedSeatNo === seatNo) {
      return true;
    }
  }
  return false;
}
