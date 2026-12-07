import type { AvatarFrame } from "@/types/avatar";
import { Dismiss24Regular } from "@fluentui/react-native-icons";
import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppPrompt } from "@/shared/ui/AppPrompt";
import { showToast, showSuccessToast } from "@/shared/ui/app-toast";

import { channelRoomApi, type ChannelMicQueueEntry, type ChannelMicState } from "../api/channel.api";
import { hasAvailableChannelSeat, isPendingMicApproval, micQueueStatusText } from "../channel-mic-queue";
import { ChannelQueueRow } from "./ChannelQueueRow";
import { ChannelSheet } from "./ChannelSheet";

type LobbyMember = { userId: string; nickname?: string; headImage?: string; avatarFrame?: AvatarFrame | null; roleName?: string; roleCode?: string; roleWeight: number };

type MicManagementSheetProps = {
  visible: boolean;
  /** 当前麦位快照：queue 即审批数据源（与 PC 端 mic.state 同源，无独立队列接口） */
  mic: ChannelMicState | null;
  members: LobbyMember[];
  /** 麦位审批权限（会长/语聊接待，来自 /rooms/permissions） */
  canApprove: boolean;
  /** 复用大厅 operate：返回操作后的最新快照，批量同意据此逐条推进 */
  operate: (action: { type: string; entryId?: string; userId?: string }) => Promise<ChannelMicState | null>;
  /** 一键拒绝全部待审批（服务端专用接口 /mic/rejectAll，批次范围由服务端持锁确定） */
  rejectAllMic: () => Promise<boolean>;
  /** 弹窗打开时补拉最新快照（对齐 PC 端 watch isOpen → refresh），返回本次补拉是否成功 */
  refreshMic: () => Promise<boolean>;
  onClose: () => void;
};

