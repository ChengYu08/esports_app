import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { getRongCloudEngine, subscribeRongChatRoomEntries } from "@/features/message/rongcloud-im";

import { parseChannelMusicStates, type ChannelMusicIndex, type ChannelMusicState } from "./channel-music-indicators";

/** 兜底重拉间隔：融云 KV 变更通知丢失（断线等）时靠周期重拉收敛 */
const MUSIC_WATCHDOG_INTERVAL_MS = 30_000;

/**
 * 订阅当前频道的包房音乐播放标识（PC 端在房间操作区播放音乐时写入融云聊天室 KV）。
 * 数据源：融云聊天室 KV（PC 20s 心跳续期、停止即删除，均带变更通知）；
 * 变更通知丢失时由 30s 兜底重拉收敛，TTL 到期由本地定时器隐藏角标。
 * @param chatroomId 融云聊天室 ID，空值视为未在房（返回空索引）
 * @param roomVersion 当前房间实例版本
 */
export function useChannelMusicIndicators(chatroomId?: string, roomVersion?: string): ChannelMusicIndex {
  const [states, setStates] = useState<Map<string, ChannelMusicState>>(new Map());
  // 拉取序号：换房/换实例后丢弃在途旧请求，防止旧房数据串入
  const requestRef = useRef(0);
  // 最近一次拉取结果：到期定时器按它过滤过期项，不重复请求融云
  const statesRef = useRef<Map<string, ChannelMusicState>>(states);
  const expirationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 到期清理的递归入口经 ref 转发（回调内直接引用自身会在声明前访问）
  const applyStatesRef = useRef<(next: Map<string, ChannelMusicState>) => void>(() => {});

  const applyStates = useCallback((next: Map<string, ChannelMusicState>) => {
    statesRef.current = next;
    setStates(next);
    if (expirationTimerRef.current) {
      clearTimeout(expirationTimerRef.current);
      expirationTimerRef.current = null;
    }
    if (!next.size) {
      return;
    }
    // 就近到期时间到点后本地清掉过期角标，不等下一次轮询（PC 端 expiration 定时器同款）；
    // 清理后仍剩临近到期的项时递归续排
    const deadline = Math.min(...Array.from(next.values(), (state) => state.expiresAt));
    const now = Date.now();
    expirationTimerRef.current = setTimeout(() => {
      expirationTimerRef.current = null;
      const checkedAt = Date.now();
      const survived = new Map([...statesRef.current].filter(([, state]) => state.expiresAt > checkedAt));
      if (survived.size !== statesRef.current.size) {
        applyStatesRef.current(survived);
      }
    }, Math.max(1, deadline - now));
  }, []);
  useEffect(() => {
    applyStatesRef.current = applyStates;
  }, [applyStates]);

  const refresh = useCallback(() => {
    if (!chatroomId || !roomVersion) {
      applyStates(new Map());
      return;
    }
    const engine = getRongCloudEngine();
    if (!engine) {
      return;
    }
    const request = ++requestRef.current;
    new Promise<Map<string, string>>((resolve, reject) => {
      let settled = false;
      const finish = (value: Map<string, string> | Error) => {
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
      };
      const timer = setTimeout(() => finish(new Error("播放标识加载超时")), 15_000);
      engine.getChatRoomAllEntries(chatroomId, {
        onSuccess: (entries) => finish(entries instanceof Map ? entries : new Map(Object.entries(entries ?? {}))),
        onError: () => finish(new Error("播放标识加载失败")),
      }).then((code) => {
        if (code !== 0) {
          finish(new Error("播放标识加载失败"));
        }
      }).catch((error: unknown) => finish(error instanceof Error ? error : new Error("播放标识加载失败")));
    }).then((entries) => {
      if (request !== requestRef.current) {
        return;
      }
      applyStates(parseChannelMusicStates(entries, roomVersion, Date.now()));
    }).catch(() => {
      // 拉取失败保留上次标识，由 TTL 到期与兜底轮询收敛（PC 同语义）。
    });
  }, [chatroomId, roomVersion, applyStates]);

  useEffect(() => {
    applyStates(new Map());
    refresh();
    // KV 变更（PC 心跳续期 / 停止删除）即时重拉
    const stopEntries = subscribeRongChatRoomEntries((id) => {
      if (id === chatroomId) {
        refresh();
      }
    });
    const watchdog = setInterval(refresh, MUSIC_WATCHDOG_INTERVAL_MS);
    return () => {
      requestRef.current += 1;
      if (expirationTimerRef.current) {
        clearTimeout(expirationTimerRef.current);
        expirationTimerRef.current = null;
      }
      clearInterval(watchdog);
      stopEntries();
    };
  }, [chatroomId, roomVersion, refresh, applyStates]);

  // 对外只暴露 userId → micId 的只读索引：角标是否展示由席位 micId 匹配决定。
  // useMemo 保持引用稳定，避免 ChannelSeats 的 memo 在标识未变化时被穿透
  return useMemo(() => {
    const index = new Map<string, string>();
    for (const [userId, state] of states) {
      index.set(userId, state.micId);
    }
    return index;
  }, [states]);
}
