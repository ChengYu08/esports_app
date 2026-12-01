import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "../../../packages/auth/src/auth-store";
import { invalidateAvatarFrameRefresh, refreshCurrentAvatarFrame, setCurrentAvatarFrame } from "./avatar-frame-sync";

const { fetchCurrentUser } = vi.hoisted(() => ({ fetchCurrentUser: vi.fn() }));
vi.mock("./client-auth.api", () => ({ clientAuthApi: { fetchCurrentUser } }));
vi.mock("@esports/auth", async () => import("../../../packages/auth/src/auth-store"));

describe("头像框同步", () => {
  beforeEach(() => {
    fetchCurrentUser.mockReset();
    useAuthStore.getState().clearSession();
    useAuthStore.getState().setSession({ accessToken: "token", user: { id: "1" } });
  });

  it("旧请求不能覆盖刚佩戴的头像框", async () => {
    let resolve!: (value: unknown) => void;
    fetchCurrentUser.mockReturnValue(new Promise((done) => { resolve = done; }));
    const pending = refreshCurrentAvatarFrame();
    setCurrentAvatarFrame("token", "1", { propId: "new" });
    resolve({ id: 1, memberOverview: { memberUserBenefits: { appearance: { avatarFrame: null } } } });
    await pending;
    expect(useAuthStore.getState().user?.avatarFrame?.propId).toBe("new");
  });

  it("缺失字段保留原状态，明确返回空值则清除", async () => {
    setCurrentAvatarFrame("token", "1", { propId: "old" });
    fetchCurrentUser.mockResolvedValueOnce({ id: 1 });
    await refreshCurrentAvatarFrame();
    expect(useAuthStore.getState().user?.avatarFrame?.propId).toBe("old");
    fetchCurrentUser.mockResolvedValueOnce({ id: 1, memberOverview: { memberUserBenefits: { appearance: { avatarFrame: null } } } });
    await refreshCurrentAvatarFrame();
    expect(useAuthStore.getState().user?.avatarFrame).toBeNull();
  });

  it("账号退出后即使重新使用相同 token 也丢弃旧请求", async () => {
    let resolve!: (value: unknown) => void;
    fetchCurrentUser.mockReturnValue(new Promise((done) => { resolve = done; }));
    const pending = refreshCurrentAvatarFrame();
    useAuthStore.getState().clearSession();
    useAuthStore.getState().setSession({ accessToken: "token", user: { id: "1", avatarFrame: { propId: "new" } } });
    resolve({ id: 1, memberOverview: { memberUserBenefits: { appearance: { avatarFrame: { propId: "old" } } } } });
    await pending;
    expect(useAuthStore.getState().user?.avatarFrame?.propId).toBe("new");
  });

  it("刷新徽章时保留接口顺序，缺失字段保留，空数组清除", async () => {
    fetchCurrentUser.mockResolvedValueOnce({ id: 1, memberOverview: { memberUserBenefits: { appearance: { badges: [{ propId: "2" }, { propId: "1" }] } } } });
    await refreshCurrentAvatarFrame();
    expect(useAuthStore.getState().user?.badges?.map((badge) => badge.propId)).toEqual(["2", "1"]);
    fetchCurrentUser.mockResolvedValueOnce({ id: 1 });
    await refreshCurrentAvatarFrame();
    expect(useAuthStore.getState().user?.badges).toHaveLength(2);
    fetchCurrentUser.mockResolvedValueOnce({ id: 1, memberOverview: { memberUserBenefits: { appearance: { badges: [] } } } });
    await refreshCurrentAvatarFrame();
    expect(useAuthStore.getState().user?.badges).toEqual([]);
  });

  it("徽章佩戴操作使之前的资料请求失效", async () => {
    let resolve!: (value: unknown) => void;
    fetchCurrentUser.mockReturnValue(new Promise((done) => { resolve = done; }));
    const pending = refreshCurrentAvatarFrame();
    invalidateAvatarFrameRefresh();
    useAuthStore.setState((state) => ({ user: { ...state.user!, badges: [{ propId: "new" }] } }));
    resolve({ id: 1, memberOverview: { memberUserBenefits: { appearance: { badges: [{ propId: "old" }] } } } });
    await pending;
    expect(useAuthStore.getState().user?.badges?.[0]?.propId).toBe("new");
  });
});
