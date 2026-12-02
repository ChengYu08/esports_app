import { useCallback, useEffect, useRef, useState } from "react";

import { subscribeRongChatRoomEntries } from "@/features/message/rongcloud-im";
import { subscribeVoiceChatMembers } from "@/features/voice-room/voice-room-rongcloud";
import { showToast } from "@/shared/ui/app-toast";

import { channelRoomApi, type ChannelReceptionState } from "./api/channel.api";
import { createReceptionPresenceTracker } from "./channel-reception-presence";

/** 状态拉取失败时的重试间隔（首次入房失败也补查一次，对齐 PC 端） */
const RECEPTION_RETRY_MS = 5_000;

/**
 * 频道大厅「呼叫接待」状态机（对齐 PC 端 useChannelReception）：
 * - 状态来源 /reception/state，接待在房、呼叫中、可呼叫由后端按房间实例与岗位实时判定；
 * - 呼叫为房间实例内全局唯一：任何成员发起后 60s 冷却期内其他人 canCall=false（后端频控）；
 * - 融云 KV reception_revision 变更（发起呼叫 / 接待入房清理）即时重拉；
 * - 呼叫中倒计时以「冷却截止时刻」+ 单一秒级 interval 驱动（不依赖逐秒定时器链，重拉不会卡链），
 *   归零触发一次重拉：服务端确认冷却结束则恢复「呼叫接待」，接待入房则按钮消失。
 */
