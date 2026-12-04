import { apiClient, type RequestOptions } from "@/core/network/api-client";
import type { Club } from "@/features/home/api/home.types";
import {
  fetchUserFollowPage,
  type UserFollowUser,
} from "@/features/mine/api/user-follow.api";
import { fetchProfileDetail } from "@/features/mine/api/profile.api";
import type { ProfileDetail } from "@/features/mine/api/profile.types";

type Envelope<T> = { code?: string; info?: string; data?: T };
type Page<T> = {
  records?: T[];
  list?: T[];
  page?: number;
  total?: number;
  totalPages?: number;
};
type FollowClubRecord = {
  clubId: number | string;
  clubNo?: string;
  clubName?: string;
  logoUrl?: string;
  memberCount?: number;
};
export type ClubFollowState = { followed: boolean; followCount: number };
export type CircleFriend = { user: UserFollowUser; profile: ProfileDetail };
export type CircleRoom = {
  id: string | number;
  roomVersion: string | number;
  roomName?: string;
  accessType?: string;
  coverUrl?: string;
  micCount?: number;
};
export type CircleChannel = {
  id: string | number;
  enabled: boolean;
  channelName?: string;
  nodes: {
    id: string | number;
    parentId?: string | number;
    nodeType: "GROUP" | "ROOM";
    nodeName: string;
    roomId?: string | number;
    sort?: number;
    room?: CircleRoom | null;
  }[];
};

async function request<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const response = await apiClient<Envelope<T>>(path, options);
  if (response.code !== "SUCCESS" || response.data === undefined) {
    throw new Error(response.info || "加载失败，请重试");
  }
  return response.data;
}

export function hasNextCirclePage(
  page: number,
  pageSize: number,
  count: number,
  result: { totalPages?: number; total?: number },
) {
  if (result.totalPages !== undefined) {
    return page < result.totalPages;
  }
  if (result.total !== undefined) {
    return page * pageSize < result.total;
  }
  return count >= pageSize;
}

/** 对齐服务端 ClubFollowController；列表不带出公告和俱乐部标签。 */
export async function fetchFollowedCircles(
  token: string,
  page: number,
  signal?: AbortSignal,
) {
  const pageSize = 20;
  const result = await request<Page<FollowClubRecord>>(
    `/client/v1/clubFollow/page?page=${page}&pageSize=${pageSize}`,
    { token, signal },
  );
  const records = result.records ?? result.list ?? [];
  return {
    items: records
      .filter((item) => item.clubId != null)
      .map((item): Club => ({
        id: String(item.clubId),
        name: item.clubName || "未命名圈子",
        coverUrl: item.logoUrl,
        clubCode: item.clubNo || String(item.clubId),
        memberCount: item.memberCount ?? 0,
        onlineCount: 0,
        description: "",
      })),
    nextPage: page + 1,
    hasMore: hasNextCirclePage(page, pageSize, records.length, result),
  };
}

export function fetchCircleFollowState(
  clubId: string,
  token: string,
  signal?: AbortSignal,
) {
  return request<ClubFollowState>(
    `/client/v1/clubFollow/state?clubId=${encodeURIComponent(clubId)}`,
    { token, signal },
  );
}

export function setCircleFollow(
  clubId: string,
  followed: boolean,
  token: string,
) {
  return request<ClubFollowState>(
    `/client/v1/clubFollow/${followed ? "follow" : "unfollow"}`,
    { method: "POST", token, body: { clubId } },
  );
}

export function fetchCircleChannel(clubId: string, signal?: AbortSignal) {
  return request<CircleChannel | null>(
    `/client/v1/channel/public/directory?clubId=${encodeURIComponent(clubId)}`,
    { signal },
  );
}

export function fetchCircleRoomStats(clubId: string, signal?: AbortSignal) {
  return request<{
    rooms: { roomId: string; onlineCount: number | null }[];
  } | null>(`/client/v1/channel/stats?clubId=${encodeURIComponent(clubId)}`, {
    signal,
  });
}

/** 关注接口含普通用户；通过公开身份详情筛出大神，每批最多四个并发请求。 */
export async function fetchFollowedExperts(
  userId: string,
  token: string,
  page: number,
  signal?: AbortSignal,
) {
  const result = await fetchUserFollowPage({
    userId,
    token,
    type: "following",
    page,
    pageSize: 20,
    signal,
  });
  const items: CircleFriend[] = [];
  for (let start = 0; start < result.items.length; start += 4) {
    const profiles = await Promise.all(
      result.items.slice(start, start + 4).map(async (user) => ({
        user,
        profile: await fetchProfileDetail(
          { userId: user.userId, clubId: user.clubId },
          signal,
        ),
      })),
    );
    items.push(...profiles.filter(({ profile }) => Boolean(profile.profileId)));
  }
  return {
    items,
    nextPage: page + 1,
    hasMore: hasNextCirclePage(
      page,
      20,
      result.items.length,
      result.total !== undefined
        ? { total: result.total }
        : { totalPages: result.hasMore ? page + 1 : page },
    ),
  };
}
