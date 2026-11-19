import { Dismiss24Regular, Gift20Regular, ChevronRight16Regular } from "@fluentui/react-native-icons";
import { useQuery } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { randomUUID } from "expo-crypto";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, BackHandler, FlatList, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuthStore } from "@esports/auth";

import { MicOnIcon, MicToggleIcon } from "../components/MicToggleIcon";
import { MoreMenuIcon } from "../components/MoreMenuIcon";
import { ShareCircleIcon, MinimizeIcon } from "../components/NavbarIcons";
import { ChannelVoiceSettingsSheet } from "../components/ChannelVoiceSettingsSheet";
import { ChannelMoveInviteDialog } from "../components/ChannelMoveInviteDialog";
import { MemberProfileCard, type MemberProfileCardMember } from "../components/MemberProfileCard";
import { MemberMoveSheet, type MemberMoveTarget } from "../components/MemberMoveSheet";
import { RoomMemberListSheet } from "../components/RoomMemberListSheet";
import { useChannelMoveInvite } from "../hooks/use-channel-move-invite";
import { ChannelRoomListSheet } from "../components/ChannelRoomListSheet";
import { ChannelRoomPasswordDialog } from "../components/ChannelRoomPasswordDialog";
import { ChannelSeats } from "../components/ChannelSeats";
import { channelRoomApi, type ChannelRoom } from "../api/channel.api";
import { parseChannelPasswordRejection, type ChannelPasswordRejection } from "../channel-password";
import { buildChannelRoomInviteLink } from "../channel-invite";
import { subscribeRongCommands } from "@/features/message/rongcloud-im";
import { fetchClubDetail } from "@/features/home/api/home.api";
import { useChannelLobby } from "../use-channel-lobby";
import { ensureRecordingPermission } from "@/features/voice-room/voice-room-permission";
import type { VoiceRoomMessage } from "@/features/voice-room/voice-room.types";
import { RoomCommentPanel } from "@/shared/ui/RoomCommentPanel";
import { showToast, showSuccessToast } from "@/shared/ui/app-toast";
import { RoomOrderNoticeCard } from "../components/RoomOrderNoticeCard";
import { useAppConfirm } from "@/shared/ui/app-confirm";

// 胶囊/导航图标：设计稿切图（排队中与连麦管理共用麦克风图标，房间列表两个变体同图标已去重）
const dispatchIcon = require("../../../../assets/svgs/channel/capsule-dispatch.svg");
const micCapsuleIcon = require("../../../../assets/svgs/channel/capsule-queue.svg");
const roomListIcon = require("../../../../assets/svgs/channel/capsule-room-list.svg");
const navSettingsIcon = require("../../../../assets/svgs/channel/nav-settings.svg");

/** 底部胶囊按钮（设计稿 3308:141752：16 图标 + 12 Medium 白色文案，白 30% 描边圆角） */
function LobbyCapsule({ icon, label, accessibilityLabel, onPress }: { icon: number; label: string; accessibilityLabel: string; onPress?: () => void }) {
  return (
    <Pressable accessibilityLabel={accessibilityLabel} onPress={onPress} style={styles.capsule}>
      <Image source={icon} style={styles.capsuleIcon} contentFit="contain" />
      <Text style={styles.capsuleText}>{label}</Text>
    </Pressable>
  );
}

