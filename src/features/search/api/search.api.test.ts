import { afterEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "@/core/network/api-client";
import { calculateAge } from "@/features/mine/profile-utils";
import { getSearchUserStatus } from "../search-user-status";
import { searchClubs, searchUsers } from "./search.api";

vi.mock("@/core/network/api-client", () => ({ apiClient: vi.fn() }));

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("companion search metadata", () => {
  it("keeps birthday, gender and status fields for the result card", async () => {
    vi.mocked(apiClient).mockResolvedValue({
      code: "SUCCESS",
      data: {
        page: 1,
        totalPages: 1,
        records: [{
          profileId: 16, userId: 50100028, clubId: 1000003,
          nickname: "成都吴彦祖", prettyNo: 88, birth: "2002-10-28", sex: 1,
          onlineStatus: 1, gameStatus: 1,
        }],
      },
    });
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 27, 12));

    const { items } = await searchUsers("成都");

    expect(items[0]).toMatchObject({
      userId: 50100028, prettyNo: 88, birth: "2002-10-28", sex: 1, onlineStatus: 1, gameStatus: 1,
    });
    expect(calculateAge(items[0].birth!)).toBe("23");
    expect(getSearchUserStatus(items[0].onlineStatus, items[0].gameStatus)).toBe("playing");
  });

  it("keeps missing status fields unknown so older responses can be hydrated", async () => {
    vi.mocked(apiClient).mockResolvedValue({
      code: "SUCCESS",
      data: { records: [{ profileId: 16, userId: 50100028, sex: 2 }] },
    });

    const { items } = await searchUsers("50100028");

    expect(items[0].sex).toBe(2);
    expect(items[0].birth).toBeUndefined();
    expect(items[0].onlineStatus).toBeUndefined();
    expect(items[0].gameStatus).toBeUndefined();
    expect(getSearchUserStatus(items[0].onlineStatus, items[0].gameStatus)).toBeNull();
  });

  it("shows idle only while online and hides a stale game flag while offline", () => {
    expect(getSearchUserStatus(1, 0)).toBe("idle");
    expect(getSearchUserStatus(1, 1)).toBe("playing");
    expect(getSearchUserStatus(0, 1)).toBeNull();
    expect(getSearchUserStatus(0, 0)).toBeNull();
    expect(getSearchUserStatus(1, undefined)).toBeNull();
    expect(getSearchUserStatus()).toBeNull();
  });
});

it("靓号搜索展示对外号码并保留跳转使用的内部ID", async () => {
  vi.mocked(apiClient).mockResolvedValue({ code: "SUCCESS", data: {
    page: 1, totalPages: 1, records: [{ id: 50002, clubNo: "66688", clubName: "测试俱乐部" }],
  } });
  const result = await searchClubs("66688");
  expect(result.items[0]).toMatchObject({ id: "50002", clubCode: "66688" });
  expect(apiClient).toHaveBeenCalledWith(expect.stringContaining("keyword=66688"), { signal: undefined });
});

it("兼容尚未返回clubNo的服务端响应", async () => {
  vi.mocked(apiClient).mockResolvedValue({ code: "SUCCESS", data: { records: [{ id: 50002 }] } });
  expect((await searchClubs("50002")).items[0]).toMatchObject({ id: "50002", clubCode: "50002" });
});

it("转单选人搜索限定订单俱乐部，并透传分页和取消信号", async () => {
  const signal = new AbortController().signal;
  vi.mocked(apiClient).mockResolvedValue({ code: "SUCCESS", data: { records: [], page: 2, totalPages: 3 } });
  const result = await searchUsers("陪玩 & 1", 2, 20, signal, "2140000000000000123");
  expect(apiClient).toHaveBeenCalledWith(
    "/client/v1/companion/public/search?keyword=%E9%99%AA%E7%8E%A9%20%26%201&page=2&pageSize=20&clubId=2140000000000000123",
    { signal },
  );
  expect(result).toMatchObject({ hasMore: true, nextPage: 3 });
});
