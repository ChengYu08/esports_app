import { useAuthStore } from "@esports/auth";
import { Search20Regular, People12Regular } from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fetchExamDetail, fetchExamOptions, type ExamDetail } from "@/features/mine/api/exam-apply.api";
const examCheckFillIcon = require("../../../../assets/mine/exam-check-fill.svg");
import { protocolHtmlToText } from "@/features/mine/protocol-text";
import { showToast } from "@/shared/ui/app-toast";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";

export default function ExamSelectGameScreen() {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const token = useAuthStore((s) => s.accessToken);
  const clubId = useAuthStore((s) => s.user?.clubInfo?.id);
  const [keyword, setKeyword] = useState("");
  const [selected, setSelected] = useState<{ clubId: number; gameId: number } | null>(null);
  const [detail, setDetail] = useState<ExamDetail | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["exam-options", token], queryFn: () => fetchExamOptions(token!), enabled: Boolean(token) });
  const clubs = (data ?? []).filter((club) => (!clubId || String(club.clubId) === String(clubId)) && (club.clubName ?? "").toLowerCase().includes(keyword.trim().toLowerCase()));
  // 俱乐部名称搜索命中标红：按关键字（忽略大小写）拆分名称，命中片段用主题红色展示
  const renderClubName = (name: string): ReactNode => {
    const hit = keyword.trim();
    if (!hit || !name) {
      return name;
    }
    const lowerName = name.toLowerCase();
    const lowerHit = hit.toLowerCase();
    const parts: ReactNode[] = [];
    let cursor = 0;
    let index = lowerName.indexOf(lowerHit);
    while (index !== -1) {
      if (index > cursor) {
        parts.push(name.slice(cursor, index));
      }
      parts.push(<Text key={`hit-${index}`} style={styles.clubNameHit}>{name.slice(index, index + hit.length)}</Text>);
      cursor = index + hit.length;
      index = lowerName.indexOf(lowerHit, cursor);
    }
    if (cursor < name.length) {
      parts.push(name.slice(cursor));
    }
    return parts;
  };
  const next = async () => {
    if (!selected || !token || loading) {
      return;
    }
    setLoading(true);
    try {
      const result = await fetchExamDetail(token, selected.clubId, selected.gameId);
      if (result.canApply === false) {
        showToast(result.canApplyReason || "当前暂不可申请");
        return;
      }
      setAgreed(false);
      setDetail(result);
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : "考核信息加载失败");
    } finally {
      setLoading(false);
    }
  };
  return <View style={styles.screen}>
    <ScreenHeader title="选择游戏" titleStyle={styles.headerTitle} onBack={() => router.back()} style={{ paddingTop: insets.top, height: insets.top + 44 }} />
    <View style={styles.searchWrap}><View style={styles.search}><Search20Regular color="#999" width={20} height={20} /><TextInput value={keyword} onChangeText={setKeyword} placeholder="请输入俱乐部名称" placeholderTextColor="#CCCCCC" cursorColor="#FE1F4C" style={styles.input} clearButtonMode="while-editing" /></View></View>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
      {isLoading ? <ActivityIndicator color="#FE1F4C" /> : error ? <Pressable onPress={() => refetch()}><Text style={styles.empty}>加载失败，点击重试</Text></Pressable> : clubs.length === 0 ? <Text style={styles.empty}>{keyword.trim() ? "未找到匹配的俱乐部" : "暂无招募中的俱乐部"}</Text> : clubs.map((club) => <View key={String(club.clubId)} style={styles.club}>
        <View style={styles.clubHeader}><Image source={club.logoUrl ? { uri: club.logoUrl } : undefined} style={styles.logo} /><View><Text style={styles.clubName}>{renderClubName(club.clubName ?? "")}</Text><View style={styles.members}><People12Regular color="#656566" width={12} height={12} /><Text style={styles.memberText}>{club.memberCount ?? 0}</Text></View></View></View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.games}>{club.gameList?.length ? club.gameList.map((game) => { const active = selected?.clubId === club.clubId && selected?.gameId === game.gameId; return <Pressable key={String(game.gameId)} disabled={club.clubId == null || game.gameId == null} onPress={() => { if (club.clubId != null && game.gameId != null) { setSelected({ clubId: club.clubId, gameId: game.gameId }); } }} style={[styles.game, active && styles.gameActive]}><Image source={game.gameIconUrl ? { uri: game.gameIconUrl } : undefined} style={styles.gameIcon} /><Text numberOfLines={2} style={styles.gameName}>{game.gameName}</Text><Text style={styles.quota}>名额 <Text style={styles.quotaNumber}>{game.remainCount ?? 0}</Text>/{game.recruitCount ?? 0}</Text></Pressable>; }) : <Text style={styles.empty}>该俱乐部暂无招募中的游戏</Text>}</ScrollView>
      </View>)}
    </ScrollView>
    <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}><Pressable disabled={!selected || loading} onPress={next} style={[styles.next, (!selected || loading) && styles.disabled]}>{loading ? <ActivityIndicator color="white" /> : <Text style={styles.nextText}>下一步</Text>}</Pressable></View>
    <Modal transparent visible={Boolean(detail)} onRequestClose={() => setDetail(null)}><View style={styles.overlay}><View style={[styles.dialog, { maxHeight: Math.min(520, height - insets.top - insets.bottom - 48) }]}><Text style={styles.dialogTitle}>考核须知</Text><ScrollView style={styles.notice} nestedScrollEnabled><Text style={styles.noticeText}>{protocolHtmlToText(detail?.examNotice ?? "")}</Text></ScrollView><Pressable accessibilityRole="checkbox" accessibilityState={{ checked: agreed }} onPress={() => setAgreed(!agreed)} style={styles.checkRow}><View style={[styles.checkbox, agreed && styles.checked]}>{agreed ? <Image source={examCheckFillIcon} style={styles.checkMark} /> : null}</View><Text style={styles.checkText}>我已阅读并同意以上考核须知</Text></Pressable><View style={styles.actions}><Pressable onPress={() => setDetail(null)} style={styles.cancel}><Text style={styles.cancelText}>取消</Text></Pressable><Pressable disabled={!agreed} onPress={() => { if (selected && detail?.recruitId != null) { const club = clubs.find((item) => item.clubId === selected.clubId); const game = club?.gameList?.find((item) => item.gameId === selected.gameId); setDetail(null); router.push({ pathname: "/exam-apply" as never, params: { clubId: String(selected.clubId), gameId: String(selected.gameId), recruitId: String(detail.recruitId), clubName: club?.clubName ?? "", gameName: game?.gameName ?? "" } }); } else { showToast("招募信息不完整，请重试"); } }} style={[styles.confirm, !agreed && styles.disabled]}><Text style={styles.confirmText}>我已了解</Text></Pressable></View></View></View></Modal>
  </View>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F5F6F7" }, headerTitle: { color: "#0D0D0F", fontSize: 16, lineHeight: 24, fontWeight: "600" }, searchWrap: { backgroundColor: "white", paddingHorizontal: 12, paddingVertical: 8 }, search: { height: 36, backgroundColor: "#F7F7F7", borderRadius: 8, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 8 }, input: { flex: 1, fontSize: 14, padding: 0, color: "#0D0D0F" }, list: { gap: 8, paddingTop: 8, flexGrow: 1 }, club: { backgroundColor: "white", paddingVertical: 16, paddingLeft: 16, gap: 16 }, clubHeader: { flexDirection: "row", alignItems: "center", gap: 8 }, logo: { width: 36, height: 36, borderRadius: 4, backgroundColor: "#F5F6F7" }, clubName: { color: "#0D0D0F", fontSize: 14, lineHeight: 22, fontWeight: "500" }, clubNameHit: { color: "#FE1F4C" }, members: { flexDirection: "row", alignItems: "center", gap: 4 }, memberText: { fontSize: 12, lineHeight: 18, color: "#656566" }, games: { gap: 8, paddingRight: 16 }, game: { width: 120, padding: 12, alignItems: "center", gap: 8, borderRadius: 8, backgroundColor: "#F5F6F7", borderWidth: 1, borderColor: "transparent" }, gameActive: { backgroundColor: "#FFF5F7", borderColor: "#FF708D" }, gameIcon: { width: 32, height: 32, borderRadius: 4, backgroundColor: "#E9E9EB" }, gameName: { color: "#000", fontSize: 12, lineHeight: 18, textAlign: "center" }, quota: { color: "#656566", fontSize: 10, lineHeight: 14 }, quotaNumber: { color: "#FF943D" }, empty: { color: "#656566", textAlign: "center", padding: 20 }, footer: { backgroundColor: "white", paddingTop: 8, paddingHorizontal: 16 }, next: { height: 42, borderRadius: 8, backgroundColor: "#FE1F4C", alignItems: "center", justifyContent: "center" }, nextText: { color: "white", fontSize: 14, fontWeight: "500" }, disabled: { opacity: 0.5 }, overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", alignItems: "center", justifyContent: "center" }, dialog: { width: 295, minHeight: 220, backgroundColor: "white", borderRadius: 12, paddingTop: 16, overflow: "hidden" }, dialogTitle: { fontSize: 16, lineHeight: 24, fontWeight: "600", color: "#0D0D0F", textAlign: "center" }, notice: { flexGrow: 0, flexShrink: 1, minHeight: 70, marginHorizontal: 16, marginTop: 12, marginBottom: 16 }, noticeText: { color: "#656566", fontSize: 14, lineHeight: 22 }, checkRow: { borderTopWidth: 0.5, borderTopColor: "#E9E9EB", paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, flexDirection: "row", alignItems: "center", gap: 8 }, checkbox: { width: 16, height: 16, borderWidth: 1, borderColor: "#CCCCCC", borderRadius: 8, alignItems: "center", justifyContent: "center" }, checked: { borderColor: "#FE1F4C", borderWidth: 0 }, checkMark: { width: 16, height: 16 }, checkText: { fontSize: 12, lineHeight: 18, color: "#7F7F80" }, actions: { flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 16 }, cancel: { width: 96, height: 36, borderWidth: 1, borderColor: "#E9E9EB", borderRadius: 6, alignItems: "center", justifyContent: "center" }, cancelText: { color: "#0D0D0F", fontSize: 14, fontWeight: "600" }, confirm: { flex: 1, height: 36, backgroundColor: "#FE1F4C", borderRadius: 6, alignItems: "center", justifyContent: "center" }, confirmText: { color: "white", fontSize: 14, fontWeight: "600" },
});
