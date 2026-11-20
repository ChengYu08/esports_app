import { useAuthStore } from "@esports/auth";
import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { QuickMatchRequestDetail } from "@/features/match/api/match.types";
import { useUserProfileStore } from "@/features/auth/user-profile-store";
import { CachedImage } from "@/shared/ui/CachedImage";

type OwnDispatchCardProps = {
  /** 我发起的进行中代客派单 */
  item: QuickMatchRequestDetail;
  /** 匹配剩余秒数（父级每秒计算）；无过期时间时为 null，不展示倒计时 */
  countdownSec: number | null;
  gameIcon?: string;
  /** 尚无人抢单时才允许取消 */
  canCancel: boolean;
  /** 取消请求进行中：取消按钮禁用 */
  cancelling: boolean;
  onPress: () => void;
  onCancel: () => void;
};

/** 剩余秒数 → "MM:SS"（与匹配中页倒计时格式一致） */
function formatCountdown(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function Row({ label, value }: { label: string; value?: string | number | null }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel} numberOfLines={1}>{label}</Text>
      <Text style={styles.rowValue}>{value ?? "—"}</Text>
    </View>
  );
}

/** 派单人 / 老板行：头像 + 昵称 +（ID），头像缺失兜底默认图 */
function PersonRow({ label, avatar, name, id }: { label: string; avatar?: string | null; name?: string | null; id?: string | number | null }) {
  const userId = id == null || String(id) === "" ? "" : String(id);
  return (
    <View style={styles.personRow}>
      <Text style={styles.rowLabel} numberOfLines={1}>{label}</Text>
      <CachedImage source={avatar ? { uri: avatar } : require("../../../../assets/images/avatar_default.webp")} style={styles.personAvatar} contentFit="cover" />
      <Text style={styles.personName} numberOfLines={1}>{name || "用户"}</Text>
      {userId ? <Text style={styles.personId} numberOfLines={1}>（{userId}）</Text> : null}
    </View>
  );
}

/**
 * 派单中心-抢单中列表顶部「我发起的代客派单」卡片。
 * 样式对齐代客派单发单记录卡片：标题 + 匹配状态（含倒计时）、派单人/老板、
 * 灰底需求明细、底部时间与操作；整卡可点进派单进度，倒计时归零由父级隐藏并同步状态。
 */
export function OwnDispatchCard({ item, countdownSec, gameIcon, canCancel, cancelling, onPress, onCancel }: OwnDispatchCardProps) {
  const token = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const profiles = useUserProfileStore((state) => state.byId);
  const buyerId = item.buyerUserId != null && String(item.buyerUserId) !== "" ? String(item.buyerUserId) : "";
  // 老板头像/昵称走资料缓存，缺失时补拉一次
  useEffect(() => {
    if (!buyerId || !token) {
      return;
    }
    useUserProfileStore.getState().hydrateProfiles([buyerId], token);
  }, [buyerId, token]);
  const buyerProfile = buyerId ? profiles[buyerId] : undefined;
  const genderLabel = ["不限", "男", "女"][item.genderRequirement ?? 0] ?? "不限";
  const requirement = `${genderLabel} / ${item.needVoice ? "需试音" : "不试音"}`;
  const statusText = countdownSec != null ? `匹配中 ${formatCountdown(countdownSec)}` : "匹配中";
  return (
    <Pressable
      style={styles.card}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="查看派单进度"
    >
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={1}>我发起的代客派单</Text>
        <Text style={styles.status}>{statusText}</Text>
      </View>
      <PersonRow label="派单人" avatar={user?.headImage} name={user?.nickname} id={user?.id} />
      {buyerId || item.buyerNickname ? (
        <PersonRow label="老板" avatar={buyerProfile?.headImage} name={item.buyerNickname || buyerProfile?.nickname} id={buyerId} />
      ) : null}
      <View style={styles.detail}>
        <View style={styles.gameRow}>
          {gameIcon ? <CachedImage source={{ uri: gameIcon }} style={styles.gameIcon} /> : null}
          <Text style={styles.gameTitle} numberOfLines={1}>{[item.gameName, item.modeName, item.levelName, item.serviceName].filter(Boolean).join(" / ") || "—"}</Text>
        </View>
        <Row label="要求" value={requirement} />
        <Row label="时长" value={item.quantity ? `${item.quantity} ${item.billingUnitName || "小时"}` : null} />
        {item.surchargeAmount ? <View style={styles.row}><Text style={styles.rowLabel}>加价</Text><View style={styles.surcharge}><CachedImage source={require("../../../../assets/mine/star-recharge-diamond-3f6fcf.png")} style={styles.diamond} /><Text style={styles.surchargeText}>{item.surchargeAmount} / 人</Text></View></View> : null}
        <Row label="备注" value={item.remark} />
      </View>
      <View style={styles.footer}>
        <Text style={styles.time}>{item.createTime?.replace("T", " ").slice(0, 19) || "—"}</Text>
        <View style={styles.actions}>
          {canCancel ? (
            <Pressable
              style={({ pressed }) => [styles.cancelButton, (pressed || cancelling) && styles.cancelPressed]}
              disabled={cancelling}
              onPress={onCancel}
              accessibilityRole="button"
              accessibilityLabel="取消派单"
            >
              <Text style={styles.cancelText}>取消派单</Text>
            </Pressable>
          ) : null}
          <Text style={styles.progressText}>查看派单进度</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#FFFFFF", padding: 16, gap: 8, marginBottom: 8 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  title: { flex: 1, fontSize: 14, lineHeight: 22, fontWeight: "500", color: "#0A0A0A" },
  status: { flexShrink: 0, color: "#1E5EFF", fontSize: 12, lineHeight: 18, fontWeight: "500" },
  row: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  rowLabel: { minWidth: 44, flexShrink: 0, color: "#999999", fontSize: 12, lineHeight: 18 },
  rowValue: { flex: 1, color: "#0A0A0A", fontSize: 12, lineHeight: 18 },
  surcharge: { flexDirection: "row", alignItems: "center", gap: 4, flex: 1 },
  diamond: { width: 14, height: 14 },
  surchargeText: { color: "#FE1F4C", fontSize: 12, lineHeight: 18, flexShrink: 1 },
  personRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  personAvatar: { width: 14, height: 14, borderRadius: 7 },
  personName: { flexShrink: 1, color: "#0A0A0A", fontSize: 12, lineHeight: 18 },
  personId: { flexShrink: 0, color: "#0A0A0A", fontSize: 12, lineHeight: 18 },
  gameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  gameIcon: { width: 20, height: 20, borderRadius: 4 },
  gameTitle: { flex: 1, color: "#0A0A0A", fontSize: 14, lineHeight: 22, fontWeight: "500" },
  detail: { backgroundColor: "#F7F7F7", borderRadius: 8, paddingVertical: 12, paddingHorizontal: 16, gap: 8 },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 26 },
  time: { color: "#656566", fontSize: 12, lineHeight: 18 },
  actions: { flexDirection: "row", alignItems: "center", gap: 12 },
  cancelButton: { borderRadius: 999, backgroundColor: "#FE1F4C", paddingHorizontal: 12, paddingVertical: 4 },
  cancelPressed: { opacity: 0.85 },
  cancelText: { color: "#FFFFFF", fontSize: 12, lineHeight: 18, fontWeight: "500" },
  progressText: { color: "#FE1F4C", fontSize: 12, lineHeight: 18 },
});