/** 连麦管理底部弹层（设计稿 3231-123713）：接待/会长审批连麦申请，逐条同意/拒绝 + 全部同意/全部拒绝 */
export function MicManagementSheet({ visible, mic, members, canApprove, operate, rejectAllMic, refreshMic, onClose }: MicManagementSheetProps) {
  const insets = useSafeAreaInsets();
  const token = useAuthStore((state) => state.accessToken);
  // 单条审批与批量操作进行中标记：期间禁用全部按钮，防止操作交叉（对齐 PC 端 busy）；
  // ref 镜像做同步守卫：state 更新跨渲染周期，同帧双击会双双穿透 state 守卫
  const [processing, setProcessing] = useState(false);
  const processingRef = useRef(false);
  // 「全部拒绝」二次确认：弹层之上不能再挂原生 Modal，用内嵌 AppPrompt（与订单弹层同模式）
  const [rejectConfirm, setRejectConfirm] = useState(false);
  // 打开时的补拉失败标记：队列为空且拉取失败时展示重试入口（PC 端 failure 态的移动端对应）
  const [loadFailed, setLoadFailed] = useState(false);
  // 弹窗可见性镜像：批量同意循环中途可读到最新值（state 闭包会过期）
  const visibleRef = useRef(visible);

  const queue = mic?.queue ?? [];
  const queueCount = queue.length;
  // 审批开关（对齐 PC 端 canReview）：有审批权限且处于麦序模式，自由模式只展示名单
  const canReview = canApprove && mic?.micMode === "QUEUE";
  const pendingEntries = queue.filter(isPendingMicApproval);
  const batchDisabled = !canReview || processing || pendingEntries.length === 0;

  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  // 打开即补拉最新快照，避免 RTM 事件丢失时展示陈旧队列；
  // 只在异步回调里写 state（effect 内同步 setState 会触发级联渲染），序号防过期回写
  const loadSeqRef = useRef(0);
  useEffect(() => {
    if (visible) {
      const seq = ++loadSeqRef.current;
      refreshMic().then((ok) => {
        if (seq === loadSeqRef.current) {
          setLoadFailed(!ok);
        }
      });
    }
  }, [visible, refreshMic]);

  // 成员资料快照（sex/birth 供性别年龄展示，对齐在房人员弹层数据源）
  const snapshotQuery = useQuery({
    queryKey: ["channel", "room-members", mic?.roomId],
    queryFn: ({ signal }) => channelRoomApi.members(String(mic?.roomId), token as string),
    enabled: visible && Boolean(mic?.roomId) && Boolean(token),
    staleTime: 30_000,
  });
  const sexes = new Map((snapshotQuery.data ?? []).map((item) => [String(item.userId), item.sex]));
  const births = new Map((snapshotQuery.data ?? []).map((item) => [String(item.userId), item.birth]));

  function retryLoad() {
    const seq = ++loadSeqRef.current;
    setLoadFailed(false);
    refreshMic().then((ok) => {
      if (seq === loadSeqRef.current) {
        setLoadFailed(!ok);
      }
    });
  }

  // 逐条审批（对齐 PC 端 review）：同意前本地校验空位，后端仍会兜底拦截
  async function reviewEntry(type: "APPROVE" | "REJECT", entry: ChannelMicQueueEntry) {
    if (processingRef.current || !canReview) {
      return;
    }
    if (type === "APPROVE" && !hasAvailableChannelSeat(mic, entry.requestedSeatNo)) {
      showToast("暂无可用麦位");
      return;
    }
    processingRef.current = true;
    setProcessing(true);
    try {
      const snapshot = await operate({ type, userId: entry.userId, entryId: entry.entryId });
      if (snapshot) {
        showToast(type === "APPROVE" ? "已同意申请，等待对方确认上麦" : "已拒绝申请");
      } else {
        showToast("操作未完成，请重试");
      }
    } finally {
      processingRef.current = false;
      setProcessing(false);
    }
  }

  /**
   * 全部同意：后端无批量同意接口（逐条审批必须携带申请实例，禁止无目标批量同意），
   * 按 PC 端口径循环对「最新快照的第一条待审批」逐条发起同意；
   * 每轮同意都会改变队列与麦位（含 WAIT_CONFIRM 预留席位），必须基于返回的最新快照继续。
   * 中途关闭弹窗或切房即停（对齐 PC 端 capture()/valid() 守卫），不让批量操作越过用户意图继续写操作
   */
  async function approveAll() {
    if (batchDisabled) {
      return;
    }
    processingRef.current = true;
    setProcessing(true);
    let latest = mic;
    let approvedCount = 0;
    // 循环起点锁定房间实例：期间切房（roomId/roomVersion 变化）立即终止
    const roomKey = mic ? `${mic.roomId}:${mic.roomVersion}` : "";
    try {
      for (let index = 0; index < 200; index++) {
        if (!visibleRef.current || !latest || `${latest.roomId}:${latest.roomVersion}` !== roomKey) {
          return;
        }
        const entry = latest.queue.find(isPendingMicApproval);
        if (!entry) {
          break;
        }
        if (!hasAvailableChannelSeat(latest, entry.requestedSeatNo)) {
          showToast(approvedCount > 0 ? `已同意 ${approvedCount} 条申请，暂无可用麦位` : "暂无可用麦位");
          return;
        }
        const snapshot = await operate({ type: "APPROVE", userId: entry.userId, entryId: entry.entryId });
        if (!snapshot) {
          showToast("操作未完成，请重试");
          return;
        }
        latest = snapshot;
        approvedCount += 1;
      }
      if (approvedCount > 0) {
        showSuccessToast(`已同意全部申请（${approvedCount} 条）`);
      }
    } finally {
      processingRef.current = false;
      setProcessing(false);
    }
  }

  function handleRejectAllPress() {
    if (batchDisabled) {
      return;
    }
    setRejectConfirm(true);
  }

  // 一键拒绝走服务端 /mic/rejectAll，批次范围由服务端持锁时确定（对齐 PC 端 rejectAll）
  async function rejectAllPending() {
    setRejectConfirm(false);
    if (batchDisabled) {
      return;
    }
    processingRef.current = true;
    setProcessing(true);
    try {
      const success = await rejectAllMic();
      if (success) {
        showSuccessToast("已拒绝全部待审批申请");
      } else {
        showToast("操作未完成，请重试");
      }
    } finally {
      processingRef.current = false;
      setProcessing(false);
    }
  }

  return (
    <ChannelSheet
      visible={visible}
      onClose={onClose}
      contentStyle={styles.sheet}
      backdropStyle={styles.backdrop}
      overlay={(
        <AppPrompt
          inline
          visible={rejectConfirm}
          title="全部拒绝"
          message="将拒绝全部待审批的连麦申请"
          messageAlign="center"
          cancelText="取消"
          confirmText="拒绝"
          onCancel={() => setRejectConfirm(false)}
          onConfirm={rejectAllPending}
        />
      )}
      footer={(
        // 底部操作区贴着面板底部，按钮下方留 insets.bottom + 16
        <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
          <Pressable accessibilityLabel="全部拒绝" style={[styles.footerButton, batchDisabled ? styles.disabled : null]} onPress={handleRejectAllPress}>
            <Text style={styles.footerRejectText}>全部拒绝</Text>
          </Pressable>
          <Pressable accessibilityLabel="全部同意" style={[styles.footerButton, styles.footerApprove, batchDisabled ? styles.disabled : null]} onPress={approveAll}>
            <Text style={styles.footerApproveText}>全部同意</Text>
          </Pressable>
        </View>
      )}
    >
      <View style={styles.container}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>连麦管理</Text>
          <Text style={styles.subtitle}>{queueCount} 人排队</Text>
          <Pressable accessibilityLabel="关闭连麦管理" onPress={onClose} style={styles.close} hitSlop={8}>
            <Dismiss24Regular color="#0D0D0F" />
          </Pressable>
        </View>
        {queueCount === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>{loadFailed ? "排队名单加载失败" : "暂无排队成员"}</Text>
            {loadFailed ? (
              <Pressable accessibilityLabel="重试加载排队名单" onPress={retryLoad} hitSlop={8}>
                <Text style={styles.retryText}>点击重试</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <FlatList
            data={queue}
            keyExtractor={(item) => item.entryId}
            style={styles.list}
            contentContainerStyle={styles.listContent}
            renderItem={({ item, index }) => {
              const member = members.find((row) => String(row.userId) === String(item.userId));
              const pending = isPendingMicApproval(item);
              const approveDisabled = processing || !canReview || !hasAvailableChannelSeat(mic, item.requestedSeatNo);
              return (
                <ChannelQueueRow
                  badgesBelowName
                  userId={String(item.userId)}
                  rank={index + 1}
                  nickname={member?.nickname || `用户${item.userId}`}
                  avatar={member?.headImage}
                  avatarFrame={member?.avatarFrame}
                  sex={sexes.get(String(item.userId))}
                  birth={births.get(String(item.userId))}
                  roleName={member?.roleName}
                  roleCode={member?.roleCode}
                >
                  {pending ? (
                    <View style={styles.actions}>
                      <Pressable
                        accessibilityLabel={`拒绝 ${member?.nickname || item.userId}`}
                        style={[styles.actionButton, processing || !canReview ? styles.disabled : null]}
                        onPress={() => reviewEntry("REJECT", item)}
                      >
                        <Text style={styles.rejectText}>拒绝</Text>
                      </Pressable>
                      <Pressable
                        accessibilityLabel={`同意 ${member?.nickname || item.userId}`}
                        accessibilityState={{ disabled: approveDisabled }}
                        disabled={approveDisabled}
                        style={[styles.actionButton, styles.approveButton, approveDisabled ? styles.approveDisabled : null]}
                        onPress={() => reviewEntry("APPROVE", item)}
                      >
                        <Text style={styles.approveText}>同意</Text>
                      </Pressable>
                    </View>
                  ) : (
                    <Text style={styles.statusText}>{micQueueStatusText(item)}</Text>
                  )}
                </ChannelQueueRow>
              );
            }}
          />
        )}
        {queueCount > 0 && !canReview ? <Text style={styles.reviewHint}>自由模式中暂停审批</Text> : null}
      </View>
    </ChannelSheet>
  );
}

const styles = StyleSheet.create({
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  backdrop: { backgroundColor: "rgba(0,0,0,0.7)" },
  // 撑满底部操作区之上的空间：队列不足时标题、列表从顶部排布（中间留白），超出时由列表收缩滚动
  container: { flex: 1 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8, height: 56, paddingHorizontal: 16 },
  title: { color: "#0A0A0A", fontSize: 16, lineHeight: 24, fontWeight: "500" },
  subtitle: { color: "#999999", fontSize: 14, lineHeight: 22 },
  close: { width: 32, height: 32, alignItems: "center", justifyContent: "center", marginLeft: "auto", marginRight: -8 },
  list: { flexGrow: 0, flexShrink: 1 },
  listContent: { paddingBottom: 4 },
  empty: { paddingVertical: 64, alignItems: "center", gap: 8 },
  emptyText: { color: "#979799", fontSize: 14, lineHeight: 22 },
  retryText: { color: "#FE1F4C", fontSize: 14, lineHeight: 22 },
  reviewHint: { color: "#979799", fontSize: 12, lineHeight: 18, textAlign: "center", paddingVertical: 4 },
  footer: { flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingTop: 8 },
  footerButton: { flex: 1, height: 42, borderRadius: 8, borderWidth: 1, borderColor: "#E9E9EB", backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  footerRejectText: { color: "#0D0D0F", fontSize: 14, lineHeight: 22, fontWeight: "500" },
  footerApprove: { borderWidth: 0, backgroundColor: "#FE1F4C" },
  footerApproveText: { color: "#fff", fontSize: 14, lineHeight: 22, fontWeight: "500" },
  actions: { flexDirection: "row", alignItems: "center", gap: 12 },
  actionButton: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 15, borderWidth: 0.5, borderColor: "#CACACC", backgroundColor: "#fff" },
  approveButton: { borderWidth: 0, backgroundColor: "#FE1F4C" },
  approveDisabled: { backgroundColor: "#FF708D" },
  rejectText: { color: "#0D0D0F", fontSize: 12, lineHeight: 18, fontWeight: "500" },
  approveText: { color: "#fff", fontSize: 12, lineHeight: 18, fontWeight: "500" },
  statusText: { color: "#979799", fontSize: 12, lineHeight: 18 },
  disabled: { opacity: 0.45 },
});
