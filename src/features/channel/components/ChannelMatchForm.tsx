import { ChevronDown16Regular, Dismiss24Regular } from "@fluentui/react-native-icons";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fetchClubGameLevels, fetchClubGameModes, fetchClubGameServices } from "@/features/match/api/match.api";
import { useAppConfirm } from "@/shared/ui/app-confirm";
import { ChannelSheet } from "./ChannelSheet";
import { DispatchStepper } from "./DispatchStepper";

export type ChannelMatchValue = {
  gameModeId: string;
  gameLevelId: string;
  gameServiceId: string;
  genderRequirement: 0 | 1 | 2;
  quantity: number;
  companionPreference?: 1 | 2;
};

type Props = { clubId: string; gameId: string; token: string; disabled?: boolean; onChange: (value: ChannelMatchValue | null) => void; surchargeField: React.ReactNode };

type SheetStep = "mode" | "level" | "service";
const STEP_TITLES: Record<SheetStep, string> = { mode: "选择模式", level: "选择等级", service: "选择服务" };

/** 频道内非指定派单：模式/等级/服务为内联下拉行并逐级展示（选了上级才出现下级，对齐设计稿 3308-144369），游戏变化时由父组件重新挂载。 */
export function ChannelMatchForm({ clubId, gameId, token, disabled, onChange, surchargeField }: Props) {
  const insets = useSafeAreaInsets();
  const [sheet, setSheet] = useState<SheetStep | null>(null);
  const [mode, setMode] = useState("");
  const [level, setLevel] = useState("");
  const [service, setService] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [preference, setPreference] = useState<1 | 2>(1);
  const modes = useQuery({ queryKey: ["channel-match-modes", clubId, gameId], queryFn: ({ signal }) => fetchClubGameModes(clubId, gameId, token, signal), enabled: !!clubId && !!gameId && !!token });
  const levels = useQuery({ queryKey: ["channel-match-levels", mode], queryFn: ({ signal }) => fetchClubGameLevels(mode, token, signal), enabled: !!mode && !!token });
  const services = useQuery({ queryKey: ["channel-match-services", level], queryFn: ({ signal }) => fetchClubGameServices(level, token, signal), enabled: !!level && !!token });
  const selected = services.data?.find((item) => item.id === service);
  // 设计稿无性别行，genderRequirement 固定「不限」；陪玩人数行由所选服务的配置驱动
  const display = selected?.companionPreferenceDisplay ?? 0;
  useEffect(() => {
    onChange(mode && level && service ? { gameModeId: mode, gameLevelId: level, gameServiceId: service, genderRequirement: 0, quantity, ...(display ? { companionPreference: preference } : {}) } : null);
  }, [mode, level, service, quantity, preference, display, onChange]);
  const pick = (step: SheetStep, id: string) => {
    // 改选上级时清空下级已选（下级行随之隐藏，等选完上级重新出现）
    if (step === "mode") {
      setMode(id);
      setLevel("");
      setService("");
    } else if (step === "level") {
      setLevel(id);
      setService("");
    } else {
      setService(id);
      const target = services.data?.find((item) => item.id === id);
      setPreference(target?.companionPreferenceDisplay === 2 ? 2 : 1);
    }
    setSheet(null);
  };
  const stepItems = sheet === "mode" ? modes.data ?? [] : sheet === "level" ? levels.data ?? [] : services.data ?? [];
  const stepLoading = sheet === "mode" ? modes.isLoading : sheet === "level" ? levels.isLoading : services.isLoading;
  const stepError = sheet === "mode" ? modes.error : sheet === "level" ? levels.error : services.error;
  // 模式行的前置依赖在点击时校验：未选游戏直接弹提示并阻止唤起选择弹层，不再静默置灰
  const openModeSheet = () => {
    if (!gameId) {
      void useAppConfirm.getState().confirm({ title: "提示", message: "请先选择游戏", messageAlign: "center", confirmText: "确定" });
      return;
    }
    setSheet("mode");
  };
  return <>
    <MatchSelect label="模式" value={modes.data?.find((item) => item.id === mode)?.name} placeholder="请选择模式" disabled={disabled} onPress={openModeSheet} />
    {mode ? <MatchSelect label="等级" value={levels.data?.find((item) => item.id === level)?.name} placeholder="请选择等级" disabled={disabled} onPress={() => setSheet("level")} /> : null}
    {level ? <MatchSelect label="服务" value={selected?.name} placeholder="请选择服务" disabled={disabled} onPress={() => setSheet("service")} /> : null}
    {service && display ? <View style={styles.field}>
      <View style={styles.fieldTitle}><Text style={styles.label}>陪玩人数</Text><Text style={styles.required}>*</Text></View>
      <View style={styles.tagList}>{([1, 2] as const).map((n) => <Pressable key={n} disabled={disabled} onPress={() => setPreference(n)} style={[styles.tag, preference === n && styles.tagActive]}><Text style={preference === n ? styles.tagActiveText : styles.tagText}>{n} 人</Text></Pressable>)}</View>
    </View> : null}
    <View style={styles.fieldCenter}>
      <View style={styles.quantityColumn}>
        <View style={styles.fieldTitleCenter}><Text style={styles.label}>数量</Text><Text style={styles.required}>*</Text></View>
        <View style={styles.stepperRow}>
          <DispatchStepper value={quantity} max={24} disabled={disabled} onChange={setQuantity} />
          <Text style={styles.unit}>{selected?.billingUnitName || "小时"}</Text>
        </View>
      </View>
      <View style={styles.quantityColumn}>{surchargeField}</View>
    </View>
    <ChannelSheet visible={!!sheet} onClose={() => setSheet(null)} contentStyle={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
      <View style={styles.sheetHeader}><Text style={styles.title}>{sheet ? STEP_TITLES[sheet] : ""}</Text><Pressable accessibilityLabel="关闭" hitSlop={8} onPress={() => setSheet(null)}><Dismiss24Regular width={24} height={24} color="#656566" /></Pressable></View>
      <ScrollView style={{ flexShrink: 1 }}>
        {stepLoading ? <ActivityIndicator style={styles.sheetHint} /> : stepError ? <Text style={styles.sheetHint}>加载失败，请关闭后重试</Text> : !stepItems.length ? <Text style={styles.sheetHint}>暂无可选项</Text> : null}
        {stepItems.map((item) => { const checked = sheet === "mode" ? item.id === mode : sheet === "level" ? item.id === level : item.id === service; return <Pressable key={item.id} style={styles.option} onPress={() => { if (sheet) { pick(sheet, item.id); } }}><Text style={styles.optionText}>{item.name}</Text><View style={[styles.radio, checked && styles.radioSelected]}>{checked ? <View style={styles.radioDot} /> : null}</View></Pressable>; })}
      </ScrollView>
    </ChannelSheet>
  </>;
}

/** 内联下拉选择行（设计稿条件行：65 标题 + 灰底选择框 + 下箭头，与下单用户/游戏同款） */
function MatchSelect({ label, value, placeholder, disabled, onPress }: { label: string; value?: string; placeholder: string; disabled?: boolean; onPress: () => void }) {
  return <View style={styles.field}>
    <View style={styles.fieldTitle}><Text style={styles.label}>{label}</Text><Text style={styles.required}>*</Text></View>
    <Pressable disabled={disabled} style={styles.select} onPress={onPress}>
      <Text style={value ? styles.value : styles.placeholder} numberOfLines={1}>{value || placeholder}</Text>
      <ChevronDown16Regular color="#0D0D0F" width={16} height={16} />
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  field: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  // 数量行与 28 高步进器垂直居中，标题不用 paddingTop
  fieldCenter: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  quantityColumn: { flex: 1, minWidth: 0, gap: 6 },
  fieldTitleCenter: { width: 65, flexDirection: "row", alignItems: "center", gap: 2 },
  fieldTitle: { width: 65, flexDirection: "row", alignItems: "center", gap: 2, paddingTop: 7 },
  label: { fontSize: 12, lineHeight: 18, fontWeight: "500", color: "#656566" },
  required: { fontSize: 12, lineHeight: 18, fontWeight: "500", color: "#FE4267" },
  select: { flex: 1, minHeight: 32, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: "#F5F6F7", borderRadius: 4, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  value: { fontSize: 12, lineHeight: 18, color: "#0D0D0F", flexShrink: 1 },
  placeholder: { fontSize: 12, lineHeight: 18, color: "#CACACC" },
  tagList: { flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tag: { height: 32, paddingHorizontal: 12, justifyContent: "center", alignItems: "center", backgroundColor: "#F5F6F7", borderRadius: 4 },
  tagActive: { backgroundColor: "#FFF5F7", borderWidth: 0.5, borderColor: "#FE4267" },
  tagText: { fontSize: 12, lineHeight: 18, color: "#0D0D0F" },
  tagActiveText: { fontSize: 12, lineHeight: 18, fontWeight: "500", color: "#FE1F4C" },
  stepperRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 4, minHeight: 36 },
  unit: { fontSize: 12, lineHeight: 18, color: "#0A0A0A" },
  sheet: { padding: 16, borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  sheetHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 16, lineHeight: 24, fontWeight: "600", color: "#0D0D0F" },
  sheetHint: { paddingVertical: 12, color: "#656566", fontSize: 12 },
  option: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#E9E9EB" },
  optionText: { color: "#0D0D0F", fontSize: 14, lineHeight: 22 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: "#CACACC" },
  radioSelected: { borderColor: "#FE1F4C", alignItems: "center", justifyContent: "center" },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#FE1F4C" },
});
