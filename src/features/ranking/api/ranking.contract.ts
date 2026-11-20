import type { Game } from "../../home/api/home.types";
import { getLastWeekCycle } from "../ranking.config.ts";
import type { LastWeekRanking, MyRanking, RankingFilters, RankingItem } from "./ranking.types";

type Envelope<T> = { code?: string; info?: string; data?: T };
type Requester = <T>(path: string, options?: { token?: string; signal?: AbortSignal }) => Promise<Envelope<T>>;
type ApiItem = Omit<RankingItem, "userId" | "clubId" | "metricValue" | "distanceToPrev"> & {
  userId: number | string;
  clubId: number | string | null;
  metricValue: number | string;
  distanceToPrev: number | string | null;
};
type ApiMyRanking = Omit<MyRanking, "metricValue"> & { metricValue: number | string };
type ApiGame = { id: number | string; gameName?: string; iconUrl?: string; backgroundUrl?: string; gameCategory?: number };

function requireSuccess<T>(response: Envelope<T> | null, fallback: string): T {
  if (response?.code !== "SUCCESS" || response.data === undefined) {
    throw new Error(response?.info || fallback);
  }
  return response.data;
}

export function getRankingParams(filters: RankingFilters): RankingFilters {
  // 神豪榜没有游戏维度，切换过去时请求总榜；接单榜和流水榜保留当前游戏。
  return {
    ...filters,
    gameId: filters.boardCode === "GOD" ? "0" : filters.gameId,
  };
}

function queryString(filters: RankingFilters) {
  const params = getRankingParams(filters);
  const base = `boardCode=${params.boardCode}&rankType=${params.rankType}&gameId=${encodeURIComponent(params.gameId)}`;
  // 上周榜复用 WEEKLY 周期，额外携带上周一 cycle 定位历史周期
  if (params.rankType === "LAST_WEEKLY") {
    return `boardCode=${params.boardCode}&rankType=WEEKLY&gameId=${encodeURIComponent(params.gameId)}&cycle=${getLastWeekCycle()}`;
  }
  return base;
}

export function getRankingProfileParams(item: RankingItem) {
  if (!/^\d+$/.test(item.userId) || !/[1-9]/.test(item.userId)) {
    return null;
  }
  return { userId: item.userId, ...(item.clubId && /^\d+$/.test(item.clubId) && /[1-9]/.test(item.clubId) ? { clubId: item.clubId } : {}) };
}

export function createRankingContract(request: Requester) {
  return {
    async fetchLastWeek(signal?: AbortSignal): Promise<LastWeekRanking> {
      const data = requireSuccess(
        await request<{ weekStart: string; weekEnd: string; god: ApiItem[]; orderReceive: ApiItem[]; turnover: ApiItem[] } | null>(
          "/client/v1/rank/lastWeekTop3", signal ? { signal } : undefined,
        ),
        "上周榜单加载失败，请重试",
      );
      if (!data) {
        throw new Error("上周榜单加载失败，请重试");
      }
      const normalize = (items: ApiItem[] | null | undefined): RankingItem[] =>
        (Array.isArray(items) ? items : []).slice(0, 3).map((item) => ({
          ...item, userId: String(item.userId), nickname: item.nickname || "未命名用户",
          clubId: item.clubId == null ? null : String(item.clubId), clubName: item.clubName || null,
          metricValue: Number(item.metricValue),
          distanceToPrev: item.distanceToPrev == null ? null : Number(item.distanceToPrev),
        }));
      return { weekStart: data.weekStart, weekEnd: data.weekEnd, boards: {
        GOD: normalize(data.god), ORDER_RECEIVE: normalize(data.orderReceive), TURNOVER: normalize(data.turnover),
      } };
    },
    async fetchTop(filters: RankingFilters, signal?: AbortSignal): Promise<RankingItem[]> {
      const data = requireSuccess(
        await request<ApiItem[] | null>(`/client/v1/rank/top?${queryString(filters)}`, signal ? { signal } : undefined),
        "榜单加载失败，请重试",
      );
      return (data ?? []).map((item) => ({
        ...item,
        userId: String(item.userId),
        nickname: item.nickname || "未命名用户",
        clubId: item.clubId == null ? null : String(item.clubId),
        clubName: item.clubName || null,
        metricValue: Number(item.metricValue),
        distanceToPrev: item.distanceToPrev == null ? null : Number(item.distanceToPrev),
      }));
    },
    async fetchMyRank(filters: RankingFilters, token: string, signal?: AbortSignal): Promise<MyRanking> {
      if (!token) {
        throw new Error("请先登录");
      }
      const data = requireSuccess(
        await request<ApiMyRanking | null>(`/client/v1/rank/myRank?${queryString(filters)}`, { token, ...(signal ? { signal } : {}) }),
        "我的排名加载失败，请重试",
      );
      return {
        visible: data?.visible === true,
        rankNo: data?.rankNo ?? null,
        metricValue: Number(data?.metricValue ?? 0),
      };
    },
    async fetchGames(signal?: AbortSignal): Promise<Game[]> {
      const data = requireSuccess(
        await request<ApiGame[] | null>("/client/v1/game/public/games", { ...(signal ? { signal } : {}) }),
        "游戏筛选加载失败，请重试",
      );
      return (data ?? []).map((game) => ({
        id: Number(game.id),
        name: game.gameName || "未命名游戏",
        iconUrl: game.iconUrl,
        backgroundUrl: game.backgroundUrl,
        category: game.gameCategory,
      }));
    },
  };
}
