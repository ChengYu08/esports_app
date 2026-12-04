import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "@/core/network/api-client";
import { fetchUserFollowPage } from "@/features/mine/api/user-follow.api";
import { fetchProfileDetail } from "@/features/mine/api/profile.api";
import {
  fetchCircleChannel,
  fetchFollowedCircles,
  fetchFollowedExperts,
  hasNextCirclePage,
  setCircleFollow,
} from "./circle.api";

vi.mock("@/core/network/api-client", () => ({ apiClient: vi.fn() }));
vi.mock("@/features/mine/api/user-follow.api", () => ({
  fetchUserFollowPage: vi.fn(),
}));
vi.mock("@/features/mine/api/profile.api", () => ({
  fetchProfileDetail: vi.fn(),
}));

beforeEach(() => vi.resetAllMocks());

describe("游戏圈接口", () => {
  it("关注圈子保留业务ID和展示号，丢弃不受控公告及俱乐部标签", async () => {
    vi.mocked(apiClient).mockResolvedValue({
      code: "SUCCESS",
      data: {
        records: [
          {
            clubId: "1234567890123456789",
            clubNo: "10001",
            clubName: "游戏圈",
            intro: "不展示的公告",
            clubTag: "不展示的标签",
            memberCount: 8,
          },
        ],
        total: 1,
      },
    });
    const page = await fetchFollowedCircles("test-token", 1);
    expect(page.items[0]).toMatchObject({
      id: "1234567890123456789",
      name: "游戏圈",
      clubCode: "10001",
      memberCount: 8,
      description: "",
    });
    expect(page.items[0]).not.toHaveProperty("clubTag");
    expect(page.hasMore).toBe(false);
    expect(apiClient).toHaveBeenCalledWith(
      "/client/v1/clubFollow/page?page=1&pageSize=20",
      expect.objectContaining({ token: "test-token" }),
    );
  });
  it("兼容 list 分页且不在最后一整页继续请求", async () => {
    vi.mocked(apiClient).mockResolvedValue({
      code: "SUCCESS",
      data: { list: [{ clubId: 2 }], totalPages: 3 },
    });
    expect((await fetchFollowedCircles("token", 2)).hasMore).toBe(true);
    expect(hasNextCirclePage(1, 20, 20, { total: 20 })).toBe(false);
    expect(hasNextCirclePage(1, 20, 20, { total: 21 })).toBe(true);
    expect(hasNextCirclePage(2, 20, 1, { totalPages: 2 })).toBe(false);
  });
  it("后台错误显示失败，不能伪装成空列表", async () => {
    vi.mocked(apiClient).mockResolvedValue({
      code: "FAIL",
      info: "服务不可用",
    });
    await expect(fetchFollowedCircles("token", 1)).rejects.toThrow(
      "服务不可用",
    );
    await expect(fetchCircleChannel("10")).rejects.toThrow("服务不可用");
  });
  it("关闭的频道返回 null；不会自动创建房间", async () => {
    vi.mocked(apiClient).mockResolvedValue({ code: "SUCCESS", data: null });
    expect(await fetchCircleChannel("10")).toBeNull();
    expect(apiClient).toHaveBeenCalledOnce();
    expect(apiClient).toHaveBeenCalledWith(
      "/client/v1/channel/public/directory?clubId=10",
      { signal: undefined },
    );
  });
  it("关注和取消关注复用现有契约，ID不经过浮点转换", async () => {
    vi.mocked(apiClient).mockResolvedValue({
      code: "SUCCESS",
      data: { followed: true, followCount: 1 },
    });
    await setCircleFollow("1234567890123456789", true, "token");
    expect(apiClient).toHaveBeenLastCalledWith("/client/v1/clubFollow/follow", {
      method: "POST",
      token: "token",
      body: { clubId: "1234567890123456789" },
    });
    await setCircleFollow("1234567890123456789", false, "token");
    expect(apiClient).toHaveBeenLastCalledWith(
      "/client/v1/clubFollow/unfollow",
      expect.objectContaining({ method: "POST" }),
    );
  });
});

describe("关注大神身份筛选", () => {
  it("普通关注用户不冒充认证大神；保留服务端分页游标", async () => {
    vi.mocked(fetchUserFollowPage).mockResolvedValue({
      page: 1,
      total: 21,
      hasMore: true,
      items: [
        {
          userId: "1",
          nickname: "普通用户",
          signature: "",
          followedBack: true,
          mutual: false,
        },
        {
          userId: "2",
          nickname: "大神",
          signature: "",
          followedBack: true,
          mutual: true,
        },
      ],
    });
    vi.mocked(fetchProfileDetail)
      .mockResolvedValueOnce({ userId: 1 } as Awaited<
        ReturnType<typeof fetchProfileDetail>
      >)
      .mockResolvedValueOnce({ userId: 2, profileId: 20 } as Awaited<
        ReturnType<typeof fetchProfileDetail>
      >);
    const page = await fetchFollowedExperts("me", "token", 1);
    expect(page.items.map((item) => item.user.userId)).toEqual(["2"]);
    expect(page).toMatchObject({ nextPage: 2, hasMore: true });
  });
  it("身份查询失败不能把已关注大神静默丢掉", async () => {
    vi.mocked(fetchUserFollowPage).mockResolvedValue({
      page: 1,
      hasMore: false,
      items: [
        {
          userId: "1",
          nickname: "大神",
          signature: "",
          followedBack: true,
          mutual: false,
        },
      ],
    });
    vi.mocked(fetchProfileDetail).mockRejectedValue(new Error("网络错误"));
    await expect(fetchFollowedExperts("me", "token", 1)).rejects.toThrow(
      "网络错误",
    );
  });
  it("批量身份查询最多四个并发，并向下传递取消信号", async () => {
    const users = Array.from({ length: 9 }, (_, i) => ({
      userId: String(i + 1),
      nickname: "大神",
      signature: "",
      followedBack: true,
      mutual: false,
    }));
    vi.mocked(fetchUserFollowPage).mockResolvedValue({
      page: 1,
      hasMore: false,
      items: users,
    });
    let active = 0;
    let maximum = 0;
    vi.mocked(fetchProfileDetail).mockImplementation(async () => {
      active++;
      maximum = Math.max(active, maximum);
      await Promise.resolve();
      active--;
      return { profileId: 1 } as Awaited<ReturnType<typeof fetchProfileDetail>>;
    });
    const signal = new AbortController().signal;
    const result = await fetchFollowedExperts("me", "token", 1, signal);
    expect(result.items).toHaveLength(9);
    expect(maximum).toBe(4);
    expect(fetchProfileDetail).toHaveBeenCalledWith(expect.anything(), signal);
  });
});
