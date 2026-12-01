import { SessionUserAvatar as UserAvatar } from "@/shared/ui/SessionUserAvatar";
import { ChevronLeft24Regular, ChevronRight16Regular, Dismiss24Regular, Search20Regular } from "@fluentui/react-native-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PagerView from "react-native-pager-view";
import Animated, { useEvent, useSharedValue } from "react-native-reanimated";
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuthStore } from "@esports/auth";
import { clientAuthApi } from "@/features/auth/client-auth.api";
import { subscribeRongCommands } from "@/features/message/rongcloud-im";
import { ChannelSheet } from "../components/ChannelSheet";
import { RoomManagementTabs } from "../components/RoomManagementTabs";
import { ChannelMicCountWheel } from "../components/ChannelMicCountWheel";
import { channelRoomApi } from "../api/channel.api";
import { roomManagementApi, type RoomMember } from "../api/room-management.api";
import { validateRoomManagementInput } from "../room-management-validation";
import { useAppConfirm } from "@/shared/ui/app-confirm";

const defaultAvatar = require("../../../../assets/images/avatar_default.webp");
// 拉人卡片 ID 行图标：与移动人员弹层同源设计稿切图
const memberIdIcon = require("../../../../assets/svgs/channel/move-member-id.svg");
// 房间背景候选（设计稿 3308-144317）：已上架主题从后台接口拉取（channelRoomApi.backgroundOptions），
// 预览图与房间实际背景同源（mobileImageUrl）
const defaultBackgroundPreview = require("../../../../assets/images/channel/lobby-background.png");
/** 背景 sheet 的「默认」哨兵值：恢复跟随平台默认主题（restoreDefaultBackground），区别于选择具体主题 */
const BACKGROUND_DEFAULT = "__default__";

