import { useCallback, useEffect, useRef, useState } from "react";

import { useAuthStore } from "@esports/auth";

import { loadNoGrabLobbyRooms, type NoGrabLobbyRooms } from "@/features/match/no-grab-lobby-rooms";
import { enterNoGrabChannel, clearRoomShareReceiptOutsideChannel } from "@/features/match/no-grab-room-share";
import { usePathname } from "expo-router";
import type { ChannelRoom } from "@/features/channel/api/channel.api";
import { fetchQuickMatchDetail, fetchQuickMatchGrabList } from "@/features/match/api/match.api";
import { isQuickMatchActive } from "@/features/match/api/match.types";
import { NoGrabLobbyDialog } from "@/features/match/components/NoGrabLobbyDialog";
import { useNoGrabLobbyGlobalStore } from "@/features/match/no-grab-lobby-global";
import {
  evaluateNoGrabLobby,
  fetchNoGrabReminderDelay,
  hasActiveGrab,
  isOwnBuyerNoGrabRequest,
  markNoGrabLobbyHandled,
  markNoGrabLobbyShown,
  restoreNoGrabLobbyShown,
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
  useEffect(() => { clearRoomShareReceiptOutsideChannel(pathname); }, [pathname]);
  const entryPath = useRef(pathname);
  useEffect(() => {
    entryPath.current = pathname;
    return () => { entryPath.current = ""; };
  }, [pathname]);
  const active = useNoGrabLobbyGlobalStore((state) => state.active);
  const accountId = useAuthStore((state) => String(state.user?.id || ""));
  const matchingFocused = useNoGrabLobbyGlobalStore((state) => state.matchingFocused);
  const dialogVisible = useNoGrabLobbyGlobalStore((state) => state.dialogVisible);
  const blocked = useNoGrabLobbyGlobalStore((state) => state.blockingDialog != null
    && state.blockingDialog.requestNo === state.active?.requestNo && state.blockingDialog.token === state.active?.token);
  const [options, setOptions] = useState<NoGrabLobbyRooms | null>(null);
  const sharedRequest = useRef("");
  const pollBusyRef = useRef(false);

  useEffect(() => {
    if (!active || !accountId || matchingFocused || blocked) {
      return;
    }
    const { requestNo, token } = active;
    let cancelled = false;
    const valid = () => {
      const store = useNoGrabLobbyGlobalStore.getState();
      return !cancelled && Boolean(accountId) && useAuthStore.getState().accessToken === token
        && String(useAuthStore.getState().user?.id || "") === accountId
        && store.active?.requestNo === requestNo && store.active.token === token && !store.matchingFocused
        && !(store.blockingDialog?.requestNo === requestNo && store.blockingDialog.token === token);
    };
    const poll = async () => {
      if (cancelled || pollBusyRef.current) return;
      // 重新登录/登出后 token 已变化，停止监测（由新会话重新注册）
      if (useAuthStore.getState().accessToken !== token) {
        useNoGrabLobbyGlobalStore.getState().unregister(requestNo);
        return;
      }
      pollBusyRef.current = true;
      try {
        await restoreNoGrabLobbyShown(accountId, requestNo);
        const delayMs = await fetchNoGrabReminderDelay();
        const detail = await fetchQuickMatchDetail(requestNo, token);
        const grabs = await fetchQuickMatchGrabList(requestNo, token);
        if (!valid()) {
          return;
        }
        const store = useNoGrabLobbyGlobalStore.getState();
        const action = evaluateNoGrabLobby(detail, grabs, delayMs, store.dialogVisible, Date.now(), accountId);
        if (action === "show") {
          const rooms = detail.clubId ? await loadNoGrabLobbyRooms(String(detail.clubId)) : null;
          if (!valid()) {
            return;
          }
          if (!rooms?.rooms.length) {
            markNoGrabLobbyHandled(detail.requestNo, accountId);
            store.unregister(requestNo);
            return;
          }
          const [latest, latestGrabs] = await Promise.all([
            fetchQuickMatchDetail(requestNo, token), fetchQuickMatchGrabList(requestNo, token),
          ]);
          if (!valid() || !isOwnBuyerNoGrabRequest(latest, accountId)
            || !isQuickMatchActive(latest) || hasActiveGrab(latestGrabs)) {
            return;
          }
          markNoGrabLobbyShown(accountId, detail.requestNo);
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
  }, [active, accountId, matchingFocused, blocked]);

  const handleClose = useCallback(() => {
    useNoGrabLobbyGlobalStore.getState().setDialogVisible(false);
  }, []);

  const handleConfirm = useCallback(
    async (room: ChannelRoom, channelId?: string) => {
      if (!options || !channelId) {
        throw new Error("频道信息不完整，请重新打开引导");
      }
      const requestNo = sharedRequest.current;
      await enterNoGrabChannel(requestNo, options.clubId, room, channelId, () => {
        const store = useNoGrabLobbyGlobalStore.getState();
        store.setDialogVisible(false);
        store.unregister(requestNo);
      }, () => {
        const activeRequest = useNoGrabLobbyGlobalStore.getState().active;
        return entryPath.current === pathname && (!activeRequest || activeRequest.requestNo === requestNo);
      });
    },
    [options, pathname],
  );

  return (
    <NoGrabLobbyDialog
      visible={dialogVisible && !matchingFocused && !blocked && active != null}
      options={options}
      onClose={handleClose}
      onConfirm={handleConfirm}
    />
  );
}
