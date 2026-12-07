import { SessionUserAvatar as UserAvatar } from "@/shared/ui/SessionUserAvatar";
import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";
import { Dismiss16Regular } from "@fluentui/react-native-icons";
import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MatchLinearGradient } from "@/features/match/components/MatchLinearGradient";
import { BottomSheet } from "@/shared/ui/BottomSheet";
import { showToast } from "@/shared/ui/app-toast";
import { refreshOrdersForRemoteChange } from "../order-query";
import { applyOrderTransfer, fetchTransferSupport } from "../order-transfer.api";
import { MAX_TRANSFER_DESCRIPTION, TRANSFER_REASONS, type TransferReason } from "../order-transfer";

export function OrderTransferApplySheet({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [reason, setReason] = useState<TransferReason>(TRANSFER_REASONS[0].value);
  const [selectedId, setSelectedId] = useState<string>();
  const [description, setDescription] = useState("");
  const [descriptionError, setDescriptionError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const support = useQuery({
    queryKey: ["order-transfer-support", userId, orderId],
    queryFn: ({ signal }) => fetchTransferSupport(orderId, token as string, signal),
    enabled: Boolean(token && userId),
    refetchOnMount: "always",
  });
  const members = [...(support.data ?? [])].sort((a, b) => Number(b.onlineStatus === 1) - Number(a.onlineStatus === 1));
  const memberId = members.find((member) => member.userId === selectedId)?.userId ?? members[0]?.userId;
  const descriptionLength = Array.from(description).length;

  const submit = async () => {
    if (!token || !memberId || submittingRef.current) {
      return;
    }
    const explanation = description.trim();
    if (reason === "OTHER" && !explanation) {
      setDescriptionError("选择「其他」时请填写情况说明");
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setDescriptionError("");
    try {
      await applyOrderTransfer({
        orderId, customerServiceUserId: memberId, reasonCode: reason, reasonDescription: explanation || undefined,
      }, token);
      if (useAuthStore.getState().user?.id === userId) {
        showToast("转单申请已提交，正在等待客服处理");
        onClose();
        void refreshOrdersForRemoteChange([orderId]);
      }
    } catch (failure) {
      if (useAuthStore.getState().user?.id === userId) {
        showToast(failure instanceof Error ? failure.message : "转单申请提交失败，请稍后重试");
        // 状态冲突或响应丢失后关闭旧申请，重拉订单以恢复正确入口。
        onClose();
        refreshOrdersForRemoteChange([orderId]).catch(() => {
          showToast("订单刷新失败，请下拉刷新后重试");
        });
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet
      visible
      keyboardAvoiding
      dismissOnBackdropPress={!submitting}
      onClose={() => {
        if (!submittingRef.current) {
          onClose();
        }
      }}
      contentStyle={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]}
    >
      <View style={styles.header}>
        <Text style={styles.title}>转单申请</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="关闭转单申请" hitSlop={8} disabled={submitting} onPress={onClose} style={styles.close}>
          <Dismiss16Regular color="rgba(0, 0, 0, 0.35)" width={16} height={16} />
        </Pressable>
      </View>
      <ScrollView style={[styles.scroll, { maxHeight: Math.max(220, height * 0.65) }]} contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.section}>
          <FieldLabel label="转单原因" required />
          <View style={styles.options}>
            {TRANSFER_REASONS.map(({ value, label }) => (
              <TransferOption key={value} selected={reason === value} disabled={submitting} label={label}
                onPress={() => { setReason(value); setDescriptionError(""); }}>
                <Text style={styles.optionText}>{label}</Text>
              </TransferOption>
            ))}
          </View>
        </View>
        <View style={styles.section}>
          <FieldLabel label="选择售后客服" required />
          {support.isError ? (
            <Pressable accessibilityRole="button" onPress={() => support.refetch()} style={styles.state}>
              <Text style={styles.error}>{support.error.message}，点击重试</Text>
            </Pressable>
          ) : null}
          {support.isPending ? <View style={styles.state}><ActivityIndicator size="small" color="#FE1F4C" /><Text style={styles.muted}>正在加载售后客服…</Text></View> : null}
          {support.isSuccess && members.length === 0 ? <View style={styles.state}><Text style={styles.muted}>暂无可选售后客服</Text></View> : null}
          <View style={styles.options}>
            {members.map((member) => {
              const online = Number(member.onlineStatus) === 1;
              return (
                <TransferOption key={member.userId} selected={memberId === member.userId} disabled={submitting}
                  label={`${member.nickname || "售后客服"}，${online ? "在线" : "离线"}`} onPress={() => setSelectedId(member.userId)}>
                  <UserAvatar userId={member.userId} source={member.headImage ? { uri: member.headImage } : require("../../../../assets/images/avatar_default.webp")} size={36} imageStyle={styles.avatar} imageProps={{ placeholder: require("../../../../assets/images/avatar_default.webp") }} />
                  <View style={styles.memberInfo}>
                    <View style={styles.memberHeading}>
                      <Text numberOfLines={1} style={styles.memberName}>{member.nickname || "售后客服"}</Text>
                      <Text style={styles.role}>售后客服</Text>
                    </View>
                    <View style={styles.statusRow}>
                      <View style={[styles.dot, online && styles.onlineDot]} />
                      <Text style={[styles.statusText, online && styles.onlineText]}>{online ? "在线" : "离线"}</Text>
                    </View>
                  </View>
                </TransferOption>
              );
            })}
          </View>
        </View>
        <View style={styles.section}>
          <FieldLabel label="情况说明" required={reason === "OTHER"} optional={reason !== "OTHER"} />
          <View style={[styles.inputBox, Boolean(descriptionError) && styles.inputError]}>
            <TextInput accessibilityLabel="情况说明" placeholder="补充说明，最多 200 字" placeholderTextColor="#CACACC"
              multiline editable={!submitting} value={description} cursorColor="#FE1F4C"
              onChangeText={(value) => { setDescription(Array.from(value).slice(0, MAX_TRANSFER_DESCRIPTION).join("")); setDescriptionError(""); }}
              style={styles.input} />
            <Text style={styles.count}>{descriptionLength}/{MAX_TRANSFER_DESCRIPTION}</Text>
          </View>
          {descriptionError ? <Text accessibilityLiveRegion="polite" style={styles.error}>{descriptionError}</Text> : null}
        </View>
      </ScrollView>
      <View style={styles.footer}>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: submitting || !memberId || support.isError, busy: submitting }}
          disabled={submitting || !memberId || support.isError} onPress={submit}>
          <MatchLinearGradient colors={["#FF1F2E", "#FF1F69"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
            style={[styles.submit, (submitting || !memberId || support.isError) && styles.disabled]}>
            {submitting ? <ActivityIndicator size="small" color="#FFF" /> : null}
            <Text style={styles.submitText}>{submitting ? "提交中…" : "提交申请"}</Text>
          </MatchLinearGradient>
        </Pressable>
      </View>
    </BottomSheet>
  );
}

function FieldLabel({ label, required, optional }: { label: string; required?: boolean; optional?: boolean }) {
  return <View style={styles.labelRow}><Text style={styles.label}>{label}</Text>{required ? <Text style={styles.required}>*</Text> : null}{optional ? <Text style={styles.muted}>（选填）</Text> : null}</View>;
}

function TransferOption({ label, selected, disabled, onPress, children }: { label: string; selected: boolean; disabled: boolean; onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={onPress}
      style={[styles.option, selected && styles.selected]}>
      <View style={[styles.radio, selected && styles.radioSelected]}>{selected ? <View style={styles.radioDot} /> : null}</View>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sheet: { backgroundColor: "#FFF", borderTopLeftRadius: 12, borderTopRightRadius: 12, maxHeight: "92%", overflow: "hidden" },
  header: { minHeight: 52, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 16, lineHeight: 24, fontWeight: "600", color: "#0D0D0F" },
  close: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  scroll: { flexGrow: 0, flexShrink: 1 },
  scrollContent: { paddingHorizontal: 16, paddingVertical: 12, gap: 16 },
  section: { gap: 8 },
  labelRow: { flexDirection: "row", alignItems: "center", gap: 2 },
  label: { fontSize: 12, lineHeight: 18, fontWeight: "500", color: "#656566" },
  required: { color: "#FE1F4C", fontSize: 12 },
  options: { gap: 8 },
  option: { minHeight: 44, borderRadius: 6, paddingHorizontal: 12, paddingVertical: 9, flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#F5F6F7", borderWidth: 1, borderColor: "transparent" },
  selected: { borderColor: "#FE4267", backgroundColor: "#FFF5F7" },
  radio: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: "#B6B6B8", alignItems: "center", justifyContent: "center" },
  radioSelected: { borderColor: "#FE1F4C" },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#FE1F4C" },
  optionText: { flex: 1, fontSize: 14, lineHeight: 20, color: "#0D0D0F" },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#EEE" },
  memberInfo: { flex: 1, minWidth: 0, gap: 3 },
  memberHeading: { flexDirection: "row", alignItems: "center", gap: 6 },
  memberName: { flexShrink: 1, fontSize: 14, lineHeight: 20, color: "#0D0D0F" },
  role: { overflow: "hidden", color: "#FE1F4C", backgroundColor: "#FFE9EE", borderRadius: 3, paddingHorizontal: 5, fontSize: 10, lineHeight: 16 },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#B6B6B8" },
  onlineDot: { backgroundColor: "#2EC273" },
  statusText: { color: "#979799", fontSize: 12, lineHeight: 16 },
  onlineText: { color: "#2EC273" },
  state: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  muted: { fontSize: 12, color: "#979799" },
  count: { alignSelf: "flex-end", fontSize: 12, color: "#979799", paddingRight: 10, paddingBottom: 8 },
  error: { color: "#C1193B", fontSize: 12, lineHeight: 18 },
  inputBox: { borderRadius: 6, backgroundColor: "#F5F6F7", borderWidth: 1, borderColor: "transparent" },
  inputError: { borderColor: "#FE4267" },
  input: { minHeight: 72, paddingHorizontal: 10, paddingTop: 10, color: "#0D0D0F", fontSize: 14, textAlignVertical: "top" },
  footer: { paddingHorizontal: 16, paddingTop: 8 },
  submit: { height: 42, borderRadius: 8, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" },
  disabled: { opacity: 0.5 },
  submitText: { color: "#FFF", fontSize: 14, lineHeight: 22, fontWeight: "500" },
});
