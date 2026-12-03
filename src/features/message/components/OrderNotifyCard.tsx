import { SessionUserAvatar as UserAvatar } from "@/shared/ui/SessionUserAvatar";
import { UserNickname } from "@/features/auth/UserNickname";
import { Fragment, memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { CachedImage } from "@/shared/ui/CachedImage";

import type { OrderNotifyCardMessage } from "../chat-message";

const fallbackGameIcon = require("../../../../assets/svgs/game.svg");

type OrderNotifyCardProps = {
  item: OrderNotifyCardMessage;
  onOpenOrder?: (orderId: string) => void;
  onOpenTransferTask?: (item: OrderNotifyCardMessage) => void;
  onOpenTransferManage?: (item: OrderNotifyCardMessage) => void;
  onContactTransferBuyer?: (item: OrderNotifyCardMessage) => void;
};

function formatOrderNotifyDate(value?: string) {
  return value?.replace("T", " ").trim().slice(0, 10) || undefined;
}

/** 订单数量是陪玩时长（小时数），后端发裸数字，展示补「小时」单位（设计稿 2898-108860） */
function formatNumDesc(value?: string) {
  if (!value) {
    return undefined;
  }
  return value.endsWith("小时") ? value : `${value}小时`;
}

export const OrderNotifyCard = memo(function OrderNotifyCard({
  item,
  onOpenOrder,
  onOpenTransferTask,
  onOpenTransferManage,
  onContactTransferBuyer,
}: OrderNotifyCardProps) {
  if (item.transferNotifyType) {
    const isSupport = ["APPLIED", "TIMED_OUT", "DESIGNATED_REJECTED"].includes(item.transferNotifyType);
    const canOpenTask = item.transferNotifyType === "PUBLISHED" && onOpenTransferTask
      && Boolean(item.transferId || item.orderId || item.orderNo);
    return (
      <View style={styles.card}>
        <Text style={styles.title}>{item.title}</Text>
        {isSupport ? <View style={styles.buyerRow}>
          <UserAvatar userId={item.buyerUserId} source={item.buyerHeadImage ? { uri: item.buyerHeadImage } : require("../../../../assets/images/avatar_default.webp")} size={28} imageStyle={styles.buyerAvatar} />
          <UserNickname userId={item.buyerUserId} numberOfLines={1} style={styles.buyerName}>{item.buyerNickname || "老板"}</UserNickname>
          {item.transferStatusLabel ? <Text style={styles.transferStatus}>{item.transferStatusLabel}</Text> : null}
        </View> : null}
        <View style={styles.examDetails}>
          {item.orderNo ? <TransferRow label="订单号" value={item.orderNo} /> : null}
          {item.gameName ? <TransferRow label="游戏" value={item.gameName} /> : null}
          {item.levelName ? <TransferRow label="模式" value={item.levelName} /> : null}
          {item.serviceDesc ? <TransferRow label="服务" value={item.serviceDesc} /> : null}
          {item.transferApplicantName ? <TransferRow label="申请陪玩" value={item.transferApplicantName} /> : null}
          {item.transferReason ? <TransferRow label="转单原因" value={item.transferReason} /> : null}
          {item.createTime ? <TransferRow label="时间" value={item.createTime.replace("T", " ").slice(0, 19)} /> : null}
        </View>
        {item.desc ? <Text style={styles.desc}>{item.desc}</Text> : null}
        {canOpenTask ? (
          <Pressable accessibilityRole="button" onPress={() => onOpenTransferTask(item)} style={styles.transferAction}>
            <Text style={styles.transferActionText}>查看任务</Text>
          </Pressable>
        ) : null}
        {isSupport ? <View style={styles.transferActions}>
          {onOpenTransferManage && (item.orderNo || item.orderId) ? <Pressable accessibilityRole="button" onPress={() => onOpenTransferManage(item)} style={styles.manageButton}>
            <Text style={styles.manageText}>去俱乐部后台处理</Text>
          </Pressable> : null}
          {onContactTransferBuyer && item.buyerUserId && /^\d+$/.test(item.buyerUserId) && item.buyerUserId !== "0" ? <Pressable accessibilityRole="button" onPress={() => onContactTransferBuyer(item)} style={styles.contactButton}>
            <Text style={styles.contactText}>联系老板</Text>
          </Pressable> : null}
        </View> : null}
      </View>
    );
  }
  const canOpenOrder = Boolean(item.orderId && onOpenOrder);
  // 考核取消等详情卡（后端带 cardTitle/desc）：灰块是表头 + 游戏/价格/考核人数信息行
  const isDetailCard = Boolean(item.cardTitle || item.desc);
  const gameIcon = item.gameIconUrl?.trim() || undefined;
  // 普通订单卡元信息：游戏 | 数量 | 日期，全空时兜底订单号
  const normalMetadata = isDetailCard
    ? []
    : [item.gameName, formatNumDesc(item.numDesc), formatOrderNotifyDate(item.createTime)]
        .filter((value): value is string => Boolean(value));
  if (!isDetailCard && normalMetadata.length === 0 && item.orderNo) {
    normalMetadata.push(item.orderNo);
  }

  return (
    <Pressable
      accessibilityLabel={canOpenOrder ? "查看订单详情" : undefined}
      accessibilityRole={canOpenOrder ? "button" : undefined}
      disabled={!canOpenOrder}
      onPress={() => {
        if (item.orderId) onOpenOrder?.(item.orderId);
      }}
      style={({ pressed }) => [styles.card, pressed && canOpenOrder && styles.cardPressed]}
    >
      <Text numberOfLines={2} style={styles.title}>
        {item.title}
      </Text>
      {item.desc ? (
        <Text style={styles.desc}>{item.desc}</Text>
      ) : null}
      {isDetailCard ? (
        <View style={styles.examDetails}>
          {item.cardTitle ? (
            <Text numberOfLines={1} style={styles.examCardTitle}>
              {item.cardTitle}
            </Text>
          ) : null}
          {item.gameName ? (
            <View style={styles.examRow}>
              <Text style={styles.examLabelShort}>游戏</Text>
              <View style={styles.examGameValue}>
                <CachedImage
                  source={gameIcon ? { uri: gameIcon } : fallbackGameIcon}
                  contentFit="cover"
                  style={styles.examGameIcon}
                />
                <Text numberOfLines={1} style={styles.examValueText}>
                  {item.gameName}
                </Text>
              </View>
            </View>
          ) : null}
          {item.totalPriceDesc ? (
            <View style={styles.examRow}>
              <Text style={styles.examLabelShort}>价格</Text>
              <Text style={styles.examValueText}>{item.totalPriceDesc} 钻石</Text>
            </View>
          ) : null}
          <View style={styles.examRow}>
            <Text style={styles.examLabel}>考核人数</Text>
            <Text style={styles.examValueText}>{item.examPersonCount ?? 1} 人</Text>
          </View>
        </View>
      ) : (
        <View style={styles.details}>
          {item.serviceDesc ? (
            <Text numberOfLines={1} style={styles.service}>
              {item.serviceDesc}
            </Text>
          ) : null}
          {normalMetadata.length > 0 ? (
            <View style={styles.metadataRow}>
              {normalMetadata.map((value, index) => (
                <Fragment key={`${index}-${value}`}>
                  {index > 0 ? <View style={styles.metadataDivider} /> : null}
                  <Text numberOfLines={1} style={styles.metadataText}>
                    {value}
                  </Text>
                </Fragment>
              ))}
            </View>
          ) : null}
          {item.payMethodDesc ? <Text style={styles.metadataText}>支付方式 {item.payMethodDesc}</Text> : null}
          {item.discountAmountDesc ? <Text style={styles.metadataText}>优惠 {item.discountAmountDesc}</Text> : null}
          {item.totalPriceDesc ? (
            <View style={styles.price}>
              <Text style={styles.amount}>{item.totalPriceDesc}</Text>
            </View>
          ) : null}
        </View>
      )}
    </Pressable>
  );
});

function TransferRow({ label, value }: { label: string; value: string }) {
  return <View style={styles.examRow}><Text style={styles.transferLabel}>{label}</Text><Text style={styles.examValueText}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  card: {
    width: "100%",
    minWidth: 0,
    maxWidth: "100%",
    padding: 12,
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
    gap: 12,
  },
  cardPressed: { opacity: 0.78 },
  transferAction: { alignSelf: "flex-start", minHeight: 40, justifyContent: "center" },
  transferActionText: { color: "#DF1744", fontSize: 14, fontWeight: "600" },
  buyerRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  buyerAvatar: { width: 28, height: 28, borderRadius: 14, backgroundColor: "#F1F1F1" },
  buyerName: { flexShrink: 1, color: "#0A0A0A", fontSize: 13, fontWeight: "500" },
  transferStatus: { color: "#FE1F4C", backgroundColor: "#FFF1F4", overflow: "hidden", borderRadius: 4, paddingHorizontal: 6, fontSize: 11, lineHeight: 20 },
  transferLabel: { color: "#999", fontSize: 12, lineHeight: 18, width: 54 },
  transferActions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  manageButton: { minHeight: 36, paddingHorizontal: 12, borderRadius: 6, backgroundColor: "#FE1F4C", justifyContent: "center" },
  manageText: { color: "#FFF", fontSize: 12, fontWeight: "500" },
  contactButton: { minHeight: 36, paddingHorizontal: 12, borderRadius: 6, borderWidth: 1, borderColor: "#FE1F4C", justifyContent: "center" },
  contactText: { color: "#FE1F4C", fontSize: 12, fontWeight: "500" },
  title: {
    color: "#0A0A0A",
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 22,
  },
  desc: {
    color: "#666666",
    fontSize: 12,
    lineHeight: 18,
  },
  // ---- 考核取消卡详情块（对齐设计稿 2898-109274）----
  examDetails: {
    alignSelf: "stretch",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: "#F7F7F7",
    gap: 8,
  },
  examCardTitle: {
    color: "#0A0A0A",
    fontSize: 12,
    fontWeight: "500",
    lineHeight: 18,
  },
  examRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  examLabelShort: { color: "#999999", fontSize: 12, lineHeight: 18, width: 36 },
  examLabel: { color: "#999999", fontSize: 12, lineHeight: 18 },
  examGameValue: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  examGameIcon: { width: 14, height: 14, borderRadius: 4 },
  examValueText: { color: "#0A0A0A", fontSize: 12, lineHeight: 18, flexShrink: 1 },
  // ---- 普通订单卡信息块（对齐设计稿 2898-108860）----
  details: {
    alignSelf: "stretch",
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#F7F7F7",
    gap: 2,
  },
  service: {
    color: "#0A0A0A",
    fontSize: 12,
    fontWeight: "500",
    lineHeight: 18,
  },
  metadataRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  metadataDivider: { width: 1, height: 6, backgroundColor: "#EBEBEB" },
  metadataText: {
    flexShrink: 1,
    color: "#999999",
    fontSize: 10,
    lineHeight: 14,
  },
  price: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  amount: {
    color: "#FE1F4C",
    fontSize: 12,
    fontWeight: "500",
    lineHeight: 18,
  },
});
