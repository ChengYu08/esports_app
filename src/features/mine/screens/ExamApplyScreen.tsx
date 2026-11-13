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
import { BottomSheet } from "@/shared/ui/BottomSheet";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { showToast } from "@/shared/ui/app-toast";

type Picker = "mode" | "level" | "person" | "examiner" | null;
/** 选择弹框的草稿：点选项只更新草稿（radio 选中态），点「完成」才落到表单 */
type PickerDraft = { modeId: number | null; levelId: number | null; personCount: number; examinerId: number | null };
const starDiamondIcon = require("../../../../assets/mine/star-recharge-diamond-3f6fcf.png");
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
  const [draft, setDraft] = useState<PickerDraft | null>(null);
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
  // 打开选择弹框：以当前表单值初始化草稿，点选项只改草稿（radio 选中态），点「完成」才落回表单
  const openPicker = (target: Exclude<Picker, null>) => {
    if (target === "level" && !mode) { showToast("请先选择游戏地图"); return; }
    if (target === "person" && !level) { showToast("请先选择考核等级"); return; }
    setKeyword("");
    setDraft({ modeId, levelId, personCount, examinerId });
    setPicker(target);
  };
  const cancelPicker = () => { setDraft(null); setPicker(null); };
  // 「完成」可用性：对应弹框的草稿必须已有有效选择
  const canConfirmPicker = !draft
    ? false
    : picker === "mode"
      ? draft.modeId != null
      : picker === "level"
        ? draft.levelId != null
        : picker === "examiner"
          ? draft.examinerId != null
          : true;
  const confirmPicker = () => {
    if (!draft) { return; }
    if (picker === "mode" && draft.modeId != null) { setModeId(draft.modeId); setLevelId(null); setPersonCount(1); }
    if (picker === "level" && draft.levelId != null) { setLevelId(draft.levelId); setPersonCount(1); }
    if (picker === "person") { setPersonCount(draft.personCount); }
    if (picker === "examiner" && draft.examinerId != null) { setExaminerId(draft.examinerId); }
    setDraft(null);
    setPicker(null);
  };
  const row = (label: string, value: string, action?: () => void) => <Pressable onPress={action} disabled={!action} style={styles.row}><Text style={styles.label}><Text style={styles.required}>*</Text> {label}</Text><Text style={[styles.value, !value && styles.placeholder]}>{value || "请选择"}{action ? "  ›" : ""}</Text></Pressable>;
  return <View style={styles.screen}><ScreenHeader title="申请考核" onBack={() => router.back()} style={{ paddingTop: insets.top, height: insets.top + 44 }} />
    {isLoading ? <ActivityIndicator color="#FE1F4C" style={{ marginTop: 30 }} /> : error ? <Pressable onPress={() => refetch()}><Text style={styles.empty}>加载失败，点击重试</Text></Pressable> : <ScrollView><View style={styles.group}>{row("俱乐部", params.clubName || "")}{row("游戏", params.gameName || "")}{row("游戏地图", mode?.modeName || "", () => openPicker("mode"))}{row("考核等级", level?.levelName || "", () => openPicker("level"))}{row("考核方式", level ? (personCount === 1 ? "单人" : `${personCount}人`) : "", () => openPicker("person"))}</View><View style={styles.group}>{row("考官", examiner?.nickname || "", () => openPicker("examiner"))}</View></ScrollView>}
    <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}><Text style={styles.price}>预估价格</Text><View style={styles.priceValueWrap}><Text style={styles.priceValue}>{Number(level?.price) || 0}</Text><Image source={starDiamondIcon} style={styles.priceDiamond} /></View><Pressable onPress={submit} disabled={!mode || !level || !examiner || creating || Boolean(order)} style={[styles.submit, (!mode || !level || !examiner || creating || Boolean(order)) && styles.disabled]}><Text style={styles.white}>{creating ? "提交中…" : "提交申请"}</Text></Pressable></View>
    <BottomSheet visible={picker !== null} onClose={cancelPicker} keyboardAvoiding contentStyle={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
      <View style={styles.sheetHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.sheetTitle}>{picker === "mode" ? "选择游戏地图" : picker === "level" ? "选择考核等级" : picker === "person" ? "选择考核方式" : "选择考官"}</Text>
          {picker === "examiner" ? <Text style={styles.hint}>选择考官前请与考官聊一聊，确保有时间协助考试</Text> : null}
        </View>
        <Pressable onPress={() => setPicker(null)} style={styles.sheetClose}><Dismiss24Regular color="#0A0A0A" width={20} height={20} /></Pressable>
      </View>
      {picker === "examiner" ? (
        <View style={styles.search}>
          <Image source={examSearchIcon} style={styles.searchIcon} />
          <TextInput value={keyword} onChangeText={setKeyword} placeholder="搜索考官昵称或ID" placeholderTextColor="#CCCCCC" style={styles.searchInput} />
        </View>
      ) : null}
      {picker === "examiner" ? (
        <FlatList
          data={examiners}
          keyExtractor={(item) => String(item.userId)}
          renderItem={({ item }) => {
            // 点「选择」只更新草稿（按钮变已选择置灰），点底部「完成」才落回表单
            const chosen = item.userId != null && draft?.examinerId === item.userId;
            return (
              <View style={styles.examiner}>
                <Image source={item.headImage ? { uri: item.headImage } : undefined} style={styles.avatar} />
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
                    <Pressable style={styles.choose} onPress={() => { if (item.userId != null) { const pickedUserId = item.userId; setDraft((current) => (current ? { ...current, examinerId: pickedUserId } : current)); } }}><Text style={styles.chooseText}>选择</Text></Pressable>
                  )}
                </View>
              </View>
            );
          }}
          style={[styles.options, { height: Math.round(windowHeight * 0.6), maxHeight: Math.round(windowHeight * 0.6) }]}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={<Text style={styles.empty}>{data?.examinerList?.length ? "没找到，换个词再找找？" : "这里空无一物～"}</Text>}
        />
      ) : (
        <ScrollView style={[styles.options, { maxHeight: Math.round(windowHeight * 0.6) }]} keyboardShouldPersistTaps="handled">
          {picker === "mode" ? data?.modeList?.map((item) => (
            <Pressable key={String(item.modeId)} style={styles.radioOption} onPress={() => { if (item.modeId != null) { const pickedModeId = item.modeId; setDraft((current) => (current ? { ...current, modeId: pickedModeId } : current)); } }}>
              <Text style={styles.radioOptionText}>{item.modeName}</Text>
              <View style={[styles.radio, draft?.modeId === item.modeId && styles.radioSelected]}>{draft?.modeId === item.modeId ? <View style={styles.radioDot} /> : null}</View>
            </Pressable>
          )) : picker === "level" ? mode?.levelList?.map((item) => (
            <Pressable key={String(item.levelId)} style={styles.radioOption} onPress={() => { if (item.levelId != null) { const pickedLevelId = item.levelId; setDraft((current) => (current ? { ...current, levelId: pickedLevelId } : current)); } }}>
              <Text style={styles.radioOptionText}>{item.levelName}</Text>
              <View style={[styles.radio, draft?.levelId === item.levelId && styles.radioSelected]}>{draft?.levelId === item.levelId ? <View style={styles.radioDot} /> : null}</View>
            </Pressable>
          )) : picker === "person" ? Array.from({ length: Math.max(1, Number(level?.personCount) || 1) }, (_, i) => (
            <Pressable key={i} style={styles.radioOption} onPress={() => { setDraft((current) => (current ? { ...current, personCount: i + 1 } : current)); }}>
              <Text style={styles.radioOptionText}>{i === 0 ? "单人" : `${i + 1}人`}</Text>
              <View style={[styles.radio, draft?.personCount === i + 1 && styles.radioSelected]}>{draft?.personCount === i + 1 ? <View style={styles.radioDot} /> : null}</View>
            </Pressable>
          )) : null}
        </ScrollView>
      )}
      <View style={styles.pickerFooter}>
        <Pressable onPress={cancelPicker} style={styles.pickerCancel}><Text style={styles.pickerCancelText}>取消</Text></Pressable>
        <Pressable disabled={!canConfirmPicker} onPress={confirmPicker} style={[styles.pickerConfirm, !canConfirmPicker && styles.pickerConfirmDisabled]}><Text style={styles.pickerConfirmText}>完成</Text></Pressable>
      </View>
    </BottomSheet>
    {order ? <StarPaymentSheet order={order} visible token={token} onClose={() => { showToast("请在支付截止前完成支付"); router.replace("/order"); }} onPaid={() => { showToast("支付成功"); router.replace("/order"); }} onPaymentFailed={(message) => showToast(message)} /> : null}
  </View>;
}
const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: "#F5F6F7" }, group: { marginTop: 8, backgroundColor: "white", paddingHorizontal: 16 }, row: { minHeight: 54, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 0.5, borderColor: "#E9E9EB" }, label: { fontSize: 14, color: "#0D0D0F", fontWeight: "500" }, required: { color: "#FE1F4C" }, value: { color: "#0D0D0F", fontSize: 14 }, placeholder: { color: "#CCCCCC" }, footer: { backgroundColor: "white", flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 8, gap: 16 }, price: { fontSize: 12, color: "#656566" }, priceValueWrap: { flex: 1, flexDirection: "row", alignItems: "center", gap: 4 }, priceValue: { color: "#0D0D0F", fontSize: 20, fontWeight: "700" }, priceDiamond: { width: 16, height: 16 }, submit: { width: 163, height: 42, backgroundColor: "#FE1F4C", borderRadius: 8, alignItems: "center", justifyContent: "center" }, disabled: { opacity: 0.5 }, white: { color: "white", fontSize: 14, fontWeight: "500" }, sheet: { backgroundColor: "white", borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16 }, sheetHeader: { flexDirection: "row", alignItems: "flex-start", gap: 16 }, sheetTitle: { color: "#0A0A0A", fontSize: 16, lineHeight: 24, fontWeight: "500" }, sheetClose: { width: 32, height: 32, alignItems: "center", justifyContent: "center", marginTop: -4, marginRight: -8 }, hint: { fontSize: 12, color: "#808080", lineHeight: 18, marginTop: 8 }, search: { marginTop: 12, backgroundColor: "#F7F7F7", borderRadius: 8, height: 36, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 8 }, searchIcon: { width: 20, height: 20 }, searchInput: { flex: 1, fontSize: 14, lineHeight: 22, paddingVertical: 0, color: "#0A0A0A", textAlignVertical: "center" }, options: { maxHeight: 400, marginTop: 12 }, radioOption: { minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 }, radioOptionText: { flex: 1, fontSize: 14, lineHeight: 22, color: "#0D0D0F" }, radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: "#CCCCCC", alignItems: "center", justifyContent: "center" }, radioSelected: { borderColor: "#FE1F4C" }, radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#FE1F4C" }, pickerFooter: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 8 }, pickerCancel: { flex: 1, height: 42, borderRadius: 8, borderWidth: 1, borderColor: "#E9E9EB", backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" }, pickerCancelText: { fontSize: 14, lineHeight: 22, fontWeight: "500", color: "#0D0D0F" }, pickerConfirm: { flex: 1, height: 42, borderRadius: 8, backgroundColor: "#FE1F4C", alignItems: "center", justifyContent: "center" }, pickerConfirmDisabled: { backgroundColor: "#FF708D" }, pickerConfirmText: { fontSize: 14, lineHeight: 22, fontWeight: "500", color: "#FFFFFF" }, examiner: { flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 12 }, avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#F5F6F7" }, examinerInfo: { flex: 1, gap: 2 }, examinerName: { fontSize: 14, lineHeight: 22, fontWeight: "500", color: "#0A0A0A" }, examinerId: { flexDirection: "row", alignItems: "center", gap: 4 }, examinerIdIcon: { width: 16, height: 16 }, examinerIdText: { fontSize: 12, lineHeight: 18, color: "#979799" }, examinerActions: { flexDirection: "row", alignItems: "center", gap: 12 }, chat: { borderRadius: 15, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: "white", borderWidth: 0.5, borderColor: "#CACACC" }, chatText: { fontSize: 12, lineHeight: 18, fontWeight: "500", color: "#0D0D0F" }, choose: { borderRadius: 15, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: "#FE1F4C" }, chooseText: { fontSize: 12, lineHeight: 18, fontWeight: "500", color: "white" }, chosen: { borderRadius: 15, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: "white", borderWidth: 0.5, borderColor: "#CACACC" }, chosenText: { fontSize: 12, lineHeight: 18, fontWeight: "500", color: "#CACACC" }, empty: { textAlign: "center", color: "#999", padding: 30 } });
