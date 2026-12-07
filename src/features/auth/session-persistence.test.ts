import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  storage: new Map<string, string>(),
  getInfo: vi.fn(),
}));

vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("../../../modules/expo-app-toolkit", () => ({ default: { getAttributionAppInfo: mocks.getInfo } }));
vi.mock("@/core/storage/storage", () => ({
  secureStorage: {
    get: async (key: string) => mocks.storage.get(key) ?? null,
    set: async (key: string, value: string) => { mocks.storage.set(key, value); },
    remove: async (key: string) => { mocks.storage.delete(key); },
  },
}));

describe("Android 登录会话安装标识", () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.storage.clear();
    mocks.getInfo.mockReset();
  });

  it("本次登录保存安装时间，覆盖安装后不恢复旧会话", async () => {
    mocks.getInfo.mockResolvedValue({ lastUpdateTime: 100 });
    const firstInstall = await import("./session-persistence");
    await firstInstall.saveAuthSession({ accessToken: "token", user: { id: "42" } });
    expect((await firstInstall.readAuthSession())?.user.id).toBe("42");

    vi.resetModules();
    mocks.getInfo.mockResolvedValue({ lastUpdateTime: 200 });
    const updatedInstall = await import("./session-persistence");
    expect(await updatedInstall.readAuthSession()).toBeNull();
    await updatedInstall.saveAuthSession({ accessToken: "new-token", user: { id: "42" } });
    expect((await updatedInstall.readAuthSession())?.accessToken).toBe("new-token");
  });

  it("旧原生包没有安装更新时间时保留既有会话", async () => {
    mocks.getInfo.mockResolvedValue({ versionCode: 1 });
    mocks.storage.set("esports.auth.session", JSON.stringify({ accessToken: "token", user: { id: "42" } }));
    const persistence = await import("./session-persistence");
    expect((await persistence.readAuthSession())?.user.id).toBe("42");
  });
});
