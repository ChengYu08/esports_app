import { SessionUserAvatar as UserAvatar } from "@/shared/ui/SessionUserAvatar";
import { fetchClubDetail } from "@/features/home/api/home.api";
import { extractGroupIdFromPageUrl } from "@/features/home/page-config-link";
import { fetchDispatchActiveQuickMatch, fetchQuickMatchGames, publishQuickMatch, raiseQuickMatchPrice } from "@/features/match/api/match.api";
import { isQuickMatchActive, type MatchGame } from "@/features/match/api/match.types";
import { addSurcharge, isValidSurcharge } from "@/features/order/surcharge";
import { RoomOrderPaymentSheet } from "@/features/order/room-order-payment";
import { appendCachedVoiceChatMessage } from "@/features/voice-room/voice-room-message-cache";
import { useVoiceRoomSessionStore } from "@/features/voice-room/voice-room-session";
import { CachedImage } from "@/shared/ui/CachedImage";
import { showToast } from "@/shared/ui/app-toast";
import { useAppConfirm } from "@/shared/ui/app-confirm";
import { useAuthStore } from "@esports/auth";
import { Add24Regular, Checkmark16Regular, ChevronDown16Regular, Dismiss24Regular } from "@fluentui/react-native-icons";
import { useQuery } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { Image } from "expo-image";
import { router, useLocalSearchParams, useNavigation } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import PagerView from "react-native-pager-view";
import Animated, { useEvent, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { roomOrderApi, type DispatchDraft, type DispatchMember, type DispatchService } from "../api/room-order.api";
import { ChannelMatchForm, type ChannelMatchValue } from "../components/ChannelMatchForm";
import { ChannelSheet } from "../components/ChannelSheet";
import { DispatchSkeleton } from "../components/DispatchSkeleton";
import { DispatchSurchargeField } from "../components/DispatchSurchargeField";
import { DispatchStepper } from "../components/DispatchStepper";
import { RoomManagementTabs } from "../components/RoomManagementTabs";
import { checkDispatchPreview, resolveDispatchResult, type PendingDispatch } from "../dispatch-draft";

// 导航栏「派单记录」图标：设计稿 3080:136299 切图（工单样式，fluent 的 DocumentBulletList 圆点列表造型不符）
const navDispatchIcon = require("../../../../assets/svgs/channel/nav-dispatch.svg");

type Card = { key: string; member?: DispatchMember; service?: DispatchService; quantity: number; surchargeDraft: string };
type Option = { label: string; value: string; disabled?: boolean; avatar?: string | null };
type Picker = { title: string; options: Option[]; selected?: string; choose: (value: string) => void; loading?: boolean } | null;
const newCard = (): Card => ({ key: randomUUID(), quantity: 1, surchargeDraft: "" });
const dispatchTabs = [
  { key: "match", label: "非指定派单" },
  { key: "designated", label: "指定大神下单" },
];
const AnimatedPagerView = Animated.createAnimatedComponent(PagerView);
/** 页内统一警告提示：App 公共确认弹框的单按钮形态（确定），替代无样式的系统 Alert */
function alertNotice(title: string, message: string) {
  void useAppConfirm.getState().confirm({ title, message, messageAlign: "center", confirmText: "确定" });
}
/** 需要根据提示结果继续动作时使用：等待用户点「确定」后返回 */
function alertNoticeAsync(title: string, message: string) {
  return useAppConfirm.getState().confirm({ title, message, messageAlign: "center", confirmText: "确定" });
}

/** 备注输入框滚到键盘上方后额外留的间距 */
const REMARK_KEYBOARD_GAP = 16;

/**
 * 备注键盘适配（对齐 MatchPublishScreen 的 ensureRemarkAboveKeyboard）：
 * 键盘弹出且备注聚焦时，测量备注在窗口中的位置，不够高就滚动 ScrollView 把它顶到键盘上方。
 * 每个表单页各持一份（两个 pager 页并存，只有聚焦备注的页会真正滚动）。
 */
function useRemarkAboveKeyboard(keyboardVisible: boolean) {
  const scrollRef = useRef<ScrollView>(null);
  const scrollAreaRef = useRef<View>(null);
  const remarkRef = useRef<View>(null);
  const scrollOffsetRef = useRef(0);
  const remarkFocusedRef = useRef(false);
  const ensureRemarkAboveKeyboard = useCallback(() => {
    const scrollView = scrollRef.current;
    const scrollArea = scrollAreaRef.current;
    const remarkField = remarkRef.current;
    if (!scrollView || !scrollArea || !remarkField) { return; }
    scrollArea.measureInWindow((_sx, scrollY, _sw, scrollHeight) => {
      remarkField.measureInWindow((_x, y, _width, height) => {
        const delta = y + height - (scrollY + scrollHeight) + REMARK_KEYBOARD_GAP;
        if (delta <= 0) { return; }
        scrollView.scrollTo({ y: Math.max(0, scrollOffsetRef.current + delta), animated: true });
      });
    });
  }, []);
  useEffect(() => {
    if (!keyboardVisible || !remarkFocusedRef.current) { return; }
    const timer = setTimeout(ensureRemarkAboveKeyboard, Platform.OS === "android" ? 64 : 32);
    return () => clearTimeout(timer);
  }, [keyboardVisible, ensureRemarkAboveKeyboard]);
  return {
    scrollRef,
    scrollAreaRef,
    remarkRef,
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => { scrollOffsetRef.current = event.nativeEvent.contentOffset.y; },
    onRemarkFocus: () => { remarkFocusedRef.current = true; },
    onRemarkBlur: () => { remarkFocusedRef.current = false; },
  };
}

/** 非指定派单表单的独立状态（与指定大神下单互不共享） */
type MatchFormState = { buyer?: DispatchMember; game: string; match: ChannelMatchValue | null; remark: string; surchargeDraft: string };
/** 指定大神下单表单的独立状态 */
type DesignatedFormState = { buyer?: DispatchMember; game: string; cards: Card[]; remark: string };

export default function ChannelDispatchScreen() {
  const { roomId } = useLocalSearchParams<{ roomId: string }>();
  const token = useAuthStore((s) => s.accessToken) ?? "";
  const navigation = useNavigation();
  const allowLeave = useRef(false);
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<"match" | "designated">("match");
  const pagerRef = useRef<PagerView>(null);
  const pagerProgress = useSharedValue(0);
  const onPageScroll = useEvent<{ eventName: string; position: number; offset: number }>((event) => {
    "worklet";
    if (event.eventName.endsWith("onPageScroll")) {
      pagerProgress.value = event.position + event.offset;
    }
  }, ["onPageScroll"]);
  const [picker, setPicker] = useState<Picker>(null);
  const companionPickerRequest = useRef(0);
  useEffect(() => () => { companionPickerRequest.current += 1; }, []);
  function closePicker() {
    companionPickerRequest.current += 1;
    setPicker(null);
  }
  const [createdPaymentId, setCreatedPaymentId] = useState<string | null>(null);
  // 协议默认勾选（对齐 PC 端 RoomOrderCreateModal agreed = ref(true)）
  const [agreed, setAgreed] = useState(true);
  const [busy, setBusy] = useState(false);
  const submitLock = useRef(false);
  const [pending, setPending] = useState<PendingDispatch | null>(null);
  // 下单须知查看中：防重复点击（对齐 PC 端 OrderNoticePrompt 的 noticeLoading）
  const [noticeLoading, setNoticeLoading] = useState(false);
  // 软键盘可见性：弹出期间隐藏底部按钮区（对齐 MatchPublishScreen），收起后恢复
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => { showSub.remove(); hideSub.remove(); };
  }, []);
  // 两个 tab 各自独立的表单状态
  const [matchForm, setMatchForm] = useState<MatchFormState>({ game: "", match: null, remark: "", surchargeDraft: "" });
  const [designatedForm, setDesignatedForm] = useState<DesignatedFormState>({ game: "", cards: [newCard()], remark: "" });
  useEffect(() => navigation.addListener("beforeRemove", (event) => {
    if ((busy || pending) && !allowLeave.current) {
      event.preventDefault();
      alertNotice("结果待确认", "请保持页面并重试原请求");
    }
  }), [navigation, busy, pending]);
  const context = useQuery({ queryKey: ["dispatch-context", roomId], queryFn: () => roomOrderApi.context(roomId, token), enabled: !!roomId && !!token });
  const members = (kind: "buyers" | "companions") => ({ queryKey: ["dispatch", kind, roomId], queryFn: async () => { let cursor: string | undefined; const all: DispatchMember[] = []; do { const page = await roomOrderApi.members(roomId, token, kind, cursor); all.push(...page.items); cursor = page.nextCursor || undefined; } while (cursor); return all; }, enabled: !!roomId && !!token });
  const buyers = useQuery({ ...members("buyers"), refetchInterval: pending || busy ? false : 15000 });
  const companions = useQuery(members("companions"));
  const games = useQuery({ queryKey: ["dispatch-games", context.data?.clubId], queryFn: () => fetchQuickMatchGames(token, undefined, context.data?.clubId), enabled: !!context.data?.clubId && !!token });
  const disabled = !!pending || busy;
  // 引用必须稳定：ChannelMatchForm 的 useEffect 依赖 onChange，若每次渲染传新函数会造成「上报 → 更新 state → 重渲染 → 再上报」死循环
  const patchMatchForm = useCallback((patch: Partial<MatchFormState>) => {
    setMatchForm((old) => ({ ...old, ...patch }));
  }, []);
  const patchDesignatedForm = useCallback((patch: Partial<DesignatedFormState>) => {
    setDesignatedForm((old) => ({ ...old, ...patch }));
  }, []);
  function updateDesignatedCard(key: string, patch: Partial<Card>) {
    if (pending || busy) { return; }
    setDesignatedForm((old) => ({ ...old, cards: old.cards.map((card) => card.key === key ? { ...card, ...patch } : card) }));
  }
  function close() {
    if (busy || pending) { alertNotice("结果待确认", "请保持页面并重试原请求"); return; }
    router.back();
  }
  // 查看《下单须知》：与 PC 端 OrderNoticePrompt 同链路——俱乐部详情 orderNoticeUrl 解析 groupId，
  // 跳价目表同款页面配置查看页（标题传"下单须知"）；未配置/已失效时按 PC 文案提示
  async function openOrderNotice() {
    if (noticeLoading || busy) { return; }
    setNoticeLoading(true);
    try {
      const clubId = context.data?.clubId;
      if (!clubId) { alertNotice("提示", "暂未获取到下单须知，请稍后重试"); return; }
      const club = await fetchClubDetail(clubId);
      const groupId = extractGroupIdFromPageUrl(club.orderNoticeUrl);
      if (!groupId) { alertNotice("提示", "暂未获取到下单须知，请稍后重试"); return; }
      router.push({ pathname: "/club/price-list", params: { groupId, title: "下单须知" } });
    } catch {
      alertNotice("提示", "下单须知已失效，请稍后重试");
    } finally {
      setNoticeLoading(false);
    }
  }
  // 下单用户选择弹框：选中的用户写入当前所在 tab 的独立表单
  async function chooseBuyer() {
    companionPickerRequest.current += 1;
    const activeRoom = useVoiceRoomSessionStore.getState().activeRoom;
    const ownerId = useAuthStore.getState().user?.id;
    if (!activeRoom || activeRoom.roomId !== String(roomId) || !ownerId) {
      alertNotice("无法选择用户", "当前频道房间已变化，请返回房间后重试");
      return;
    }
    const result = await buyers.refetch({ cancelRefetch: true });
    const currentRoom = useVoiceRoomSessionStore.getState().activeRoom;
    if (currentRoom?.roomId !== activeRoom.roomId || currentRoom?.roomVersion !== activeRoom.roomVersion || useAuthStore.getState().user?.id !== ownerId || useAuthStore.getState().accessToken !== token) {
      return;
    }
    if (result.isError || !result.data) {
      alertNotice("加载失败", "获取房间用户失败，请重试");
      return;
    }
    const latestBuyers = result.data;
    const selectedIds = new Set<string>();
    const selectedBuyer = tab === "match" ? matchForm.buyer : designatedForm.buyer;
    if (selectedBuyer) {
      selectedIds.add(String(selectedBuyer.userId));
    }
    if (tab === "designated") {
      designatedForm.cards.forEach((item) => {
        if (item.member) {
          selectedIds.add(String(item.member.userId));
        }
      });
    }
    setPicker({
      title: "选择用户",
      selected: (tab === "match" ? matchForm.buyer : designatedForm.buyer)?.userId,
      options: latestBuyers.filter((m) => !selectedIds.has(String(m.userId))).map((m) => ({ label: `${m.nickname}（${m.userId}）`, value: m.userId, disabled: !m.canOrder, avatar: m.avatar })),
      choose: (id) => {
        const member = latestBuyers.find((m) => m.userId === id);
        if (tab === "match") { patchMatchForm({ buyer: member }); } else { patchDesignatedForm({ buyer: member }); }
      },
    });
  }
  // 指定派单只展示当前游戏有可售服务的陪玩，逐批读取目录以限制并发。
  async function chooseCompanion(card: Card) {
    const gameId = designatedForm.game;
    if (!gameId) {
      alertNotice("提示", "请先选择游戏");
      return;
    }
    const activeRoom = useVoiceRoomSessionStore.getState().activeRoom;
    const ownerId = useAuthStore.getState().user?.id;
    if (!activeRoom || activeRoom.roomId !== String(roomId) || !ownerId) {
      alertNotice("无法选择陪玩", "当前频道房间已变化，请返回房间后重试");
      return;
    }
    const requestId = ++companionPickerRequest.current;
    const isCurrent = () => {
      const currentRoom = useVoiceRoomSessionStore.getState().activeRoom;
      return companionPickerRequest.current === requestId
        && useAuthStore.getState().accessToken === token
        && useAuthStore.getState().user?.id === ownerId
        && currentRoom?.roomId === activeRoom.roomId
        && currentRoom?.roomVersion === activeRoom.roomVersion;
    };
    setPicker({ title: "选择用户", selected: card.member?.userId, options: [], loading: true, choose: () => {} });
    try {
      const result = await companions.refetch({ cancelRefetch: true });
      if (!isCurrent()) {
        return;
      }
      if (result.isError || !result.data) {
        throw new Error("获取陪玩列表失败，请重试");
      }
      const selectedIds = new Set(designatedForm.cards.flatMap((item) => item.key !== card.key && item.member ? [String(item.member.userId)] : []));
      if (designatedForm.buyer) {
        selectedIds.add(String(designatedForm.buyer.userId));
      }
      const candidates = result.data.filter((member) => !selectedIds.has(String(member.userId)));
      const eligible: DispatchMember[] = [];
      for (let start = 0; start < candidates.length; start += 6) {
        const batch = candidates.slice(start, start + 6);
        const loaded = await Promise.all(batch.map(async (member) => ({ member, items: (await roomOrderApi.catalog(roomId, member.userId, token)).items })));
        if (!isCurrent()) {
          return;
        }
        eligible.push(...loaded.filter(({ items }) => items.some((item) => String(item.gameId) === gameId)).map(({ member }) => member));
      }
      if (!isCurrent()) {
        return;
      }
      if (eligible.length === 0) {
        closePicker();
        alertNotice("提示", "该游戏下暂无可指定的陪玩，请换其他游戏");
        return;
      }
      setPicker({
        title: "选择用户",
        selected: card.member?.userId,
        options: eligible.map((member) => ({ label: `${member.nickname}（${member.userId}）`, value: member.userId, disabled: !member.canOrder, avatar: member.avatar })),
        choose: (id) => {
          if (id !== card.member?.userId) {
            updateDesignatedCard(card.key, { member: eligible.find((member) => member.userId === id), service: undefined, surchargeDraft: "" });
          }
        },
      });
    } catch (error) {
      if (!isCurrent()) {
        return;
      }
      closePicker();
      alertNotice("加载失败", error instanceof Error ? error.message : "获取陪玩列表失败，请重试");
    }
  }
  async function chooseService(card: Card) {
    companionPickerRequest.current += 1;
    if (!card.member || !designatedForm.game) { alertNotice("提示", "请先选择游戏和陪玩"); return; }
    try {
      const result = await roomOrderApi.catalog(roomId, card.member.userId, token);
      // 模式选项左侧展示当前游戏的圆形图标（否则是空的头像兜底灰圆）
      const gameIcon = games.data?.find((item) => item.id === designatedForm.game)?.iconUrl ?? null;
      const options = result.items.filter((item) => String(item.gameId) === designatedForm.game);
      setPicker({ title: "选择模式", selected: card.service?.companionServiceId, options: options.map((item) => ({ label: `${item.displayName}  ${item.unitPrice}星钻/${item.unitName}`, value: item.companionServiceId, avatar: gameIcon })), choose: (id) => updateDesignatedCard(card.key, { service: options.find((item) => item.companionServiceId === id), quantity: 1 }) });
    } catch (error) { alertNotice("加载失败", error instanceof Error ? error.message : "请重试"); }
  }
  // 游戏下拉选择：两个 tab 共用一个弹层；切游戏保留原语义——非指定派单清空模式配置、指定下单清空各卡服务
  function chooseGame() {
    companionPickerRequest.current += 1;
    if (disabled) { return; }
    const activeGame = (tab === "match" ? matchForm.game : designatedForm.game) || undefined;
    setPicker({
      title: "选择游戏",
      selected: activeGame,
      options: (games.data ?? []).map((item) => ({ label: item.name, value: item.id, avatar: item.iconUrl ?? null })),
      choose: (id) => {
        if (id === activeGame) { return; }
        // 指定下单切游戏同时清空已选陪玩：陪玩候选已按游戏技能过滤，旧陪玩未必有新游戏的技能，残留会让订单卡无法选到服务
        if (tab === "match") { patchMatchForm({ game: id, match: null }); } else { patchDesignatedForm({ game: id, cards: designatedForm.cards.map((card) => ({ ...card, member: undefined, service: undefined, surchargeDraft: "" })) }); }
      },
    });
  }
  const activeForm = tab === "match" ? matchForm : designatedForm;
  const surchargeValid = tab === "match"
    ? isValidSurcharge(matchForm.surchargeDraft, true)
    : designatedForm.cards.every((card) => isValidSurcharge(card.surchargeDraft, true));
  const valid = surchargeValid && !!context.data?.canDispatch
    && !!activeForm.buyer
    && !!buyers.data?.some((member) => member.userId === activeForm.buyer!.userId && member.canOrder)
    && !!activeForm.game
    && agreed
    && (tab === "match" ? !!matchForm.match : designatedForm.cards.every((card) => card.member && card.service && card.quantity > 0));
  async function submit() {
    if (submitLock.current) {
      return;
    }
    if (!surchargeValid && !pending) {
      alertNotice("加价金额有误", "加价须为10～100万钻石，最多两位小数");
      return;
    }
    if (!valid && !pending) { alertNotice("提示", "信息缺失，请检查必填项"); return; }
    const submitOwner = useAuthStore.getState().user?.id;
    const submitRoom = useVoiceRoomSessionStore.getState().activeRoom;
    const sessionValid = () => {
      const current = useVoiceRoomSessionStore.getState().activeRoom;
      return Boolean(submitOwner && submitRoom && submitRoom.roomType === "CHANNEL" && submitRoom.roomId === String(roomId) && useAuthStore.getState().accessToken === token && useAuthStore.getState().user?.id === submitOwner && current?.roomId === submitRoom.roomId && current?.roomVersion === submitRoom.roomVersion);
    };
    if (!sessionValid()) { alertNotice("无法派单", "当前频道房间已变化，请返回房间后重试"); return; }
    if (pending && (pending.ownerId !== String(submitOwner) || pending.draft.roomId !== String(roomId) || pending.roomVersion !== String(submitRoom?.roomVersion))) {
      alertNotice("结果待确认", "当前账号或房间已变化，请回到原房间确认派单结果");
      return;
    }
    submitLock.current = true;
    setBusy(true);
    let request = pending;
    try {
      if (tab === "match" && matchForm.match && matchForm.buyer && context.data) {
        const ownerId = useAuthStore.getState().user?.id;
        const activeRoom = useVoiceRoomSessionStore.getState().activeRoom;
        if (!ownerId || !activeRoom || activeRoom.roomId !== String(roomId) || activeRoom.roomType !== "CHANNEL") {
          alertNotice("无法派单", "当前频道房间已变化，请返回房间后重试");
          return;
        }
        // 只拦「当前这个老板」的进行中代发单：频道房不限制接待同时服务多个老板（后端仅个人房限制），
        // 且同一老板只允许一笔进行中需求（后端 checkPublishLimit 兜底），因此校验须带 buyerUserId
        const active = await fetchDispatchActiveQuickMatch(token, undefined, matchForm.buyer.userId);
        if (active && isQuickMatchActive(active)) {
          alertNotice("派单进行中", "当前用户有进行中的派单，请用户支付或取消后再进行派单");
          return;
        }
        const currentRoom = useVoiceRoomSessionStore.getState().activeRoom;
        if (useAuthStore.getState().accessToken !== token || useAuthStore.getState().user?.id !== ownerId || activeRoom?.roomId !== currentRoom?.roomId || activeRoom?.roomVersion !== currentRoom?.roomVersion) {
          return;
        }
        const published = await publishQuickMatch({ clubId: Number(context.data.clubId), buyerUserId: Number(matchForm.buyer.userId), roomId: Number(roomId), publishType: "RECEPTION", gameId: Number(matchForm.game), gameModeId: Number(matchForm.match.gameModeId), gameLevelId: Number(matchForm.match.gameLevelId), gameServiceId: Number(matchForm.match.gameServiceId), genderRequirement: matchForm.match.genderRequirement, quantity: matchForm.match.quantity, needVoice: false, voiceRequirement: "NONE", companionPreference: matchForm.match.companionPreference, remark: matchForm.remark.trim() || undefined }, token);
        let surchargeConfirmed = true;
        const surcharge = Number(matchForm.surchargeDraft);
        if (surcharge > 0 && sessionValid()) {
          try {
            await raiseQuickMatchPrice(published.requestNo, surcharge, randomUUID(), token);
          } catch {
            surchargeConfirmed = false;
          }
        }
        const nextRoom = useVoiceRoomSessionStore.getState().activeRoom;
        if (useAuthStore.getState().accessToken !== token || useAuthStore.getState().user?.id !== ownerId || activeRoom?.roomId !== nextRoom?.roomId || activeRoom?.roomVersion !== nextRoom?.roomVersion) {
          return;
        }
        if (published.inviteId && nextRoom?.rongChatroomId) {
          const user = useAuthStore.getState().user;
          appendCachedVoiceChatMessage(nextRoom.rongChatroomId, { id: `room-order-created:${published.inviteId}`, userId: String(ownerId), nickname: user?.nickname, avatar: user?.headImage, text: "代客下单邀请", orderInviteId: String(published.inviteId), kind: "chat", sentAt: Date.now() });
        }
        // 代客派单发布成功：不进匹配页，关页回频道房间（进度可从派单中心/房间通知卡查看）
        allowLeave.current = true;
        if (!surchargeConfirmed) {
          showToast("派单已发布，加价结果未确认，请核对累计金额");
          router.replace({ pathname: "/match/matching/[requestNo]", params: { requestNo: published.requestNo } });
          return;
        }
        showToast(surcharge > 0 ? "派单发布并加价成功" : "派单发布成功");
        router.back();
        return;
      }
      if (!request) {
        const draft: DispatchDraft = { roomId, buyerUserId: designatedForm.buyer!.userId, items: designatedForm.cards.map((card) => ({ clientItemId: randomUUID(), companionUserId: card.member!.userId, companionServiceId: card.service!.companionServiceId, quantity: card.quantity, surchargeAmount: card.surchargeDraft ? Number(card.surchargeDraft) : undefined, serviceHours: 1, urgent: 0, rankRequirement: "UNLIMITED" })), remark: designatedForm.remark.trim(), rankRequirement: "UNLIMITED" };
        const quote = await roomOrderApi.preview(draft, token);
        if (!sessionValid()) { return; }
        const error = checkDispatchPreview(quote);
        if (error) { alertNotice("无法创建订单", error); return; }
        request = { requestId: randomUUID(), draft, quoteToken: quote.quoteToken, ownerId: String(submitOwner), roomVersion: String(submitRoom?.roomVersion) };
        setPending(request);
      }
      const response = await roomOrderApi.create(request.requestId, request.quoteToken, request.draft, token);
      if (!sessionValid()) {
        return;
      }
      const result = resolveDispatchResult(response);
      if (result.done) {
        const user = useAuthStore.getState().user;
        const activeRoom = useVoiceRoomSessionStore.getState().activeRoom;
        const inviteId = response.result?.invite?.inviteId;
        if (inviteId && user?.id && sessionValid() && activeRoom?.roomId === String(roomId) && activeRoom.rongChatroomId) {
          appendCachedVoiceChatMessage(activeRoom.rongChatroomId, { id: `room-order-created:${inviteId}`, userId: String(user.id), nickname: user.nickname, avatar: user.headImage, text: "代客下单邀请", orderInviteId: String(inviteId), kind: "chat", sentAt: Date.now() });
        }
        setPending(null); allowLeave.current = true;
        if (inviteId && String(request.draft.buyerUserId) === String(user?.id)) {
          setCreatedPaymentId(String(inviteId));
        } else {
          { const confirmed = await alertNoticeAsync("提示", result.message); if (confirmed) { router.back(); } }
        }
      }
      else { if (!result.retry) { setPending(null); } alertNotice("提示", result.message); }
    } catch (error) {
      alertNotice("请求失败", `${error instanceof Error ? error.message : "请重试"}${request ? "，请使用原请求重试" : ""}`);
    } finally {
      submitLock.current = false;
      setBusy(false);
    }
  }
  return <View style={styles.screen}>
    {/* 沉浸式状态栏：与头部同色白底 */}
    <View style={{ height: insets.top, backgroundColor: "white" }} />
    <View style={styles.header}><Pressable onPress={close} hitSlop={12}><Text style={styles.back}>‹</Text></Pressable><Text style={styles.title}>代客下单</Text><Pressable accessibilityRole="button" accessibilityLabel="派单记录" disabled={disabled} hitSlop={8} onPress={() => router.push("/club/channel-dispatch-records")}><Image source={navDispatchIcon} style={styles.navIcon} contentFit="contain" /></Pressable></View>
    {context.isLoading ? <DispatchSkeleton /> : context.error || !context.data?.canDispatch ? <Text style={styles.error}>无法获取派单权限，请返回重试</Text> : <>
      <RoomManagementTabs tabs={dispatchTabs} progress={pagerProgress} activeKey={tab} onSelect={(item) => { if (pending || busy) { return; } setTab(item.key as "match" | "designated"); pagerRef.current?.setPage(item.key === "designated" ? 1 : 0); }} />
      {/* 键盘弹出时整块上抬（iOS padding / Android height，对齐 MatchPublishScreen）；按钮区弹出期间隐藏 */}
      <KeyboardAvoidingView style={styles.pager} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <AnimatedPagerView ref={pagerRef} onPageScroll={onPageScroll as unknown as NonNullable<React.ComponentProps<typeof PagerView>["onPageScroll"]>} style={styles.pager} initialPage={0} onPageSelected={(event) => setTab(event.nativeEvent.position === 1 ? "designated" : "match")}>
        <View style={styles.pagerPage}>
          <MatchFormPage
            form={matchForm}
            patch={patchMatchForm}
            games={games.data ?? []}
            disabled={disabled}
            keyboardVisible={keyboardVisible}
            clubId={context.data.clubId}
            token={token}
            onSelectBuyer={chooseBuyer}
            onOpenGamePicker={chooseGame}
          />
        </View>
        <View style={styles.pagerPage}>
          <DesignatedFormPage
            form={designatedForm}
            patch={patchDesignatedForm}
            games={games.data ?? []}
            disabled={disabled}
            keyboardVisible={keyboardVisible}
            maxQuantityPerItem={context.data.maxQuantityPerItem}
            maxItems={context.data.maxItems}
            onSelectBuyer={chooseBuyer}
            onOpenGamePicker={chooseGame}
            onPickCompanion={chooseCompanion}
            onPickService={chooseService}
            onUpdateCard={updateDesignatedCard}
            onRemoveCard={(key) => { if (!disabled) { patchDesignatedForm({ cards: designatedForm.cards.filter((card) => card.key !== key) }); } }}
            onAddCard={() => {
              if (disabled) { return; }
              // 上限时按钮已置灰不可点，这里仅兜底并发竞态，不再弹提示
              if (designatedForm.cards.length >= Math.min(5, context.data.maxItems || 5)) { return; }
              patchDesignatedForm({ cards: [...designatedForm.cards, newCard()] });
            }}
          />
        </View>
      </AnimatedPagerView>
      {keyboardVisible ? null : <View style={[styles.bottom, { paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.agreement}>
          <Pressable onPress={() => { if (!pending && !busy) { setAgreed(!agreed); } }} hitSlop={8}>
            {agreed ? <View style={styles.checkboxChecked}><Checkmark16Regular color="white" width={12} height={12} /></View> : <View style={styles.checkbox} />}
          </Pressable>
          {/* 单条 Text 内嵌链接：链接自动继承正文字号行高（一致），空格保留 PC 端文案间隔；内层链接 onPress 优先于外层文字。
              文案与 PC 端代客下单（OrderNoticePrompt）逐字对齐，《下单须知》展示俱乐部配置的须知页 */}
          <Text style={styles.agreementText} onPress={() => { if (!pending && !busy) { setAgreed(!agreed); } }}>
            我已仔细阅读
            <Text style={styles.agreementLink} onPress={openOrderNotice}> 《下单须知》 </Text>
            并完全知悉、同意其规则
          </Text>
        </View>
        <View style={styles.footer}>
          <Pressable style={styles.cancel} onPress={close}><Text style={styles.cancelText}>取消</Text></Pressable>
          <Pressable style={[styles.submit, !valid && !pending && styles.muted]} onPress={submit} disabled={busy}><Text style={styles.white}>{busy ? "创建中…" : pending ? "重试创建" : "创建订单"}</Text></Pressable>
        </View>
      </View>}
      </KeyboardAvoidingView>
    </>}
    {createdPaymentId ? <RoomOrderPaymentSheet inviteId={createdPaymentId} onClose={() => { setCreatedPaymentId(null); router.back(); }} /> : null}
    <ChannelSheet visible={!!picker} onClose={closePicker} contentStyle={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
      <View style={styles.sheetHeader}><Text style={styles.sheetTitle}>{picker?.title}</Text><Pressable accessibilityLabel="关闭" onPress={closePicker} hitSlop={8}><Dismiss24Regular width={24} height={24} color="#656566" /></Pressable></View>
      <ScrollView style={{ flexShrink: 1 }}>{picker?.loading ? <View style={styles.pickerLoading}><ActivityIndicator color="#FE1F4C" /></View> : picker?.options.map((item) => <Pressable key={item.value} disabled={item.disabled} style={styles.option} onPress={() => { picker.choose(item.value); closePicker(); }}>
        {/* 用户行无头像时保留灰圆兜底；游戏/模式行仅在传了图标时展示（游戏图标-间距-名称） */}
        {item.avatar || picker.title === "选择用户" ? <View style={styles.optionAvatar}>{item.avatar ? <UserAvatar userId={picker.title === "选择用户" ? item.value : undefined} source={{ uri: item.avatar }} size={32} frameScale={1} imageStyle={styles.optionAvatarImage} /> : <View style={styles.optionAvatarFallback} />}</View> : null}
        <Text style={[styles.optionLabel, item.disabled && styles.disabled]} numberOfLines={1}>{item.label}</Text>
        <View style={[styles.radio, picker.selected === item.value && styles.radioSelected]}>{picker.selected === item.value ? <View style={styles.radioDot} /> : null}</View>
      </Pressable>)}</ScrollView>
    </ChannelSheet>
  </View>;
}

/** 字段标题列：标签 + 紧跟的红色必填星号（同基线、gap 2，避免星号被挤到第二行）；centered 用于与步进器等矮控件垂直居中；required 控制是否显示星号（备注等非必填项不显示） */
function FieldTitle({ label, centered, required = true }: { label: string; centered?: boolean; required?: boolean }) {
  return <View style={[styles.fieldTitle, centered && styles.fieldTitleCenter]}><Text style={styles.label}>{label}</Text>{required ? <Text style={styles.required}>*</Text> : null}</View>;
}

/** 下拉选择行：左侧 65 宽标题，右侧灰底选择框（可带头像）+ 下箭头 */
function FieldSelect({ label, value, avatar, userId, disabled, onPress }: { label: string; value?: string; avatar?: string | null; userId?: string | number; disabled: boolean; onPress: () => void }) {
  return <View style={styles.field}>
    <FieldTitle label={label} />
    <Pressable disabled={disabled} onPress={onPress} style={styles.select}>
      <View style={styles.selectMain}>
        {avatar ? <UserAvatar userId={userId} source={{ uri: avatar }} size={24} imageStyle={styles.selectAvatar} /> : null}
        <Text style={value ? styles.value : styles.placeholder} numberOfLines={1}>{value || "请选择"}</Text>
      </View>
      <ChevronDown16Regular color="#0D0D0F" width={16} height={16} />
    </Pressable>
  </View>;
}

/** 游戏选择：下拉选择行，选中项展示「游戏图标-间距-名称」，点击弹底部游戏列表（同下单用户交互） */
function GameField({ games, game, disabled, onOpen }: { games: MatchGame[]; game: string; disabled: boolean; onOpen: () => void }) {
  const selected = games.find((item) => item.id === game);
  return <View style={styles.field}>
    <FieldTitle label="游戏" />
    <Pressable disabled={disabled} onPress={onOpen} style={styles.select}>
      <View style={styles.selectMain}>
        {selected?.iconUrl ? <CachedImage source={{ uri: selected.iconUrl }} style={styles.selectGameIcon} /> : selected ? <View style={styles.selectGameIconFallback} /> : null}
        <Text style={selected ? styles.value : styles.placeholder} numberOfLines={1}>{selected?.name || "请选择"}</Text>
      </View>
      <ChevronDown16Regular color="#0D0D0F" width={16} height={16} />
    </Pressable>
  </View>;
}

/** 备注输入：标签（非必填，无星号）+ 灰底圆角输入框（外层 View 供键盘弹出时测量滚动位置） */
function RemarkField({ value, disabled, onChange, fieldRef, onFocus, onBlur }: { value: string; disabled: boolean; onChange: (value: string) => void; fieldRef?: React.Ref<View>; onFocus?: () => void; onBlur?: () => void }) {
  return <View ref={fieldRef} style={styles.field}>
    <FieldTitle label="备注" required={false} />
    <TextInput style={styles.remark} value={value} onChangeText={onChange} maxLength={50} placeholder="填写要求" placeholderTextColor="#CACACC" editable={!disabled} onFocus={onFocus} onBlur={onBlur} />
  </View>;
}

/** 非指定派单页：独立表单（下单用户 / 游戏 / 模式配置 / 备注） */
function MatchFormPage({ form, patch, games, disabled, keyboardVisible, clubId, token, onSelectBuyer, onOpenGamePicker }: {
  form: MatchFormState;
  patch: (patch: Partial<MatchFormState>) => void;
  games: MatchGame[];
  disabled: boolean;
  keyboardVisible: boolean;
  clubId: string;
  token: string;
  onSelectBuyer: () => void;
  onOpenGamePicker: () => void;
}) {
  const kb = useRemarkAboveKeyboard(keyboardVisible);
  // 引用稳定：避免 ChannelMatchForm 的 onChange effect 因函数新引用反复触发
  const onMatchChange = useCallback((match: ChannelMatchValue | null) => patch({ match }), [patch]);
  return <View ref={kb.scrollAreaRef} style={styles.page} collapsable={false}>
    <ScrollView style={styles.page} ref={kb.scrollRef} contentContainerStyle={[styles.content, keyboardVisible && styles.contentKeyboard]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" scrollEventThrottle={16} onScroll={kb.onScroll}>
      <View style={styles.card}>
        <FieldSelect userId={form.buyer?.userId} label="下单用户" value={form.buyer?.nickname} avatar={form.buyer?.avatar} disabled={disabled} onPress={onSelectBuyer} />
        <GameField games={games} game={form.game} disabled={disabled} onOpen={onOpenGamePicker} />
        <ChannelMatchForm key={form.game} clubId={clubId} gameId={form.game} token={token} disabled={disabled} onChange={onMatchChange}
          surchargeField={<DispatchSurchargeField value={form.surchargeDraft} unit="人" compact disabled={disabled} onChange={(surchargeDraft) => patch({ surchargeDraft })} />} />
        <RemarkField value={form.remark} disabled={disabled} onChange={(remark) => patch({ remark })} fieldRef={kb.remarkRef} onFocus={kb.onRemarkFocus} onBlur={kb.onRemarkBlur} />
      </View>
    </ScrollView>
  </View>;
}

/** 指定大神下单页：独立表单（下单用户 / 游戏 / 多张订单卡 / 备注） */
function DesignatedFormPage({ form, patch, games, disabled, keyboardVisible, maxQuantityPerItem, maxItems, onSelectBuyer, onOpenGamePicker, onPickCompanion, onPickService, onUpdateCard, onRemoveCard, onAddCard }: {
  form: DesignatedFormState;
  patch: (patch: Partial<DesignatedFormState>) => void;
  games: MatchGame[];
  disabled: boolean;
  keyboardVisible: boolean;
  maxQuantityPerItem: number;
  maxItems: number;
  onSelectBuyer: () => void;
  onOpenGamePicker: () => void;
  onPickCompanion: (card: Card) => void;
  onPickService: (card: Card) => void;
  onUpdateCard: (key: string, patch: Partial<Card>) => void;
  onRemoveCard: (key: string) => void;
  onAddCard: () => void;
}) {
  // 指定陪玩数量上限（与服务端 maxItems 一致）：超限后「增加派单大神」置灰不可点，不再依赖弹窗提示
  const atLimit = form.cards.length >= Math.min(5, maxItems || 5);
  const total = form.cards.every((card) => card.service && isValidSurcharge(card.surchargeDraft, true))
    ? addSurcharge(form.cards.reduce((sum, card) => sum + designatedCardTotal(card), 0), 0)
    : null;
  return <ScrollView style={styles.page} contentContainerStyle={[styles.content, keyboardVisible && styles.contentKeyboard]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
    {/* 设计稿结构：公共字段一张白卡，每个订单独立白卡，块间 8px 灰色间隔 */}
    <View style={styles.cardStack}>
      <View style={styles.card}>
        <FieldSelect userId={form.buyer?.userId} label="下单用户" value={form.buyer?.nickname} avatar={form.buyer?.avatar} disabled={disabled} onPress={onSelectBuyer} />
        <GameField games={games} game={form.game} disabled={disabled} onOpen={onOpenGamePicker} />
      </View>
      {form.cards.map((card, index) => <View key={card.key} style={styles.card}>
        <View style={styles.orderCardHeader}>
          <Text style={styles.orderCardTitle}>订单 {index + 1}</Text>
          <Pressable disabled={form.cards.length === 1 || disabled} onPress={() => onRemoveCard(card.key)} style={[styles.deleteButton, form.cards.length === 1 && styles.deleteButtonDisabled]}>
            <Text style={[styles.deleteText, form.cards.length === 1 && styles.deleteTextDisabled]}>删除</Text>
          </Pressable>
        </View>
        <View style={styles.orderDivider} />
        {/* 未选游戏时点击陪玩行直接提示「请先选择游戏」并阻止唤起选择框（chooseCompanion 内校验），不再静默置灰 */}
        <FieldSelect userId={card.member?.userId} label="陪玩" value={card.member?.nickname} avatar={card.member?.avatar} disabled={disabled} onPress={() => onPickCompanion(card)} />
        <FieldSelect label="模式" value={card.service?.displayName} disabled={disabled} onPress={() => onPickService(card)} />
        <View style={styles.fieldCenter}>
          <View style={styles.quantityColumn}>
            <FieldTitle label="数量" centered />
            <View style={styles.stepperRow}>
              <DispatchStepper value={card.quantity} max={card.service?.maxQuantity || maxQuantityPerItem || 24} disabled={disabled} onChange={(quantity) => onUpdateCard(card.key, { quantity })} />
              <Text style={styles.unit}>{card.service?.unitName || "小时"}</Text>
            </View>
          </View>
          <View style={styles.quantityColumn}>
            <DispatchSurchargeField value={card.surchargeDraft} unit="单" compact disabled={disabled || !card.service}
              onChange={(surchargeDraft) => onUpdateCard(card.key, { surchargeDraft })} />
          </View>
        </View>
        {card.service && isValidSurcharge(card.surchargeDraft, true) ? (
          <Text style={styles.unit}>小计 {designatedCardTotal(card)} 钻石</Text>
        ) : null}
      </View>)}
      {/* 设计稿 list/operation：通栏白色操作条（padding 12/16，图标 18 + 文字 14/500）；置灰态图标文字均为 #DEDEE0 且不可点 */}
      <Pressable style={styles.addBar} disabled={disabled || atLimit} onPress={onAddCard}>
        <Add24Regular color={atLimit ? "#DEDEE0" : "#0D0D0F"} width={18} height={18} />
        <Text style={[styles.addText, atLimit && styles.addTextDisabled]}>增加派单大神</Text>
      </Pressable>
      {total !== null ? <Text style={styles.unit}>合计 {total} 钻石</Text> : null}
    </View>
  </ScrollView>;
}

function designatedCardTotal(card: Card) {
  return addSurcharge(Number(card.service?.unitPrice ?? 0) * card.quantity, Number(card.surchargeDraft));
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F5F6F7" },
  pager: { flex: 1 },
  pagerPage: { flex: 1 },
  header: { height: 44, backgroundColor: "white", flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16 },
  navIcon: { width: 24, height: 24 },
  back: { fontSize: 32, color: "#0D0D0F" },
  title: { fontSize: 16, fontWeight: "600", color: "#0D0D0F" },
  page: { flex: 1 },
  // 与 tabs 之间留 8px 灰色间隔；底部默认留大块灰色区域（可滚动），键盘弹出时编辑备注有足够上滚余量
  content: { paddingTop: 8, paddingBottom: 150 },
  // 键盘弹出时额外增加底部空间，保证备注能停在软键盘之上
  contentKeyboard: { paddingBottom: 198 },
  // 一张连续白色表单卡：所有字段间距 16
  card: { backgroundColor: "white", padding: 16, gap: 16 },
  field: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  // 数量与加价共用一行，标题和控件分别对齐。
  fieldCenter: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  quantityColumn: { flex: 1, minWidth: 0, gap: 6 },
  fieldTitle: { width: 65, flexDirection: "row", alignItems: "center", gap: 2, paddingTop: 7 },
  fieldTitleCenter: { paddingTop: 0 },
  label: { fontSize: 12, lineHeight: 18, fontWeight: "500", color: "#656566" },
  required: { fontSize: 12, lineHeight: 18, fontWeight: "500", color: "#FE4267" },
  select: { flex: 1, minHeight: 32, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: "#F5F6F7", borderRadius: 4, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  selectMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6 },
  selectAvatar: { width: 24, height: 24, borderRadius: 12 },
  // 游戏下拉选中行图标：方圆角 24（沿用原胶囊内图标的尺寸与圆角）
  selectGameIcon: { width: 24, height: 24, borderRadius: 4 },
  selectGameIconFallback: { width: 24, height: 24, borderRadius: 4, backgroundColor: "#D9D9D9" },
  placeholder: { fontSize: 12, lineHeight: 18, color: "#CACACC" },
  value: { fontSize: 12, lineHeight: 18, color: "#0D0D0F", flexShrink: 1 },
  cardStack: { gap: 8 },
  orderCardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  orderCardTitle: { fontSize: 14, lineHeight: 22, fontWeight: "500", color: "#0A0A0A" },
  // 设计稿 Button/Small-30：白底描边小按钮，禁用态描边/文字变灰
  deleteButton: { height: 30, paddingHorizontal: 12, borderRadius: 6, borderWidth: 1, borderColor: "#E9E9EB", backgroundColor: "white", justifyContent: "center", alignItems: "center" },
  deleteButtonDisabled: { borderColor: "#E0E0E0" },
  deleteText: { fontSize: 14, lineHeight: 20, fontWeight: "500", color: "#656566" },
  deleteTextDisabled: { color: "#CCCCCC" },
  orderDivider: { height: 0.5, backgroundColor: "#E9E9EB" },
  disabled: { color: "#CACACC" },
  stepperRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 4 },
  unit: { fontSize: 12, lineHeight: 18, color: "#0A0A0A" },
  // 不用固定高度：Android 上固定 height 会把 lineHeight 裁掉，placeholder 顶到上边缘；用 minHeight + 上下 padding 撑出 32 高
  remark: { flex: 1, minHeight: 32, paddingVertical: 7, paddingHorizontal: 12, backgroundColor: "#F5F6F7", borderRadius: 8, fontSize: 12, lineHeight: 18, color: "#0A0A0A" },
  // 设计稿 list/operation：通栏白色操作条（padding 12/16，图标 18 + 文字 14/500），无独立圆角按钮造型
  addBar: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 12, paddingHorizontal: 16, backgroundColor: "white" },
  addText: { fontSize: 14, lineHeight: 22, fontWeight: "500", color: "#0D0D0F" },
  // 设计稿置灰态：图标文字统一 Gray-06-disable #DEDEE0
  addTextDisabled: { color: "#DEDEE0" },
  bottom: { backgroundColor: "white" },
  agreement: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 16, paddingVertical: 8 },
  // 设计稿 Checkbox/Small-16：圆形勾选框（16），选中红底白勾
  checkbox: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: "#CACACC" },
  checkboxChecked: { width: 16, height: 16, borderRadius: 8, backgroundColor: "#FE1F4C", alignItems: "center", justifyContent: "center" },
  agreementText: { fontSize: 12, lineHeight: 18, color: "#7F7F80" },
  // 嵌套在 agreementText 内：自动继承 12/18 字号行高，仅覆盖颜色
  agreementLink: { color: "#FE1F4C" },
  footer: { flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingTop: 8 },
  cancel: { width: 104, height: 42, borderRadius: 8, borderWidth: 1, borderColor: "#E9E9EB", backgroundColor: "white", justifyContent: "center", alignItems: "center" },
  cancelText: { fontSize: 14, lineHeight: 22, fontWeight: "500", color: "#0D0D0F" },
  submit: { flex: 1, height: 42, borderRadius: 8, backgroundColor: "#FE1F4C", alignItems: "center", justifyContent: "center" },
  muted: { opacity: 0.4 },
  white: { color: "white", fontSize: 14, lineHeight: 22, fontWeight: "500" },
  sheet: { padding: 16, borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  sheetHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
  sheetTitle: { fontSize: 16, lineHeight: 24, fontWeight: "600", color: "#0D0D0F" },
  option: { minHeight: 50, flexDirection: "row", alignItems: "center", gap: 8 },
  optionAvatar: { width: 32, height: 32, borderRadius: 16, overflow: "hidden" },
  optionAvatarImage: { width: 32, height: 32, borderRadius: 16 },
  optionAvatarFallback: { flex: 1, backgroundColor: "#D9D9D9" },
  optionLabel: { fontSize: 14, lineHeight: 22, color: "#0D0D0F", flex: 1 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: "#CACACC", alignItems: "center", justifyContent: "center" },
  radioSelected: { borderColor: "#FE1F4C" },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#FE1F4C" },
  // 陪玩目录过滤的加载态行
  pickerLoading: { paddingVertical: 40, alignItems: "center" },
  error: { padding: 16, color: "#FE1F4C" },
});
