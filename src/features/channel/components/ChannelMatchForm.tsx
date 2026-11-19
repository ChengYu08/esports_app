import { ChevronDown16Regular, Dismiss24Regular } from "@fluentui/react-native-icons";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fetchClubGameLevels, fetchClubGameModes, fetchClubGameServices } from "@/features/match/api/match.api";
import { BottomSheet } from "@/shared/ui/BottomSheet";
import { DispatchStepper } from "./DispatchStepper";

export type ChannelMatchValue = {
  gameModeId: string;
  gameLevelId: string;
  gameServiceId: string;
  genderRequirement: 0 | 1 | 2;
  quantity: number;
  companionPreference?: 1 | 2;
};

type Props = { clubId: string; gameId: string; token: string; disabled?: boolean; onChange: (value: ChannelMatchValue | null) => void };

/** 频道内非指定派单：选择模式、等级、服务与性别。游戏变化时由父组件重新挂载。 */
export function ChannelMatchForm({ clubId, gameId, token, disabled, onChange }: Props) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState("");
  const [level, setLevel] = useState("");
  const [service, setService] = useState("");
  const [gender, setGender] = useState<0 | 1 | 2>(0);
  const [committed, setCommitted] = useState<{ mode: string; level: string; service: string; name: string; display: 0 | 1 | 2; unit: string } | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [preference, setPreference] = useState<1 | 2>(1);
  const modes = useQuery({ queryKey: ["channel-match-modes", clubId, gameId], queryFn: ({ signal }) => fetchClubGameModes(clubId, gameId, token, signal), enabled: !!clubId && !!gameId && !!token });
  const levels = useQuery({ queryKey: ["channel-match-levels", mode], queryFn: ({ signal }) => fetchClubGameLevels(mode, token, signal), enabled: !!mode && !!token });
  const services = useQuery({ queryKey: ["channel-match-services", level], queryFn: ({ signal }) => fetchClubGameServices(level, token, signal), enabled: !!level && !!token });
  const selected = services.data?.find((item) => item.id === service);
  const display = committed?.display ?? 0;
  useEffect(() => {
    onChange(committed ? { gameModeId: committed.mode, gameLevelId: committed.level, gameServiceId: committed.service, genderRequirement: gender, quantity, ...(display ? { companionPreference: preference } : {}) } : null);
  }, [committed, gender, quantity, preference, display, onChange]);
  const names = committed ? `${committed.name} / ${["不限", "男", "女"][gender]}` : "";
  const options = !mode ? modes : !level ? levels : !service ? services : null;
  const items = options?.data ?? [];
  return <>
    <View style={styles.field}>
      <View style={styles.fieldTitle}><Text style={styles.label}>模式</Text><Text style={styles.required}>*</Text></View>
      <Pressable disabled={disabled || !gameId} style={styles.select} onPress={() => { setMode(""); setLevel(""); setService(""); setVisible(true); }}>
        <Text style={names ? styles.value : styles.placeholder} numberOfLines={1}>{names || "请选择模式"}</Text>
        <ChevronDown16Regular color="#0D0D0F" width={16} height={16} />
      </Pressable>
    </View>
    {display ? <View style={styles.field}>
      <View style={styles.fieldTitle}><Text style={styles.label}>陪玩人数</Text><Text style={styles.required}>*</Text></View>
      <View style={styles.tagList}>{([1, 2] as const).map((n) => <Pressable key={n} disabled={disabled} onPress={() => setPreference(n)} style={[styles.tag, preference === n && styles.tagActive]}><Text style={preference === n ? styles.tagActiveText : styles.tagText}>{n} 人</Text></Pressable>)}</View>
    </View> : null}
    <View style={styles.fieldCenter}>
      <View style={styles.fieldTitleCenter}><Text style={styles.label}>数量</Text><Text style={styles.required}>*</Text></View>
      <View style={styles.stepperRow}>
        <DispatchStepper value={quantity} max={24} disabled={disabled} onChange={setQuantity} />
        <Text style={styles.unit}>{committed?.unit || "小时"}</Text>
      </View>
    </View>
    <BottomSheet visible={visible} onClose={() => setVisible(false)} contentStyle={[styles.sheet, { height: windowHeight * 0.85, paddingBottom: insets.bottom + 16 }]}>
      <View style={styles.sheetHeader}><Text style={styles.title}>选择模式</Text><Pressable accessibilityLabel="关闭" hitSlop={8} onPress={() => setVisible(false)}><Dismiss24Regular width={24} height={24} color="#656566" /></Pressable></View>
      <Text style={styles.hint}>{!mode ? "选择模式" : !level ? "选择等级" : !service ? "选择服务" : "选择性别"}</Text>
      <ScrollView style={{ flex: 1 }}>{options?.isLoading ? <ActivityIndicator /> : options?.error ? <Text style={styles.hint}>加载失败，请关闭后重试</Text> : options && !items.length ? <Text style={styles.hint}>暂无可选项</Text> : null}
        {items.map((item) => { const checked = !mode ? committed?.mode === item.id : !level ? committed?.mode === mode && committed.level === item.id : committed?.level === level && committed.service === item.id; return <Pressable key={item.id} style={styles.option} onPress={() => { if (!mode) { setMode(item.id); } else if (!level) { setLevel(item.id); } else { setService(item.id); } }}><Text style={styles.optionText}>{item.name}</Text><View style={[styles.radio, checked && styles.radioSelected]}>{checked ? <View style={styles.radioDot} /> : null}</View></Pressable>; })}
        {service ? ([0, 1, 2] as const).map((n) => <Pressable key={n} style={styles.option} onPress={() => { if (!selected) { return; } setCommitted({ mode, level, service, name: [modes.data?.find((item) => item.id === mode)?.name, levels.data?.find((item) => item.id === level)?.name, selected.name].filter(Boolean).join(" / "), display: selected.companionPreferenceDisplay, unit: selected.billingUnitName || "小时" }); setPreference(selected.companionPreferenceDisplay === 2 ? 2 : 1); setGender(n); setVisible(false); }}><Text style={styles.optionText}>{["不限", "男", "女"][n]}</Text><View style={[styles.radio, committed?.service === service && gender === n && styles.radioSelected]}>{committed?.service === service && gender === n ? <View style={styles.radioDot} /> : null}</View></Pressable>) : null}
      </ScrollView>
    </BottomSheet>
  </>;
}
const styles = StyleSheet.create({
  field: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  // 数量行与 28 高步进器垂直居中，标题不用 paddingTop
  fieldCenter: { flexDirection: "row", alignItems: "center", gap: 12 },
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
  stepperRow: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  unit: { fontSize: 12, lineHeight: 18, color: "#0A0A0A" },
  sheet: { padding: 16, borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  sheetHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 16, lineHeight: 24, fontWeight: "600", color: "#0D0D0F" },
  hint: { paddingVertical: 12, color: "#656566", fontSize: 12 },
  option: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#E9E9EB" },
  optionText: { color: "#0D0D0F", fontSize: 14, lineHeight: 22 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: "#CACACC" },
  radioSelected: { borderColor: "#FE1F4C", alignItems: "center", justifyContent: "center" },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#FE1F4C" },
});
