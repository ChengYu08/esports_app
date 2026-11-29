import { useCallback, useEffect, useRef, useState } from "react";

import { useAuthStore } from "@esports/auth";

import { loadNoGrabLobbyRooms, type NoGrabLobbyRooms } from "@/features/match/no-grab-lobby-rooms";
import { enterNoGrabChannel, cancelNoGrabRoomShareOutsideChannel } from "@/features/match/no-grab-room-share";
import { usePathname } from "expo-router";
import type { ChannelRoom } from "@/features/channel/api/channel.api";
import { fetchQuickMatchDetail, fetchQuickMatchGrabList } from "@/features/match/api/match.api";
import { NoGrabLobbyDialog } from "@/features/match/components/NoGrabLobbyDialog";
import { useNoGrabLobbyGlobalStore } from "@/features/match/no-grab-lobby-global";
import {
  evaluateNoGrabLobby,
  fetchNoGrabReminderDelay,
  markNoGrabLobbyHandled,
} from "@/features/match/no-grab-lobby-reminder";

/** 与匹配页轮询频率一致（对齐 PC 端弹窗展示期间的 4 秒复核） */
const POLL_INTERVAL_MS = 4000;

/**
 * 无人接单引导的全局宿主（常驻根布局）：
 * 老板离开匹配页后接管派单监测，任意页面均可弹出「暂时没有大神接单」引导。
 * 匹配页聚焦期间由页面本地逻辑负责，宿主暂停轮询，避免双弹窗与重复请求。
 */
export function NoGrabLobbyHost() {
  const pathname = usePathname();
  useEffect(() => { cancelNoGrabRoomShareOutsideChannel(pathname); }, [pathname]);
  const active = useNoGrabLobbyGlobalStore((state) => state.active);
  const matchingFocused = useNoGrabLobbyGlobalStore((state) => state.matchingFocused);
  const dialogVisible = useNoGrabLobbyGlobalStore((state) => state.dialogVisible);
  const [options, setOptions] = useState<NoGrabLobbyRooms | null>(null);
  const sharedRequest = useRef("");
  const pollBusyRef = useRef(false);

  useEffect(() => {
    if (!active || matchingFocused) return;
    const { requestNo, token } = active;
    let cancelled = false;
    const poll = async () => {
      if (cancelled || pollBusyRef.current) return;
      // 重新登录/登出后 token 已变化，停止监测（由新会话重新注册）
      if (useAuthStore.getState().accessToken !== token) {
        useNoGrabLobbyGlobalStore.getState().unregister(requestNo);
        return;
      }
      pollBusyRef.current = true;
      try {
        const delayMs = await fetchNoGrabReminderDelay();
        const detail = await fetchQuickMatchDetail(requestNo, token);
        const grabs = await fetchQuickMatchGrabList(requestNo, token);
        if (cancelled) return;
        const store = useNoGrabLobbyGlobalStore.getState();
        const action = evaluateNoGrabLobby(detail, grabs, delayMs, store.dialogVisible);
        if (action === "show") {
          const rooms = detail.clubId ? await loadNoGrabLobbyRooms(String(detail.clubId)) : null;
          if (cancelled || useAuthStore.getState().accessToken !== token || useNoGrabLobbyGlobalStore.getState().matchingFocused) {
            return;
          }
          markNoGrabLobbyHandled(detail.requestNo);
          if (!rooms?.rooms.length) {
            store.unregister(requestNo);
            return;
          }
          sharedRequest.current = detail.requestNo;
          setOptions(rooms);
          store.setDialogVisible(true);
        } else if (action === "dismiss") {
          store.setDialogVisible(false);
          store.unregister(requestNo);
        }
      } catch {
        // 网络失败保持现状，等待下一轮轮询
      } finally {
        pollBusyRef.current = false;
      }
    };
    void poll();
    const timer = setInterval(() => void poll(), POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [active, matchingFocused]);

  const handleClose = useCallback(() => {
    useNoGrabLobbyGlobalStore.getState().setDialogVisible(false);
  }, []);

  const handleConfirm = useCallback(
    (room: ChannelRoom, channelId?: string) => {
      const store = useNoGrabLobbyGlobalStore.getState();
      store.setDialogVisible(false);
      store.unregister(store.active?.requestNo ?? "");
      if (options && channelId) {
        enterNoGrabChannel(sharedRequest.current, options.clubId, room, channelId);
      }
    },
    [options],
  );

  return (
    <NoGrabLobbyDialog
      visible={dialogVisible && !matchingFocused && active != null}
      options={options}
      onClose={handleClose}
      onConfirm={handleConfirm}
    />
  );
}
