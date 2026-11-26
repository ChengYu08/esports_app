import { Platform } from "react-native";

import { env } from "@/core/config/env";

import { fetchClubChannelDirectory, type ClubChannel } from "./api/channel.api";

/**
 * 频道大厅分享链接，格式与 PC 端 buildChannelRoomInviteLink 完全一致：
 * {PC站点域名}/clubs/{clubId}?tab=channel&roomId={roomId}
 * PC 端取 window.location.origin，移动端取当前环境的 PC web 域名
 * （与 Referer 同一套 protocolBaseUrl：测试 djpc.yingbowl.com，正式 iOS djpc.jlgkj.top / Android dj.panzhi.com），
 * 粘贴到浏览器打开即可进入频道大厅
 */
export function buildChannelRoomInviteLink(clubId: string, roomId: string): string {
  const origin = Platform.OS === "ios" ? env.protocolBaseUrlIos : env.protocolBaseUrlAndroid;
  return `${origin}/clubs/${clubId}?tab=channel&roomId=${roomId}`;
}

/**
 * 私聊邀请卡片进入前解析目标频道：确认频道开放且房间在目录中，
 * 返回进大厅路由所需的频道上下文；频道未开放/房间已下架时抛中文错误由调用方弹窗提示。
 * 房间准入（密码、满员等）不在此校验，交给大厅进房 preflight 流程。
 */
export async function resolveChannelInviteTarget(clubId: string, roomId: string): Promise<{ channelId: string; channelName: string }> {
  let directory: ClubChannel | null;
  try {
    directory = await fetchClubChannelDirectory(clubId);
  } catch (cause) {
    throw new Error(cause instanceof Error ? cause.message : "频道信息加载失败，请稍后重试");
  }
  if (!directory || !directory.enabled) {
    throw new Error("该俱乐部未开放频道大厅");
  }
  const exists = directory.nodes.some((node) => node.nodeType === "ROOM" && String(node.roomId) === roomId);
  if (!exists) {
    throw new Error("房间已下架，请选择其他房间");
  }
  return { channelId: directory.id, channelName: directory.channelName };
}