type Sheet = "name" | "notice" | "access" | "capacity" | "background" | "mode" | "count" | "blacklist" | null;
const tabs = ["基础信息", "上麦与秩序", "黑名单", "拉人"];
const tabItems = tabs.map((label, index) => ({ key: String(index), label }));
const AnimatedPagerView = Animated.createAnimatedComponent(PagerView);
/** 页内统一警告提示：App 公共确认弹框的单按钮形态（确定），替代无样式的系统 Alert */
function alertNotice(title: string, message: string) {
  void useAppConfirm.getState().confirm({ title, message, messageAlign: "center", confirmText: "确定" });
}
export default function ChannelRoomManagementScreen() {
  const { roomId, onlineCount } = useLocalSearchParams<{ roomId: string; onlineCount?: string }>();
  const token = useAuthStore((state) => state.accessToken) ?? "";
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  // 背景卡片宽：面板左右内边距 16×2 + 卡片间距 16×2，一行三张（设计稿 375 屏卡片宽 109）
  const bgCardWidth = Math.floor((windowWidth - 32 - 32) / 3);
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
    if (sheet !== "blacklist") {
      return;
    }
    const timer = setTimeout(() => searchInputRef.current?.focus(), 350);
    return () => clearTimeout(timer);
  }, [sheet]);
  const [selection, setSelection] = useState("");
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  // 拉人列表搜索词（成员名称或 ID），及拉人分页游标（每页 30 条增量加载）
  const [pullSearch, setPullSearch] = useState("");
  const [visibleCount, setVisibleCount] = useState(30);
  // 拉入成功的成员（即时置灰反馈，后续以当前房间成员查询为准）
  const [pulledIds, setPulledIds] = useState<Set<string>>(new Set());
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
        setPulledIds((previous) => new Set(previous).add(String(operation.member.userId)));
        client.invalidateQueries({ queryKey: ["channel-room-members", roomId] });
        alertNotice("拉人成功", "成员已进入本房间");
      } else {
        alertNotice("拉入失败", "成员未能进入本房间，请刷新后重试");
      }
    });
    return () => {
      unsubscribe();
      pending.forEach((operation) => clearTimeout(operation.timer));
      pending.clear();
      early.clear();
    };
  }, [roomId, client]);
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
        alertNotice("拉人结果未确认", "未收到拉入结果，请刷新成员后核对");
      }, 60000);
      pendingMoves.current.set(result.token, { member, timer });
      const early = earlyResults.current.get(result.token);
      if (early !== undefined) {
        clearTimeout(timer);
        pendingMoves.current.delete(result.token);
        if (early) {
          setPulledIds((previous) => new Set(previous).add(String(member.userId)));
          client.invalidateQueries({ queryKey: ["channel-room-members", roomId] });
          alertNotice("拉人成功", "成员已进入本房间");
        } else {
          alertNotice("拉入失败", "成员未能进入本房间，请刷新后重试");
        }
      } else {
        alertNotice("已发起拉人", "正在等待入房结果");
      }
    } catch (error) {
      alertNotice("操作失败", error instanceof Error ? error.message : "请稍后重试");
    } finally {
      startingMove.current = false;
      earlyResults.current.clear();
      setBusy(false);
    }
  }, [busy, roomId, token, client]);
  const configQuery = useQuery({ queryKey: ["channel-room-config", roomId], queryFn: () => roomManagementApi.config(roomId, token), enabled: !!roomId });
  // 已上架背景主题：进页面即拉取（后台配置的远端背景，PC 端同源接口）——
  // 除背景弹层的候选外，「房间背景」行还要按它把已选主题 ID 翻译成主题名称展示
  const backgroundOptionsQuery = useQuery({ queryKey: ["channel-background-options"], queryFn: () => channelRoomApi.backgroundOptions(token), enabled: !!token });
  const blacklistQuery = useQuery({ queryKey: ["channel-blacklist", roomId, page], queryFn: () => roomManagementApi.blacklist(roomId, token, page), enabled: !!roomId && tab === 2 });
  // 拉人候选：同频道其他房间的本俱乐部成员（一次性全量），当前房间成员单独拉取标记「已拉入」
  const candidatesQuery = useQuery({ queryKey: ["channel-move-candidates", roomId], queryFn: () => roomManagementApi.candidates(roomId, token), enabled: !!roomId && tab === 3 });
  const roomMembersQuery = useQuery({ queryKey: ["channel-room-members", roomId], queryFn: () => channelRoomApi.members(String(roomId), token), enabled: !!roomId && tab === 3, staleTime: 15_000 });
  const refreshBlacklist = blacklistQuery.refetch;
  const refreshCandidates = candidatesQuery.refetch;
  const refreshRoomMembers = roomMembersQuery.refetch;
  useEffect(() => {
    let active = true;
    if (!roomId || !token) {
      return;
    }
    if (tab === 2) {
      refreshBlacklist();
    }
    if (tab === 3) {
      refreshCandidates();
      // 刷新成功后才清理此前的临时拉入标记；期间新完成的拉人仍保留。
      const previousPulledIds = new Set(pulledIds);
      refreshRoomMembers().then((result) => {
        if (active && !result.isError) {
          setPulledIds((current) => {
            const next = new Set(current);
            previousPulledIds.forEach((id) => next.delete(id));
            return next;
          });
        }
      });
    }
    return () => { active = false; };
    // 临时标记不作为依赖，避免拉人成功时再次触发整个标签刷新。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, roomId, token, refreshBlacklist, refreshCandidates, refreshRoomMembers]);
  const userSearch = useQuery({ queryKey: ["room-blacklist-user-search", draft.trim()], queryFn: () => clientAuthApi.getUserProfile(token, draft.trim()), enabled: sheet === "blacklist" && /^\d{6,12}$/.test(draft.trim()), retry: false });
  // 拉人基础行：当前房间成员（已拉入，置顶）+ 其他房间候选（排除融云滞后的本房成员与重复）
  const pullBaseRows = useMemo(() => {
    const members = roomMembersQuery.data ?? [];
    const inRoomIds = new Set(members.map((member) => String(member.userId)));
    const rows: { userId: string; nickname?: string; headImage?: string; pulled: boolean; roomId?: string; roomVersion?: string }[] = members.map((member) => ({
      userId: String(member.userId),
      nickname: member.nickname,
      headImage: member.headImage,
      pulled: true,
    }));
    const seen = new Set(inRoomIds);
    for (const member of candidatesQuery.data ?? []) {
      const userId = String(member.userId);
      if (seen.has(userId)) {
        continue;
      }
      seen.add(userId);
      rows.push({ userId, nickname: member.nickname, headImage: member.headImage, pulled: pulledIds.has(userId), roomId: member.roomId, roomVersion: member.roomVersion });
    }
    return rows;
  }, [roomMembersQuery.data, candidatesQuery.data, pulledIds]);
  // 名称/ID 前端模糊过滤（对齐 PC 端 ChannelRoomMovePanel：候选一次性拉取，搜索本地 contains 匹配，昵称忽略大小写）
  const pullRows = useMemo(() => {
    const query = pullSearch.trim().toLocaleLowerCase();
    if (!query) {
      return pullBaseRows;
    }
    return pullBaseRows.filter((row) => (row.nickname || "").toLocaleLowerCase().includes(query) || row.userId.includes(query));
  }, [pullBaseRows, pullSearch]);
  const visiblePullRows = pullRows.slice(0, visibleCount);
  const config = configQuery.data;
  // 「房间背景」行值：已选主题显示后台配置的主题名称（首次进入即展示；列表未就绪或主题已下架时回退「自定义」），未选显示「默认」
  const backgroundThemeName = useMemo(() => {
    if (!config?.room.backgroundThemeId) {
      return "默认";
    }
    return (backgroundOptionsQuery.data ?? []).find((option) => String(option.id) === String(config.room.backgroundThemeId))?.themeName || "自定义";
  }, [config?.room.backgroundThemeId, backgroundOptionsQuery.data]);
  function open(next: Sheet, value = "") { setPasswordError(""); if (next === "count") { setCountInitial(value); } setDraft(value); setSelection(value); setSheet(next); }
  async function run(action: () => Promise<unknown>, after?: () => void) {
    if (busy) { return; }
    setBusy(true);
    try { await action(); after?.(); } catch (error) { const message = error instanceof Error ? error.message : "请稍后重试"; if (sheet === "access" && selection === "PASSWORD" && message.includes("密码")) { setPasswordError(message); } else { alertNotice("操作失败", message); } } finally { setBusy(false); }
  }
  async function save(patch: object) {
    await run(() => roomManagementApi.save(roomId, token, patch), () => { setSheet(null); client.invalidateQueries({ queryKey: ["channel-room-config", roomId] }); });
  }
  // 背景卡片（设计稿 3308-144317）：缩略图 + 名称，选中态红色渐变描边（#FE1F4C→#FF1F69 自下而上）；
  // 「默认」卡预览用内置默认背景，主题卡用后台配置的移动端预览图
  function bgCard(value: string, label: string, source: number | { uri: string }) {
    const selected = selection === value;
    return (
      <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: selected }} accessibilityLabel={`房间背景 ${label}`} onPress={() => setSelection(value)} style={[styles.bgCard, { width: bgCardWidth }]}>
        <View style={[styles.bgPreview, selected && styles.bgPreviewSelected]}>
          {selected ? <LinearGradient colors={["#FF1F69", "#FE1F4C"]} style={styles.bgGradient} /> : null}
          <View style={styles.bgInset}><Image source={source} style={[styles.bgPreviewImage, styles.bgPreviewImageInner]} /></View>
        </View>
        <Text style={styles.bgCardLabel}>{label}</Text>
      </Pressable>
    );
  }
  function submit() {
    if (!config || !sheet) { return; }
    if (sheet === "name" || sheet === "capacity") {
      const error = validateRoomManagementInput(sheet, draft, config.roomCapacityMin, config.roomCapacityMax);
      if (error) { alertNotice("提示", error); return; }
    }
    // 人数上限只判人数（对齐服务端校验口径）：低于当前在房人数即本地拦截，不涉及麦位数量；
    // 进房页未带 onlineCount 时跳过本地拦截，由服务端按融云实时人数判断
    if (sheet === "capacity" && onlineCount != null && Number(draft) < Number(onlineCount)) {
      alertNotice("提示", "人数上限不能低于当前在房人数");
      return;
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
    // 背景保存走主题协议（对齐 PC 端）：「默认」恢复跟随平台默认主题，其余保存所选主题 ID；
    // 保存成功后 config 失效重取，房内成员由大厅 15s 房间刷新拉到新背景
    if (sheet === "background") { save(selection === BACKGROUND_DEFAULT ? { restoreDefaultBackground: true } : { backgroundThemeId: selection }); }
  }
  function row(label: string, value: string, onPress: () => void) { return <Pressable style={styles.row} onPress={onPress}><Text style={styles.label}>{label}</Text><Text numberOfLines={1} style={styles.value}>{value || "请选择"}</Text><ChevronRight16Regular color="#aaa" /></Pressable>; }
  function memberRow(member: RoomMember, action: string, onPress: () => void) { return <View style={styles.member}><UserAvatar userId={member.userId} source={member.headImage ? { uri: member.headImage } : require("../../../../assets/images/avatar_default.webp")} size={42} imageStyle={styles.avatar} /><View style={styles.grow}><Text style={styles.label}>{member.nickname || member.userId}</Text><Text style={styles.hint}>ID：{member.userId}</Text></View><Pressable style={[styles.memberButton, (action === "添加" || action === "拉入") && styles.memberButtonRed]} onPress={onPress} disabled={busy || action === "已发起"}><Text style={[styles.memberButtonText, (action === "添加" || action === "拉入") && styles.white]}>{action}</Text></Pressable></View>; }
  // 房间名称不展示字数文案，但代码仍限制 100 字；公告保持 120
  const maxLength = sheet === "name" ? 100 : sheet === "notice" ? 120 : sheet === "access" ? 8 : 12;
  // 房间背景走独立的预览图卡片网格，不进通用单选列表
  const choices = sheet === "access" ? [["PUBLIC", "公开房"], ["PASSWORD", "密码房"]] : sheet === "mode" ? [["FREE", "自由模式"], ["QUEUE", "麦序模式"]] : sheet === "count" && config ? Array.from({ length: config.micCountMax - config.micCountMin + 1 }, (_, i) => [String(i + config.micCountMin), String(i + config.micCountMin)]) : [];
  const countOptions = config ? Array.from({ length: Math.max(0, config.micCountMax - config.micCountMin + 1) }, (_, i) => config.micCountMin + i) : [];
  if (config?.room.micCount != null && !countOptions.includes(config.room.micCount)) { countOptions.unshift(config.room.micCount); }
  const title = ({ name: "房间名称", notice: "房间公告", access: "房间类型", capacity: "人数上限", mode: "上麦模式", count: "麦位数量", background: "房间背景", blacklist: "添加黑名单" } as const)[sheet || "name"];
  // 拉人列表（对齐设计稿 2981-118637：头像 42 + 昵称/ID 行 + 右侧拉入、已拉入；增量分页每页 30 条）
  const pullList = (
    <FlatList
      style={styles.memberList}
      data={visiblePullRows}
      keyExtractor={(item) => item.userId}
      onEndReachedThreshold={0.2}
      onEndReached={() => {
        if (visibleCount < pullRows.length) {
          setVisibleCount((count) => count + 30);
        }
      }}
      ListEmptyComponent={!candidatesQuery.isFetching && !roomMembersQuery.isFetching && !candidatesQuery.isError && !roomMembersQuery.isError ? <Text style={styles.hint}>{pullSearch.trim() && pullBaseRows.length ? "没有匹配的成员" : "暂无可拉入的成员"}</Text> : null}
      ListFooterComponent={visibleCount < pullRows.length ? <Text style={styles.hint} onPress={() => setVisibleCount((count) => count + 30)}>上拉加载更多</Text> : null}
      renderItem={({ item }) => (
        <View style={styles.pullRow}>
          <UserAvatar userId={item.userId} source={item.headImage ? { uri: item.headImage } : defaultAvatar} size={42} imageStyle={styles.pullAvatar} />
          <View style={styles.pullInfo}>
            <Text numberOfLines={1} style={styles.pullName}>{item.nickname || `用户${item.userId}`}</Text>
            <View style={styles.pullIdRow}>
              <Image source={memberIdIcon} style={styles.pullIdIcon} contentFit="contain" />
              <Text style={styles.pullIdText}>{item.userId}</Text>
            </View>
          </View>
          {item.pulled ? (
            <View style={styles.pullButton}>
              <Text style={[styles.pullButtonText, styles.pullButtonTextPulled]}>已拉入</Text>
            </View>
          ) : (
            <Pressable accessibilityRole="button" accessibilityLabel={`拉入 ${item.nickname || item.userId}`} disabled={busy} onPress={() => moveMember(item)} style={styles.pullButton}>
              <Text style={styles.pullButtonText}>拉入</Text>
            </Pressable>
          )}
        </View>
      )}
    />
  );
  return <View style={styles.screen}><View style={{ height: insets.top, backgroundColor: "white" }} /><View style={styles.header}><Pressable onPress={() => router.back()}><ChevronLeft24Regular color="#0D0D0F" /></Pressable><Text style={styles.headerTitle}>房间管理</Text><View style={{ width: 24 }} /></View><RoomManagementTabs tabs={tabItems} progress={pagerProgress} activeKey={String(tab)} onSelect={(item) => pagerRef.current?.setPage(Number(item.key))} />
    <AnimatedPagerView ref={pagerRef} onPageScroll={onPageScroll as unknown as NonNullable<React.ComponentProps<typeof PagerView>["onPageScroll"]>} style={styles.pager} initialPage={0} onPageSelected={(event) => setTab(event.nativeEvent.position)}>{tabs.map((name, index) => <View key={name} style={styles.pagerPage}>{configQuery.isLoading ? <ActivityIndicator style={{ marginTop: 30 }} /> : configQuery.error ? <Text onPress={() => configQuery.refetch()} style={styles.hint}>加载失败，点击重试</Text> : index < 2 && config ? <View style={styles.content}>{index === 0 ? <>{row("房间名称", config.room.roomName || "请输入", () => open("name", config.room.roomName || ""))}{row("房间公告", config.room.notice || "请输入", () => open("notice", config.room.notice || ""))}{row("房间类型", config.room.accessType === "PASSWORD" ? "密码房" : "公开房", () => { open("access", config.room.accessType || "PUBLIC"); setDraft(config.password || ""); })}{row("人数上限", String(config.room.capacity ?? ""), () => open("capacity", String(config.room.capacity ?? "")))}{row("房间背景", backgroundThemeName, () => open("background", config.room.backgroundThemeId || BACKGROUND_DEFAULT))}</> : <>{row("上麦模式", config.room.micMode === "QUEUE" ? "麦序模式" : "自由模式", () => open("mode", config.room.micMode || "FREE"))}{row("麦位数量", String(config.room.micCount ?? ""), () => open("count", String(config.room.micCount ?? config.micCountMin)))}</>}</View> : <View style={styles.list}><View style={styles.listPanel}>{/* 对齐设计稿 3308-144990：假搜索框 + 添加按钮同行，假框点击与添加按钮一致（拉起添加黑名单弹层） */}
{index === 2 ? <View style={styles.searchBar}><Pressable accessibilityRole="button" accessibilityLabel="添加黑名单" style={styles.search} onPress={() => open("blacklist")} hitSlop={4}><Search20Regular color="#CCCCCC" /><Text style={styles.fakeSearchPlaceholder}>输入用户 ID</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel="添加黑名单" style={styles.searchButton} onPress={() => open("blacklist")}><Text style={styles.white}>添加</Text></Pressable></View> : <View style={styles.searchBar}><View style={styles.search}><Search20Regular color="#CCCCCC" /><TextInput value={pullSearch} onChangeText={(value) => { setPullSearch(value); setVisibleCount(30); }} placeholder="搜索名称或ID" placeholderTextColor="#CCCCCC" style={styles.searchInput} /></View></View>}{index === 2 ? <><FlatList style={styles.memberList} data={blacklistQuery.data?.records ?? []} keyExtractor={(item) => String(item.id)} renderItem={({ item }) => memberRow(item, "移除", () => { if (item.id) { run(() => roomManagementApi.removeBlacklist(token, String(item.id)), () => { if ((blacklistQuery.data?.records.length ?? 0) === 1 && page > 1) { setPage(page - 1); } else { blacklistQuery.refetch(); } }); } })} ListFooterComponent={blacklistQuery.data && blacklistQuery.data.total > 20 ? <View style={styles.paging}><Text onPress={() => setPage(Math.max(1, page - 1))}>上一页</Text><Text>{page}</Text><Text onPress={() => { if (page * 20 < (blacklistQuery.data?.total ?? 0)) { setPage(page + 1); } }}>下一页</Text></View> : null} />{blacklistQuery.isFetching && <ActivityIndicator />}{blacklistQuery.isError && <Text style={styles.hint} onPress={() => blacklistQuery.refetch()}>黑名单加载失败，点击重试</Text>}</> : <>{pullList}{(candidatesQuery.isFetching || roomMembersQuery.isFetching) && <ActivityIndicator />}{(candidatesQuery.isError || roomMembersQuery.isError) && <Text style={styles.hint} onPress={() => { candidatesQuery.refetch(); roomMembersQuery.refetch(); }}>加载失败，点击重试</Text>}</>}</View><Text style={styles.listDescription}>{index === 2 ? "在频道内任一房间加入黑名单，该用户无法进入本俱乐部频道下的所有房间，并立即被移出当前房间。已创建的订单不受影响" : "拉人不需要对方同意：点「拉入」后该成员立即离开原房间并进入本房，原房间收到「已被房管拉走」提示"}</Text></View>}</View>)}</AnimatedPagerView>
    {/* 弹层高度统一为窗口的 68%：设置项内容区可滚（内容不足时顶对齐）、取消/完成固定在面板底部；添加黑名单自带结果列表滚动区，不做整块滚动。
        软键盘弹出时面板不上移（由 ChannelSheet 统一保证）：输入框都在面板上部，点面板空白处收起键盘后再点「完成」 */}
    <ChannelSheet visible={!!sheet} onClose={() => setSheet(null)} scrollable={sheet !== "blacklist"} contentStyle={[styles.sheet, sheet === "blacklist" && { paddingBottom: insets.bottom }]} footer={sheet !== "blacklist" && (
      // 底部操作区贴着面板底部；按钮下方间距 = 面板自身 paddingBottom 16 + 安全区 insets.bottom
      <View style={[styles.buttons, { paddingBottom: insets.bottom }]}><Pressable style={styles.cancel} onPress={() => setSheet(null)}><Text>取消</Text></Pressable><Pressable style={styles.confirm} disabled={busy} onPress={submit}><Text style={styles.white}>完成</Text></Pressable></View>
    )}><View style={styles.sheetHeader}><Text style={styles.sheetTitle}>{title}</Text><Pressable onPress={() => setSheet(null)}><Dismiss24Regular color="#656566" /></Pressable></View>{sheet === "count" && countOptions.length > 0 && <ChannelMicCountWheel values={countOptions} initial={Number(countInitial)} selected={Number(selection)} onChange={(value) => setSelection(String(value))} />}{sheet !== "count" && sheet !== "background" && choices.map(([value, label]) => <Pressable key={value} style={styles.choice} onPress={() => { setSelection(value); setPasswordError(""); }}><View style={styles.choiceText}><Text style={styles.choiceTitle}>{label}</Text>{sheet === "mode" && <Text style={styles.choiceDescription}>{value === "FREE" ? "成员点空麦位即可上麦，无需审批，麦位满后自动进入排麦队列，适合开放式聊天房" : "成员点麦位只加入排麦队列，语聊接待在麦位区「审批」同意后才上麦，队列可置顶 / 上移 / 移出。"}</Text>}{sheet === "access" && value === "PASSWORD" && <Text style={styles.choiceDescription}>房管/负责人进密码房免密，便于巡查与带房</Text>}</View><View accessibilityRole="radio" accessibilityState={{ checked: selection === value }} style={[styles.radio, selection === value && styles.radioSelected]}>{selection === value && <View style={styles.radioDot} />}</View></Pressable>)}{/* 房间背景选择（设计稿 3308-144317）：预览图卡片网格，选中态 2px 红色渐变描边（#FE1F4C→#FF1F69 自下而上）。
    候选 = 「默认」（恢复跟随平台默认）+ 后台已上架主题（远端拉取，对齐 PC 端 ChannelRoomSettings 的主题列表） */}
{sheet === "background" ? (backgroundOptionsQuery.isLoading ? <View style={styles.bgGrid}><ActivityIndicator /></View> : backgroundOptionsQuery.error ? <Text onPress={() => backgroundOptionsQuery.refetch()} style={styles.hint}>背景列表加载失败，点击重试</Text> : !(backgroundOptionsQuery.data ?? []).length ? <Text style={styles.hint}>暂无已上架背景，可先恢复默认</Text> : <View style={styles.bgGrid}>{bgCard(BACKGROUND_DEFAULT, "默认", defaultBackgroundPreview)}{(backgroundOptionsQuery.data ?? []).map((option) => bgCard(String(option.id), option.themeName, option.mobileImageUrl ? { uri: option.mobileImageUrl } : defaultBackgroundPreview))}</View>) : null}{(sheet === "name" || sheet === "notice" || sheet === "capacity") && <View style={styles.inputBox}><TextInput ref={formInputRef} value={draft} onChangeText={setDraft} placeholder={sheet === "capacity" ? `请输入人数（${config?.roomCapacityMin}-${config?.roomCapacityMax}）` : "请输入"} maxLength={maxLength} multiline={sheet === "notice" || sheet === "name"} keyboardType={sheet === "capacity" ? "number-pad" : "default"} style={[styles.input, sheet === "notice" && styles.noticeInput, sheet === "name" && styles.nameInput]} />{(sheet === "notice") && <Text style={[styles.counter, draft.length >= maxLength && styles.limit]}>{draft.length}/{maxLength}</Text>}</View>}{sheet === "access" && selection === "PASSWORD" && <View style={styles.passwordArea}><View style={[styles.passwordField, passwordError && styles.passwordFieldError]}><TextInput value={draft} onChangeText={(value) => { setDraft(value); setPasswordError(""); }} placeholder="请输入密码（4-8位字母或数字）" maxLength={8} secureTextEntry style={styles.passwordInput} />{draft.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel="清空密码" onPress={() => { setDraft(""); setPasswordError(""); }} hitSlop={8}><Dismiss24Regular width={18} height={18} color="#979799" /></Pressable>}</View>{passwordError ? <Text style={styles.passwordError}>{passwordError}</Text> : null}</View>}{sheet === "notice" && <Text style={styles.hint}>成员进房时公屏自动推送（仅进房者可见）</Text>}{sheet === "capacity" && <Text style={styles.hint}>当前在线 {onlineCount || "0"}/{config?.room.capacity ?? "--"} 人，人数上限不能低于当前在房人数</Text>}{sheet === "count" && <Text style={styles.hint}>麦位数量不能低于当前在麦人数；减少麦位时按原顺序重新排列，保留开闭麦状态</Text>}{sheet === "blacklist" && <><View style={[styles.search, { flex: 0 }]}><Search20Regular color="#CCCCCC" /><TextInput ref={searchInputRef} value={draft} onChangeText={setDraft} placeholder="输入用户 ID" placeholderTextColor="#CCCCCC" style={styles.searchInput} /></View><ScrollView keyboardShouldPersistTaps="handled" style={styles.results}>{(userSearch.data ? [userSearch.data] : []).map((user) => { const member = { userId: draft.trim(), nickname: user.nickname, headImage: user.headImage }; return <View key={member.userId}>{memberRow(member, "添加", () => run(() => roomManagementApi.addBlacklist(roomId, token, member.userId), () => { setSheet(null); setPage(1); client.invalidateQueries({ queryKey: ["channel-blacklist", roomId] }); }))}</View>; })}{userSearch.isFetching && <ActivityIndicator />}{userSearch.isError && <Text style={styles.hint}>未找到该用户或搜索失败，请检查 ID 后重试</Text>}</ScrollView></>}</ChannelSheet></View>;
}
const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: "#F5F6F7" }, pager: { flex: 1 }, pagerPage: { flex: 1 }, header: { height: 44, backgroundColor: "white", flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16 }, headerTitle: { fontSize: 16, fontWeight: "600", color: "#0D0D0F" }, tabBar: { flexGrow: 0, backgroundColor: "white" }, tabs: { paddingHorizontal: 16, gap: 24 }, tab: { height: 46, justifyContent: "center" }, tabText: { color: "#656566", fontSize: 14 }, activeTab: { color: "#0D0D0F", fontSize: 16, fontWeight: "600" }, underline: { position: "absolute", bottom: 0, alignSelf: "center", width: 12, height: 3, backgroundColor: "#FE1F4C" }, content: { marginTop: 8 }, row: { minHeight: 54, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", backgroundColor: "white", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#E9E9EB", gap: 4 }, label: { fontSize: 14, lineHeight: 22, color: "#0D0D0F", fontWeight: "500" }, value: { flex: 1, textAlign: "right", color: "#656566", fontSize: 14 }, list: { flex: 1, marginTop: 8 }, listPanel: { backgroundColor: "white", paddingHorizontal: 16, paddingVertical: 16, flexShrink: 1 }, memberList: { flexGrow: 0, flexShrink: 1 }, listDescription: { paddingHorizontal: 16, paddingVertical: 8, fontSize: 12, lineHeight: 18, color: "#979799" }, searchBar: { flexDirection: "row", alignItems: "center", gap: 12 }, search: { flex: 1, height: 36, backgroundColor: "#F7F7F7", borderRadius: 8, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 }, searchInput: { flex: 1, fontSize: 14, lineHeight: 22, color: "#0A0A0A", padding: 0 }, searchButton: { height: 36, paddingHorizontal: 16, borderRadius: 6, backgroundColor: "#FE1F4C", alignItems: "center", justifyContent: "center" }, fakeSearchPlaceholder: { fontSize: 14, lineHeight: 22, color: "#CCCCCC" }, results: { flex: 1, marginTop: 8 }, hint: { fontSize: 12, lineHeight: 18, color: "#979799", marginVertical: 8 }, action: { color: "#FE1F4C", fontSize: 14 }, memberButton: { borderWidth: 0.5, borderColor: "#CACACC", borderRadius: 15, paddingHorizontal: 12, paddingVertical: 4 }, memberButtonRed: { backgroundColor: "#FE1F4C", borderColor: "#FE1F4C" }, memberButtonText: { color: "#0D0D0F", fontSize: 12, lineHeight: 18, fontWeight: "500" }, member: { flexDirection: "row", alignItems: "center", paddingVertical: 12, gap: 12 }, avatar: { width: 42, height: 42, borderRadius: 21 }, grow: { flex: 1 }, paging: { flexDirection: "row", justifyContent: "space-around", padding: 12 }, pullRow: { flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 12 }, pullAvatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#F2F2F2" }, pullInfo: { flex: 1, minWidth: 0, gap: 2 }, pullName: { color: "#0A0A0A", fontSize: 14, lineHeight: 22, fontWeight: "500" }, pullIdRow: { flexDirection: "row", alignItems: "center", gap: 4 }, pullIdIcon: { width: 16, height: 16 }, pullIdText: { color: "#979799", fontSize: 12, lineHeight: 18 }, pullButton: { borderWidth: 0.5, borderColor: "#CACACC", borderRadius: 15, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: "#FFFFFF" }, pullButtonText: { color: "#0D0D0F", fontSize: 12, lineHeight: 18, fontWeight: "500" }, pullButtonTextPulled: { color: "#979799" }, sheet: { borderTopLeftRadius: 12, borderTopRightRadius: 12, paddingHorizontal: 16, paddingBottom: 16 }, sheetHeader: { height: 56, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, sheetTitle: { fontSize: 16, fontWeight: "500", color: "#0D0D0F" }, wheel: { height: 144, overflow: "hidden" }, wheelContent: { paddingVertical: 48 }, wheelSelection: { position: "absolute", left: 0, right: 0, top: 48, height: 48, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: "#E9E9EB" }, wheelItem: { height: 48, alignItems: "center", justifyContent: "center" }, wheelActive: { fontSize: 16, lineHeight: 24, fontWeight: "500", color: "#0D0D0F" }, wheelText: { fontSize: 12, lineHeight: 18, color: "#979799" }, choiceText: { flex: 1, gap: 4 }, choiceTitle: { fontSize: 14, lineHeight: 22, color: "#0D0D0F" }, choiceDescription: { fontSize: 12, lineHeight: 18, color: "#656566" }, radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: "#CCCCCC", alignItems: "center", justifyContent: "center" }, radioSelected: { borderColor: "#FE1F4C", backgroundColor: "#FE1F4C" }, radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "white" }, passwordBox: { paddingVertical: 12 }, passwordArea: { marginVertical: 8 }, passwordField: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: "#F5F6F7", borderRadius: 8, borderWidth: 0.5, borderColor: "transparent", flexDirection: "row", alignItems: "center", gap: 12 }, passwordFieldError: { borderColor: "#FF708D" }, passwordInput: { flex: 1, minHeight: 30, padding: 0, color: "#0D0D0F", fontSize: 14, lineHeight: 22 }, passwordError: { color: "#FF708D", fontSize: 12, lineHeight: 18, paddingTop: 8, paddingHorizontal: 4 }, buttonsBottom: { marginTop: "auto" }, choice: { paddingVertical: 16, gap: 16, minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#E9E9EB" }, inputBox: { backgroundColor: "#F5F6F7", borderRadius: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4, marginVertical: 8 }, input: { fontSize: 14, lineHeight: 22, padding: 0, minHeight: 22, color: "#0D0D0F" }, noticeInput: { minHeight: 72, textAlignVertical: "top" }, // 房间名称至少两行高（2 × 行高 22），100 字长名称可换行，文字顶对齐
nameInput: { minHeight: 44, textAlignVertical: "top" }, counter: { fontSize: 12, lineHeight: 18, color: "#979799", textAlign: "right", marginTop: 4 }, limit: { color: "#FE1F4C" }, buttons: { flexDirection: "row", gap: 12, paddingTop: 16 }, cancel: { flex: 1, alignItems: "center", height: 42, justifyContent: "center", borderRadius: 8, borderWidth: 1, borderColor: "#E9E9EB", backgroundColor: "white" }, confirm: { flex: 1, alignItems: "center", height: 42, justifyContent: "center", borderRadius: 8, backgroundColor: "#FE1F4C" }, primary: { alignItems: "center", height: 42, justifyContent: "center", borderRadius: 8, backgroundColor: "#FE1F4C" }, white: { color: "white", fontWeight: "500" }, bgGrid: { flexDirection: "row", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }, bgCard: { alignItems: "center", gap: 8 },
  // 背景缩略卡（对齐设计稿 3308-144317「镂空 padding」）：外框 11 圆角，缩略图四周恒定内缩 3px（radius 8），
  // 选中态只在容器边缘叠 2px 渐变环，环与缩略图之间的 3px 镂空透出面板白底
  bgPreview: { width: "100%", aspectRatio: 109 / 237, borderRadius: 11, overflow: "hidden" },
  // 选中态：容器内缩 2px，配合白色垫层遮出 2px 渐变环（渐变本体仍铺满容器）
  bgPreviewSelected: { padding: 2 },
  bgGradient: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  // 白色垫层：盖住渐变中部形成描边，自身再留 3px 内衬承托缩略图（面板白底，镂空观感与透出一致）
  bgInset: { flex: 1, borderRadius: 9, backgroundColor: "#FFF", padding: 3, overflow: "hidden" },
  bgPreviewImage: { width: "100%", height: "100%" }, bgPreviewImageInner: { borderRadius: 8 }, bgCardLabel: { color: "#0D0D0F", fontSize: 14, lineHeight: 22 } });
