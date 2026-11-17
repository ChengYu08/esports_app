import { useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { useAuthStore } from "@esports/auth";

import TeenModeScreen from "@/features/mine/screens/TeenModeScreen";
import { TeenModePromoDialog } from "@/features/mine/components/TeenModePromoDialog";
import { teenModeApi } from "@/features/mine/api/teen-mode.api";
import type { TeenModeStatus } from "@/features/mine/api/teen-mode.contract";
import {
  readLastTeenEnabled,
  saveLastTeenEnabled,
  readTeenPopupCache,
  saveTeenPopupCache,
  subscribeTeenModeStatus,
} from "@/features/mine/teen-mode-store";
import {
  createTeenRequestGuard,
  type TeenRequestSnapshot,
} from "@/features/mine/teen-request-guard";
import {
  shouldShowTeenPopup,
  todayString,
} from "@/features/mine/utils/teen-popup";
import {
  markStartupDialogActive,
  markStartupDialogDone,
  useStartupDialogGate,
} from "@/features/startup-dialog/startup-dialog-gate";

/**
 * 青少年模式启动门：
 * - 服务端状态 enabled=true 即全屏锁定覆盖，App 端不按时段判定（时段拦截由服务端执行）；
 *   开启成功后通过 teen-mode-store 同步广播立即出现覆盖层，无需重启；
 * - 解锁唯一途径是输入密码关闭（enabled=false）；
 * - 缓存、状态请求和锁定页回调均校验登录会话，换号后旧结果不能落地；
 * - 促销弹窗走启动弹窗门控，排在整包升级之后、首页开屏之前。
 */
export function TeenModeGate() {
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const accountKey = token ? `${token}:${userId ?? ""}` : "";
  return (
    <TeenModeGateSession
      key={accountKey}
      token={token}
      userId={userId}
    />
  );
}

function TeenModeGateSession({
  token,
  userId,
}: {
  token: string | null;
  userId: string | null;
}) {
  const [status, setStatus] = useState<TeenModeStatus | null>(null);
  const [cachedEnabled, setCachedEnabled] = useState(false);
  const [cacheReady, setCacheReady] = useState(!token);
  const [promoWanted, setPromoWanted] = useState(false);
  const [promoVisible, setPromoVisible] = useState(false);
  const requestGuardRef = useRef(createTeenRequestGuard());
  const statusSyncedRef = useRef(false);
  const refreshOnActiveRef = useRef<(() => void) | null>(null);
  const inFlightSnapshotRef = useRef<TeenRequestSnapshot | null>(null);
  const canPresentPromo = useStartupDialogGate((state) =>
    state.canPresent("teenPromo"),
  );

  const applyStatus = (
    next: TeenModeStatus,
    expectedSession: number,
    targetUserId: string | null,
  ) => {
    if (!requestGuardRef.current.isSessionCurrent(expectedSession)) {
      return false;
    }
    statusSyncedRef.current = true;
    setStatus(next);
    setCachedEnabled(next.enabled);
    setCacheReady(true);
    void saveLastTeenEnabled(next.enabled, targetUserId);
    return true;
  };

  const releaseTeenPromoSlot = () => {
    markStartupDialogDone("teenPromo");
    setPromoWanted(false);
    setPromoVisible(false);
  };

  useEffect(() => {
    if (!token) {
      // 未登录不弹促销，释放槽位让首页开屏可以前进。
      markStartupDialogDone("teenPromo");
      return;
    }

    // 游客阶段已释放过 teen 槽时：若开屏尚未开始，收回 pending 以便登录后仍可按优先级弹促销。
    const gate = useStartupDialogGate.getState();
    if (
      gate.slots.teenPromo === "done"
      && gate.slots.homePopup === "pending"
    ) {
      gate.markPending("teenPromo");
    }

    const guard = requestGuardRef.current;
    const session = guard.beginSession();
    const targetToken = token;
    const targetUserId = userId;
    inFlightSnapshotRef.current = null;
    statusSyncedRef.current = false;
    refreshOnActiveRef.current = null;
    setPromoWanted(false);
    setPromoVisible(false);

    const unsubscribeStatus = subscribeTeenModeStatus((next, changedToken) => {
      if (
        changedToken !== targetToken
        || !guard.isSessionCurrent(session)
      ) {
        return;
      }
      guard.invalidateStatus();
      applyStatus(next, session, targetUserId);
    });

    const runFetch = async (allowPromo: boolean) => {
      if (inFlightSnapshotRef.current) {
        return;
      }
      const snapshot = guard.snapshot();
      inFlightSnapshotRef.current = snapshot;
      try {
        const next = await teenModeApi.status(targetToken);
        if (!guard.isCurrent(snapshot)) {
          return;
        }
        if (!applyStatus(next, session, targetUserId)) {
          return;
        }
        if (allowPromo && !next.enabled) {
          const cache = await readTeenPopupCache();
          if (!guard.isCurrent(snapshot)) {
            return;
          }
          if (shouldShowTeenPopup(cache, todayString())) {
            setPromoWanted(true);
          } else {
            markStartupDialogDone("teenPromo");
          }
        } else if (allowPromo) {
          // 已开启青少年：无促销弹窗，释放槽位。
          markStartupDialogDone("teenPromo");
        }
      } catch {
        // 缓存已开启时由渲染层保持锁定；从未同步账号仍按原规则放行。
        // 状态拉取失败时无法判定促销，释放槽位避免阻塞开屏。
        if (allowPromo && guard.isCurrent(snapshot)) {
          markStartupDialogDone("teenPromo");
        }
      } finally {
        if (inFlightSnapshotRef.current === snapshot) {
          inFlightSnapshotRef.current = null;
        }
      }
    };

    refreshOnActiveRef.current = () => {
      void runFetch(false);
    };

    void (async () => {
      try {
        const enabled = await readLastTeenEnabled(targetUserId);
        if (!guard.isSessionCurrent(session) || statusSyncedRef.current) {
          return;
        }
        // 登录用户ID未知时不能使用全局镜像，也无法证明未开启，先保守锁定。
        setCachedEnabled(enabled === true || !targetUserId);
      } catch {
        if (guard.isSessionCurrent(session) && !statusSyncedRef.current) {
          // 存储不可读时无法证明未开启，保守锁定直到服务端状态返回。
          setCachedEnabled(true);
        }
      } finally {
        if (guard.isSessionCurrent(session)) {
          setCacheReady(true);
        }
      }
    })();

    void runFetch(true);
    return () => {
      unsubscribeStatus();
      if (guard.isSessionCurrent(session)) {
        guard.beginSession();
      }
      refreshOnActiveRef.current = null;
    };
  }, [token, userId]);

  useEffect(() => {
    if (!token) {
      return;
    }
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        // 回前台作废旧响应并重新拉取状态，防止切号/后台改动后展示过期结果。
        requestGuardRef.current.invalidateStatus();
        inFlightSnapshotRef.current = null;
        refreshOnActiveRef.current?.();
      }
    });
    return () => {
      subscription.remove();
    };
  }, [token]);

  // 门控放行后再真正展示促销，避免与升级弹窗叠层。
  useEffect(() => {
    if (!promoWanted || promoVisible || !canPresentPromo) {
      return;
    }
    markStartupDialogActive("teenPromo");
    setPromoVisible(true);
  }, [promoWanted, promoVisible, canPresentPromo]);

  // 设置页开启青少年后促销应让位给锁定层，并释放启动队列槽位。
  useEffect(() => {
    if (status?.enabled !== true) {
      return;
    }
    if (promoWanted || promoVisible) {
      setPromoWanted(false);
      setPromoVisible(false);
    }
    markStartupDialogDone("teenPromo");
  }, [status?.enabled, promoWanted, promoVisible]);

  const handleStatusChanged = (next: TeenModeStatus) => {
    const session = requestGuardRef.current.snapshot().session;
    requestGuardRef.current.invalidateStatus();
    applyStatus(next, session, userId);
  };

  const dismissPromo = (dontAsk: boolean, goEnable: boolean) => {
    void saveTeenPopupCache({ lastDismissedDate: todayString(), dontAsk });
    releaseTeenPromoSlot();
    if (goEnable) {
      router.push("/teen-mode");
    }
  };

  if (!token) {
    return null;
  }

  if (!cacheReady && !status) {
    return <View style={[StyleSheet.absoluteFill, styles.blocking]} />;
  }

  const effectiveEnabled = status?.enabled ?? cachedEnabled;
  if (effectiveEnabled) {
    return (
      <View style={StyleSheet.absoluteFill}>
        <TeenModeScreen
          locked
          onStatusChanged={handleStatusChanged}
        />
      </View>
    );
  }

  if (!promoVisible) {
    return null;
  }

  return (
    <TeenModePromoDialog
      visible
      onClose={(dontAsk) => dismissPromo(dontAsk, false)}
      onGoEnable={(dontAsk) => dismissPromo(dontAsk, true)}
    />
  );
}

const styles = StyleSheet.create({
  blocking: { backgroundColor: "#FFFFFF" },
});
