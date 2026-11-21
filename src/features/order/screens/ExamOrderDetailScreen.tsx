import { StarPaymentSheet } from "@/features/mine/components/StarPaymentSheet";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { useAppConfirm } from "@/shared/ui/app-confirm";
import { showToast } from "@/shared/ui/app-toast";
import { useAuthStore } from "@esports/auth";
import { Copy16Regular } from "@fluentui/react-native-icons";
import { useQuery } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ExamResultSheet,
  type ExamResultValue,
} from "../components/ExamResultSheet";
import { examCancelMessage } from "../exam-cancel-message";
import {
  examDetailActions,
  type ExamDetailAction,
} from "../exam-detail-actions";
import type { ExamRole } from "../exam-order-query";
import { refreshExamOrderAfterAction } from "../exam-order-refresh";
import { examOrderAction, fetchExamOrderDetail } from "../exam-order.api";
import { formatOrderTime } from "../order-detail-format";

const labels: Record<ExamDetailAction, string> = {
  cancel: "取消订单",
  pay: "立即支付",
  chat: "聊一聊",
  reject: "取消订单",
  start: "开始考核",
  complete: "考核完成",
  review: "评价",
};
const statuses: Record<string, string> = {
  PENDING_PAY: "待支付",
  ACCEPTED: "待考核",
  IN_SERVICE: "考核中",
  COMPLETED: "考核完成",
  CANCELLED: "已取消",
  CANCELED: "已取消",
  REFUNDED: "已退款",
};
export function ExamOrderDetailScreen({
  id,
  role,
}: {
  id: string;
  role: ExamRole;
}) {
  const token = useAuthStore((s) => s.accessToken);
  const insets = useSafeAreaInsets();
  const [pay, setPay] = useState(false);
  const [complete, setComplete] = useState(false);
  const [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: ["exam-order-detail", id],
    queryFn: ({ signal }) => fetchExamOrderDetail(token!, id, signal),
    enabled: Boolean(token && id),
    staleTime: 0,
    refetchOnMount: "always",
  });
  const order = query.data;
  // 操作后详情重拉；列表接口可能仍返回旧状态，以详情为准就地刷新列表缓存
  const refresh = async () => {
    const detail = await query.refetch().catch(() => undefined);
    await refreshExamOrderAfterAction(id, token!, detail?.data).catch(
      () => undefined,
    );
  };
  const chat = () => {
    const peerId =
      role === "EXAMINEE" ? order?.receiverUserId : order?.buyerUserId;
    if (peerId) {
      router.push({
        pathname: "/chat/[id]",
        params: {
          id: String(peerId),
          title:
            role === "EXAMINEE"
              ? order?.receiverNickname || "考官"
              : order?.buyerNickname || "考生",
        },
      });
    } else {
      showToast("暂无法发起聊天");
    }
  };
  // 复制订单编号（与「我的订单」详情的复制按钮同款交互与提示）
  const copyOrderNo = async () => {
    if (!order) {
      return;
    }
    try {
      await Clipboard.setStringAsync(order.orderNo || String(order.id));
      showToast("订单编号已复制");
    } catch {
      showToast("复制失败，请稍后重试");
    }
  };
  const handleAction = async (key: ExamDetailAction) => {
    if (!token || !order || busy) {
      return;
    }
    if (key === "chat") {
      chat();
      return;
    }
    if (key === "pay") {
      setPay(true);
      return;
    }
    if (key === "complete") {
      setComplete(true);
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
      const accepted = await useAppConfirm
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
      if (!accepted) {
        return;
      }
    }
    if (key === "start") {
      const accepted = await useAppConfirm
        .getState()
        .confirm({
          title: "开始考核",
          maxWidth: 295,
          message: "确认开始本次考核吗？开始后订单将进入考核中",
          cancelText: "取消",
          confirmText: "确认",
        });
      if (!accepted) {
        return;
      }
    }
    const path =
      key === "cancel"
        ? "/client/v1/order/cancel"
        : key === "reject"
          ? "/client/v1/examOrder/reject"
          : "/client/v1/examOrder/start";
    const action =
      key === "cancel"
        ? { orderId: order.id, reason: "用户取消考核订单" }
        : key === "reject"
          ? { orderId: order.id, reason: "考官取消考核" }
          : { orderId: order.id };
    setBusy(true);
    try {
      await examOrderAction(token, path, action);
      await refresh();
      showToast(key === "start" ? "已开始考核" : "已取消订单");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "操作失败");
    } finally {
      setBusy(false);
    }
  };
  const submit = async ({ result, remark }: ExamResultValue) => {
    if (!token || !order || busy) {
      return;
    }
    setBusy(true);
    try {
      await examOrderAction(token, "/client/v1/examOrder/complete", {
        orderId: order.id,
        result,
        remark,
      });
      setComplete(false);
      await refresh();
      showToast("考核结果已提交");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "提交失败");
    } finally {
      setBusy(false);
    }
  };
  const peerName =
    role === "EXAMINEE" ? order?.receiverNickname : order?.buyerNickname;
  const avatar =
    role === "EXAMINEE" ? order?.receiverHeadImage : order?.buyerHeadImage;
  const status = order?.orderStatus ?? "";
  const statusText =
    status === "COMPLETED" && order?.examResult === "PASS"
      ? "考核通过"
      : status === "COMPLETED" && order?.examResult === "FAIL"
        ? "考核未通过"
        : statuses[status] || status;
  const actions = order ? examDetailActions(role, status) : [];
  const row = (
    title: string,
    value?: string | number | null,
    copy?: boolean,
  ) => (
    <View style={styles.row}>
      <Text style={styles.label}>{title}</Text>
      <View style={styles.valueWrap}>
        <Text style={styles.value}>
          {value == null || value === "" ? "—" : value}
        </Text>
        {copy ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="复制订单编号"
            hitSlop={8}
            onPress={copyOrderNo}
          >
            <Copy16Regular color="#808080" width={16} height={16} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
  // 后端时间带 ISO 的 T（2026-10-29T19:17:49），统一格式化为 2026-10-29 19:17:49；空值回落到行内 — 展示
  const timeText = (value?: string) => (value ? formatOrderTime(value) : null);
  // 支付时间行按状态切换：考核完成展示考核完成时间；已支付展示支付时间；未支付展示支付截止时间（取消/退款按是否支付兜底）
  const payTimeRow = !order
    ? null
    : status === "COMPLETED"
      ? row("考核完成时间", timeText(order.examResultTime))
      : order.paidTime
        ? row("支付时间", timeText(order.paidTime))
        : row("支付截止时间", timeText(order.payDeadline));
  return (
    <View style={styles.screen}>
      <ScreenHeader
        title="订单详情"
        onBack={() => router.back()}
        style={{ paddingTop: insets.top, height: insets.top + 44 }}
      />
      {query.isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color="#FE1F4C" />
      ) : !order ? (
        <Pressable onPress={() => query.refetch()}>
          <Text style={styles.error}>订单详情加载失败，点击重试</Text>
        </Pressable>
      ) : (
        <>
          <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
            <View style={styles.status}>
              <Text style={styles.statusTitle}>{statusText}</Text>
            </View>
            <View style={styles.block}>
              <View style={styles.peer}>
                <Image
                  source={
                    avatar
                      ? { uri: avatar }
                      : require("../../../../assets/images/icon.png")
                  }
                  style={styles.avatar}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.peerName}>
                    {peerName || (role === "EXAMINEE" ? "考官" : "考生")}
                  </Text>
                  <Text style={styles.subtle}>
                    {order.companionClubName || order.clubName || ""}
                  </Text>
                </View>
                <Pressable onPress={chat} style={styles.chat}>
                  <Text style={styles.white}>聊一聊</Text>
                </Pressable>
              </View>
              {row("游戏", order.gameName)}
              {row(
                "服务",
                [order.examModeName, order.examLevelName]
                  .filter(Boolean)
                  .join(" - "),
              )}
              {row("价格", `${order.totalPrice ?? 0}钻石`)}
              {row("考核人数", `${order.examPersonCount ?? 1} 人`)}
              {order.examRemark ? row("考官备注", order.examRemark) : null}
            </View>
            <View style={styles.block}>
              {row("订单编号", order.orderNo || String(order.id), true)}
              {row("创建时间", timeText(order.createTime))}
              {payTimeRow}
            </View>
          </ScrollView>
          {actions.length ? (
            <View
              style={[
                styles.footer,
                { paddingBottom: Math.max(insets.bottom, 12) },
              ]}
            >
              {actions
                .filter((item) => item !== "chat")
                .map((key) => (
                  <Pressable
                    key={key}
                    onPress={() => handleAction(key)}
                    disabled={busy}
                    style={styles.action}
                  >
                    <Text style={styles.white}>
                      {key === "review" &&
                      (order.examReviewed || order.examReviewExists)
                        ? "已评价"
                        : labels[key]}
                    </Text>
                  </Pressable>
                ))}
            </View>
          ) : null}
        </>
      )}
      {pay && order && token ? (
        <StarPaymentSheet
          visible
          token={token}
          order={{ orderId: order.id, total: Number(order.totalPrice) || 0 }}
          onClose={() => {
            setPay(false);
            showToast("请在支付截止前完成支付");
          }}
          onPaid={() => {
            setPay(false);
            refresh();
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
              setComplete(false);
            }
          }}
          onSubmit={submit}
        />
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F7F7F7" },
  status: { padding: 16, backgroundColor: "white" },
  statusTitle: { fontSize: 24, fontWeight: "600", color: "#0A0A0A" },
  block: { marginTop: 8, paddingHorizontal: 16, backgroundColor: "white" },
  peer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
  },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  peerName: { fontSize: 14, fontWeight: "500", color: "#0A0A0A" },
  subtle: { color: "#999", fontSize: 11 },
  chat: {
    backgroundColor: "#FE1F4C",
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    gap: 16,
  },
  label: { color: "#656566", fontSize: 14 },
  value: { color: "#0A0A0A", fontSize: 14, flex: 1, textAlign: "right" },
  valueWrap: { flexDirection: "row", alignItems: "center", flex: 1 },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 8,
    backgroundColor: "white",
    flexDirection: "row",
    gap: 8,
  },
  action: {
    flex: 1,
    backgroundColor: "#FE1F4C",
    borderRadius: 8,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  white: { color: "white", fontSize: 14, fontWeight: "500" },
  error: { padding: 32, textAlign: "center", color: "#999" },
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
  choices: { flexDirection: "row", gap: 8 },
  choice: {
    padding: 10,
    borderWidth: 1,
    borderColor: "#E9E9EB",
    borderRadius: 6,
  },
  selected: { borderColor: "#FE1F4C" },
  input: {
    borderWidth: 1,
    borderColor: "#E9E9EB",
    minHeight: 80,
    padding: 8,
    textAlignVertical: "top",
  },
});
