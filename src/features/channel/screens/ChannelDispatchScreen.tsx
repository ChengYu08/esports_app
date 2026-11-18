import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fetchQuickMatchGames } from "@/features/match/api/match.api";
import { BottomSheet } from "@/shared/ui/BottomSheet";
import { roomOrderApi, type DispatchDraft, type DispatchMember, type DispatchService } from "../api/room-order.api";
import { checkDispatchPreview, resolveDispatchResult, type PendingDispatch } from "../dispatch-draft";

type Card = { key: string; member?: DispatchMember; service?: DispatchService; quantity: number };
type Picker = { title: string; options: { label: string; value: string; disabled?: boolean }[]; choose: (value: string) => void } | null;
const newCard = (): Card => ({ key: randomUUID(), quantity: 1 });
export default function ChannelDispatchScreen() {
  const { roomId } = useLocalSearchParams<{ roomId: string }>();
  const token = useAuthStore((s) => s.accessToken) ?? "";
  const insets = useSafeAreaInsets();
  const [buyer, setBuyer] = useState<DispatchMember>();
  const [game, setGame] = useState("");
  const [cards, setCards] = useState<Card[]>([newCard()]);
  const [picker, setPicker] = useState<Picker>(null);
  const [remark, setRemark] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingDispatch | null>(null);
  const context = useQuery({ queryKey: ["dispatch-context", roomId], queryFn: () => roomOrderApi.context(roomId, token), enabled: !!roomId && !!token });
  const buyers = useQuery({ queryKey: ["dispatch-buyers", roomId], queryFn: async () => { let cursor: string | undefined; const all: DispatchMember[] = []; do { const page = await roomOrderApi.members(roomId, token, "buyers", cursor); all.push(...page.items); cursor = page.nextCursor || undefined; } while (cursor); return all; }, enabled: !!roomId && !!token });
  const companions = useQuery({ queryKey: ["dispatch-companions", roomId], queryFn: async () => { let cursor: string | undefined; const all: DispatchMember[] = []; do { const page = await roomOrderApi.members(roomId, token, "companions", cursor); all.push(...page.items); cursor = page.nextCursor || undefined; } while (cursor); return all; }, enabled: !!roomId && !!token });
  const games = useQuery({ queryKey: ["dispatch-games", context.data?.clubId], queryFn: () => fetchQuickMatchGames(token, undefined, context.data?.clubId), enabled: !!context.data?.clubId });
  function update(key: string, patch: Partial<Card>) { if (pending) { return; } setCards((old) => old.map((card) => card.key === key ? { ...card, ...patch } : card)); }
  function chooseBuyer() { setPicker({ title: "选择用户", options: (buyers.data ?? []).map((m) => ({ label: `${m.nickname}（${m.userId}）`, value: m.userId, disabled: !m.canOrder })), choose: (id) => setBuyer(buyers.data?.find((m) => m.userId === id)) }); }
  function chooseCompanion(card: Card) { setPicker({ title: "选择陪玩", options: (companions.data ?? []).map((m) => ({ label: `${m.nickname}（${m.userId}）`, value: m.userId, disabled: !m.canOrder || cards.some((other) => other.key !== card.key && other.member?.userId === m.userId) })), choose: (id) => update(card.key, { member: companions.data?.find((m) => m.userId === id), service: undefined }) }); }
  async function chooseService(card: Card) {
    if (!card.member || !game) { Alert.alert("提示", "请先选择游戏和陪玩"); return; }
    try { const result = await roomOrderApi.catalog(roomId, card.member.userId, token); const options = result.items.filter((item) => String(item.gameId) === game); setPicker({ title: "选择模式", options: options.map((item) => ({ label: `${item.displayName}  ${item.unitPrice}星钻/${item.unitName}`, value: item.companionServiceId })), choose: (id) => update(card.key, { service: options.find((item) => item.companionServiceId === id), quantity: 1 }) }); } catch (error) { Alert.alert("加载失败", error instanceof Error ? error.message : "请重试"); }
  }
  const valid = !!context.data?.canDispatch && !!buyer && !!game && agreed && cards.every((card) => card.member && card.service && card.quantity > 0);
  async function submit() {
    if (busy) { return; }
    if (!valid && !pending) { Alert.alert("提示", "信息缺失，请检查必填项"); return; }
    setBusy(true);
    try {
      let request = pending;
      if (!request) {
        const draft: DispatchDraft = { roomId, buyerUserId: buyer!.userId, items: cards.map((card) => ({ clientItemId: randomUUID(), companionUserId: card.member!.userId, companionServiceId: card.service!.companionServiceId, quantity: card.quantity, serviceHours: 1, urgent: 0, rankRequirement: "UNLIMITED" })), remark: remark.trim(), rankRequirement: "UNLIMITED" };
        const quote = await roomOrderApi.preview(draft, token);
        const error = checkDispatchPreview(quote);
        if (error) { Alert.alert("无法创建订单", error); return; }
        request = { requestId: randomUUID(), draft, quoteToken: quote.quoteToken };
        setPending(request);
      }
      const result = resolveDispatchResult(await roomOrderApi.create(request.requestId, request.quoteToken, request.draft, token));
      if (result.done) { Alert.alert("提示", result.message, [{ text: "确定", onPress: () => router.back() }]); }
      else { if (!result.retry) { setPending(null); } Alert.alert("提示", result.message); }
    } catch (error) { Alert.alert("请求失败", `${error instanceof Error ? error.message : "请重试"}${pending ? "，请使用原请求重试" : ""}`); } finally { setBusy(false); }
  }
  function row(label: string, value: string, press: () => void) { return <Pressable style={styles.row} onPress={press} disabled={!!pending}><Text style={styles.label}>{label}</Text><Text style={styles.value}>{value || "请选择"} ›</Text></Pressable>; }
  return <View style={[styles.screen, { paddingTop: insets.top }]}><View style={styles.header}><Text onPress={() => { if (pending) { Alert.alert("结果待确认", "请保持页面并重试原请求"); return; } router.back(); }}>‹</Text><Text style={styles.title}>代客下单</Text><Text>　</Text></View>{context.isLoading ? <ActivityIndicator /> : context.error || !context.data?.canDispatch ? <Text style={styles.error}>无法获取派单权限，请返回重试</Text> : <><ScrollView contentContainerStyle={styles.content}>{row("下单用户", buyer?.nickname || "", chooseBuyer)}{row("游戏", games.data?.find((item) => item.id === game)?.name || "", () => setPicker({ title: "选择游戏", options: (games.data ?? []).map((item) => ({ label: item.name, value: item.id })), choose: (id) => { setGame(id); setCards((old) => old.map((item) => ({ ...item, service: undefined }))); } }))}<Text style={styles.section}>指定大神下单</Text>{cards.map((card, index) => <View style={styles.card} key={card.key}><View style={styles.row}><Text style={styles.label}>订单 {index + 1}</Text><Text onPress={() => { if (cards.length > 1 && !pending) { setCards((old) => old.filter((item) => item.key !== card.key)); } }} style={cards.length === 1 ? styles.disabled : styles.action}>删除</Text></View>{row("陪玩", card.member?.nickname || "", () => chooseCompanion(card))}{row("模式", card.service?.displayName || "", () => chooseService(card))}<View style={styles.row}><Text style={styles.label}>数量</Text><View style={styles.quantity}><Text onPress={() => update(card.key, { quantity: Math.max(1, card.quantity - 1) })}>－</Text><Text>{card.quantity} {card.service?.unitName || ""}</Text><Text onPress={() => update(card.key, { quantity: Math.min(card.service?.maxQuantity || context.data.maxQuantityPerItem || 24, card.quantity + 1) })}>＋</Text></View></View></View>)}<Text style={styles.action} onPress={() => { if (cards.length >= Math.min(5, context.data.maxItems || 5)) { Alert.alert("提示", "超过指定陪玩数量上限"); return; } if (!pending) { setCards((old) => [...old, newCard()]); } }}>＋ 增加派单大神</Text><TextInput value={remark} onChangeText={setRemark} maxLength={50} placeholder="填写要求" editable={!pending} style={styles.input} /><Text onPress={() => { if (!pending) { setAgreed(!agreed); } }}>{agreed ? "☑" : "☐"} 已阅读并同意下单须知</Text></ScrollView><View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}><Pressable style={styles.cancel} onPress={() => { if (pending) { Alert.alert("结果待确认", "请保持页面并重试原请求"); return; } router.back(); }}><Text>取消</Text></Pressable><Pressable style={[styles.submit, !valid && !pending && styles.muted]} onPress={submit} disabled={busy}><Text style={styles.white}>{busy ? "创建中…" : pending ? "重试创建" : "创建订单"}</Text></Pressable></View></>}<BottomSheet visible={!!picker} onClose={() => setPicker(null)} contentStyle={styles.sheet}><Text style={styles.title}>{picker?.title}</Text><ScrollView style={{ maxHeight: 450 }}>{picker?.options.map((item) => <Pressable key={item.value} disabled={item.disabled} style={styles.row} onPress={() => { picker.choose(item.value); setPicker(null); }}><Text style={item.disabled ? styles.disabled : styles.label}>{item.label}</Text></Pressable>)}</ScrollView></BottomSheet></View>;
}
const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: "white" }, header: { height: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16 }, title: { fontSize: 16, fontWeight: "600", color: "#0D0D0F" }, content: { padding: 16, gap: 12 }, row: { minHeight: 50, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }, label: { color: "#0D0D0F", fontSize: 14 }, value: { color: "#656566", fontSize: 14, flexShrink: 1 }, section: { fontSize: 16, fontWeight: "600", marginTop: 8 }, card: { paddingHorizontal: 12, backgroundColor: "#F5F6F7", borderRadius: 8 }, disabled: { color: "#ccc" }, action: { color: "#FE1F4C" }, quantity: { flexDirection: "row", gap: 20 }, input: { backgroundColor: "#F5F6F7", borderRadius: 8, padding: 12 }, footer: { flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingTop: 8 }, cancel: { flex: 1, height: 42, borderRadius: 8, borderWidth: 1, borderColor: "#E9E9EB", justifyContent: "center", alignItems: "center" }, submit: { flex: 1, height: 42, borderRadius: 8, backgroundColor: "#FE1F4C", alignItems: "center", justifyContent: "center" }, muted: { opacity: 0.4 }, white: { color: "white" }, sheet: { padding: 16, paddingBottom: 32, borderTopLeftRadius: 12, borderTopRightRadius: 12 }, error: { padding: 16, color: "#FE1F4C" } });
