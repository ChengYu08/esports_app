import { SessionUserAvatar as UserAvatar } from "@/shared/ui/SessionUserAvatar";
import { StarPaymentSheet } from "@/features/mine/components/StarPaymentSheet";
import { useAppConfirm } from "@/shared/ui/app-confirm";
import { showToast } from "@/shared/ui/app-toast";
import { ListFallbackState, LoadingState } from "@/shared/ui/AsyncStates";
import { CachedImage } from "@/shared/ui/CachedImage";
import { useAuthStore } from "@esports/auth";
import {
  CheckmarkCircle20Filled,
  DismissCircle20Filled,
} from "@fluentui/react-native-icons";
import { router } from "expo-router";
import { useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { examCancelMessage } from "../exam-cancel-message";
import type { ExamOrderFilter, ExamRole } from "../exam-order-query";
import { refreshExamOrderAfterAction } from "../exam-order-refresh";
import { examOrderAction, type ExamOrder } from "../exam-order.api";
import { useExamOrders } from "../hooks/use-exam-orders";
import { ExamResultSheet, type ExamResultValue } from "./ExamResultSheet";

export function ExamOrderPanel({
  role,
  active,
  filter,
  onFilterChange,
  gameIconsById,
  gameIconsByName,
}: {
  role: ExamRole;
  active: boolean;
  filter: ExamOrderFilter;
  onFilterChange: (filter: ExamOrderFilter) => void;
  gameIconsById: Map<string, string>;
  gameIconsByName: Map<string, string | null>;
}) {
  const token = useAuthStore((s) => s.accessToken);
  const insets = useSafeAreaInsets();
  const [pay, setPay] = useState<ExamOrder | null>(null);
  const [complete, setComplete] = useState<ExamOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const orders = useExamOrders(role, filter, active);
  const items = orders.data?.pages.flatMap((page) => page.records) ?? [];
  const action = async (order: ExamOrder, key: string) => {
    if (!token || busy) {
      return;
    }
    if (key === "chat") {
      const id = role === "EXAMINEE" ? order.receiverUserId : order.buyerUserId;
      if (id) {
        router.push({
          pathname: "/chat/[id]",
          params: {
            id: String(id),
            title:
              role === "EXAMINEE"
                ? order.receiverNickname || "考官"
                : order.buyerNickname || "考生",
          },
        });
      }
      return;
    }
    if (key === "pay") {
      setPay(order);
      return;
    }
    if (key === "complete") {
      setComplete(order);
      return;
    }
    if (key === "review") {
      // 评价是独立路由页：已评只读回显、未评进入填写，评价内容由评价页自行拉取
      const reviewed = Boolean(order.examReviewed || order.examReviewExists);
      router.push({
        pathname: "/order-review",
        params: {
          kind: "exam",
          id: String(order.id),
          readonly: reviewed ? "1" : "0",
        },
      });
      return;
    }
    if (key === "cancel" || key === "reject") {
      const confirmed = await useAppConfirm
        .getState()
        .confirm({
          title: "取消订单",
          maxWidth: 295,
          message: examCancelMessage(
            role,
            order.orderStatus ?? "",
            order.totalPrice,
          ),
          cancelText: "取消",
          confirmText: "确认",
        });
      if (!confirmed) {
        return;
      }
    }
    if (key === "start") {
      const confirmed = await useAppConfirm
        .getState()
        .confirm({
          title: "开始考核",
          maxWidth: 295,
          message: "确认开始本次考核吗？开始后订单将进入考核中",
          cancelText: "取消",
          confirmText: "确认",
        });
      if (!confirmed) {
        return;
      }
    }
    const path =
      key === "cancel"
        ? "/client/v1/order/cancel"
        : key === "reject"
          ? "/client/v1/examOrder/reject"
          : "/client/v1/examOrder/start";
    const body =
      key === "cancel"
        ? { orderId: order.id, reason: "用户取消考核订单" }
        : key === "reject"
          ? { orderId: order.id, reason: "考官取消考核" }
          : { orderId: order.id };
    setBusy(true);
    let acted = false;
    try {
      await examOrderAction(token, path, body);
      acted = true;
      // 列表接口可能仍返回旧状态，以详情为准就地刷新
      await refreshExamOrderAfterAction(order.id, token);
    } catch (e) {
      showToast(
        acted
          ? "订单已更新，请下拉刷新列表"
          : e instanceof Error
            ? e.message
            : "操作失败",
      );
    } finally {
      setBusy(false);
    }
  };
  const submitResult = async ({ result, remark }: ExamResultValue) => {
    if (!token || !complete || busy) {
      return;
    }
    setBusy(true);
    try {
      await examOrderAction(token, "/client/v1/examOrder/complete", {
        orderId: complete.id,
        result,
        remark,
      });
      setComplete(null);
      await refreshExamOrderAfterAction(complete.id, token);
      showToast("考核结果已提交");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "提交失败");
    } finally {
      setBusy(false);
    }
  };
  // 首屏加载态与我的订单一致：加载转圈、失败给重试、空态用业务文案
  const listEmpty = orders.isLoading ? (
    <LoadingState />
  ) : (
    <ListFallbackState
      kind={orders.isError ? "loadFailed" : "empty"}
      message={orders.isError ? undefined : "暂无考核订单"}
      onRetry={() => void orders.refetch()}
    />
  );
  const render = ({ item }: { item: ExamOrder }) => {
    const status = item.orderStatus ?? "";
    const title =
      status === "COMPLETED" && item.examResult === "PASS"
        ? "考核通过"
        : status === "COMPLETED" && item.examResult === "FAIL"
          ? "考核未通过"
          : ((
              {
                PENDING_PAY: "待支付",
                ACCEPTED: "待考核",
                IN_SERVICE: "考核中",
                COMPLETED: "考核完成",
                CANCELLED: "已取消",
                REFUNDED: "已退款",
              } as Record<string, string>
            )[status] ?? status);
    const buttons =
      role === "EXAMINEE"
        ? status === "PENDING_PAY"
          ? [
              ["cancel", "取消订单"],
              ["pay", "立即支付"],
            ]
          : status === "ACCEPTED"
            ? [
                ["cancel", "取消订单"],
                ["chat", "联系考官"],
              ]
            : status === "IN_SERVICE"
              ? [["chat", "联系考官"]]
              : status === "COMPLETED"
                ? [
                    [
                      "review",
                      item.examReviewed || item.examReviewExists
                        ? "已评价"
                        : "评价",
                    ],
                  ]
                : []
        : status === "ACCEPTED"
          ? [
              ["reject", "取消订单"],
              ["chat", "联系考生"],
              ["start", "开始考核"],
            ]
          : status === "IN_SERVICE"
            ? [
                ["chat", "联系考生"],
                ["complete", "考核完成"],
              ]
            : status === "COMPLETED"
              ? [["chat", "联系考生"]]
              : [];
    const name =
      role === "EXAMINEE" ? item.receiverNickname : item.buyerNickname;
    const avatar =
      role === "EXAMINEE" ? item.receiverHeadImage : item.buyerHeadImage;
    const gameIcon =
      item.gameIconUrl?.trim() ||
      (item.gameId != null
        ? gameIconsById.get(String(item.gameId))
        : undefined) ||
      (item.gameName ? gameIconsByName.get(item.gameName) : undefined);
    const hasResult =
      status === "COMPLETED" &&
      (item.examResult === "PASS" || item.examResult === "FAIL");
    const passed = item.examResult === "PASS";
    const statusColor = hasResult
      ? passed
        ? "#2FC273"
        : "#FE1F4C"
      : status === "IN_SERVICE"
        ? "#1E5EFF"
        : status === "CANCELLED" ||
            status === "REFUNDED" ||
            status === "COMPLETED"
          ? "#999999"
          : "#FF943D";
    return (
      <View style={styles.card}>
        <Pressable
          style={{ gap: 8 }}
          accessibilityRole="button"
          accessibilityLabel="查看考核订单详情"
          onPress={() =>
            router.push({
              pathname: "/exam-order/[id]" as never,
              params: { id: String(item.id), role },
            })
          }
        >
          <View style={styles.top}>
            <View style={styles.peer}>
              <UserAvatar userId={role === "EXAMINEE" ? item.receiverUserId : item.buyerUserId} source={avatar ? { uri: avatar } : undefined} size={24} imageStyle={styles.avatar} />
              <Text numberOfLines={1} style={styles.name}>
                {name || (role === "EXAMINEE" ? "考官" : "考生")}
              </Text>
            </View>
            <Text style={[styles.status, { color: statusColor }]}>{title}</Text>
          </View>
          {hasResult ? (
            <View
              style={[
                styles.resultCard,
                { backgroundColor: passed ? "#E6FAEF" : "#FFF5F7" },
              ]}
            >
              <View style={styles.resultHeading}>
                {passed ? (
                  <CheckmarkCircle20Filled
                    color={statusColor}
                    width={20}
                    height={20}
                  />
                ) : (
                  <DismissCircle20Filled
                    color={statusColor}
                    width={20}
                    height={20}
                  />
                )}
                <Text style={[styles.resultTitle, { color: statusColor }]}>
                  {title}
                </Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>考官备注</Text>
                <Text style={[styles.infoValue, styles.remarkValue]}>
                  {item.examRemark || "—"}
                </Text>
              </View>
            </View>
          ) : null}
          <View style={styles.infoCard}>
            <Text style={styles.infoTitle}>
              {[item.examModeName, item.examLevelName]
                .filter(Boolean)
                .join(" · ") || "技能考核"}
            </Text>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabelShort}>游戏</Text>
              <View style={styles.gameValue}>
                <CachedImage
                  source={
                    gameIcon
                      ? { uri: gameIcon }
                      : require("../../../../assets/svgs/game.svg")
                  }
                  contentFit="cover"
                  style={styles.gameIcon}
                />
                <Text style={styles.infoValue}>{item.gameName || "—"}</Text>
              </View>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabelShort}>价格</Text>
              <Text style={styles.infoValue}>{item.totalPrice ?? 0} 钻石</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>考核人数</Text>
              <Text style={styles.infoValue}>
                {item.examPersonCount ?? 1} 人
              </Text>
            </View>
          </View>
        </Pressable>
        {buttons.length ? (
          <View style={styles.bottom}>
            {buttons.map(([key, label]) => {
              const primary =
                key === "pay" ||
                key === "start" ||
                key === "complete" ||
                (key === "review" &&
                  !(item.examReviewed || item.examReviewExists));
              return (
                <Pressable
                  key={key}
                  disabled={busy}
                  hitSlop={6}
                  onPress={() => action(item, key)}
                  style={[styles.cardButton, primary && styles.primaryButton]}
                >
                  {primary ? (
                    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                      <Svg
                        width="100%"
                        height="100%"
                        preserveAspectRatio="none"
                      >
                        <Defs>
                          <LinearGradient
                            id="exam-button-gradient"
                            x1="0"
                            y1="0"
                            x2="1"
                            y2="1"
                          >
                            <Stop offset="0" stopColor="#FF1F2E" />
                            <Stop offset="1" stopColor="#FF1F69" />
                          </LinearGradient>
                        </Defs>
                        <Rect
                          width="100%"
                          height="100%"
                          fill="url(#exam-button-gradient)"
                        />
                      </Svg>
                    </View>
                  ) : null}
                  <Text
                    style={[
                      styles.cardButtonText,
                      primary && styles.primaryText,
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>
    );
  };
  return (
    <View style={styles.container}>
      <FlatList
        data={items}
        keyExtractor={(item) => String(item.id)}
        renderItem={render}
        contentContainerStyle={{
          paddingBottom: insets.bottom + 90,
          flexGrow: 1,
        }}
        refreshControl={
          <RefreshControl
            refreshing={orders.isRefetching}
            onRefresh={orders.refetch}
          />
        }
        onEndReached={() => {
          if (orders.hasNextPage && !orders.isFetchingNextPage) {
            orders.fetchNextPage();
          }
        }}
        onEndReachedThreshold={0.4}
        ListFooterComponent={
          items.length > 0 &&
          !orders.hasNextPage &&
          !orders.isFetchingNextPage ? (
            <Text style={styles.endText}>没有更多啦～</Text>
          ) : null
        }
        ListEmptyComponent={listEmpty}
      />
      {pay && token ? (
        <StarPaymentSheet
          visible
          token={token}
          order={{ orderId: pay.id, total: Number(pay.totalPrice) || 0 }}
          onClose={() => {
            setPay(null);
            showToast("请在支付截止前完成支付");
          }}
          onPaid={() => {
            refreshExamOrderAfterAction(pay.id, token);
            setPay(null);
            showToast("支付成功");
          }}
        />
      ) : null}
      {complete ? (
        <ExamResultSheet
          visible
          busy={busy}
          onClose={() => {
            if (!busy) {
              setComplete(null);
            }
          }}
          onSubmit={submitResult}
        />
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  endText: {
    textAlign: "center",
    paddingVertical: 12,
    color: "#999999",
    fontSize: 12,
    lineHeight: 18,
  },
  infoCard: {
    backgroundColor: "#F7F7F7",
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    gap: 8,
  },
  infoTitle: {
    color: "#0A0A0A",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  infoRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  infoLabel: { color: "#999999", fontSize: 12, lineHeight: 18 },
  infoLabelShort: { color: "#999999", fontSize: 12, lineHeight: 18, width: 36 },
  infoValue: { color: "#0A0A0A", fontSize: 12, lineHeight: 18 },
  gameValue: { flexDirection: "row", alignItems: "center", gap: 6, flex: 1 },
  gameIcon: { width: 14, height: 14, borderRadius: 4 },
  resultCard: {
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    gap: 4,
  },
  resultHeading: { flexDirection: "row", alignItems: "center", gap: 4 },
  resultTitle: { fontSize: 14, lineHeight: 22, fontWeight: "500" },
  remarkValue: { flex: 1 },
  cardButton: {
    minWidth: 72,
    height: 26,
    borderRadius: 999,
    borderWidth: 0.5,
    borderColor: "#CCCCCC",
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  primaryButton: { borderWidth: 0 },
  cardButtonText: {
    fontSize: 12,
    lineHeight: 18,
    color: "#0A0A0A",
    fontWeight: "500",
  },
  primaryText: { color: "#FFFFFF" },
  container: { flex: 1 },
  card: { backgroundColor: "white", padding: 16, marginBottom: 8, gap: 8 },
  top: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  status: { fontSize: 11, lineHeight: 16, fontWeight: "500" },
  muted: { color: "#999", fontSize: 12 },
  peer: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
  avatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#F5F6F7",
  },
  name: {
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
    color: "#0A0A0A",
    flexShrink: 1,
  },
  detail: { color: "#0D0D0F", fontSize: 14 },
  remark: { backgroundColor: "#F7F7F7", padding: 8, color: "#656566" },
  bottom: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 8,
  },
  amount: { flex: 1, fontSize: 14, fontWeight: "600", color: "#0D0D0F" },
  button: {
    borderWidth: 1,
    borderColor: "#E9E9EB",
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  buttonText: { fontSize: 12, color: "#0D0D0F" },
  empty: { textAlign: "center", color: "#999", marginTop: 80 },
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.7)",
    justifyContent: "center",
    alignItems: "center",
  },
  dialog: {
    width: 295,
    backgroundColor: "white",
    borderRadius: 12,
    padding: 16,
    gap: 12,
  },
  resultRow: { flexDirection: "row", gap: 12 },
  selected: { borderColor: "#FE1F4C" },
  input: {
    minHeight: 80,
    borderWidth: 1,
    borderColor: "#E9E9EB",
    borderRadius: 6,
    padding: 8,
    textAlignVertical: "top",
  },
});
