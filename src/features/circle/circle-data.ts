import type { CircleContentRef } from "@/features/circle/circle-publish.api";

export type CircleFeedKind = "latest" | "hot" | "follow";

export type CircleVideoPost = {
  id: string;
  videoUrl?: string;
  videoSourceType?: "m3u8" | "mp4";
  authorId?: string;
  /** 视频封面，接口接入后为远端 URL。 */
  cover: number | { uri: string };
  /** 视频时长（秒），搜索结果卡片展示角标。 */
  durationSec?: number;
  avatar: number | { uri: string };
  /** 作者昵称，如“@小非-认证野王”。 */
  author: string;
  /** 是否展示“去下单”入口。 */
  orderEnabled: boolean;
  /** 短文案行，展示为中等字重；与正文同时存在时才渲染。 */
  headline?: string;
  content: string;
  /** 正文中的 @用户 引用（后端返回带位置优先，字典为 id→昵称）。 */
  mentions?: CircleContentRef[] | Record<string, string>;
  /** 话题标签，展示为浅蓝色。 */
  tags: string[];
  /** 发布时间描述。 */
  publishedAt: string;
  /** 自主声明列表（后端 FeedItemVO.declaration，发布时选择；「无需添加自主声明」不展示）。 */
  declaration?: string[];
  likeCount: number;
  commentCount: number;
  liked?: boolean;
  /** 当前用户是否已关注作者，关注后头像下方加号按钮消失。 */
  followed?: boolean;
};

export function formatCircleCount(count: number): string {
  if (count >= 10000) {
    return `${(count / 10000).toFixed(1)}w`;
  }
  return String(count);
}
