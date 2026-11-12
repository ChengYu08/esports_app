import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { createExamOrder, fetchExamConfig } from "@/features/mine/api/exam-apply.api";
import { StarPaymentSheet } from "@/features/mine/components/StarPaymentSheet";
import { BottomSheet } from "@/shared/ui/BottomSheet";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { showToast } from "@/shared/ui/app-toast";

type Picker = "mode" | "level" | "person" | "examiner" | null;
export default function ExamApplyScreen() {
  const params = useLocalSearchParams<{ clubId: string; gameId: string; recruitId: string; clubName: string; gameName: string }>();
  const token = useAuthStore((s) => s.accessToken);
  const insets = useSafeAreaInsets();
  const [modeId, setModeId] = useState<number | null>(null);
  const [levelId, setLevelId] = useState<number | null>(null);
  const [personCount, setPersonCount] = useState(1);
  const [examinerId, setExaminerId] = useState<number | null>(null);
  const [picker, setPicker] = useState<Picker>(null);
  const [keyword, setKeyword] = useState("");
  const [creating, setCreating] = useState(false);
  const [order, setOrder] = useState<{ orderId: number; total: number } | null>(null);
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["exam-config", token, params.clubId, params.gameId], queryFn: () => fetchExamConfig(token!, Number(params.clubId), Number(params.gameId)), enabled: Boolean(token && params.clubId && params.gameId) });
  const mode = data?.modeList?.find((item) => item.modeId === modeId);
  const level = mode?.levelList?.find((item) => item.levelId === levelId);
  const examiner = data?.examinerList?.find((item) => item.userId === examinerId);
  const examiners = (data?.examinerList ?? []).filter((item) => (item.nickname ?? "").toLowerCase().includes(keyword.trim().toLowerCase()) || String(item.userId ?? "").includes(keyword.trim()));
  const submit = async () => {
    if (!token || modeId == null || levelId == null || examinerId == null || creating || order) { return; }
    const recruitId = Number(params.recruitId); const clubId = Number(params.clubId); const gameId = Number(params.gameId);
    if (!recruitId || !clubId || !gameId) { showToast("考核信息不完整，请返回重试"); return; }
    setCreating(true);
    try {
      const result = await createExamOrder(token, { recruitId, clubId, gameId, examModeId: modeId, examLevelId: levelId, examinerUserId: examinerId, examPersonCount: personCount });
      if (result.orderId == null) { throw new Error("订单创建失败，请重试"); }
      setOrder({ orderId: result.orderId, total: Number(result.totalPrice ?? level?.price) || 0 });
    } catch (cause) { showToast(cause instanceof Error ? cause.message : "订单创建失败"); } finally { setCreating(false); }
  };
  const row = (label: string, value: string, action?: () => void) => <Pressable onPress={action} disabled={!action} style={styles.row}><Text style={styles.label}><Text style={styles.required}>*</Text> {label}</Text><Text style={[styles.value, !value && styles.placeholder]}>{value || "请选择"}{action ? "  ›" : ""}</Text></Pressable>;
  return <View style={styles.screen}><ScreenHeader title="申请考核" onBack={() => router.back()} style={{ paddingTop: insets.top, height: insets.top + 44 }} />
    {isLoading ? <ActivityIndicator color="#FE1F4C" style={{ marginTop: 30 }} /> : error ? <Pressable onPress={() => refetch()}><Text style={styles.empty}>加载失败，点击重试</Text></Pressable> : <ScrollView><View style={styles.group}>{row("俱乐部", params.clubName || "")}{row("游戏", params.gameName || "")}{row("游戏地图", mode?.modeName || "", () => setPicker("mode"))}{row("考核等级", level?.levelName || "", () => { if (mode) { setPicker("level"); } else { showToast("请先选择游戏地图"); } })}{row("考核方式", level ? (personCount === 1 ? "单人" : `${personCount}人`) : "", () => { if (level) { setPicker("person"); } else { showToast("请先选择考核等级"); } })}</View><View style={styles.group}>{row("考官", examiner?.nickname || "", () => { setKeyword(""); setPicker("examiner"); })}</View></ScrollView>}
    <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}><Text style={styles.price}>预估价格  <Text style={styles.priceValue}>{Number(level?.price) || 0} ◈</Text></Text><Pressable onPress={submit} disabled={!mode || !level || !examiner || creating || Boolean(order)} style={[styles.submit, (!mode || !level || !examiner || creating || Boolean(order)) && styles.disabled]}><Text style={styles.white}>{creating ? "提交中…" : "提交申请"}</Text></Pressable></View>
    <BottomSheet visible={picker !== null} onClose={() => setPicker(null)} keyboardAvoiding contentStyle={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}><Text style={styles.sheetTitle}>{picker === "mode" ? "选择游戏地图" : picker === "level" ? "选择考核等级" : picker === "person" ? "选择考核方式" : "选择考官"}</Text>{picker === "examiner" ? <><Text style={styles.hint}>选择考官前请与考官聊一聊，确保有时间协助考试</Text><TextInput value={keyword} onChangeText={setKeyword} placeholder="搜索考官昵称或ID" style={styles.search} /></> : null}<ScrollView style={styles.options} keyboardShouldPersistTaps="handled">{picker === "mode" ? data?.modeList?.map((item) => <Pressable key={String(item.modeId)} style={styles.option} onPress={() => { if (item.modeId != null) { setModeId(item.modeId); setLevelId(null); setPersonCount(1); setPicker(null); } }}><Text>{item.modeName}</Text></Pressable>) : picker === "level" ? mode?.levelList?.map((item) => <Pressable key={String(item.levelId)} style={styles.option} onPress={() => { if (item.levelId != null) { setLevelId(item.levelId); setPersonCount(1); setPicker(null); } }}><Text>{item.levelName}</Text></Pressable>) : picker === "person" ? Array.from({ length: Math.max(1, Number(level?.personCount) || 1) }, (_, i) => <Pressable key={i} style={styles.option} onPress={() => { setPersonCount(i + 1); setPicker(null); }}><Text>{i === 0 ? "单人" : `${i + 1}人`}</Text></Pressable>) : examiners.length ? examiners.map((item) => <View key={String(item.userId)} style={styles.examiner}><Image source={item.headImage ? { uri: item.headImage } : undefined} style={styles.avatar} /><View style={{ flex: 1 }}><Text>{item.nickname}</Text><Text style={styles.hint}>ID：{item.userId}</Text></View><Pressable onPress={() => { if (item.userId != null) { setPicker(null); router.push({ pathname: "/chat/[id]", params: { id: String(item.userId), title: item.nickname || "考官" } }); } }}><Text style={styles.chat}>聊一聊</Text></Pressable><Pressable style={styles.choose} onPress={() => { if (item.userId != null) { setExaminerId(item.userId); setPicker(null); } }}><Text style={styles.white}>选择</Text></Pressable></View>) : <Text style={styles.empty}>{data?.examinerList?.length ? "没找到，换个词再找找？" : "这里空无一物～"}</Text>}</ScrollView></BottomSheet>
    {order ? <StarPaymentSheet order={order} visible token={token} onClose={() => { showToast("请在支付截止前完成支付"); router.replace("/order"); }} onPaid={() => { showToast("支付成功"); router.replace("/order"); }} onPaymentFailed={(message) => showToast(message)} /> : null}
  </View>;
}
const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: "#F5F6F7" }, group: { marginTop: 8, backgroundColor: "white", paddingHorizontal: 16 }, row: { minHeight: 54, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 0.5, borderColor: "#E9E9EB" }, label: { fontSize: 14, color: "#0D0D0F", fontWeight: "500" }, required: { color: "#FE1F4C" }, value: { color: "#0D0D0F", fontSize: 14 }, placeholder: { color: "#CCCCCC" }, footer: { backgroundColor: "white", flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 8, gap: 16 }, price: { flex: 1, fontSize: 12, color: "#656566" }, priceValue: { color: "#0D0D0F", fontSize: 20, fontWeight: "700" }, submit: { width: 163, height: 42, backgroundColor: "#FE1F4C", borderRadius: 8, alignItems: "center", justifyContent: "center" }, disabled: { opacity: 0.5 }, white: { color: "white", fontSize: 14, fontWeight: "500" }, sheet: { backgroundColor: "white", borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16 }, sheetTitle: { textAlign: "center", color: "#0D0D0F", fontSize: 16, lineHeight: 24, fontWeight: "600" }, hint: { fontSize: 12, color: "#999", lineHeight: 18 }, search: { marginTop: 12, backgroundColor: "#F7F7F7", borderRadius: 8, height: 36, paddingHorizontal: 12 }, options: { maxHeight: 400, marginTop: 12 }, option: { minHeight: 52, justifyContent: "center", borderBottomWidth: 0.5, borderColor: "#E9E9EB" }, examiner: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12 }, avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#F5F6F7" }, chat: { color: "#656566", fontSize: 12 }, choose: { borderRadius: 6, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: "#FE1F4C" }, empty: { textAlign: "center", color: "#999", padding: 30 } });
