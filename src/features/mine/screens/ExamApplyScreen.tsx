import { SessionUserAvatar as UserAvatar } from "@/shared/ui/SessionUserAvatar";
import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { useState } from "react";
import { Dismiss24Regular } from "@fluentui/react-native-icons";
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { createExamOrder, fetchExamConfig } from "@/features/mine/api/exam-apply.api";
import { StarPaymentSheet } from "@/features/mine/components/StarPaymentSheet";
import { LightOptionChip } from "@/shared/ui/LightOptionChip";
import { BottomSheet } from "@/shared/ui/BottomSheet";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { showToast } from "@/shared/ui/app-toast";

type Picker = "examiner" | null;
const examSearchIcon = require("../../../../assets/mine/exam-search-icon.svg");
const examIdIcon = require("../../../../assets/mine/exam-id-icon.svg");
export default function ExamApplyScreen() {
  const params = useLocalSearchParams<{ clubId: string; gameId: string; recruitId: string; clubName: string; gameName: string }>();
  const token = useAuthStore((s) => s.accessToken);
  const insets = useSafeAreaInsets();
  const windowHeight = useWindowDimensions().height;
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
  // 选择考核模式：切换后清空等级并重置人数（旧等级可能不属于新模式）
  const selectMode = (pickedModeId: number) => {
    if (modeId === pickedModeId) { return; }
    setModeId(pickedModeId);
    setLevelId(null);
    setPersonCount(1);
  };
  // 选择考核等级：切换后人数重置为 1
  const selectLevel = (pickedLevelId: number) => {
    if (levelId === pickedLevelId) { return; }
    setLevelId(pickedLevelId);
    setPersonCount(1);
  };
  const openExaminerPicker = () => { setKeyword(""); setPicker("examiner"); };
  const closePicker = () => setPicker(null);
  const row = (label: string, value: string, action?: () => void) => <Pressable onPress={action} disabled={!action} style={styles.row}><View style={styles.fieldLabelRow}><Text style={styles.fieldLabelText}>{label}</Text><Text style={styles.fieldRequired}>*</Text></View><Text style={[styles.value, !value && styles.placeholder]} numberOfLines={1}>{value || "请选择"}{action ? "  ›" : ""}</Text></Pressable>;
  // 内联选择区的标题（一键匹配同款：左侧 12px 灰字 + 右上红色必填星号）
  const fieldLabel = (label: string) => <View style={styles.fieldLabelRow}><Text style={styles.fieldLabelText}>{label}</Text><Text style={styles.fieldRequired}>*</Text></View>;
  return <View style={styles.screen}><ScreenHeader title="申请考核" onBack={() => router.back()} style={{ paddingTop: insets.top, height: insets.top + 44 }} />
    {isLoading ? <ActivityIndicator color="#FE1F4C" style={{ marginTop: 30 }} /> : error ? <Pressable onPress={() => refetch()}><Text style={styles.empty}>加载失败，点击重试</Text></Pressable> : <ScrollView><View style={styles.group}>{row("俱乐部", params.clubName || "")}{row("游戏", params.gameName || "")}
      <View style={styles.field}>
        {fieldLabel("考核模式")}
        <View style={styles.fieldOptions}>
          {data?.modeList?.length ? data.modeList.map((item) => (
            <LightOptionChip key={String(item.modeId)} label={item.modeName ?? ""} selected={modeId != null && modeId === item.modeId} onPress={() => { if (item.modeId != null) { selectMode(item.modeId); } }} />
          )) : <Text style={styles.fieldHint}>暂无可选考核模式</Text>}
        </View>
      </View>
      <View style={styles.field}>
        {fieldLabel("考核等级")}
        <View style={styles.fieldOptions}>
          {!mode ? <Text style={styles.fieldHint}>请先选择考核模式</Text> : mode.levelList?.length ? mode.levelList.map((item) => (
            <LightOptionChip key={String(item.levelId)} label={item.levelName ?? ""} selected={levelId != null && levelId === item.levelId} onPress={() => { if (item.levelId != null) { selectLevel(item.levelId); } }} />
          )) : <Text style={styles.fieldHint}>暂无可选考核等级</Text>}
        </View>
      </View>
      {mode && level && Number(level.personCount) > 1 ? <View style={styles.field}>
        {fieldLabel("考核方式")}
        <View style={styles.fieldOptions}>
          {Array.from({ length: Number(level.personCount) }, (_, i) => (
            <LightOptionChip key={i} label={`${i + 1}人`} selected={personCount === i + 1} onPress={() => setPersonCount(i + 1)} />
          ))}
        </View>
      </View> : null}
    </View><View style={styles.group}>{row("考官", examiner?.nickname || "", () => openExaminerPicker())}</View></ScrollView>}
    <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}><Text style={styles.price}>预估价格</Text><View style={styles.priceValueWrap}><Text style={styles.priceValue}>{Number(level?.price) || 0}</Text><Text style={styles.diamondUnit}>钻石</Text></View><Pressable onPress={submit} disabled={!mode || !level || !examiner || creating || Boolean(order)} style={[styles.submit, (!mode || !level || !examiner || creating || Boolean(order)) && styles.disabled]}><Text style={styles.white}>{creating ? "提交中…" : "提交申请"}</Text></Pressable></View>
    <BottomSheet visible={picker !== null} onClose={closePicker} keyboardAvoiding contentStyle={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
      <View style={styles.sheetHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.sheetTitle}>选择考官</Text>
          <Text style={styles.hint}>选择考官前请与考官聊一聊，确保有时间协助考试</Text>
        </View>
        <Pressable onPress={closePicker} style={styles.sheetClose}><Dismiss24Regular color="#0A0A0A" width={20} height={20} /></Pressable>
      </View>
      <View style={styles.search}>
        <Image source={examSearchIcon} style={styles.searchIcon} />
        <TextInput value={keyword} onChangeText={setKeyword} placeholder="搜索考官昵称或ID" placeholderTextColor="#CCCCCC" cursorColor="#FE1F4C" style={styles.searchInput} />
      </View>
      <FlatList
        data={examiners}
        keyExtractor={(item) => String(item.userId)}
        renderItem={({ item }) => {
          // 点「选择」直接回填表单并关闭弹窗；当前已选考官展示「已选择」置灰
          const chosen = item.userId != null && examinerId === item.userId;
          return (
            <View style={styles.examiner}>
              <UserAvatar userId={item.userId} source={item.headImage ? { uri: item.headImage } : undefined} size={42} imageStyle={styles.avatar} />
              <View style={styles.examinerInfo}>
                <Text style={styles.examinerName} numberOfLines={1}>{item.nickname}</Text>
                <View style={styles.examinerId}>
                  <Image source={examIdIcon} style={styles.examinerIdIcon} />
                  <Text style={styles.examinerIdText}>{item.userId}</Text>
                </View>
              </View>
              <View style={styles.examinerActions}>
                <Pressable onPress={() => { if (item.userId != null) { router.push({ pathname: "/chat/[id]", params: { id: String(item.userId), title: item.nickname || "考官" } }); } }} style={styles.chat}><Text style={styles.chatText}>聊一聊</Text></Pressable>
                {chosen ? (
                  <Pressable disabled style={styles.chosen}><Text style={styles.chosenText}>已选择</Text></Pressable>
                ) : (
                  <Pressable style={styles.choose} onPress={() => { if (item.userId != null) { setExaminerId(item.userId); setPicker(null); } }}><Text style={styles.chooseText}>选择</Text></Pressable>
                )}
              </View>
            </View>
          );
        }}
        style={[styles.options, { height: Math.round(windowHeight * 0.6), maxHeight: Math.round(windowHeight * 0.6) }]}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Text style={styles.empty}>{data?.examinerList?.length ? "没找到，换个词再找找？" : "这里空无一物～"}</Text>}
      />
    </BottomSheet>
    {order ? <StarPaymentSheet order={order} visible token={token} onClose={() => { showToast("请在支付截止前完成支付"); router.replace("/order"); }} onPaid={() => { showToast("支付成功"); router.replace("/order"); }} /> : null}
  </View>;
}
const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: "#F5F6F7" }, group: { marginTop: 8, backgroundColor: "white", paddingHorizontal: 16 }, row: { minHeight: 54, flexDirection: "row", alignItems: "center", borderBottomWidth: 0.5, borderColor: "#E9E9EB" }, value: { flex: 1, fontSize: 12, lineHeight: 18, color: "#0D0D0F" }, placeholder: { color: "#CACACC" }, field: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 11, borderBottomWidth: 0.5, borderColor: "#E9E9EB" }, fieldLabelRow: { width: 65, flexDirection: "row", alignItems: "center", gap: 2 }, fieldLabelText: { fontSize: 12, lineHeight: 18, fontWeight: "500", color: "#656566" }, fieldRequired: { fontSize: 12, lineHeight: 18, fontWeight: "500", color: "#FE4267" }, fieldOptions: { flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }, fieldHint: { flex: 1, fontSize: 12, lineHeight: 18, color: "#999999" }, footer: { backgroundColor: "white", flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 8, gap: 16 }, price: { fontSize: 12, color: "#656566" }, priceValueWrap: { flex: 1, flexDirection: "row", alignItems: "center", gap: 4 }, priceValue: { color: "#0D0D0F", fontSize: 20, fontWeight: "700" }, diamondUnit: { fontSize: 11, fontWeight: "400", color: "#979799", lineHeight: 16, marginLeft: 2 }, submit: { width: 163, height: 42, backgroundColor: "#FE1F4C", borderRadius: 8, alignItems: "center", justifyContent: "center" }, disabled: { opacity: 0.5 }, white: { color: "white", fontSize: 14, fontWeight: "500" }, sheet: { backgroundColor: "white", borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16 }, sheetHeader: { flexDirection: "row", alignItems: "flex-start", gap: 16 }, sheetTitle: { color: "#0A0A0A", fontSize: 16, lineHeight: 24, fontWeight: "500" }, sheetClose: { width: 32, height: 32, alignItems: "center", justifyContent: "center", marginTop: -4, marginRight: -8 }, hint: { fontSize: 12, color: "#808080", lineHeight: 18, marginTop: 8 }, search: { marginTop: 12, backgroundColor: "#F7F7F7", borderRadius: 8, height: 36, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 8 }, searchIcon: { width: 20, height: 20 }, searchInput: { flex: 1, fontSize: 14, lineHeight: 22, paddingVertical: 0, color: "#0A0A0A", textAlignVertical: "center" }, options: { maxHeight: 400, marginTop: 12 }, examiner: { flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 12 }, avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#F5F6F7" }, examinerInfo: { flex: 1, gap: 2 }, examinerName: { fontSize: 14, lineHeight: 22, fontWeight: "500", color: "#0A0A0A" }, examinerId: { flexDirection: "row", alignItems: "center", gap: 4 }, examinerIdIcon: { width: 16, height: 16 }, examinerIdText: { fontSize: 12, lineHeight: 18, color: "#979799" }, examinerActions: { flexDirection: "row", alignItems: "center", gap: 12 }, chat: { borderRadius: 15, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: "white", borderWidth: 0.5, borderColor: "#CACACC" }, chatText: { fontSize: 12, lineHeight: 18, fontWeight: "500", color: "#0D0D0F" }, choose: { borderRadius: 15, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: "#FE1F4C" }, chooseText: { fontSize: 12, lineHeight: 18, fontWeight: "500", color: "white" }, chosen: { borderRadius: 15, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: "white", borderWidth: 0.5, borderColor: "#CACACC" }, chosenText: { fontSize: 12, lineHeight: 18, fontWeight: "500", color: "#CACACC" }, empty: { textAlign: "center", color: "#999", padding: 30 } });
