import { ChevronLeft24Regular, ChevronRight16Regular, Dismiss24Regular, Search20Regular } from "@fluentui/react-native-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import PagerView from "react-native-pager-view";
import Animated, { useEvent, useSharedValue } from "react-native-reanimated";
import { ActivityIndicator, Alert, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuthStore } from "@esports/auth";
import { clientAuthApi } from "@/features/auth/client-auth.api";
import { subscribeRongCommands } from "@/features/message/rongcloud-im";
import { BottomSheet } from "@/shared/ui/BottomSheet";
import { RoomManagementTabs } from "../components/RoomManagementTabs";
import { ChannelMicCountWheel } from "../components/ChannelMicCountWheel";
import { roomManagementApi, type RoomMember } from "../api/room-management.api";
import { validateRoomManagementInput } from "../room-management-validation";

type Sheet = "name" | "notice" | "access" | "capacity" | "background" | "mode" | "count" | "blacklist" | "move" | null;
const tabs = ["基础信息", "上麦与秩序", "俱乐部黑名单", "拉人"];
const tabItems = tabs.map((label, index) => ({ key: String(index), label }));
const AnimatedPagerView = Animated.createAnimatedComponent(PagerView);
export default function ChannelRoomManagementScreen() {
  const { roomId, onlineCount } = useLocalSearchParams<{ roomId: string; onlineCount?: string }>();
  const token = useAuthStore((state) => state.accessToken) ?? "";
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const client = useQueryClient();
  const [tab, setTab] = useState(0);
  const pagerRef = useRef<PagerView>(null);
  const pagerProgress = useSharedValue(0);
  const onPageScroll = useEvent<{ eventName: string; position: number; offset: number }>((event) => {
    "worklet";
    if (event.eventName.endsWith("onPageScroll")) {
      pagerProgress.value = event.position + event.offset;
    }
  }, ["onPageScroll"]);
  const [countInitial, setCountInitial] = useState("");
  const [sheet, setSheet] = useState<Sheet>(null);
  const [draft, setDraft] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const searchInputRef = useRef<TextInput>(null);
  const formInputRef = useRef<TextInput>(null);
  useEffect(() => {
    if (sheet !== "name" && sheet !== "notice") {
      return;
    }
    // 等弹层动画完成后再聚焦，Modal 内 autoFocus 不可靠
    const timer = setTimeout(() => formInputRef.current?.focus(), 350);
    return () => clearTimeout(timer);
  }, [sheet]);
  useEffect(() => {
    if (sheet !== "blacklist" && sheet !== "move") {
      return;
    }
    const timer = setTimeout(() => searchInputRef.current?.focus(), 350);
    return () => clearTimeout(timer);
  }, [sheet]);
  const [selection, setSelection] = useState("");
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const [listSearch, setListSearch] = useState(["", ""]);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const pendingMoves = useRef(new Map<string, { member: RoomMember; timer: ReturnType<typeof setTimeout> }>());
  const earlyResults = useRef(new Map<string, boolean>());
  const startingMove = useRef(false);
  useEffect(() => {
    const pending = pendingMoves.current;
    const early = earlyResults.current;
    const unsubscribe = subscribeRongCommands((command) => {
      if (command.name !== "CHANNEL_ROOM_MOVE_RESULT") {
        return;
      }
      const move = command.data.move;
      if (!move || typeof move !== "object" || Array.isArray(move)) {
        return;
      }
      const data = move as Record<string, unknown>;
      if (String(data.roomId) !== String(roomId) || String(data.operatorUserId) !== String(useAuthStore.getState().user?.id) || typeof data.token !== "string") {
        return;
      }
      const operation = pending.get(data.token);
      if (!operation) {
        if (startingMove.current) {
          early.set(data.token, command.data.success === true);
        }
        return;
      }
      clearTimeout(operation.timer);
      pending.delete(data.token);
      if (command.data.success === true) {
        setMembers((previous) => [...previous.filter((item) => String(item.userId) !== String(operation.member.userId)), operation.member]);
        Alert.alert("拉人成功", "成员已进入本房间");
      } else {
        Alert.alert("拉入失败", "成员未能进入本房间，请刷新后重试");
      }
    });
    return () => {
      unsubscribe();
      pending.forEach((operation) => clearTimeout(operation.timer));
      pending.clear();
      early.clear();
    };
  }, [roomId]);
  const moveMember = useCallback(async (member: RoomMember) => {
    if (busy) {
      return;
    }
    setBusy(true);
    startingMove.current = true;
    try {
      const result = await roomManagementApi.move(roomId, token, member);
      const timer = setTimeout(() => {
        pendingMoves.current.delete(result.token);
        Alert.alert("拉人结果未确认", "未收到拉入结果，请刷新成员后核对");
      }, 60000);
      pendingMoves.current.set(result.token, { member, timer });
      const early = earlyResults.current.get(result.token);
      if (early !== undefined) {
        clearTimeout(timer);
        pendingMoves.current.delete(result.token);
        if (early) {
          setMembers((previous) => [...previous.filter((item) => String(item.userId) !== String(member.userId)), member]);
          Alert.alert("拉人成功", "成员已进入本房间");
        } else {
          Alert.alert("拉入失败", "成员未能进入本房间，请刷新后重试");
        }
      } else {
        Alert.alert("已发起拉人", "正在等待入房结果");
      }
      setSheet(null);
    } catch (error) {
      Alert.alert("操作失败", error instanceof Error ? error.message : "请稍后重试");
    } finally {
      startingMove.current = false;
      earlyResults.current.clear();
      setBusy(false);
    }
  }, [busy, roomId, token]);
  const configQuery = useQuery({ queryKey: ["channel-room-config", roomId], queryFn: () => roomManagementApi.config(roomId, token), enabled: !!roomId });
  const blacklistQuery = useQuery({ queryKey: ["channel-blacklist", roomId, page, listSearch[0]], queryFn: () => roomManagementApi.blacklist(roomId, token, page, listSearch[0].trim()), enabled: !!roomId && tab === 2 && (!listSearch[0].trim() || /^\d+$/.test(listSearch[0].trim())) });
  const candidatesQuery = useQuery({ queryKey: ["channel-move-candidates", roomId], queryFn: () => roomManagementApi.candidates(roomId, token), enabled: !!roomId && tab === 3 });
  const userSearch = useQuery({ queryKey: ["room-blacklist-user-search", draft.trim()], queryFn: () => clientAuthApi.getUserProfile(token, draft.trim()), enabled: sheet === "blacklist" && /^\d{6,12}$/.test(draft.trim()), retry: false });
  const config = configQuery.data;
  function open(next: Sheet, value = "") { setPasswordError(""); if (next === "count") { setCountInitial(value); } setDraft(value); setSelection(value); setSheet(next); if (next === "move") { candidatesQuery.refetch(); } }
  async function run(action: () => Promise<unknown>, after?: () => void) {
    if (busy) { return; }
    setBusy(true);
    try { await action(); after?.(); } catch (error) { const message = error instanceof Error ? error.message : "请稍后重试"; if (sheet === "access" && selection === "PASSWORD" && message.includes("密码")) { setPasswordError(message); } else { Alert.alert("操作失败", message); } } finally { setBusy(false); }
  }
  async function save(patch: object) {
    await run(() => roomManagementApi.save(roomId, token, patch), () => { setSheet(null); client.invalidateQueries({ queryKey: ["channel-room-config", roomId] }); });
  }
  function submit() {
    if (!config || !sheet) { return; }
    if (sheet === "name" || sheet === "capacity") {
      const error = validateRoomManagementInput(sheet, draft, config.roomCapacityMin, config.roomCapacityMax);
      if (error) { Alert.alert("提示", error); return; }
    }
    if (sheet === "access" && selection === "PASSWORD") {
      const error = validateRoomManagementInput("password", draft);
      if (error) { setPasswordError(error); return; }
    }
    if (sheet === "name") { save({ roomName: draft.trim() }); }
    if (sheet === "notice") { save({ notice: draft }); }
    if (sheet === "capacity") { save({ capacity: Number(draft) }); }
    if (sheet === "access") { save({ accessType: selection, ...(selection === "PASSWORD" ? { password: draft } : {}) }); }
    if (sheet === "mode") { save({ micMode: selection }); }
    if (sheet === "count") { save({ micCount: Number(selection) }); }
    if (sheet === "background") { save({ backgroundUrl: selection }); }
  }
  function row(label: string, value: string, onPress: () => void) { return <Pressable style={styles.row} onPress={onPress}><Text style={styles.label}>{label}</Text><Text numberOfLines={1} style={styles.value}>{value || "请选择"}</Text><ChevronRight16Regular color="#aaa" /></Pressable>; }
  function memberRow(member: RoomMember, action: string, onPress: () => void) { return <View style={styles.member}><Image source={member.headImage ? { uri: member.headImage } : require("../../../../assets/images/avatar_default.webp")} style={styles.avatar} /><View style={styles.grow}><Text style={styles.label}>{member.nickname || member.userId}</Text><Text style={styles.hint}>ID：{member.userId}</Text></View><Pressable style={[styles.memberButton, (action === "添加" || action === "拉入") && styles.memberButtonRed]} onPress={onPress} disabled={busy || action === "已发起"}><Text style={[styles.memberButtonText, (action === "添加" || action === "拉入") && styles.white]}>{action}</Text></Pressable></View>; }
  // 房间名称不展示字数文案，但代码仍限制 100 字；公告保持 120
  const maxLength = sheet === "name" ? 100 : sheet === "notice" ? 120 : sheet === "access" ? 8 : 12;
  const choices = sheet === "access" ? [["PUBLIC", "公开房"], ["PASSWORD", "密码房"]] : sheet === "mode" ? [["FREE", "自由模式"], ["QUEUE", "麦序模式"]] : sheet === "count" && config ? Array.from({ length: config.micCountMax - config.micCountMin + 1 }, (_, i) => [String(i + config.micCountMin), String(i + config.micCountMin)]) : sheet === "background" ? [["theme:nebula", "默认"]] : [];
  const countOptions = config ? Array.from({ length: Math.max(0, config.micCountMax - config.micCountMin + 1) }, (_, i) => config.micCountMin + i) : [];
  if (config?.room.micCount != null && !countOptions.includes(config.room.micCount)) { countOptions.unshift(config.room.micCount); }
  const title = ({ name: "房间名称", notice: "房间公告", access: "房间类型", capacity: "人数上限", mode: "上麦模式", count: "麦位数量", background: "房间背景", blacklist: "添加黑名单", move: "拉人" } as const)[sheet || "name"];
  return <View style={styles.screen}><View style={{ height: insets.top, backgroundColor: "white" }} /><View style={styles.header}><Pressable onPress={() => router.back()}><ChevronLeft24Regular color="#0D0D0F" /></Pressable><Text style={styles.headerTitle}>房间管理</Text><View style={{ width: 24 }} /></View><RoomManagementTabs tabs={tabItems} progress={pagerProgress} activeKey={String(tab)} onSelect={(item) => pagerRef.current?.setPage(Number(item.key))} />
    <AnimatedPagerView ref={pagerRef} onPageScroll={onPageScroll as unknown as NonNullable<React.ComponentProps<typeof PagerView>["onPageScroll"]>} style={styles.pager} initialPage={0} onPageSelected={(event) => setTab(event.nativeEvent.position)}>{tabs.map((name, index) => <View key={name} style={styles.pagerPage}>{configQuery.isLoading ? <ActivityIndicator style={{ marginTop: 30 }} /> : configQuery.error ? <Text onPress={() => configQuery.refetch()} style={styles.hint}>加载失败，点击重试</Text> : index < 2 && config ? <View style={styles.content}>{index === 0 ? <>{row("房间名称", config.room.roomName || "请输入", () => open("name", config.room.roomName || ""))}{row("房间公告", config.room.notice || "请输入", () => open("notice", config.room.notice || ""))}{row("房间类型", config.room.accessType === "PASSWORD" ? "密码房" : "公开房", () => { open("access", config.room.accessType || "PUBLIC"); setDraft(config.password || ""); })}{row("人数上限", String(config.room.capacity ?? ""), () => open("capacity", String(config.room.capacity ?? "")))}{row("房间背景", config.room.backgroundUrl && config.room.backgroundUrl !== "theme:nebula" ? "自定义" : "默认", () => open("background", config.room.backgroundUrl || "theme:nebula"))}</> : <>{row("上麦模式", config.room.micMode === "QUEUE" ? "麦序模式" : "自由模式", () => open("mode", config.room.micMode || "FREE"))}{row("麦位数量", String(config.room.micCount ?? ""), () => open("count", String(config.room.micCount ?? config.micCountMin)))}</>}</View> : <View style={styles.list}><View style={styles.listPanel}><View style={styles.searchBar}><View style={styles.search}><Search20Regular color="#CCCCCC" /><TextInput value={listSearch[index - 2]} onChangeText={(value) => { setListSearch((previous) => previous.map((item, i) => i === index - 2 ? value : item)); if (index === 2) { setPage(1); } }} placeholder="输入用户 ID" placeholderTextColor="#CCCCCC" style={styles.searchInput} /></View><Pressable style={styles.searchButton} onPress={() => open(index === 2 ? "blacklist" : "move")}><Text style={styles.white}>{index === 2 ? "添加" : "拉人"}</Text></Pressable></View>{index === 2 ? <><FlatList style={styles.memberList} data={blacklistQuery.data?.records ?? []} keyExtractor={(item) => String(item.id)} renderItem={({ item }) => memberRow(item, "移除", () => { if (item.id) { run(() => roomManagementApi.removeBlacklist(token, String(item.id)), () => { if ((blacklistQuery.data?.records.length ?? 0) === 1 && page > 1) { setPage(page - 1); } else { blacklistQuery.refetch(); } }); } })} ListFooterComponent={blacklistQuery.data && blacklistQuery.data.total > 20 ? <View style={styles.paging}><Text onPress={() => setPage(Math.max(1, page - 1))}>上一页</Text><Text>{page}</Text><Text onPress={() => { if (page * 20 < (blacklistQuery.data?.total ?? 0)) { setPage(page + 1); } }}>下一页</Text></View> : null} />{blacklistQuery.isLoading && <ActivityIndicator />}{blacklistQuery.isError && <Text style={styles.hint} onPress={() => blacklistQuery.refetch()}>黑名单加载失败，点击重试</Text>}{!!listSearch[0] && !/^\d+$/.test(listSearch[0]) && <Text style={styles.hint}>请输入数字用户 ID</Text>}</> : <><FlatList style={styles.memberList} data={members.filter((item) => String(item.userId).includes(listSearch[1]))} keyExtractor={(item) => item.userId} renderItem={({ item }) => memberRow(item, "已发起", () => {})} /></>}</View><Text style={styles.listDescription}>{index === 2 ? "在频道内任一房间加入黑名单，该用户无法进入本俱乐部频道下的所有房间，并立即被移出当前房间。已创建的订单不受影响" : "拉人不需要对方同意：点「拉入」后该成员立即离开原房间并进入本房。"}</Text></View>}</View>)}</AnimatedPagerView>
    <BottomSheet visible={!!sheet} onClose={() => setSheet(null)} keyboardAvoiding contentStyle={[styles.sheet, (sheet === "name" || sheet === "notice" || sheet === "access") && { flexShrink: 0 }, (sheet === "blacklist" || sheet === "move") && { height: Math.min(480, windowHeight - insets.top - 12), paddingBottom: insets.bottom }]}><View style={styles.sheetHeader}><Text style={styles.sheetTitle}>{title}</Text><Pressable onPress={() => setSheet(null)}><Dismiss24Regular color="#656566" /></Pressable></View>{sheet === "count" && countOptions.length > 0 && <ChannelMicCountWheel values={countOptions} initial={Number(countInitial)} selected={Number(selection)} onChange={(value) => setSelection(String(value))} />}{sheet !== "count" && choices.map(([value, label]) => <Pressable key={value} style={styles.choice} onPress={() => { setSelection(value); setPasswordError(""); }}><View style={styles.choiceText}><Text style={styles.choiceTitle}>{label}</Text>{sheet === "mode" && <Text style={styles.choiceDescription}>{value === "FREE" ? "成员点空麦位即可上麦，无需审批，麦位满后自动进入排麦队列，适合开放式聊天房" : "成员点麦位只加入排麦队列，语聊接待在麦位区「审批」同意后才上麦，队列可置顶 / 上移 / 移出。"}</Text>}{sheet === "access" && value === "PASSWORD" && <Text style={styles.choiceDescription}>房管/负责人进密码房免密，便于巡查与带房</Text>}</View><View accessibilityRole="radio" accessibilityState={{ checked: selection === value }} style={[styles.radio, selection === value && styles.radioSelected]}>{selection === value && <View style={styles.radioDot} />}</View></Pressable>)}{(sheet === "name" || sheet === "notice" || sheet === "capacity") && <View style={styles.inputBox}><TextInput ref={formInputRef} value={draft} onChangeText={setDraft} placeholder={sheet === "capacity" ? `请输入人数（${config?.roomCapacityMin}-${config?.roomCapacityMax}）` : "请输入"} maxLength={maxLength} multiline={sheet === "notice" || sheet === "name"} keyboardType={sheet === "capacity" ? "number-pad" : "default"} style={[styles.input, sheet === "notice" && styles.noticeInput, sheet === "name" && styles.nameInput]} />{(sheet === "notice") && <Text style={[styles.counter, draft.length >= maxLength && styles.limit]}>{draft.length}/{maxLength}</Text>}</View>}{sheet === "access" && selection === "PASSWORD" && <View style={styles.passwordArea}><View style={[styles.passwordField, passwordError && styles.passwordFieldError]}><TextInput value={draft} onChangeText={(value) => { setDraft(value); setPasswordError(""); }} placeholder="请输入密码（4-8位字母或数字）" maxLength={8} secureTextEntry style={styles.passwordInput} />{draft.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel="清空密码" onPress={() => { setDraft(""); setPasswordError(""); }} hitSlop={8}><Dismiss24Regular width={18} height={18} color="#979799" /></Pressable>}</View>{passwordError ? <Text style={styles.passwordError}>{passwordError}</Text> : null}</View>}{sheet === "notice" && <Text style={styles.hint}>成员进房时公屏自动推送（仅进房者可见）</Text>}{sheet === "capacity" && <Text style={styles.hint}>当前在线 {onlineCount || "0"}/{config?.room.capacity ?? "--"} 人，人数上限不能低于当前在房人数</Text>}{sheet === "count" && <Text style={styles.hint}>麦位数量不能低于当前在麦人数；减少麦位时按原顺序重新排列，保留开闭麦状态</Text>}{(sheet === "blacklist" || sheet === "move") && <><View style={[styles.search, { flex: 0 }]}><Search20Regular color="#CCCCCC" /><TextInput ref={searchInputRef} value={draft} onChangeText={setDraft} placeholder="输入用户 ID" placeholderTextColor="#CCCCCC" style={styles.searchInput} /></View><ScrollView keyboardShouldPersistTaps="handled" style={styles.results}>{sheet === "blacklist" ? (userSearch.data ? [userSearch.data] : []).map((user) => { const member = { userId: draft.trim(), nickname: user.nickname, headImage: user.headImage }; return <View key={member.userId}>{memberRow(member, "添加", () => run(() => roomManagementApi.addBlacklist(roomId, token, member.userId), () => { setSheet(null); setPage(1); client.invalidateQueries({ queryKey: ["channel-blacklist", roomId] }); }))}</View>; }) : (candidatesQuery.data ?? []).filter((member) => draft.trim() && String(member.userId).includes(draft.trim())).map((member) => <View key={member.userId}>{memberRow(member, "拉入", () => moveMember(member))}</View>)}{sheet === "move" && candidatesQuery.isFetching && <ActivityIndicator />}{sheet === "move" && candidatesQuery.isError && <Text style={styles.hint} onPress={() => candidatesQuery.refetch()}>加载失败，点击重试</Text>}{sheet === "move" && !candidatesQuery.isFetching && !candidatesQuery.isError && draft.trim() && !(candidatesQuery.data ?? []).some((member) => String(member.userId).includes(draft.trim())) ? <Text style={styles.hint}>未找到可拉入的成员</Text> : null}{sheet === "blacklist" && userSearch.isFetching && <ActivityIndicator />}{sheet === "blacklist" && userSearch.isError && <Text style={styles.hint}>未找到该用户或搜索失败，请检查 ID 后重试</Text>}</ScrollView></>}{sheet !== "blacklist" && sheet !== "move" && <View style={[styles.buttons, { paddingBottom: insets.bottom }]}><Pressable style={styles.cancel} onPress={() => setSheet(null)}><Text>取消</Text></Pressable><Pressable style={styles.confirm} disabled={busy} onPress={submit}><Text style={styles.white}>完成</Text></Pressable></View>}</BottomSheet></View>;
}
const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: "#F5F6F7" }, pager: { flex: 1 }, pagerPage: { flex: 1 }, header: { height: 44, backgroundColor: "white", flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16 }, headerTitle: { fontSize: 16, fontWeight: "600", color: "#0D0D0F" }, tabBar: { flexGrow: 0, backgroundColor: "white" }, tabs: { paddingHorizontal: 16, gap: 24 }, tab: { height: 46, justifyContent: "center" }, tabText: { color: "#656566", fontSize: 14 }, activeTab: { color: "#0D0D0F", fontSize: 16, fontWeight: "600" }, underline: { position: "absolute", bottom: 0, alignSelf: "center", width: 12, height: 3, backgroundColor: "#FE1F4C" }, content: { marginTop: 8 }, row: { minHeight: 54, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", backgroundColor: "white", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#E9E9EB", gap: 4 }, label: { fontSize: 14, lineHeight: 22, color: "#0D0D0F", fontWeight: "500" }, value: { flex: 1, textAlign: "right", color: "#656566", fontSize: 14 }, list: { flex: 1, marginTop: 8 }, listPanel: { backgroundColor: "white", paddingHorizontal: 16, paddingVertical: 16, flexShrink: 1 }, memberList: { flexGrow: 0, flexShrink: 1 }, listDescription: { paddingHorizontal: 16, paddingVertical: 8, fontSize: 12, lineHeight: 18, color: "#979799" }, searchBar: { flexDirection: "row", alignItems: "center", gap: 12 }, search: { flex: 1, height: 36, backgroundColor: "#F7F7F7", borderRadius: 8, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 }, searchInput: { flex: 1, fontSize: 14, lineHeight: 22, color: "#0A0A0A", padding: 0 }, searchButton: { height: 36, paddingHorizontal: 16, borderRadius: 6, backgroundColor: "#FE1F4C", alignItems: "center", justifyContent: "center" }, results: { flex: 1, marginTop: 8 }, hint: { fontSize: 12, lineHeight: 18, color: "#979799", marginVertical: 8 }, action: { color: "#FE1F4C", fontSize: 14 }, memberButton: { borderWidth: 0.5, borderColor: "#CACACC", borderRadius: 15, paddingHorizontal: 12, paddingVertical: 4 }, memberButtonRed: { backgroundColor: "#FE1F4C", borderColor: "#FE1F4C" }, memberButtonText: { color: "#0D0D0F", fontSize: 12, lineHeight: 18, fontWeight: "500" }, member: { flexDirection: "row", alignItems: "center", paddingVertical: 12, gap: 12 }, avatar: { width: 42, height: 42, borderRadius: 21 }, grow: { flex: 1 }, paging: { flexDirection: "row", justifyContent: "space-around", padding: 12 }, sheet: { borderTopLeftRadius: 12, borderTopRightRadius: 12, paddingHorizontal: 16, paddingBottom: 16 }, sheetHeader: { height: 56, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, sheetTitle: { fontSize: 16, fontWeight: "500", color: "#0D0D0F" }, wheel: { height: 144, overflow: "hidden" }, wheelContent: { paddingVertical: 48 }, wheelSelection: { position: "absolute", left: 0, right: 0, top: 48, height: 48, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: "#E9E9EB" }, wheelItem: { height: 48, alignItems: "center", justifyContent: "center" }, wheelActive: { fontSize: 16, lineHeight: 24, fontWeight: "500", color: "#0D0D0F" }, wheelText: { fontSize: 12, lineHeight: 18, color: "#979799" }, choiceText: { flex: 1, gap: 4 }, choiceTitle: { fontSize: 14, lineHeight: 22, color: "#0D0D0F" }, choiceDescription: { fontSize: 12, lineHeight: 18, color: "#656566" }, radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: "#CCCCCC", alignItems: "center", justifyContent: "center" }, radioSelected: { borderColor: "#FE1F4C", backgroundColor: "#FE1F4C" }, radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "white" }, passwordBox: { paddingVertical: 12 }, passwordArea: { marginVertical: 8 }, passwordField: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: "#F5F6F7", borderRadius: 8, borderWidth: 0.5, borderColor: "transparent", flexDirection: "row", alignItems: "center", gap: 12 }, passwordFieldError: { borderColor: "#FF708D" }, passwordInput: { flex: 1, minHeight: 30, padding: 0, color: "#0D0D0F", fontSize: 14, lineHeight: 22 }, passwordError: { color: "#FF708D", fontSize: 12, lineHeight: 18, paddingTop: 8, paddingHorizontal: 4 }, buttonsBottom: { marginTop: "auto" }, choice: { paddingVertical: 16, gap: 16, minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#E9E9EB" }, inputBox: { backgroundColor: "#F5F6F7", borderRadius: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4, marginVertical: 8 }, input: { fontSize: 14, lineHeight: 22, padding: 0, minHeight: 22, color: "#0D0D0F" }, noticeInput: { minHeight: 72, textAlignVertical: "top" }, // 房间名称至少两行高（2 × 行高 22），100 字长名称可换行，文字顶对齐
nameInput: { minHeight: 44, textAlignVertical: "top" }, counter: { fontSize: 12, lineHeight: 18, color: "#979799", textAlign: "right", marginTop: 4 }, limit: { color: "#FE1F4C" }, buttons: { flexDirection: "row", gap: 12, paddingTop: 16 }, cancel: { flex: 1, alignItems: "center", height: 42, justifyContent: "center", borderRadius: 8, borderWidth: 1, borderColor: "#E9E9EB", backgroundColor: "white" }, confirm: { flex: 1, alignItems: "center", height: 42, justifyContent: "center", borderRadius: 8, backgroundColor: "#FE1F4C" }, primary: { alignItems: "center", height: 42, justifyContent: "center", borderRadius: 8, backgroundColor: "#FE1F4C" }, white: { color: "white", fontWeight: "500" } });
