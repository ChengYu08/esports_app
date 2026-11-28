import type { ImageSource } from "expo-image";

// 权益图标本地兜底（设计稿权益目录）：接口未下发 iconUrl 时按权益名回退。
// 均为单色模板 SVG，渲染时按主题色填充；点亮与未点亮复用同一份资源。
const badgeIcon = require("../../../../assets/svgs/member/member-icon-badge.svg");

const BENEFIT_ICONS: Record<string, ImageSource> = {
  会员徽章: badgeIcon,
  头像框: require("../../../../assets/svgs/member/member-icon-avatar.svg"),
  聊天气泡: require("../../../../assets/svgs/member/member-icon-bubble.svg"),
  进场特效: require("../../../../assets/svgs/member/member-icon-entrance.svg"),
  专属礼物: require("../../../../assets/svgs/member/member-icon-gift.svg"),
  私信聚合: require("../../../../assets/svgs/member/member-icon-dm.svg"),
  名片框: require("../../../../assets/svgs/member/member-icon-card.svg"),
  晋升广播: require("../../../../assets/svgs/member/member-icon-broadcast.svg"),
  屏蔽特效: require("../../../../assets/svgs/member/member-icon-block.svg"),
  送礼横幅: require("../../../../assets/svgs/member/member-icon-banner.svg"),
  专属活动: require("../../../../assets/svgs/member/member-icon-activity.svg"),
  专属客服: require("../../../../assets/svgs/member/member-icon-service.svg"),
  大额充值: require("../../../../assets/svgs/member/member-icon-recharge.svg"),
  优先排队: require("../../../../assets/svgs/member/member-icon-queue.svg"),
  财富隐身: require("../../../../assets/svgs/member/member-icon-wealth.svg"),
  昵称变色: require("../../../../assets/svgs/member/member-icon-nickname.svg"),
  防禁言: require("../../../../assets/svgs/member/member-icon-mute.svg"),
  专属坐骑: require("../../../../assets/svgs/member/member-icon-mount.svg"),
  短位靓号: require("../../../../assets/svgs/member/member-icon-number.svg"),
  专属礼品: require("../../../../assets/svgs/member/member-icon-giftbox.svg"),
  // 线上权益名与设计稿目录不一致的别名
  徽章: badgeIcon,
};

/** 按权益名取本地兜底图标；未收录的名称回退到通用徽章图标，避免出现空位 */
export function resolveBenefitIcon(name: string): ImageSource {
  return BENEFIT_ICONS[name.trim()] ?? badgeIcon;
}