export function useChannelReception(options: {
  roomId?: string;
  roomVersion?: string;
  rongChatroomId?: string;
  token?: string;
  members: { userId: string; roleCode?: string }[];
}) {
  const { roomId, roomVersion, rongChatroomId, token, members } = options;
  const [state, setState] = useState<ChannelReceptionState | null>(null);
  const trackerRef = useRef(createReceptionPresenceTracker());
  const scope = JSON.stringify([roomId, roomVersion, rongChatroomId]);
  const [localState, setLocalState] = useState<{ scope: string; presence: boolean | null } | null>(null);
  const localPresence = localState?.scope === scope ? localState.presence : null;
  const [callLoading, setCallLoading] = useState(false);
  /** 呼叫中倒计时（秒）：由冷却截止时刻每秒重算 */
  const [countdown, setCountdown] = useState(0);
  // 请求序号：换房后丢弃在途响应，防止旧房状态串入
  const requestRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 冷却截止时刻（本地时钟）：每次服务端状态到达都重设，自动校正网络/时钟漂移
  const cooldownEndsAtRef = useRef(0);
  // 倒计时归零后的重拉只触发一次，直到下一个服务端状态到达
  const cooldownFiredRef = useRef(false);
  // 定时器回调里引用「此刻」的 apply/refresh，放 ref 避免闭包旧值
  const applyStateRef = useRef<(next: ChannelReceptionState | null) => void>(() => {});
  const refreshRef = useRef<() => void>(() => {});

  const clearRetry = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const applyState = useCallback((next: ChannelReceptionState | null) => {
    setState(next);
    clearRetry();
    const remaining = Math.max(0, next?.remainingCooldownMillis ?? 0);
    const calling = next?.calling === true && remaining > 0;
    cooldownEndsAtRef.current = calling ? Date.now() + remaining : 0;
    cooldownFiredRef.current = false;
    setCountdown(calling ? Math.ceil(remaining / 1000) : 0);
  }, [clearRetry]);

  const refresh = useCallback(() => {
    if (!roomId || !roomVersion || !token) {
      applyStateRef.current(null);
      return;
    }
    const request = ++requestRef.current;
    channelRoomApi.receptionState(roomId, roomVersion, token).then((next) => {
      if (request === requestRef.current) {
        applyStateRef.current(next);
      }
    }).catch(() => {
      // 失败保留上次状态；安排重试直到服务端确认（网络恢复后倒计时由最新状态校正）
      if (request !== requestRef.current) {
        return;
      }
      clearRetry();
      const current = requestRef.current;
      retryTimerRef.current = setTimeout(() => {
        retryTimerRef.current = null;
        if (current === requestRef.current) {
          refreshRef.current();
        }
      }, RECEPTION_RETRY_MS);
    });
  }, [roomId, roomVersion, token, clearRetry]);

  // 定时器回调引用「此刻」的 apply/refresh：渲染后同步最新引用（effect 内写 ref 合规）
  useEffect(() => {
    applyStateRef.current = applyState;
    refreshRef.current = refresh;
  }, [applyState, refresh]);

  /** 发起呼叫：成功应用返回的最新状态（呼叫中），失败提示并重拉（对齐 PC 端 call） */
  const call = useCallback(() => {
    if (!roomId || !roomVersion || !token || callLoading) {
      return;
    }
    // 呼叫结果比在途查询新：作废旧查询并在必要时重新拉取
    const request = ++requestRef.current;
    setCallLoading(true);
    channelRoomApi.callReception(roomId, roomVersion, token).then((next) => {
      if (request === requestRef.current) {
        applyStateRef.current(next);
      }
    }).catch((cause: unknown) => {
      if (request !== requestRef.current) {
        return;
      }
      showToast(cause instanceof Error ? cause.message : "呼叫接待失败，请稍后重试");
      refreshRef.current();
    }).finally(() => {
      // 无条件结束本次点击的在途态：后端呼叫成功会 publish KV，融云推送先于 HTTP 响应到达时
      // requestRef 已被并发 refresh 推进，序号守卫若拦在这里 callLoading 会永久卡「呼叫中...」
      setCallLoading(false);
    });
  }, [roomId, roomVersion, token, callLoading, applyStateRef]);

  // 进房/换房重置并首拉；房间 KV reception_revision 变更（他人发起呼叫、接待入房）即时重拉
  useEffect(() => {
    requestRef.current += 1;
    applyStateRef.current(null);
    setCallLoading(false);
    if (!roomId || !roomVersion) {
      return;
    }
    refreshRef.current();
    const stopEntries = subscribeRongChatRoomEntries((id) => {
      if (id === rongChatroomId) {
        refreshRef.current();
      }
    });
    return () => {
      requestRef.current += 1;
      clearRetry();
      stopEntries();
    };
  }, [roomId, roomVersion, rongChatroomId, applyStateRef, clearRetry]);

  // 退出事件直接修正成员快照，不等待业务服务端更新；换房后丢弃旧房判断。
  useEffect(() => {
    trackerRef.current = createReceptionPresenceTracker();
    if (!roomId || !roomVersion || !rongChatroomId) {
      return;
    }
    const stopMembers = subscribeVoiceChatMembers((id, actions) => {
      if (id === rongChatroomId) {
        setLocalState({ scope, presence: trackerRef.current.applyActions(actions) });
      }
    });
    return () => { stopMembers(); };
  }, [roomId, roomVersion, rongChatroomId, scope]);

  useEffect(() => {
    setLocalState({ scope, presence: trackerRef.current.updateMembers(members) });
  }, [members, scope]);

  // 呼叫中单一秒级 interval：按截止时刻重算倒计时（重拉重置截止不影响 interval 存活），
  // 归零触发一次重拉——服务端确认冷却结束恢复「呼叫接待」，接待入房则按钮消失
  useEffect(() => {
    if (state?.calling !== true) {
      return;
    }
    const timer = setInterval(() => {
      const remainingMs = cooldownEndsAtRef.current - Date.now();
      const seconds = Math.max(0, Math.ceil(remainingMs / 1000));
      setCountdown(seconds);
      if (seconds <= 0 && !cooldownFiredRef.current) {
        cooldownFiredRef.current = true;
        refreshRef.current();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [state?.calling]);

  const visible = localPresence === false || (localPresence === null && Boolean(state && !state.receptionPresent));
  // 呼叫中 = 请求在途，或服务端声明呼叫中且本地倒计时未走完；
  // 倒计时归零（本地冷却截止已到）即恢复「呼叫接待」：重拉慢或失败不再卡弱化态，
  // 若服务端冷却实际未结束，点击会被后端频控拒绝（toast 提示）并带回最新倒计时
  const calling = callLoading || (state?.calling === true && countdown > 0);
  const canCall = visible && !calling && (localPresence === false || state?.canCall === true || (state?.calling === true && countdown <= 0));

  return { visible, canCall, calling, countdown, call };
}
