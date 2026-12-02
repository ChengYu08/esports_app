import native from "../../../modules/carrier-auth";
import type { CarrierAuthResult } from "../../../modules/carrier-auth";
import type { QuickLoginAuthToken, QuickLoginProvider } from "./types";

let authorization: Promise<CarrierAuthResult> | null = null;

const unavailableMessage = "一键登录需要使用 development build，Expo Go 暂不支持。";

function cancelledReason(error: unknown): "switch" | "exit" | null {
  if (!error || typeof error !== "object" || !("code" in error)) {
    return null;
  }
  const code = (error as { code?: unknown }).code;
  if (code === "USER_SWITCHED") {
    return "switch";
  }
  // 旧原生包只有 USER_CANCELLED 一个码，按 exit 处理（退出登录页）
  if (code === "USER_EXITED" || code === "USER_CANCELLED") {
    return "exit";
  }
  return null;
}

function authorizeOnce(tokens: QuickLoginAuthToken, key: string): Promise<CarrierAuthResult> {
  if (authorization) {
    return authorization;
  }
  if (!native) {
    return Promise.reject(new Error(unavailableMessage));
  }
  // 原生 SDK 是进程级单例，多个 provider 的并发调用共用同一次授权。
  const request: Promise<CarrierAuthResult> = (async () => {
    await native.cancelAsync().catch(() => {});
    return native.authorizeAsync(tokens, key);
  })().finally(() => {
    if (authorization === request) {
      authorization = null;
    }
  });
  authorization = request;
  return request;
}

export function createNativeQuickLoginProvider(
  authSDKKey: string,
  options?: { onAuthPageClosed?: () => void },
): QuickLoginProvider {
  return {
    checkLoginAvailable: async (tokens) => {
      if (!native) {
        console.warn(
          "[DEBUG-QUICK-LOGIN] native module is unavailable; using unsupported fallback",
        );
        return false;
      }
      // 已展示授权页时不能用环境检查覆盖 SDK 当前监听器。
      if (authorization) {
        return false;
      }
      try {
        const available = await native.checkLoginAvailableAsync(tokens, authSDKKey);
        console.info(
          "[DEBUG-QUICK-LOGIN] native availability check returned",
          { available },
        );
        return available;
      } catch (error) {
        console.error("[DEBUG-QUICK-LOGIN] native availability check failed", {
          message: error instanceof Error ? error.message : String(error),
        });
        throw error;
      }
    },
    getLoginToken: async (tokens) => {
      try {
        return await authorizeOnce(tokens, authSDKKey);
      } catch (error) {
        // 取消不走 reject：授权页已关闭，立刻通知路由撤掉全屏遮罩，
        // 用 cancelled 标记把退出方式作为正常结果带回（并发时无论哪个 promise
        // 收到取消，路由都能正确收尾）。
        const reason = cancelledReason(error);
        if (reason) {
          options?.onAuthPageClosed?.();
          return { cancelled: reason };
        }
        throw error;
      }
    },
    cancel: () => native?.cancelAsync() ?? Promise.resolve(),
  };
}
