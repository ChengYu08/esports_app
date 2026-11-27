import { createAudioPlayer, type AudioPlayer } from "expo-audio";

// 频道大厅入房提示音：与 PC 端 useMessageSound 同源音频（随包内置，播放不依赖网络）
const JOIN_SOUND_SOURCE = require("../../../assets/sounds/channel-join.mp3");

/**
 * 融云聊天室成员变化事件动作（RCIMIWChatRoomMemberActionType）：
 * 未知 0、加入 1、离开 2。字面量对齐 SDK 枚举，转发链路不 import 融云 SDK
 */
export const CHANNEL_MEMBER_ACTION_JOIN = 1;
export const CHANNEL_MEMBER_ACTION_LEAVE = 2;

/** 节流窗口：同一时间多批次入房只响一声（毫秒，对齐 PC 端 useMessageSound） */
const THROTTLE_MS = 100;

/**
 * 同一成员重复 JOIN 事件的去重窗口（毫秒）：融云对同一次进入可能补推多条事件，
 * 而成员「退出再进入」两次 JOIN 的真实间隔通常大于该窗口，窗口内只响一声
 */
export const CHANNEL_JOIN_SOUND_REPEAT_GAP_MS = 3000;

/** 模块级复用单个播放器，避免每次入房都新建音频对象 */
let player: AudioPlayer | null = null;
/** 上次播放时间戳，用于窗口内节流 */
let lastPlayAt = 0;

/** 播放频道大厅有人进入的提示音：加载/播放异常静默忽略，不阻断成员事件流程 */
export function playChannelJoinSound() {
  const now = Date.now();
  if (now - lastPlayAt < THROTTLE_MS) {
    return;
  }
  lastPlayAt = now;
  try {
    if (!player) {
      player = createAudioPlayer(JOIN_SOUND_SOURCE);
    }
    // 上一次播放停留在结尾：回到起点再播（seek 与 play 按调用顺序在原生侧执行）
    player.seekTo(0).catch(() => {});
    player.play();
  } catch {
    // 音频不可用时不影响业务
  }
}
