import { Dismiss24Regular, Gift20Regular, ChevronRight16Regular } from "@fluentui/react-native-icons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, BackHandler, FlatList, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuthStore } from "@esports/auth";

import { MicToggleIcon } from "../components/MicToggleIcon";
import { MoreMenuIcon } from "../components/MoreMenuIcon";
import { ShareCircleIcon, MinimizeIcon } from "../components/NavbarIcons";
import { ChannelVoiceSettingsSheet } from "../components/ChannelVoiceSettingsSheet";
import { RoomMemberListSheet } from "../components/RoomMemberListSheet";
import { ChannelSeats } from "../components/ChannelSeats";
import { fetchClubDetail } from "@/features/home/api/home.api";
import { useChannelLobby } from "../use-channel-lobby";
import type { VoiceRoomMessage } from "@/features/voice-room/voice-room.types";
import { RoomCommentPanel } from "@/shared/ui/RoomCommentPanel";

export default function ChannelLobbyScreen() {
  const insets = useSafeAreaInsets();
  const { clubId, channelId } = useLocalSearchParams<{ clubId?: string; channelId?: string }>();
  const user = useAuthStore((state) => state.user);
  // 顶部联盟圆形图标：复用俱乐部公开详情接口的 logoUrl
  const clubQuery = useQuery({
    queryKey: ["club", "detail", clubId],
    queryFn: ({ signal }) => fetchClubDetail(String(clubId), signal),
    enabled: Boolean(clubId),
  });
  const { room, mic, members, messages, orders, orderError, onlineCount, speaking, busy, error, operate, leave, sendMessage, sendImage, submitPassword, retry } = useChannelLobby(clubId, channelId);
  const [tab, setTab] = useState<"chat" | "orders">("chat");
  const [membersSheetVisible, setMembersSheetVisible] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  // 底部聊天面板：与语聊房一致，点击「聊聊」拉起；草稿由屏幕层持有，键盘收起面板卸载后不丢失
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentDraft, setCommentDraft] = useState("");
  // 语音设置面板：底部「更多」按钮拉起（音量/设备/降噪）
  const [voiceSettingsVisible, setVoiceSettingsVisible] = useState(false);
  const listRef = useRef<FlatList<VoiceRoomMessage>>(null);
  const nearBottom = useRef(true);
  const queueEntry = mic?.queue.find((item) => String(item.userId) === String(user?.id));
  const orderIds = new Set(messages.flatMap((message) => message.orderInviteId ? [message.orderInviteId] : []));
  const visibleOrders = orders.filter((order) => orderIds.has(String(order.inviteId)));

  async function close() {
    try {
      await leave();
      router.back();
    } catch (cause) {
      Alert.alert("退出失败", cause instanceof Error ? cause.message : "请稍后重试");
    }
  }
  useEffect(() => {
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
  });
  function pressSeat(seatNo: number) {
    operate({ type: "UP", seatNo });
  }

  // 关闭聊天面板：面板内部随键盘收起自行回调，这里只负责状态复位。
  // useCallback 固定引用，避免面板键盘监听 effect 随父级渲染反复解绑重挂
  const closeComment = useCallback(() => {
    setCommentOpen(false);
  }, []);
  // 点面板外部：先收键盘（触发面板内部键盘事件联动），再确定性关闭
  function dismissCommentFromOutside() {
    Keyboard.dismiss();
    closeComment();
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
          {/* 分享：交互后续接分享面板，先占位 */}
          <Pressable accessibilityLabel="分享房间" style={styles.navButton}><ShareCircleIcon size={24} color="#fff" /></Pressable>
          {/* 最小化：交互后续接收起为迷你播放条，先占位 */}
          <Pressable accessibilityLabel="最小化房间" style={styles.navButton}><MinimizeIcon size={24} color="#fff" /></Pressable>
          <Pressable accessibilityLabel="退出房间" onPress={close} style={styles.navButton}><Dismiss24Regular color="#fff" /></Pressable>
        </View>
      </View>
      {busy ? <View style={styles.center}><ActivityIndicator color="#fff" /><Text style={styles.centerText}>正在连接房间…</Text></View> : !room ? (
        <View style={styles.center}><Text style={styles.centerText}>{error || "房间加载失败"}</Text>{error.includes("密码") ? <><TextInput value={passwordInput} onChangeText={setPasswordInput} placeholder="请输入房间密码" placeholderTextColor="#aaa" secureTextEntry style={styles.password} /><Pressable onPress={() => submitPassword(passwordInput)}><Text style={styles.retry}>确认</Text></Pressable></> : <Pressable onPress={retry}><Text style={styles.retry}>重试</Text></Pressable>}</View>
      ) : (
        <>
          <ScrollView style={styles.seatsScroll} contentContainerStyle={styles.seatsContent}>{mic ? <ChannelSeats state={mic} members={members} speaking={speaking} onSeatPress={pressSeat} /> : error ? <Pressable onPress={retry}><Text style={styles.retry}>麦位加载失败，点击重试</Text></Pressable> : <ActivityIndicator color="#fff" />}</ScrollView>
          <View style={styles.tabs}>
            <Pressable onPress={() => setTab("chat")} style={styles.tab}><Text style={[styles.tabText, tab === "chat" && styles.selected]}>消息</Text>{tab === "chat" ? <View style={styles.underline} /> : null}</Pressable>
            <Pressable onPress={() => setTab("orders")} style={styles.tab}><Text style={[styles.tabText, tab === "orders" && styles.selected]}>发单通知</Text>{tab === "orders" ? <View style={styles.underline} /> : null}</Pressable>
          </View>
          {tab === "chat" ? (
            <FlatList ref={listRef} onScroll={(event) => { const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent; nearBottom.current = contentSize.height - contentOffset.y - layoutMeasurement.height < 80; }} onContentSizeChange={() => { if (nearBottom.current) { listRef.current?.scrollToEnd({ animated: false }); } }} style={styles.messages} data={messages} keyExtractor={(item) => item.id} ListHeaderComponent={<><View style={styles.notice}><Text style={styles.noticeTitle}>系统消息</Text><Text style={styles.messageText}>遵守法律法规，做文明网友！</Text></View>{room.notice ? <View style={styles.notice}><Text style={styles.noticeTitle}>房间公告</Text><Text style={styles.messageText}>{room.notice}</Text></View> : null}</>} renderItem={({ item }) => <View style={styles.message}><Image source={item.avatar ? { uri: item.avatar } : require("../../../../assets/images/avatar_default.webp")} style={styles.messageAvatar} /><View style={styles.messageBody}><Text style={styles.messageName}>{members.find((member) => member.userId === item.userId)?.roleName ? `${members.find((member) => member.userId === item.userId)?.roleName}  ` : ""}{item.nickname || (item.userId ? `用户${item.userId}` : "房间消息")}</Text><View style={styles.bubble}>{item.imageUrl ? <Image source={{ uri: item.imageUrl }} style={styles.messageImage} contentFit="cover" /> : <Text style={styles.messageText}>{item.text}</Text>}</View></View></View>} />
          ) : <FlatList style={styles.messages} data={visibleOrders} keyExtractor={(item) => String(item.inviteId)} ListEmptyComponent={<Text style={styles.empty}>暂无发单通知</Text>} renderItem={({ item }) => <View style={styles.notice}><Text style={styles.noticeTitle}>发单通知</Text><Text style={styles.messageText}>{item.creatorNickname || "接待"} 向 {item.buyerNickname || "老板"} 发起订单</Text><Text style={styles.messageText}>订单金额：{item.totalAmount ?? "--"}</Text><Text style={styles.messageName}>{item.inviteStatus || ""}</Text></View>} />}
          {error || (tab === "orders" && orderError) ? <Text style={styles.error}>{error || orderError}</Text> : null}
          <View style={styles.capsules}>{mic?.micMode === "QUEUE" && queueEntry ? <Text style={styles.capsule}>排队中 {mic.queue.length}</Text> : null}<Text style={styles.capsule}>房间列表</Text></View>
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
              <Pressable accessibilityLabel="打开聊天输入" style={styles.composer} onPress={() => setCommentOpen(true)}><Text style={styles.composerText}>聊聊</Text></Pressable><View style={styles.tool}><Gift20Regular color="#fff" /></View><View style={styles.tool}><MicToggleIcon size={20} color="#fff" /></View><Pressable accessibilityLabel="更多设置" style={styles.tool} onPress={() => setVoiceSettingsVisible(true)}><MoreMenuIcon size={20} color="#fff" /></Pressable>
              <Pressable style={styles.up} onPress={() => {
                const seat = mic?.seats.find((item) => String(item.userId) === String(user?.id));
                if (seat) { operate({ type: "DOWN", micId: seat.micId }); }
                else if (queueEntry?.state === "WAIT_CONFIRM") { operate({ type: "CONFIRM", entryId: queueEntry.entryId, offerId: queueEntry.offerId }); }
                else if (queueEntry) { operate({ type: "CANCEL", entryId: queueEntry.entryId }); }
                else { operate({ type: "UP" }); }
              }}><Text style={styles.upText}>{mic?.seats.some((item) => String(item.userId) === String(user?.id)) ? "下麦" : queueEntry?.state === "WAIT_CONFIRM" ? "确认上麦" : queueEntry ? "取消排队" : "上麦"}</Text></Pressable>
            </View>
          )}
          <RoomMemberListSheet visible={membersSheetVisible} roomId={room?.id ? String(room.id) : undefined} onlineCount={onlineCount} members={members} onClose={() => setMembersSheetVisible(false)} />
          <ChannelVoiceSettingsSheet visible={voiceSettingsVisible} onClose={() => setVoiceSettingsVisible(false)} />
        </>
      )}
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
  password: { width: 220, height: 40, paddingHorizontal: 12, color: "#fff", borderWidth: 1, borderColor: "rgba(255,255,255,0.3)", borderRadius: 8 },
  seatsScroll: { flexGrow: 0, maxHeight: 260 }, seatsContent: { paddingTop: 16, paddingBottom: 16 },
  tabs: { flexDirection: "row", paddingHorizontal: 16, gap: 24 }, tab: { height: 32, alignItems: "center" }, tabText: { fontSize: 14, lineHeight: 22, color: "rgba(255,255,255,0.6)" }, selected: { color: "#fff", fontWeight: "500" }, underline: { position: "absolute", bottom: 0, width: 12, height: 3, borderRadius: 2, backgroundColor: "#FE1F4C" },
  messages: { flex: 1, marginHorizontal: 16, marginTop: 12 }, notice: { backgroundColor: "rgba(255,255,255,0.08)", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, marginBottom: 4 }, noticeTitle: { color: "#FF943D", fontSize: 12, lineHeight: 18, fontWeight: "500" }, messageText: { color: "#fff", fontSize: 14, lineHeight: 22 },
  message: { flexDirection: "row", gap: 8, paddingVertical: 6 }, messageAvatar: { width: 36, height: 36, borderRadius: 18 }, messageBody: { flex: 1, gap: 2 }, messageName: { color: "#fff", fontSize: 12, lineHeight: 18 }, bubble: { backgroundColor: "rgba(255,255,255,0.08)", borderRadius: 8, paddingVertical: 6, paddingHorizontal: 8 }, empty: { color: "rgba(255,255,255,0.6)", textAlign: "center", marginTop: 32 },
  messageImage: { width: 80, height: 73, borderRadius: 8 },
  error: { color: "#FF943D", paddingHorizontal: 16, fontSize: 12 }, capsules: { paddingHorizontal: 16, paddingVertical: 4, flexDirection: "row", gap: 8 }, capsule: { color: "#fff", borderWidth: 1, borderColor: "rgba(255,255,255,0.3)", borderRadius: 20, overflow: "hidden", paddingHorizontal: 8, paddingVertical: 4, fontSize: 12 },
  commentBackdrop: StyleSheet.absoluteFill,
  toolbar: { paddingHorizontal: 16, paddingTop: 12, flexDirection: "row", alignItems: "center", gap: 8 }, composer: { flex: 1, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.08)", justifyContent: "center", paddingHorizontal: 12 }, composerText: { color: "#979799", fontSize: 14 }, tool: { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.08)", alignItems: "center", justifyContent: "center" }, up: { width: 72, height: 36, borderRadius: 18, backgroundColor: "#FE1F4C", alignItems: "center", justifyContent: "center" }, upText: { color: "#fff", fontSize: 12, fontWeight: "500" },
});