export default function ChannelLobbyScreen() {
  const insets = useSafeAreaInsets();
  const { clubId, channelId, roomId } = useLocalSearchParams<{ clubId?: string; channelId?: string; roomId?: string }>();
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.accessToken);
  // 顶部联盟圆形图标：复用俱乐部公开详情接口的 logoUrl
  const clubQuery = useQuery({
    queryKey: ["club", "detail", clubId],
    queryFn: ({ signal }) => fetchClubDetail(String(clubId), signal),
    enabled: Boolean(clubId),
  });
  const { room, mic, members, messages, orders, orderError, onlineCount, speaking, busy, error, permissions, operate, micOpen, setMicOpen, leave, switchRoom, sendMessage, sendImage, submitPassword, retry } = useChannelLobby(clubId, channelId, roomId);
  const [tab, setTab] = useState<"chat" | "orders">("chat");
  const [membersSheetVisible, setMembersSheetVisible] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  // 房间列表弹层：底部「房间列表」胶囊拉起，支持分组折叠浏览与切房
  const [roomListVisible, setRoomListVisible] = useState(false);
  // 点了房间列表里的普通房：列表收场后弹确认框，确认后才切房
  const [pendingRoom, setPendingRoom] = useState<ChannelRoom | null>(null);
  // 点了房间列表里的密码房：列表收场后弹输密框，密码校验通过才切房（3308-140560/140567/140574）
  const [passwordRoom, setPasswordRoom] = useState<ChannelRoom | null>(null);
  const [passwordDialogVisible, setPasswordDialogVisible] = useState(false);
  // 输密框取消竞态防护：校验请求在途中被取消时，用 ref 判定结果是否还有效
  const passwordRoomRef = useRef<ChannelRoom | null>(null);
  // 底部聊天面板：与语聊房一致，点击「聊聊」拉起；草稿由屏幕层持有，键盘收起面板卸载后不丢失
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentDraft, setCommentDraft] = useState("");
  // 语音设置面板：底部「更多」按钮拉起（音量/设备/降噪）
  const [voiceSettingsVisible, setVoiceSettingsVisible] = useState(false);
  // 成员信息卡：点击麦位头像/消息头像/发单通知弹居中弹窗
  const [profileMember, setProfileMember] = useState<MemberProfileCardMember | null>(null);
  // 在房人员弹层点了某成员：弹层收场后再弹成员信息卡（iOS 无法叠加两个原生 Modal）
  const [pendingMember, setPendingMember] = useState<MemberProfileCardMember | null>(null);
  // 移动人员弹层（成员卡「移动」入口）：成员卡收场后再挂，目标成员由 pendingMoveTarget 承接
  const [moveTarget, setMoveTarget] = useState<MemberMoveTarget | null>(null);
  const [pendingMoveTarget, setPendingMoveTarget] = useState<MemberMoveTarget | null>(null);
  // 被移动成员视角：订阅 CHANNEL_ROOM_MOVE_INVITATION 命令，本人邀请弹确认框，同意后带令牌切入目标房
  const { invite: moveInvite, busy: moveInviteBusy, accept: acceptMoveInvite, reject: rejectMoveInvite } = useChannelMoveInvite({ room, switchRoom });
  // 发起方（管理员）视角：移动邀请结果回执提示（对齐 PC 端 CHANNEL_ROOM_MOVE_INVITATION_RESULT 文案）
  const selfUserId = user?.id;
  useEffect(() => {
    if (!selfUserId) {
      return;
    }
    const unsubscribe = subscribeRongCommands((command) => {
      if (command.name !== "CHANNEL_ROOM_MOVE_INVITATION_RESULT") {
        return;
      }
      const move = command.data.move;
      if (!move || typeof move !== "object" || Array.isArray(move)) {
        return;
      }
      const data = move as Record<string, unknown>;
      if (String(data.operatorUserId) !== String(selfUserId)) {
        return;
      }
      if (command.data.success === true) {
        showToast("成员已实际进入目标房间");
      } else {
        showToast("成员移动未完成，请刷新成员后重试");
      }
    });
    return unsubscribe;
  }, [selfUserId]);
  const listRef = useRef<FlatList<VoiceRoomMessage>>(null);
  const nearBottom = useRef(true);
  const queueEntry = mic?.queue.find((item) => String(item.userId) === String(user?.id));
  // 管理角色（会长/语聊接待）：后端实时权限口径，与成员卡管理视角一致
  const isAdminRole = Boolean(permissions?.canManageRoom);
  // 排队人数：对齐 PC 端 currentQueueCount，取当前麦序队列整体长度
  const queueCount = mic?.queue.length ?? 0;
  const orderIds = new Set(messages.flatMap((message) => message.orderInviteId ? [message.orderInviteId] : []));
  const visibleOrders = orders.filter((order) => orderIds.has(String(order.inviteId)));

  const close = useCallback(async () => {
    try {
      await leave();
      router.back();
    } catch (cause) {
      Alert.alert("退出失败", cause instanceof Error ? cause.message : "请稍后重试");
    }
  }, [leave]);
  // 退出房间前二次确认：右上角关闭按钮容易误触，确认后才真正离开
  const requestClose = useCallback(async () => {
    const confirmed = await useAppConfirm.getState().confirm({
      title: "退出房间",
      message: "确定要退出当前语聊房吗？",
      messageAlign: "center",
      confirmText: "退出",
      cancelText: "取消",
    });
    if (confirmed) {
      close();
    }
  }, [close]);
  // 成员卡被重新拉起时丢弃待挂载的移动弹层目标：防止退场回调误开旧弹窗
  useEffect(() => {
    if (profileMember && pendingMoveTarget) {
      setPendingMoveTarget(null);
    }
  }, [profileMember, pendingMoveTarget]);
  // 最小化：与语聊房同交互——退栈回上一页，音频/IM 会话由全局 session 保持，
  // 悬浮胶囊 ChannelMiniBar 承接返回与退出
  const minimize = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)");
    }
  }, []);
  // 关闭聊天面板：面板内部随键盘收起自行回调，这里只负责状态复位。
  // useCallback 固定引用，避免面板键盘监听 effect 随父级渲染反复解绑重挂；
  // 须声明在返回键监听 effect 之前（编译期静态检查不允许先引用后声明）
  const closeComment = useCallback(() => {
    setCommentOpen(false);
  }, []);
  useFocusEffect(useCallback(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      if (commentOpen) {
        // 聊天面板展开时返回键先收面板，不能退出房间。本屏监听每次渲染重挂、
        // 恒排在 RN 返回键分发栈顶，面板自身的返回拦截到不了，必须在这里代为处理
        Keyboard.dismiss();
        closeComment();
        return true;
      }
      close();
      return true;
    });
    return () => listener.remove();
  }, [commentOpen, closeComment, close]));
  function pressSeat(seatNo: number) {
    operate({ type: "UP", seatNo });
  }
  // 点面板外部：先收键盘（触发面板内部键盘事件联动），再确定性关闭
  function dismissCommentFromOutside() {
    Keyboard.dismiss();
    closeComment();
  }

  // 麦克风开关（对齐 PC 端 ChannelAudioPanel.toggleMic）：开麦前先过权限流程，
  // 切换由大厅 setMicOpen 完成（本地 RTC + 在麦时服务端 MUTE 同步），并提示结果
  async function handleToggleMic() {
    const next = !micOpen;
    if (next) {
      const granted = await ensureRecordingPermission();
      if (!granted) {
        return;
      }
    }
    const switched = await setMicOpen(next);
    if (switched) {
      showToast(next ? "已开麦" : "已闭麦");
      return;
    }
    showToast("麦克风不可用，当前可以听到房间语音，请检查设备或权限");
  }

  // 点击房间列表里的房间（非当前房）：先收列表，普通房转确认框、密码房转输密框。
  // 会长/语聊接待进密码房后端免密（ChannelRoomAccessValidator.isManager，与 permissions.canManageRoom 同口径），
  // 故管理角色的密码房与普通房同走确认流程；若权限状态过期（中途被撤岗），后端仍会拦
  // 「请输入房间密码」，由进入流程的简易输密 UI 兜底
  function handleRoomPress(target: ChannelRoom) {
    setRoomListVisible(false);
    if (target.accessType === "PASSWORD" && !isAdminRole) {
      passwordRoomRef.current = target;
      setPasswordRoom(target);
      return;
    }
    setPendingRoom(target);
  }

  // 房间列表完全收场后挂下一个弹窗（iOS 无法叠加两个原生 Modal，必须等列表退场结束）
  function handleRoomListExited() {
    if (passwordRoom) {
      setPasswordDialogVisible(true);
      return;
    }
    if (pendingRoom) {
      confirmEnterRoom();
    }
  }

  // 在房人员弹层完全收场后弹成员信息卡（同房间列表的弹窗排队策略）
  function handleMembersSheetExited() {
    if (pendingMember) {
      setProfileMember(pendingMember);
      setPendingMember(null);
    }
  }

  // 成员卡点「移动」：先收成员卡，待其完全退场后再挂移动人员弹层（iOS 无法叠加两个原生 Modal）
  function handleMoveMember(target: MemberMoveTarget) {
    setProfileMember(null);
    setPendingMoveTarget(target);
  }

  // 成员信息卡完全收场后挂移动人员弹层
  function handleProfileCardExited() {
    if (pendingMoveTarget) {
      setMoveTarget(pendingMoveTarget);
      setPendingMoveTarget(null);
    }
  }

  // 普通房确认进入：确认后交给 switchRoom 切房
  async function confirmEnterRoom() {
    const target = pendingRoom;
    if (!target) {
      return;
    }
    const confirmed = await useAppConfirm.getState().confirm({
      title: "进入房间",
      message: `是否进入「${target.roomName || "该房间"}」？`,
      messageAlign: "center",
      confirmText: "进入",
      cancelText: "取消",
    });
    if (confirmed) {
      switchRoom(target);
    }
    setPendingRoom(null);
  }

  // 密码房输密框提交：preflight 校验密码，通过后带密码切房；失败返回结构化错误由弹窗内展示
  async function handleRoomPasswordSubmit(value: string): Promise<ChannelPasswordRejection | null> {
    const target = passwordRoom;
    if (!target || !token) {
      return null;
    }
    try {
      await channelRoomApi.preflight(String(target.id), randomUUID(), token, value);
    } catch (cause) {
      return parseChannelPasswordRejection(cause instanceof Error ? cause.message : "进入房间失败，请稍后重试");
    }
    // 校验请求在途中被取消（用户已关弹窗）：结果作废，不切房
    if (passwordRoomRef.current !== target) {
      return null;
    }
    passwordRoomRef.current = null;
    setPasswordDialogVisible(false);
    setPasswordRoom(null);
    switchRoom(target, value);
    return null;
  }

  // 分享频道大厅：邀请链接与 PC 端完全一致，复制到剪贴板后可粘贴到浏览器进入大厅
  async function handleShareLobby() {
    const roomId = room?.id;
    if (!roomId || !clubId) {
      return;
    }
    try {
      await Clipboard.setStringAsync(buildChannelRoomInviteLink(String(clubId), String(roomId)));
      showSuccessToast("分享链接已复制，去发给好友吧");
    } catch {
      showToast("分享失败，请重试");
    }
  }

  return (
    <View style={styles.screen}>
      <Image source={room?.backgroundUrl ? { uri: room.backgroundUrl } : require("../../../../assets/images/channel/lobby-background.png")} style={StyleSheet.absoluteFill} contentFit="fill" />
      <View style={[styles.header, { paddingTop: insets.top }]}>
        <View style={styles.roomTitle}>
          <Image source={clubQuery.data?.logoUrl ? { uri: clubQuery.data.logoUrl } : require("../../../../assets/images/channel/club-icon.png")} style={styles.clubIcon} contentFit="cover" />
          <View style={styles.titleText}>
            <View style={styles.titleRow}><Text style={styles.title} numberOfLines={1}>{room?.roomName || "派单大厅"}</Text><Text style={styles.visibility}>{room?.accessType === "PASSWORD" ? "密码" : "公开"}</Text></View>
            <Pressable accessibilityLabel="查看在房人员" onPress={() => setMembersSheetVisible(true)} style={styles.subtitle}>
              <Text style={styles.subtitleText}>{mic?.micMode === "QUEUE" ? "麦序模式" : "自由模式"}</Text>
              <View style={styles.subtitleDivider} />
              <Text style={styles.subtitleText}>{onlineCount == null ? "--" : onlineCount} 人在房</Text>
              <ChevronRight16Regular color="rgba(255,255,255,0.6)" />
            </Pressable>
          </View>
        </View>
        <View style={styles.navActions}>
          {/* 分享：复制频道大厅邀请链接到剪贴板（对齐 PC 端分享逻辑），提示带成功标志 */}
          <Pressable accessibilityLabel="分享房间" onPress={handleShareLobby} style={styles.navButton}><ShareCircleIcon size={24} color="#fff" /></Pressable>
          {/* 设置：管理角色（会长/语聊接待）可见，交互后续接房间设置面板，先占位 */}
          {isAdminRole ? <Pressable accessibilityLabel="房间设置" onPress={() => { if (room?.id) { router.push({ pathname: "/club/channel-room-management", params: { roomId: String(room.id), onlineCount: String(onlineCount ?? 0) } }); } }} style={styles.navButton}><Image source={navSettingsIcon} style={styles.navIcon} contentFit="contain" /></Pressable> : null}
          {/* 最小化：收起为悬浮胶囊，音频会话保持 */}
          <Pressable accessibilityLabel="最小化房间" onPress={minimize} style={styles.navButton}><MinimizeIcon size={24} color="#fff" /></Pressable>
          <Pressable accessibilityLabel="退出房间" onPress={requestClose} style={styles.navButton}><Dismiss24Regular color="#fff" /></Pressable>
        </View>
      </View>
      {busy ? <View style={styles.center}><ActivityIndicator color="#fff" /><Text style={styles.centerText}>正在连接房间…</Text></View> : !room ? (
        <View style={styles.center}><Text style={styles.centerText}>{error || "房间加载失败"}</Text>{error.includes("密码") ? <><TextInput value={passwordInput} onChangeText={setPasswordInput} placeholder="请输入房间密码" placeholderTextColor="#aaa" secureTextEntry style={styles.password} /><Pressable onPress={() => submitPassword(passwordInput)} hitSlop={{ top: 14, bottom: 14, left: 32, right: 32 }}><Text style={styles.retry}>确认</Text></Pressable></> : <Pressable onPress={retry}><Text style={styles.retry}>重试</Text></Pressable>}</View>
      ) : (
        <>
          <ScrollView style={styles.seatsScroll} contentContainerStyle={styles.seatsContent}>{mic ? <ChannelSeats state={mic} members={members} speaking={speaking} onSeatPress={pressSeat} onMemberPress={setProfileMember} /> : error ? <Pressable onPress={retry}><Text style={styles.retry}>麦位加载失败，点击重试</Text></Pressable> : <ActivityIndicator color="#fff" />}</ScrollView>
          <View style={styles.tabs}>
            <Pressable onPress={() => setTab("chat")} style={styles.tab}><Text style={[styles.tabText, tab === "chat" && styles.selected]}>消息</Text>{tab === "chat" ? <View style={styles.underline} /> : null}</Pressable>
            <Pressable onPress={() => setTab("orders")} style={styles.tab}><Text style={[styles.tabText, tab === "orders" && styles.selected]}>发单通知</Text>{tab === "orders" ? <View style={styles.underline} /> : null}</Pressable>
          </View>
          {tab === "chat" ? (
            <FlatList ref={listRef} onScroll={(event) => { const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent; nearBottom.current = contentSize.height - contentOffset.y - layoutMeasurement.height < 80; }} onContentSizeChange={() => { if (nearBottom.current) { listRef.current?.scrollToEnd({ animated: false }); } }} style={styles.messages} data={messages} keyExtractor={(item) => item.id} ListHeaderComponent={<><View style={styles.notice}><Text style={styles.noticeTitle}>系统消息</Text><Text style={styles.messageText}>遵守法律法规，做文明网友！</Text></View>{room.notice ? <View style={styles.notice}><Text style={styles.noticeTitle}>房间公告</Text><Text style={styles.messageText}>{room.notice}</Text></View> : null}</>} renderItem={({ item }) => <View style={styles.message}>{item.userId ? <Pressable accessibilityLabel="查看用户信息" onPress={() => setProfileMember({ userId: String(item.userId), nickname: item.nickname, avatar: item.avatar })}><Image source={item.avatar ? { uri: item.avatar } : require("../../../../assets/images/avatar_default.webp")} style={styles.messageAvatar} /></Pressable> : <Image source={item.avatar ? { uri: item.avatar } : require("../../../../assets/images/avatar_default.webp")} style={styles.messageAvatar} />}<View style={styles.messageBody}><Text style={styles.messageName}>{members.find((member) => member.userId === item.userId)?.roleName ? `${members.find((member) => member.userId === item.userId)?.roleName}  ` : ""}{item.nickname || (item.userId ? `用户${item.userId}` : "房间消息")}</Text><View style={styles.bubble}>{item.orderInviteId && orders.find((order) => String(order.inviteId) === item.orderInviteId) ? <RoomOrderNoticeCard invite={orders.find((order) => String(order.inviteId) === item.orderInviteId)!} /> : item.imageUrl ? <Image source={{ uri: item.imageUrl }} style={styles.messageImage} contentFit="cover" /> : <Text style={styles.messageText}>{item.text}</Text>}</View></View></View>} />
          ) : <FlatList style={styles.messages} data={visibleOrders} keyExtractor={(item) => String(item.inviteId)} ListEmptyComponent={<Text style={styles.empty}>暂无发单通知</Text>} renderItem={({ item }) => <View style={styles.notice}><Text style={styles.messageName}>{item.creatorNickname || "接待"}</Text><RoomOrderNoticeCard invite={item} /></View>} />}
          {error || (tab === "orders" && orderError) ? <Text style={styles.error}>{error || orderError}</Text> : null}
          <View style={styles.capsules}>
            {isAdminRole ? (
              <>
                <LobbyCapsule icon={dispatchIcon} label="代客派单" accessibilityLabel="代客派单" onPress={() => router.push({ pathname: "/club/channel-dispatch", params: { roomId: String(room.id) } })} />
                {/* 连麦管理：交互后续接连麦审批面板，先占位；人数为当前排队长度 */}
                <LobbyCapsule icon={micCapsuleIcon} label={`连麦管理 ${queueCount}`} accessibilityLabel="连麦管理" />
              </>
            ) : mic?.micMode === "QUEUE" && queueEntry ? (
              // 排队中：对齐 PC 端 queueVisible——麦序模式且本人在队列才展示，人数为队列整体长度
              <LobbyCapsule icon={micCapsuleIcon} label={`排队中 ${queueCount}`} accessibilityLabel="排队中" />
            ) : null}
            <LobbyCapsule icon={roomListIcon} label="房间列表" accessibilityLabel="打开房间列表" onPress={() => setRoomListVisible(true)} />
          </View>
          {/* 聊天面板展开时覆盖其余区域的点击捕获层：点外部收起键盘并关闭面板（与语聊房一致） */}
          {commentOpen ? <Pressable accessibilityLabel="关闭聊天面板" style={styles.commentBackdrop} onPress={dismissCommentFromOutside} /> : null}
          {commentOpen ? (
            <RoomCommentPanel
              bottomInset={insets.bottom}
              draft={commentDraft}
              onDraftChange={setCommentDraft}
              onSendText={sendMessage}
              onSendImage={sendImage}
              onClose={closeComment}
            />
          ) : (
            <View style={[styles.toolbar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
              <Pressable accessibilityLabel="打开聊天输入" style={styles.composer} onPress={() => setCommentOpen(true)}><Text style={styles.composerText}>聊聊</Text></Pressable><View style={styles.tool}><Gift20Regular color="#fff" /></View>
              {/* 麦克风开关：开麦红显（对齐 PC 端 active 配色），闭麦为带斜杠灰白图标 */}
            <Pressable accessibilityLabel={micOpen ? "关闭麦克风" : "打开麦克风"} style={styles.tool} onPress={handleToggleMic}>{micOpen ? <MicOnIcon size={20} /> : <MicToggleIcon size={20} color="#fff" />}</Pressable><Pressable accessibilityLabel="更多设置" style={styles.tool} onPress={() => setVoiceSettingsVisible(true)}><MoreMenuIcon size={20} color="#fff" /></Pressable>
              <Pressable style={styles.up} onPress={() => {
                const seat = mic?.seats.find((item) => String(item.userId) === String(user?.id));
                if (seat) { operate({ type: "DOWN", micId: seat.micId }); }
                else if (queueEntry?.state === "WAIT_CONFIRM") { operate({ type: "CONFIRM", entryId: queueEntry.entryId, offerId: queueEntry.offerId }); }
                else if (queueEntry) { operate({ type: "CANCEL", entryId: queueEntry.entryId }); }
                else { operate({ type: "UP" }); }
              }}><Text style={styles.upText}>{mic?.seats.some((item) => String(item.userId) === String(user?.id)) ? "下麦" : queueEntry?.state === "WAIT_CONFIRM" ? "确认上麦" : queueEntry ? "取消排队" : "上麦"}</Text></Pressable>
            </View>
          )}
          <RoomMemberListSheet
            visible={membersSheetVisible}
            roomId={room?.id ? String(room.id) : undefined}
            onlineCount={onlineCount}
            members={members}
            onMemberPress={(member) => {
              setMembersSheetVisible(false);
              setPendingMember({ userId: member.userId, nickname: member.nickname, avatar: member.headImage });
            }}
            onExited={handleMembersSheetExited}
            onClose={() => setMembersSheetVisible(false)}
          />
          <ChannelVoiceSettingsSheet visible={voiceSettingsVisible} onClose={() => setVoiceSettingsVisible(false)} />
        </>
      )}
      <MemberProfileCard
        member={profileMember}
        clubId={clubId}
        roomId={room?.id ? String(room.id) : undefined}
        roomVersion={room?.roomVersion}
        permissions={permissions}
        micState={mic}
        operate={operate}
        onMove={handleMoveMember}
        onExited={handleProfileCardExited}
        onClose={() => setProfileMember(null)}
      />
      {/* 移动人员弹层挂在根节点：房间对象切房过程中会短暂置空，挂在内层分支会随分支卸载丢弹层状态 */}
      <MemberMoveSheet
        visible={Boolean(moveTarget)}
        clubId={clubId}
        room={room ?? null}
        member={moveTarget}
        onClose={() => setMoveTarget(null)}
      />
      {/* 房间列表挂在根节点：切房过程中 room 会短暂置空，挂在内层分支会随分支卸载丢弹层状态 */}
      <ChannelRoomListSheet
        visible={roomListVisible}
        clubId={clubId}
        currentRoomId={room?.id ? String(room.id) : undefined}
        onEnterRoom={handleRoomPress}
        onClose={() => setRoomListVisible(false)}
        onExited={handleRoomListExited}
      />
      {/* 密码房输密弹窗挂在根节点：校验通过后带密码切房，密码错误/锁定在弹窗内展示（3308-140560/140567/140574） */}
      <ChannelRoomPasswordDialog
        visible={passwordDialogVisible}
        onSubmit={handleRoomPasswordSubmit}
        onClose={() => {
          passwordRoomRef.current = null;
          setPasswordDialogVisible(false);
          setPasswordRoom(null);
        }}
      />
      {/* 被移动成员确认弹窗挂在根节点：同意后带令牌切入目标房，拒绝原地不动（3329-22881） */}
      <ChannelMoveInviteDialog invite={moveInvite} busy={moveInviteBusy} onAccept={acceptMoveInvite} onReject={rejectMoveInvite} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#1D080C" },
  header: { height: undefined, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, minHeight: 44 },
  roomTitle: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 5 }, clubIcon: { width: 36, height: 36, borderRadius: 18 }, titleText: { flex: 1, minWidth: 0 }, titleRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  title: { color: "#fff", fontSize: 14, lineHeight: 22, fontWeight: "500", flexShrink: 1 }, visibility: { color: "#fff", borderColor: "#fff", borderWidth: 1, borderRadius: 3, paddingHorizontal: 4, fontSize: 10, lineHeight: 14 },
  subtitle: { flexDirection: "row", alignItems: "center", gap: 6 }, subtitleText: { color: "rgba(255,255,255,0.6)", fontSize: 11, lineHeight: 16 }, subtitleDivider: { width: 1, height: 8, backgroundColor: "rgba(255,255,255,0.2)" }, navActions: { flexDirection: "row", alignItems: "center" }, navButton: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 }, centerText: { color: "#fff" }, retry: { color: "#FE1F4C" },
  // paddingVertical 置 0 抵消 Android TextInput 自带纵向内边距，否则固定高 40 内内容区被挤压、placeholder 被裁切
  password: { width: 220, height: 40, paddingHorizontal: 12, paddingVertical: 0, textAlignVertical: "center", color: "#fff", fontSize: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.3)", borderRadius: 8 },
  seatsScroll: { flexGrow: 0, maxHeight: 260 }, seatsContent: { paddingTop: 16, paddingBottom: 16 },
  tabs: { flexDirection: "row", paddingHorizontal: 16, gap: 24 }, tab: { height: 32, alignItems: "center" }, tabText: { fontSize: 14, lineHeight: 22, color: "rgba(255,255,255,0.6)" }, selected: { color: "#fff", fontWeight: "500" }, underline: { position: "absolute", bottom: 0, width: 12, height: 3, borderRadius: 2, backgroundColor: "#FE1F4C" },
  messages: { flex: 1, marginHorizontal: 16, marginTop: 12 }, notice: { backgroundColor: "rgba(255,255,255,0.08)", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, marginBottom: 4 }, noticeTitle: { color: "#FF943D", fontSize: 12, lineHeight: 18, fontWeight: "500" }, messageText: { color: "#fff", fontSize: 14, lineHeight: 22 },
  message: { flexDirection: "row", gap: 8, paddingVertical: 6 }, messageAvatar: { width: 36, height: 36, borderRadius: 18 }, messageBody: { flex: 1, gap: 2 }, messageName: { color: "#fff", fontSize: 12, lineHeight: 18 }, bubble: { backgroundColor: "rgba(255,255,255,0.08)", borderRadius: 8, paddingVertical: 6, paddingHorizontal: 8 }, empty: { color: "rgba(255,255,255,0.6)", textAlign: "center", marginTop: 32 },
  messageImage: { width: 80, height: 73, borderRadius: 8 },
  error: { color: "#FF943D", paddingHorizontal: 16, fontSize: 12 }, capsules: { paddingHorizontal: 16, paddingVertical: 4, flexDirection: "row", gap: 8 }, capsule: { flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderColor: "rgba(255,255,255,0.3)", borderRadius: 20, paddingHorizontal: 8, paddingVertical: 4 }, capsuleIcon: { width: 16, height: 16 }, capsuleText: { color: "#fff", fontSize: 12, lineHeight: 18, fontWeight: "500" }, navIcon: { width: 24, height: 24 },
  commentBackdrop: StyleSheet.absoluteFill,
  toolbar: { paddingHorizontal: 16, paddingTop: 12, flexDirection: "row", alignItems: "center", gap: 8 }, composer: { flex: 1, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.08)", justifyContent: "center", paddingHorizontal: 12 }, composerText: { color: "#979799", fontSize: 14 }, tool: { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.08)", alignItems: "center", justifyContent: "center" }, up: { width: 72, height: 36, borderRadius: 18, backgroundColor: "#FE1F4C", alignItems: "center", justifyContent: "center" }, upText: { color: "#fff", fontSize: 12, fontWeight: "500" },
});
