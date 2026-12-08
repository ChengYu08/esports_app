import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "@/core/network/api-client";
import {
  deleteMyCircleVideo,
  fetchCircleFeedPage,
  fetchCircleSearchPage,
  fetchUserCirclePage,
  profileCirclePostToFeedPost,
} from "@/features/circle/circle.api";

const platformState = vi.hoisted(() => ({ os: "android" as "android" | "ios" }));

vi.mock("@/core/network/api-client", () => ({ apiClient: vi.fn() }));
vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return platformState.os;
    },
  },
}));

describe("fetchCircleFeedPage", () => {
  it("每次请求透传作者最新的头像框与徽章", async () => {
    const appearance = { avatarFrame: { propId: "16" }, badges: [{ propId: "2" }] };
    vi.mocked(apiClient).mockResolvedValueOnce({ code: "SUCCESS", data: { list: [{ videoId: 1, url: "video", coverUrl: "cover", authorInfo: { id: "2", headImage: "avatar", appearance } }] } });
    vi.mocked(apiClient).mockResolvedValueOnce({ code: "SUCCESS", data: { list: [{ videoId: 1, url: "video", coverUrl: "cover", authorInfo: { id: "2", headImage: "avatar", appearance: { avatarFrame: null, badges: [] } } }] } });
    expect((await fetchCircleFeedPage({ kind: "latest", cursor: null })).list[0].appearance).toEqual(appearance);
    expect((await fetchCircleFeedPage({ kind: "latest", cursor: null })).list[0].appearance).toEqual({ avatarFrame: null, badges: [] });
  });
  it("视频描述优先使用服务端返回的带位置 @用户 引用", async () => {
    const mentions = [{ id: "42", label: "旧昵称", offset: 0, length: 4 }];
    vi.mocked(apiClient).mockResolvedValueOnce({
      code: "SUCCESS",
      data: {
        list: [{
          videoId: 1,
          url: "https://example.com/video.mp4",
          coverUrl: "https://example.com/cover.jpg",
          authorInfo: { headImage: "https://example.com/avatar.jpg" },
          content: "@旧昵称 #五杀",
          mentionUsers: { 42: "新昵称" },
          mentions,
        }],
        hasMore: false,
      },
    });

    const page = await fetchCircleFeedPage({ kind: "latest", cursor: null });

    expect(page.list[0].mentions).toEqual(mentions);
    expect(page.list[0].content).toBe("@旧昵称 #五杀");
  });

  it("个人主页视频播放页保留后端的 @用户 引用", async () => {
    const mentions = [{ id: "42", label: "xx", offset: 0, length: 3 }];
    vi.mocked(apiClient).mockResolvedValueOnce({
      code: "SUCCESS",
      data: {
        records: [{
          id: 2,
          url: "https://example.com/video.mp4",
          coverUrl: "https://example.com/cover.jpg",
          content: "@xx 视频",
          mentions,
          followed: true,
        }],
      },
    });

    const page = await fetchUserCirclePage({ userId: "7", page: 1, pageSize: 10 });
    const post = profileCirclePostToFeedPost(page.list[0], {
      userId: "7",
      nickname: "作者",
      avatar: "https://example.com/avatar.jpg",
    });

    expect(post.mentions).toEqual(mentions);
    expect(post.followed).toBe(true);
  });
});

describe("deleteMyCircleVideo", () => {
  it("删除接口成功响应 data 为 null 时正常完成", async () => {
    vi.mocked(apiClient).mockResolvedValueOnce({
      code: "SUCCESS",
      data: null,
    });

    await expect(
      deleteMyCircleVideo({ videoId: "3", token: "t" }),
    ).resolves.toBeUndefined();
    expect(apiClient).toHaveBeenCalledWith(
      "/client/v1/moments/video/delete",
      expect.objectContaining({
        method: "POST",
        token: "t",
        body: { videoId: 3 },
      }),
    );
  });

  it("删除失败时抛出后端返回的错误文案", async () => {
    vi.mocked(apiClient).mockResolvedValueOnce({
      code: "FAILED",
      info: "无权删除该视频",
    });

    await expect(
      deleteMyCircleVideo({ videoId: "3", token: "t" }),
    ).rejects.toThrow("无权删除该视频");
  });
});

describe("fetchCircleSearchPage", () => {
  beforeEach(() => {
    platformState.os = "android";
  });

  it("iOS 话题精确搜索把展示词还原为后端原始词", async () => {
    platformState.os = "ios";
    vi.mocked(apiClient).mockResolvedValueOnce({
      code: "SUCCESS",
      data: { list: [], hasMore: false },
    });

    await fetchCircleSearchPage({
      keyword: "颜值大神的一天",
      keywordType: 1,
      cursor: null,
    });

    expect(apiClient).toHaveBeenLastCalledWith(
      "/client/v1/moments/video/search",
      expect.objectContaining({
        body: expect.objectContaining({ keyword: "颜值陪玩的一天", keywordType: 1 }),
      }),
    );
  });

  it("iOS 普通关键词搜索不做反向映射", async () => {
    platformState.os = "ios";
    vi.mocked(apiClient).mockResolvedValueOnce({
      code: "SUCCESS",
      data: { list: [], hasMore: false },
    });

    await fetchCircleSearchPage({
      keyword: "颜值大神的一天",
      cursor: null,
    });

    expect(apiClient).toHaveBeenLastCalledWith(
      "/client/v1/moments/video/search",
      expect.objectContaining({
        body: expect.objectContaining({ keyword: "颜值大神的一天", keywordType: "" }),
      }),
    );
  });

  it("Android 话题精确搜索保持展示词不变", async () => {
    vi.mocked(apiClient).mockResolvedValueOnce({
      code: "SUCCESS",
      data: { list: [], hasMore: false },
    });

    await fetchCircleSearchPage({
      keyword: "颜值大神的一天",
      keywordType: 1,
      cursor: null,
    });

    expect(apiClient).toHaveBeenLastCalledWith(
      "/client/v1/moments/video/search",
      expect.objectContaining({
        body: expect.objectContaining({ keyword: "颜值大神的一天", keywordType: 1 }),
      }),
    );
  });
});
