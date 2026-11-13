import { describe, expect, it, vi } from "vitest";
import { createSessionCheck } from "./session-monitor";

describe("设备会话检查", () => {
  it("无会话时不请求，网络失败保留会话", async () => {
    let token: string | null = null;
    const request = vi.fn().mockRejectedValue(new Error("offline"));
    const check = createSessionCheck(request, () => token);
    expect(await check()).toBe(false);
    expect(request).not.toHaveBeenCalled();
    token = "app-session";
    expect(await check()).toBe(false);
    expect(token).toBe("app-session");
  });

  it("不并发检查，旧会话响应不能恢复新账号的连接", async () => {
    let token = "old-session";
    let finish: (() => void) | undefined;
    const request = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    const check = createSessionCheck(request, () => token);
    const pending = check();
    expect(await check()).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
    token = "new-session";
    finish?.();
    expect(await pending).toBe(false);
  });
});
