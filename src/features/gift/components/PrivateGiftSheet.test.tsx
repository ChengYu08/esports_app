import { createRequire } from "node:module";
import { createRef, useState, type ElementType, type ReactNode } from "react";
import { Keyboard, Platform, StyleSheet, type KeyboardEvent, type View } from "react-native";
import { AndroidSoftInputModes, KeyboardController } from "react-native-keyboard-controller";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AppPrompt } from "@/shared/ui/AppPrompt";
import { showToast } from "@/shared/ui/app-toast";
import type { GiftReceipt, PrivateGiftShop, RoomGiftOrder } from "../gift.api";
import type { PrivateGiftSheetHandle } from "./PrivateGiftSheet";

const { send, sendRoom, exchange, invalidateQueries, randomUUID, wallet, refetchShop, catalog, profile, preloadSvgaGift } = vi.hoisted(() => ({
  send: vi.fn(),
  sendRoom: vi.fn(),
  preloadSvgaGift: vi.fn(),
  exchange: vi.fn(),
  invalidateQueries: vi.fn(),
  randomUUID: vi.fn(() => "gift-request-1"),
  wallet: { balance: 100 },
  refetchShop: vi.fn(),
  catalog: {
    data: {
      enabled: true,
      categories: [{ categoryId: "gift", name: "礼物", gifts: [{
        giftId: "42", name: "粉玫晶束", price: 50, mobileAnimationUrl: "https://example.test/gift.svga", animationSize: "LARGE",
      }] }],
      quantities: [3, 5, 10],
    } as PrivateGiftShop,
  },
  profile: { wall: undefined as unknown, history: undefined as { pages: { records: GiftReceipt[] }[] } | undefined },
}));
const defaultCatalog = catalog.data;

vi.mock("@/core/network/api-client", () => ({ apiClient: vi.fn() }));
vi.mock("../gift.api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../gift.api")>(),
  sendPrivateGift: send,
  sendGift: sendRoom,
  exchangeGiftBamboo: exchange,
}));
vi.mock("expo-crypto", () => ({ randomUUID }));
vi.mock("react-native-keyboard-controller", () => ({
  AndroidSoftInputModes: { SOFT_INPUT_ADJUST_NOTHING: 48 },
  KeyboardController: { setInputMode: vi.fn(), setDefaultMode: vi.fn() },
}));
vi.mock("./GiftPanelBackdrop", () => ({ GiftPanelBackdrop: "GiftPanelBackdrop" }));
// VAP 播放器依赖 expo 原生模块封装，node 测试环境用桩组件替代
vi.mock("@/shared/ui/VapPropPlayer", () => ({ VapPropPlayer: "VapPropPlayer" }));
vi.mock("../svga-gift-disk-cache", () => ({ openSvgaDiskCache: async () => undefined }));
vi.mock("../svga-gift-cache", async (importOriginal) => ({
  ...await importOriginal<typeof import("../svga-gift-cache")>(), preloadSvgaGift,
}));
vi.mock("expo-image", () => ({ Image: "AnimationImage" }));
vi.mock("react-native-webview", () => ({ WebView: "WebView" }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
vi.mock("@esports/auth", () => ({
  useAuthStore: (selector: (state: { user: { id: string }; accessToken: string }) => unknown) => selector({ user: { id: "52" }, accessToken: "token" }),
}));
vi.mock("@fluentui/react-native-icons", () => ({
  Checkmark16Regular: "Icon", ChevronDown16Regular: "Icon", ChevronRight16Regular: "Icon", GiftRegular: "Icon",
  Couch24Regular: "Icon", Diamond20Filled: "Icon", Dismiss24Regular: "Icon", Dismiss16Regular: "Icon", Gift24Regular: "Icon",
}));
vi.mock("react-native-svg/filter-image", () => ({ FilterImage: "FilterImage" }));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries }),
  useInfiniteQuery: ({ enabled }: { enabled: boolean }) => ({ data: enabled ? profile.history : undefined }),
  useQuery: ({ queryKey, enabled }: { queryKey: string[]; enabled?: boolean }) => {
    if (enabled === false) {
      return {};
    }
    if (queryKey[1] === "wallet") {
      return { data: wallet.balance, refetch: async () => ({ data: wallet.balance }) };
    }
    if (queryKey[1] === "wall") {
      return { data: queryKey.includes("detail") ? undefined : profile.wall };
    }
    return { data: catalog.data, refetch: refetchShop };
  },
}));
vi.mock("react-native", () => ({
  ActivityIndicator: "Indicator",
  AppState: { currentState: "active", addEventListener: () => ({ remove: vi.fn() }) },
  BackHandler: { addEventListener: () => ({ remove: vi.fn() }) },
  Easing: { linear: vi.fn(), quad: vi.fn(), inOut: vi.fn(), bezier: vi.fn() },
  Keyboard: { dismiss: vi.fn(), metrics: () => undefined, addListener: () => ({ remove: vi.fn() }) },
  FlatList: "List", KeyboardAvoidingView: "KeyboardAvoider", Modal: "Modal", Pressable: "Pressable",
  ScrollView: "ScrollView", Text: "Text", TextInput: "TextInput", View: "View",
  Platform: { OS: "ios", select: <T,>(options: { ios?: T; default?: T }) => options.ios ?? options.default },
  StyleSheet: {
    create: <T,>(styles: T) => styles,
    absoluteFill: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
    hairlineWidth: 1,
  },
  useWindowDimensions: () => ({ height: 812 }),
  Animated: {
    Value: class { interpolate() { return 0; } },
    View: "AnimatedView",
    sequence: () => ({ start: vi.fn(), stop: vi.fn() }),
    parallel: (animations: { start: () => void; stop: () => void }[]) => ({
      start: () => animations.forEach((animation) => animation.start()),
      stop: () => animations.forEach((animation) => animation.stop()),
    }),
    timing: (_: unknown, { duration, delay = 0 }: { duration: number; delay?: number }) => {
      let timer: ReturnType<typeof setTimeout>;
      return {
        start: (done?: (result: { finished: boolean }) => void) => { timer = setTimeout(() => done?.({ finished: true }), delay + duration); },
        stop: () => clearTimeout(timer),
      };
    },
  },
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }) }));
vi.mock("@/shared/ui/AppPrompt", () => ({ AppPrompt: "Prompt" }));
vi.mock("@/shared/ui/BottomSheet", () => ({
  BottomSheet: ({ visible, children }: { visible: boolean; children: ReactNode }) => visible ? children : null,
}));
vi.mock("@/shared/ui/CachedImage", () => ({ CachedImage: "Image" }));
vi.mock("@/shared/ui/ScreenHeader", () => ({ ScreenHeader: "ScreenHeader" }));
vi.mock("@/shared/ui/app-toast", () => ({ showToast: vi.fn() }));

const requireAsset = createRequire(import.meta.url);
for (const extension of [".png", ".webp", ".svg", ".ttf"]) {
  requireAsset.extensions[extension] = (module) => { module.exports = 1; };
}
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const { PrivateGiftSheet } = await import("./PrivateGiftSheet");
const { GiftRecipientLeftPrompt } = await import("./GiftRecipientLeftPrompt");
const PressableHost = "Pressable" as unknown as ElementType;
const TextInputHost = "TextInput" as unknown as ElementType;
const ListHost = "List" as unknown as ElementType;
const ViewHost = "View" as unknown as ElementType;
const AnimationImageHost = "AnimationImage" as unknown as ElementType;
let renderer: ReactTestRenderer | undefined;
const props = {
  active: true,
  token: "token",
  senderId: "52",
  senderName: "小泽",
  receiverId: "71",
  receiverName: "小菲",
  onClose: vi.fn(),
  onRecharge: vi.fn(),
  onSent: vi.fn(),
};

beforeEach(() => {
  vi.clearAllMocks();
  preloadSvgaGift.mockReset();
  send.mockReset();
  wallet.balance = 100;
  catalog.data = defaultCatalog;
  refetchShop.mockReset();
  exchange.mockReset();
  profile.wall = undefined;
  profile.history = undefined;
  sendRoom.mockReset().mockImplementation(async (_token, action: { receiverIds: string[]; quantity: number; giftId: string }) => {
    const gift = catalog.data.categories.flatMap(({ gifts }) => gifts).find(({ giftId }) => giftId === action.giftId)!;
    wallet.balance -= gift.price * action.quantity * action.receiverIds.length;
    return new Map(action.receiverIds.map((id) => [id, "order-" + id]));
  });
});

afterEach(async () => {
  await act(async () => { renderer?.unmount(); });
  renderer = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function button(label: string | number) {
  return renderer!.root.findAllByType(PressableHost).find((node) => (
    node.props.accessibilityLabel === label ||
    node.findAllByType("Text" as unknown as ElementType).some((text) => text.props.children === label)
  ))!;
}

function giftTile(id: string) {
  const list = renderer!.root.findByType(ListHost);
  const item = list.props.data.find((gift: { giftId: string }) => gift.giftId === id);
  return list.props.renderItem({ item }).props.children.props;
}

async function press(label: string | number) {
  await act(async () => { await button(label).props.onPress(); });
}

function useRoomCatalog(balance = 9999) {
  wallet.balance = balance;
  catalog.data = {
    enabled: true,
    categories: [{ categoryId: "room", name: "礼物", gifts: [
      { giftId: "101", name: "缤纷小红花", price: 300 },
      { giftId: "102", name: "星光之约", price: 99 },
    ] }],
    quantities: [1, 10, 66, 520],
  };
}

async function tapRoomGift(label = "赠送礼物") {
  const control = button(label).props;
  await act(async () => {
    control.onPressIn();
    control.onPressOut();
    await control.onPress();
  });
}

const roomRecipients = [{ userId: "71", nickname: "小菲" }, { userId: "82", nickname: "小周" }];

function roomSheet(active = true, recipients = roomRecipients, onSendStart?: (order: RoomGiftOrder) => () => void, channel = false) {
  return <PrivateGiftSheet
    active={active}
    token={props.token}
    senderId={props.senderId}
    senderName={props.senderName}
    onClose={props.onClose}
    onRecharge={props.onRecharge}
    room={{ roomId: "88", channel, source: "ROOM_BAR", recipients, recipientBar: null, bottomInset: 16, onSent: props.onSent, onSendStart }}
  />;
}

function channelSheet(active = true, recipients = roomRecipients, onSendStart?: (order: RoomGiftOrder) => () => void) {
  return roomSheet(active, recipients, onSendStart, true);
}

it("没有收礼人时按钮仍为赠送，点击提示选择且不发起请求", async () => {
  useRoomCatalog();
  await act(async () => { renderer = create(channelSheet(true, [])); });
  expect(button("赠送礼物").props.disabled).toBe(false);
  await tapRoomGift();
  expect(showToast).toHaveBeenCalledExactlyOnceWith("请先选择收礼人");
  expect(sendRoom).not.toHaveBeenCalled();
  expect(props.onClose).not.toHaveBeenCalled();
});

it("频道单次赠送等待成功才收起，长按松手后的回执不收起", async () => {
  vi.useFakeTimers();
  useRoomCatalog();
  let resolve!: (sent: Map<string, string>) => void;
  sendRoom.mockImplementation(() => new Promise((done) => { resolve = done; }));
  await act(async () => { renderer = create(channelSheet()); });
  await tapRoomGift();
  await act(async () => { await vi.advanceTimersByTimeAsync(300); });
  expect(props.onClose).not.toHaveBeenCalled();
  await act(async () => { resolve(new Map(roomRecipients.map(({ userId }) => [userId, "order"]))); });
  expect(props.onClose).toHaveBeenCalledOnce();
  props.onClose.mockClear();
  await act(async () => { button("赠送礼物").props.onLongPress(); });
  await act(async () => { button("连送中").props.onPressOut(); });
  await act(async () => { resolve(new Map(roomRecipients.map(({ userId }) => [userId, "order"]))); });
  expect(props.onSent).toHaveBeenCalledTimes(2);
  expect(props.onClose).not.toHaveBeenCalled();
});

it("Android 礼物面板关闭时恢复默认键盘布局模式", async () => {
  const platform = Platform.OS;
  Object.assign(Platform, { OS: "android" });
  try {
    await act(async () => { renderer = create(<PrivateGiftSheet {...props} />); });
    expect(KeyboardController.setInputMode).toHaveBeenCalledWith(AndroidSoftInputModes.SOFT_INPUT_ADJUST_NOTHING);
    await act(async () => { renderer!.update(<PrivateGiftSheet {...props} visible={false} />); });
    expect(KeyboardController.setDefaultMode).toHaveBeenCalledOnce();
  } finally {
    Object.assign(Platform, { OS: platform });
  }
});

it("频道自动收起前发完用户已点击的后续批次", async () => {
  vi.useFakeTimers();
  useRoomCatalog();
  const completes: ((sent: Map<string, string>) => void)[] = [];
  sendRoom.mockImplementation(() => new Promise((resolve) => { completes.push(resolve); }));
  await act(async () => { renderer = create(channelSheet()); });
  await tapRoomGift();
  await act(async () => { await vi.advanceTimersByTimeAsync(300); });
  await tapRoomGift();
  await act(async () => { completes[0](new Map(roomRecipients.map(({ userId }) => [userId, "first"]))); });
  expect(props.onClose).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(300); });
  expect(sendRoom).toHaveBeenCalledTimes(2);
  await act(async () => { completes[1](new Map(roomRecipients.map(({ userId }) => [userId, "second"]))); });
  expect(props.onClose).toHaveBeenCalledOnce();
});

it("打开面板和切换礼物时提前加载 SVGA，不触发送礼请求", async () => {
  const second = { ...defaultCatalog.categories[0].gifts[0], giftId: "43", mobileAnimationUrl: "https://example.test/next.svga" };
  catalog.data = { ...defaultCatalog, categories: [{ ...defaultCatalog.categories[0], gifts: [...defaultCatalog.categories[0].gifts, second] }] };
  await act(async () => { renderer = create(<PrivateGiftSheet {...props} />); });
  expect(preloadSvgaGift).toHaveBeenCalledWith("https://example.test/gift.svga");
  await act(async () => { giftTile("43").onPress(); });
  expect(preloadSvgaGift).toHaveBeenLastCalledWith(second.mobileAnimationUrl);
  expect(send).not.toHaveBeenCalled();
  expect(sendRoom).not.toHaveBeenCalled();
  preloadSvgaGift.mockClear();
  await act(async () => { renderer!.update(<PrivateGiftSheet {...props} active={false} />); });
  expect(preloadSvgaGift).not.toHaveBeenCalled();
});

it("私聊只预解码停留选中的素材，快速切换与关闭面板释放旧预热", async () => {
  vi.useFakeTimers();
  const release = vi.fn();
  preloadSvgaGift.mockReturnValue(release);
  const prepare = vi.fn();
  const second = { ...defaultCatalog.categories[0].gifts[0], giftId: "43", mobileAnimationUrl: "https://example.test/next.svga" };
  catalog.data = { ...defaultCatalog, categories: [{ ...defaultCatalog.categories[0], gifts: [...defaultCatalog.categories[0].gifts, second] }] };
  await act(async () => { renderer = create(<PrivateGiftSheet {...props} onPrepare={prepare} />); });
  await act(async () => { giftTile("43").onPress(); });
  expect(release).toHaveBeenCalledOnce();
  expect(prepare).toHaveBeenCalledWith(undefined);
  expect(prepare).not.toHaveBeenCalledWith(defaultCatalog.categories[0].gifts[0]);
  await act(async () => { await vi.advanceTimersByTimeAsync(150); });
  expect(prepare).toHaveBeenLastCalledWith(second);
  await act(async () => { renderer!.update(<PrivateGiftSheet {...props} visible={false} onPrepare={prepare} />); });
  expect(release).toHaveBeenCalledTimes(2);
  expect(prepare).toHaveBeenLastCalledWith(undefined);
  expect(send).not.toHaveBeenCalled();
});

it("点击赠送时先触发飞行，接口未返回不展示成功公屏", async () => {
  useRoomCatalog();
  let resolve!: (sent: Map<string, string>) => void;
  sendRoom.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
  const cancel = vi.fn();
  const start = vi.fn(() => cancel);
  await act(async () => { renderer = create(roomSheet(true, roomRecipients, start)); });
  let pending: Promise<void> | undefined;
  await act(async () => {
    const control = button("赠送礼物").props;
    control.onPressIn();
    pending = control.onPress();
  });
  expect(start).toHaveBeenCalledOnce();
  expect(start.mock.invocationCallOrder[0]).toBeLessThan(sendRoom.mock.invocationCallOrder[0]);
  expect(start).toHaveBeenCalledWith(expect.objectContaining({ id: "gift-room-gift-request-1", quantity: 1, recipients: roomRecipients }));
  expect(props.onSent).not.toHaveBeenCalled();
  await act(async () => {
    resolve(new Map(roomRecipients.map(({ userId }) => [userId, `order-${userId}`])));
    await pending;
  });
  expect(props.onSent).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: "gift-room-gift-request-1", quantity: 1 }));
  expect(cancel).not.toHaveBeenCalled();
});

it("请求失败取消即时飞行，不写入成功公屏或重复扣费", async () => {
  useRoomCatalog();
  const { GiftSendRejectedError } = await import("../gift.api");
  sendRoom.mockRejectedValueOnce(new GiftSendRejectedError("收礼人已离开房间"));
  const cancel = vi.fn();
  const start = vi.fn(() => cancel);
  await act(async () => { renderer = create(roomSheet(true, roomRecipients, start)); });
  await tapRoomGift();
  expect(start).toHaveBeenCalledOnce();
  expect(cancel).toHaveBeenCalledOnce();
  expect(sendRoom).toHaveBeenCalledOnce();
  expect(props.onSent).not.toHaveBeenCalled();
  expect(wallet.balance).toBe(9999);
});

it("合并连续点击，结果未知后即使余额已变动仍用原请求号重试", async () => {
  send.mockRejectedValueOnce(new Error("连接超时")).mockResolvedValueOnce(undefined);
  await act(async () => { renderer = create(<PrivateGiftSheet {...props} />); });
  await act(async () => { await Promise.all([button("赠送礼物").props.onPress(), button("赠送礼物").props.onPress()]); });
  expect(send).toHaveBeenCalledOnce();
  expect(props.onClose).not.toHaveBeenCalled();
  expect(renderer!.root.findByType(AppPrompt).props.message).toContain("暂未确认");

  wallet.balance = 0;
  await act(async () => { renderer!.root.findByType(AppPrompt).props.onConfirm(); });
  await act(async () => { renderer!.update(<PrivateGiftSheet {...props} visible={false} />); });
  await act(async () => { renderer!.update(<PrivateGiftSheet {...props} />); });
  await press("赠送礼物");

  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[1]).toEqual(send.mock.calls[0]);
  expect(randomUUID).toHaveBeenCalledOnce();
  expect(props.onSent).toHaveBeenCalledOnce();
  expect(props.onClose).toHaveBeenCalledOnce();
});

it("真实赠送 10 份后只通知一次播放，并传递移动端动效地址和大小", async () => {
  wallet.balance = 1000;
  send.mockResolvedValueOnce("123");
  await act(async () => { renderer = create(<PrivateGiftSheet {...props} />); });
  await press("赠送数量，当前1");
  await press(10);
  await press("赠送礼物");

  expect(props.onSent).toHaveBeenCalledOnce();
  expect(props.onSent).toHaveBeenCalledWith(expect.objectContaining({
    id: "gift-order-123", quantity: 10, mobileAnimationUrl: "https://example.test/gift.svga", animationSize: "LARGE",
  }));
  expect(showToast).not.toHaveBeenCalled();
});

it("长按指定私聊礼物每秒连送一个，松手停，单击赠送仍使用选定数量", async () => {
  vi.useFakeTimers();
  wallet.balance = 1000;
  const defaultCategory = defaultCatalog.categories[0];
  catalog.data = { ...defaultCatalog, categories: [{ ...defaultCategory, gifts: [
    ...defaultCategory.gifts,
    { giftId: "43", name: "墨镜", price: 20 },
  ] }] };
  send.mockResolvedValueOnce("101").mockResolvedValueOnce("102").mockResolvedValueOnce("103").mockResolvedValueOnce("104");
  randomUUID.mockReturnValueOnce("gesture-a").mockReturnValueOnce("hold-1").mockReturnValueOnce("hold-2").mockReturnValueOnce("hold-3").mockReturnValueOnce("tap-1");
  await act(async () => { renderer = create(<PrivateGiftSheet {...props} />); });
  await press("赠送数量，当前1");
  await press(10);

  const tile = giftTile("43");
  expect(tile.delayLongPress).toBe(1000);
  setTimeout(tile.onLongPress, tile.delayLongPress);
  await act(async () => { await vi.advanceTimersByTimeAsync(999); });
  expect(send).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(giftTile("43").accessibilityState.selected).toBe(true);
  expect(giftTile("43").disabled).toBe(false);
  expect(button("连送中").props.disabled).toBe(true);
  expect(send).toHaveBeenCalledExactlyOnceWith("token", { giftId: "43", receiverId: "71", quantity: 1, requestNo: "hold-1" });
  await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  expect(send).toHaveBeenCalledTimes(2);
  await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  expect(send).toHaveBeenCalledTimes(3);
  expect(send.mock.calls.map(([, action]) => [action.giftId, action.quantity, action.requestNo])).toEqual([
    ["43", 1, "hold-1"], ["43", 1, "hold-2"], ["43", 1, "hold-3"],
  ]);

  await act(async () => { tile.onPressOut(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(send).toHaveBeenCalledTimes(3);
  expect(props.onSent).toHaveBeenCalledTimes(3);
  expect(props.onSent.mock.calls.map(([message]) => message.holdId)).toEqual(["gesture-a", "gesture-a", "gesture-a"]);
  expect(props.onClose).not.toHaveBeenCalled();
  expect(button("赠送数量，当前10")).toBeTruthy();
  await press("赠送礼物");
  expect(send).toHaveBeenLastCalledWith("token", { giftId: "43", receiverId: "71", quantity: 10, requestNo: "tap-1" });
  expect(props.onSent.mock.lastCall?.[0].holdId).toBeUndefined();
  expect(props.onClose).toHaveBeenCalledOnce();
});

it("私聊连送按单个礼物判断余额，余额不足后停下", async () => {
  vi.useFakeTimers();
  wallet.balance = 120;
  send.mockResolvedValueOnce("101").mockResolvedValueOnce("102");
  await act(async () => { renderer = create(<PrivateGiftSheet {...props} />); });
  await press("赠送数量，当前1");
  await press(10);
  expect(button("充值后赠送")).toBeTruthy();
  await act(async () => { await giftTile("42").onLongPress(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
  expect(send.mock.calls.map(([, action]) => action.quantity)).toEqual([1, 1]);
  expect(renderer!.root.findByType(AppPrompt).props.message).toBe("钻石余额不足");
  expect(props.onRecharge).not.toHaveBeenCalled();
});

it("私聊连送松手时允许当前订单确认，之前跳过的节拍不会补发", async () => {
  vi.useFakeTimers();
  wallet.balance = 1000;
  let confirmOrder: (orderId: string) => void = () => undefined;
  send.mockReturnValueOnce(new Promise<string>((resolve) => { confirmOrder = resolve; }));
  await act(async () => { renderer = create(<PrivateGiftSheet {...props} />); });
  const tile = giftTile("42");
  await act(async () => { tile.onLongPress(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(send).toHaveBeenCalledOnce();
  await act(async () => { tile.onPressOut(); confirmOrder("101"); });
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(send).toHaveBeenCalledOnce();
  expect(props.onSent).toHaveBeenCalledWith(expect.objectContaining({ id: "gift-order-101", quantity: 1 }));
  expect(props.onClose).not.toHaveBeenCalled();
});

it("快捷档位不包含 1 时仍默认送 1，自定义数量只接受 1–9999 的整数", async () => {
  await act(async () => { renderer = create(<PrivateGiftSheet {...props} />); });
  await press("赠送数量，当前1");
  expect(renderer!.root.findAllByType(PressableHost).filter((node) => node.props.style?.minHeight === 38)
    .map((node) => node.findByType("Text" as unknown as ElementType).props.children)).toEqual([3, 5, 10, "自定义"]);
  await press("自定义");
  const input = renderer!.root.findByType(TextInputHost);
  for (const value of ["", "0", "1.5", "10000"]) {
    await act(async () => { input.props.onChangeText(value); });
    expect(button("确认数量").props.disabled).toBe(true);
  }
  await act(async () => { input.props.onChangeText("9999"); });
  await press("确认数量");
  expect(button("赠送数量，当前9999")).toBeTruthy();
  await press("充值后赠送");
  expect(props.onRecharge).toHaveBeenCalledOnce();
  expect(send).not.toHaveBeenCalled();
});

it.each([
  { os: "android", showEvent: "keyboardDidShow" },
  { os: "ios", showEvent: "keyboardDidChangeFrame" },
])("$os 自定义数量仅输入条跟随键盘，礼物面板和底部按钮不抬升", async ({ os, showEvent }) => {
  useRoomCatalog();
  const platform = Platform.OS;
  Object.assign(Platform, { OS: os });
  const keyboardEvents = new Map<string, (event: KeyboardEvent) => void>();
  const remove = vi.fn();
  const listeners = vi.spyOn(Keyboard, "addListener").mockImplementation((name, handler) => {
    keyboardEvents.set(name, handler);
    return { remove } as unknown as ReturnType<typeof Keyboard.addListener>;
  });
  try {
    let panelBottom = 800;
    await act(async () => {
      renderer = create(channelSheet(), { createNodeMock: () => ({
        measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) =>
          callback(0, 200, 360, panelBottom - 200),
      }) });
    });
    await press("赠送数量，当前1");
    await press("自定义");
    const panel = () => renderer!.root.find((node) => node.type === ViewHost && Boolean(node.props.onLayout));
    const paddingBottom = () => panel().props.style.at(-1).paddingBottom;
    const inputBottom = () => renderer!.root.findByType(TextInputHost).parent!.parent!.props.style.at(-1).bottom;
    const event = { endCoordinates: { screenY: 500 } } as KeyboardEvent;
    await act(async () => { keyboardEvents.get(showEvent)!(event); });
    expect(paddingBottom()).toBe(24);
    expect(inputBottom()).toBe(300);
    expect(button("确认数量")).toBeTruthy();
    expect(button("赠送礼物")).toBeTruthy();
    if (os === "android") {
      expect(KeyboardController.setInputMode).toHaveBeenCalledWith(AndroidSoftInputModes.SOFT_INPUT_ADJUST_NOTHING);
    }

    panelBottom = 500;
    await act(async () => { panel().props.onLayout(); });
    expect(paddingBottom()).toBe(24);
    expect(inputBottom()).toBe(0);

    panelBottom = 800;
    await act(async () => { keyboardEvents.get(showEvent)!(event); });
    expect(paddingBottom()).toBe(24);
    expect(inputBottom()).toBe(300);
    await act(async () => { keyboardEvents.get("keyboardDidHide")!(event); });
    expect(renderer!.root.findAllByType(TextInputHost)).toHaveLength(0);
    expect(button("确认数量")).toBeUndefined();
    expect(button("收起数量选项")).toBeUndefined();
    expect(button("赠送数量，当前1").props.accessibilityState.expanded).toBe(false);
    expect(button("赠送数量，当前1").parent!.parent!.props.pointerEvents).toBe("box-none");
    expect(props.onClose).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledTimes(2);
  } finally {
    listeners.mockRestore();
    Object.assign(Platform, { OS: platform });
  }
});

it.each(["", "66"])("自定义数量草稿为“%s”时收起键盘，取消编辑并保留已选数量", async (draft) => {
  const keyboardEvents = new Map<string, (event: KeyboardEvent) => void>();
  const listeners = vi.spyOn(Keyboard, "addListener").mockImplementation((name, handler) => {
    keyboardEvents.set(name, handler);
    return { remove: vi.fn() } as unknown as ReturnType<typeof Keyboard.addListener>;
  });
  try {
    await act(async () => { renderer = create(<PrivateGiftSheet {...props} />); });
    await press("赠送数量，当前1");
    await press(10);
    await press("赠送数量，当前10");
    await press("自定义");
    await act(async () => { renderer!.root.findByType(TextInputHost).props.onChangeText(draft); });
    await act(async () => { keyboardEvents.get("keyboardDidHide")!({} as KeyboardEvent); });

    expect(renderer!.root.findAllByType(TextInputHost)).toHaveLength(0);
    expect(button("确认数量")).toBeUndefined();
    expect(button("收起数量选项")).toBeUndefined();
    expect(button("赠送数量，当前10").props.accessibilityState.expanded).toBe(false);
    expect(button("赠送数量，当前10").parent!.parent!.props.pointerEvents).toBe("box-none");
    expect(props.onClose).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();

    await press("赠送数量，当前10");
    await press("自定义");
    expect(renderer!.root.findByType(TextInputHost).props.value).toBe("10");
    expect(renderer!.root.findByType(TextInputHost).parent!.parent!.props.style.at(-1).bottom).toBe(0);
  } finally {
    listeners.mockRestore();
  }
});

it("点击数量菜单外的面板空白或聊天空白时，先收起菜单，再关闭礼物面板", async () => {
  const sheet = createRef<PrivateGiftSheetHandle>();
  await act(async () => { renderer = create(<PrivateGiftSheet {...props} ref={sheet} />); });

  await press("赠送数量，当前1");
  expect(button("收起数量选项").props.style).toEqual(StyleSheet.absoluteFill);
  await press("收起数量选项");
  expect(button("自定义")).toBeUndefined();
  expect(props.onClose).not.toHaveBeenCalled();

  await press("赠送数量，当前1");
  await press("自定义");
  expect(renderer!.root.findByType(TextInputHost)).toBeTruthy();
  await act(async () => { sheet.current!.dismiss(); });
  expect(renderer!.root.findAllByType(TextInputHost)).toHaveLength(0);
  expect(Keyboard.dismiss).toHaveBeenCalledOnce();
  expect(button("赠送数量，当前1").props.accessibilityState.expanded).toBe(false);
  expect(props.onClose).not.toHaveBeenCalled();

  await act(async () => { sheet.current!.dismiss(); });
  expect(props.onClose).toHaveBeenCalledOnce();
});

it("按接口分类顺序展示，已打开面板中的下架礼物会被拦截并刷新", async () => {
  const { GiftSendRejectedError } = await import("../gift.api");
  const second = { giftId: "15", name: "星光之约", price: 60 };
  const featured = { giftId: "9", name: "闪闪发光", price: 50 };
  catalog.data = {
    ...defaultCatalog,
    categories: [
      { ...defaultCatalog.categories[0], gifts: [...defaultCatalog.categories[0].gifts, second] },
      { categoryId: "featured", name: "精选", gifts: [featured] },
    ],
  };
  refetchShop.mockImplementation(() => {
    const [regular, featuredCategory] = catalog.data.categories;
    catalog.data = { ...catalog.data, categories: [{ ...regular, gifts: [second] }, featuredCategory] };
  });
  send.mockRejectedValueOnce(new GiftSendRejectedError("礼物已下架", true));
  await act(async () => { renderer = create(<PrivateGiftSheet {...props} />); });
  const ids = () => renderer!.root.findByType(ListHost).props.data.map((gift: { giftId: string }) => gift.giftId);
  expect(ids()).toEqual(["42", "15"]);
  await press("精选");
  expect(ids()).toEqual(["9"]);
  await press("礼物");
  await press("赠送礼物");
  expect(renderer!.root.findByType(AppPrompt).props).toMatchObject({
    visible: true, title: "送礼失败", message: "当前礼物不支持购买", confirmText: "知道了",
  });
  expect(refetchShop).toHaveBeenCalledOnce();
  expect(ids()).toEqual(["15"]);
  expect(button("赠送礼物").props.disabled).toBe(true);
  expect(props.onSent).not.toHaveBeenCalled();
  await act(async () => { renderer!.root.findByType(AppPrompt).props.onConfirm(); });
  expect(renderer!.root.findByType(AppPrompt).props.visible).toBe(false);
  expect(refetchShop).toHaveBeenCalledOnce();
});

it.each([["语聊房", false], ["频道房", true]] as const)("%s连送礼物不可购买时提示送礼失败、停止连送且只刷新一次", async (_label, channel) => {
  vi.useFakeTimers();
  useRoomCatalog();
  const { GiftSendRejectedError } = await import("../gift.api");
  sendRoom.mockRejectedValueOnce(new GiftSendRejectedError("该礼物当前未在此商店展示", true));
  refetchShop.mockImplementation(() => {
    catalog.data = { ...catalog.data, categories: catalog.data.categories.map((category) => ({
      ...category, gifts: category.gifts.filter(({ giftId }) => giftId !== "102"),
    })) };
  });
  const cancelPreview = vi.fn();
  await act(async () => { renderer = create(roomSheet(true, roomRecipients, () => cancelPreview, channel)); });
  await act(async () => { await giftTile("102").onLongPress(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
  expect(renderer!.root.findByType(AppPrompt).props).toMatchObject({
    visible: true, title: "送礼失败", message: "当前礼物不支持购买", confirmText: "知道了",
  });
  expect(refetchShop).toHaveBeenCalledOnce();
  expect(sendRoom).toHaveBeenCalledOnce();
  expect(cancelPreview).toHaveBeenCalledOnce();
  expect(props.onSent).not.toHaveBeenCalled();
  expect(renderer!.root.findByType(ListHost).props.data.map(({ giftId }: { giftId: string }) => giftId)).toEqual(["101"]);
  expect(button("赠送礼物").props.disabled).toBe(true);
  await act(async () => { renderer!.root.findByType(AppPrompt).props.onConfirm(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
  expect(renderer!.root.findByType(AppPrompt).props.visible).toBe(false);
  expect(refetchShop).toHaveBeenCalledOnce();
  expect(sendRoom).toHaveBeenCalledOnce();
});

it("充值返回后保留所选分类、礼物和数量，并且只在手动点击时送出", async () => {
  const featured = { giftId: "9", name: "闪闪发光", price: 50 };
  catalog.data = { ...defaultCatalog, categories: [
    ...defaultCatalog.categories,
    { categoryId: "featured", name: "精选", gifts: [{ giftId: "8", name: "荣耀加冕", price: 100 }, featured] },
  ] };
  send.mockResolvedValueOnce("123");
  await act(async () => { renderer = create(<PrivateGiftSheet {...props} />); });
  await press("精选");
  const list = renderer!.root.findByType(ListHost);
  await act(async () => { list.props.renderItem({ item: featured }).props.children.props.onPress(); });
  await press("赠送数量，当前1");
  await press(10);
  await press("充值后赠送");
  expect(props.onRecharge).toHaveBeenCalledOnce();
  expect(props.onClose).not.toHaveBeenCalled();

  await act(async () => { renderer!.update(<PrivateGiftSheet {...props} active={false} />); });
  wallet.balance = 1000;
  await act(async () => { renderer!.update(<PrivateGiftSheet {...props} />); });
  expect(button("精选").props.accessibilityState.selected).toBe(true);
  expect(button("赠送数量，当前10")).toBeTruthy();
  expect(send).not.toHaveBeenCalled();
  await press("赠送礼物");
  expect(send).toHaveBeenCalledExactlyOnceWith("token", expect.objectContaining({ giftId: "9", quantity: 10 }));
  expect(props.onSent).toHaveBeenCalledOnce();
});

it("竹子兑换先校验余额，再调用预览和确认接口并刷新流水", async () => {
  const { WalletExchangeDialog } = await import("@/features/mine/components/WalletExchangeDialog");
  const onSuccess = vi.fn();
  exchange.mockResolvedValue({ canExchange: true, diamondAmount: "100" });
  await act(async () => {
    renderer = create(<WalletExchangeDialog token="token" balance={300_000} onSuccess={onSuccess} onClose={vi.fn()} />);
  });
  const input = renderer!.root.findByType(TextInputHost);
  await act(async () => { input.props.onChangeText("3001"); });
  expect(button("确认兑换").props.disabled).toBe(true);
  expect(exchange).not.toHaveBeenCalled();

  await act(async () => { input.props.onChangeText("1"); });
  await act(async () => {
    await Promise.all([button("确认兑换").props.onPress(), button("确认兑换").props.onPress()]);
  });
  expect(exchange.mock.calls).toEqual([["token", 100, true], ["token", 100]]);
  expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["gift", "wallet-details", "token"] });
  expect(onSuccess).not.toHaveBeenCalled();
  await act(async () => { renderer!.root.findByType("Modal" as unknown as ElementType).props.onDismiss(); });
  expect(onSuccess).toHaveBeenCalledExactlyOnceWith(100);
});

it("已配置的 SVGA 下载失败时仍有轻动效兜底", async () => {
  const mobileAnimationUrl = "https://example.test/unavailable.svga";
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("下载失败")));
  const { GiftAnimation } = await import("./GiftAnimation");
  const finish = vi.fn();
  await act(async () => {
    renderer = create(<GiftAnimation gift={{
      id: "gift-order-123", iconUrl: "https://example.test/gift.png", mobileAnimationUrl,
    }} onFinished={finish} />);
  });
  expect(renderer!.root.findByType(AnimationImageHost).props.source).toBe("https://example.test/gift.png");
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
  expect(finish).toHaveBeenCalledOnce();
});

it.each([
  ["LARGE", 375, 636],
  ["MEDIUM", 281.25, 477],
  ["SMALL", 168.75, 286.2],
] as const)("私聊礼物规格 %s 使用水平居中的 %s×%s 区域", async (animationSize, width, height) => {
  const { GiftAnimation } = await import("./GiftAnimation");
  const iconUrl = "https://example.test/gift.png";
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("下载失败")));
  await act(async () => { renderer = create(<GiftAnimation gift={{ id: "order", animationSize, iconUrl, mobileAnimationUrl: `https://example.test/size-${animationSize}.svga` }} onFinished={vi.fn()} />); });
  const image = renderer!.root.findByType(AnimationImageHost);
  const viewport = renderer!.root.findAllByType("View" as unknown as ElementType).find(({ props }) => (
    props.pointerEvents === "none" && Array.isArray(props.style)
  ));
  const region = viewport?.props.style.at(-1);
  expect(parseFloat(region.width) * 375 / 100).toBeCloseTo(width, 5);
  expect(parseFloat(region.height) * 636 / 100).toBeCloseTo(height, 5);
  expect(viewport?.props.pointerEvents).toBe("none");
  expect(image.props.contentFit).toBe("contain");
});

it.each([
  { scene: "voice-room", size: "MEDIUM", width: "75%", height: "75%" },
  { scene: "voice-room", size: "LARGE", width: "100%", height: "100%" },
  { scene: "voice-room", size: "SMALL", width: "45%", height: "45%" },
  { scene: "channel-room", size: "MEDIUM", width: "75%", height: "75%" },
  { scene: "channel-room", size: "LARGE", width: "100%", height: "100%" },
  { scene: "private-chat", size: "MEDIUM", width: "75%", height: "75%" },
] as const)("$scene 的 $size 素材失败后，兜底图片及缺图图标继承规格画布", async ({ scene, size, width, height }) => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("动效地址不可用")));
  const { GiftAnimation } = await import("./GiftAnimation");
  const finish = vi.fn();
  await act(async () => {
    renderer = create(<GiftAnimation scene={scene} gift={{
      id: "sized-fallback", animationSize: size, iconUrl: "https://example.test/gift.png",
      mobileAnimationUrl: "https://example.test/size-unavailable.svga",
    }} onFinished={finish} />);
  });
  const image = renderer!.root.findByType(AnimationImageHost);
  const viewport = renderer!.root.findAllByType("View" as ElementType).find(({ props }) => (
    props.pointerEvents === "none" && Array.isArray(props.style)
  ));
  expect(viewport?.props.style.at(-1)).toMatchObject({ width, height });
  expect(viewport?.props.style.at(-1).maxWidth).toBeUndefined();
  expect(viewport?.props.style.at(-1).maxHeight).toBeUndefined();
  expect(image.props.style).toEqual({ width: "100%", height: "100%" });
  expect(image.parent?.props.style).toContainEqual(expect.objectContaining({ width: "100%", height: "100%" }));
  expect(image.props.contentFit).toBe("contain");
  await act(async () => { image.props.onError(); });
  const icon = renderer!.root.findByType("Icon" as ElementType);
  expect(icon.props).toMatchObject({ width: "100%", height: "100%" });
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
  expect(finish).toHaveBeenCalledOnce();
});

it("语聊房可全麦或单选，按人数计费，单次成功后收起面板", async () => {
  useRoomCatalog();
  const { VoiceRoomGiftPanel } = await import("@/features/voice-room/components/VoiceRoomGiftPanel");
  const sender = { userId: "52", nickname: "小泽" };
  const members = [sender, { userId: "71", nickname: "小菲" }, { userId: "82", nickname: "小周" }, { userId: "invite", nickname: "邀请用户" }];
  const onSent = vi.fn();
  await act(async () => { renderer = create(
    <VoiceRoomGiftPanel {...props} sender={sender} members={members} roomId="88" bottomInset={16} onSent={onSent} />,
  ); });

  expect(button("全麦").props.accessibilityState.checked).toBe(true);
  expect(button("邀请用户")).toBeUndefined();
  expect(button("小泽")).toBeUndefined();
  await press("小周");
  expect(button("全麦").props.accessibilityState.checked).toBe(false);
  await press("全麦");
  expect(button("小周").props.accessibilityState.checked).toBe(true);
  await press("赠送数量，当前1");
  await press(10);
  const control = button("赠送礼物").props;
  await act(async () => {
    control.onPressIn();
    await Promise.all([control.onPress(), control.onPress()]);
  });

  expect(wallet.balance).toBe(3999);
  expect(onSent).toHaveBeenCalledWith(expect.objectContaining({ recipients: members.slice(1, 3), quantity: 10 }));
  expect(sendRoom).toHaveBeenCalledExactlyOnceWith("token", expect.objectContaining({
    roomId: "88", shopType: "ROOM", source: "ROOM_BAR", giftId: "101", receiverIds: ["71", "82"], quantity: 10,
  }));
  expect(onSent).toHaveBeenCalledOnce();
  expect(props.onClose).toHaveBeenCalledOnce();
  expect(button("赠送数量，当前10")).toBeTruthy();
  expect(button("全麦").props.accessibilityState.checked).toBe(true);
  await tapRoomGift("充值后赠送");
  expect(props.onRecharge).toHaveBeenCalledOnce();
  expect(button("赠送数量，当前10")).toBeTruthy();
  expect(button("全麦").props.accessibilityState.checked).toBe(true);
  expect(sendRoom).toHaveBeenCalledOnce();
  expect(send).not.toHaveBeenCalled();
});

it("语聊房预选成员离房时关闭提示，留在送礼面板并可改选", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => setTimeout(callback, 16));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  useRoomCatalog();
  const { VoiceRoomGiftPanel } = await import("@/features/voice-room/components/VoiceRoomGiftPanel");
  const sender = { userId: "52", nickname: "小泽" };
  const first = { userId: "71", nickname: "小菲" };
  const second = { userId: "82", nickname: "小周" };
  const panel = (members: typeof first[]) => (
    <VoiceRoomGiftPanel {...props} sender={sender} members={members} roomId="88" bottomInset={16} initialRecipientId="71" />
  );
  await act(async () => { renderer = create(panel([sender, first, second])); });
  expect(button("小菲").props.accessibilityState.checked).toBe(true);
  expect(button("小周").props.accessibilityState.checked).toBe(false);
  await act(async () => { renderer!.update(panel([sender, second])); });
  expect(button("赠送礼物").props.disabled).toBe(true);
  await act(async () => { await vi.advanceTimersByTimeAsync(16); });
  const prompt = () => renderer!.root.findByType(GiftRecipientLeftPrompt);
  expect(prompt().props.visible).toBe(true);
  await press("关闭送礼失败提示");
  expect(prompt().props.visible).toBe(false);
  expect(props.onClose).not.toHaveBeenCalled();
  await press("小周");
  expect(button("赠送礼物").props.disabled).toBe(false);
  await act(async () => { renderer!.unmount(); });
  await act(async () => { renderer = create(panel([sender, second])); });
  expect(prompt().props.visible).toBe(false);
});

it("语聊房面板打开后首批成员同步时默认选中，主动取消后可重新选择并赠送", async () => {
  useRoomCatalog();
  const { VoiceRoomGiftPanel } = await import("@/features/voice-room/components/VoiceRoomGiftPanel");
  const sender = { userId: "52", nickname: "小泽" };
  const recipient = { userId: "71", nickname: "11-女玩" };
  const panel = (members: typeof sender[]) => (
    <VoiceRoomGiftPanel {...props} sender={sender} members={members} roomId="88" bottomInset={16} />
  );
  await act(async () => { renderer = create(panel([sender])); });
  expect(button("赠送礼物").props.disabled).toBe(false);

  await act(async () => { renderer!.update(panel([sender, recipient])); });
  expect(button("全麦").props.accessibilityState.checked).toBe(true);
  expect(button("11-女玩").props.accessibilityState.checked).toBe(true);
  const list = renderer!.root.findByType(ListHost);
  const starlight = list.props.data.find((item: { giftId: string }) => item.giftId === "102");
  await act(async () => { list.props.renderItem({ item: starlight }).props.children.props.onPress(); });
  await press("赠送数量，当前1");
  await press(66);

  await press("11-女玩");
  await act(async () => { renderer!.update(panel([sender, { ...recipient }])); });
  expect(button("赠送礼物").props.disabled).toBe(false);
  expect(button("全麦").props.accessibilityState.checked).toBe(false);
  expect(sendRoom).not.toHaveBeenCalled();

  await press("11-女玩");
  await tapRoomGift();
  expect(wallet.balance).toBe(3465);
  expect(props.onSent).toHaveBeenCalledWith(expect.objectContaining({ recipients: [recipient], quantity: 66 }));
});

it("语聊房长按礼物图标每秒给选中成员各送一个，松手停止并保留单击数量", async () => {
  vi.useFakeTimers();
  useRoomCatalog();
  randomUUID.mockReturnValueOnce("room-gesture").mockReturnValueOnce("tile-1")
    .mockReturnValueOnce("tile-2").mockReturnValueOnce("tile-3").mockReturnValueOnce("tap-after-tile");
  const { VoiceRoomGiftPanel } = await import("@/features/voice-room/components/VoiceRoomGiftPanel");
  const sender = { userId: props.senderId, nickname: props.senderName };
  await act(async () => { renderer = create(
    <VoiceRoomGiftPanel {...props} sender={sender} members={[sender, ...roomRecipients]} roomId="88" bottomInset={16} />,
  ); });
  await press("赠送数量，当前1");
  await press(10);
  const tile = giftTile("102");
  expect(tile.accessibilityHint).toBe("长按每秒向选中成员各赠送一个");
  expect(tile.delayLongPress).toBe(1000);
  setTimeout(tile.onLongPress, tile.delayLongPress);
  await act(async () => { await vi.advanceTimersByTimeAsync(999); });
  expect(sendRoom).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(sendRoom).toHaveBeenCalledExactlyOnceWith("token", expect.objectContaining({
    roomId: "88", source: "ROOM_BAR", giftId: "102", receiverIds: ["71", "82"], quantity: 1, requestNo: "tile-1",
  }));
  expect(giftTile("102").disabled).toBe(false);
  expect(giftTile("101").disabled).toBe(true);
  expect(button("连送中").props.disabled).toBe(true);
  expect(button("赠送数量，当前10").props.disabled).toBe(true);
  await act(async () => { await vi.advanceTimersByTimeAsync(999); });
  expect(sendRoom).toHaveBeenCalledOnce();
  await act(async () => { await vi.advanceTimersByTimeAsync(1001); });
  expect(sendRoom.mock.calls.map(([, action]) => [action.quantity, action.requestNo])).toEqual([
    [1, "tile-1"], [1, "tile-2"], [1, "tile-3"],
  ]);
  expect(wallet.balance).toBe(9405);
  expect(props.onSent).toHaveBeenCalledTimes(3);
  expect(props.onSent).toHaveBeenLastCalledWith(expect.objectContaining({ recipients: roomRecipients, quantity: 1 }));
  await act(async () => { tile.onPressOut(); tile.onPress(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(sendRoom).toHaveBeenCalledTimes(3);
  expect(props.onClose).not.toHaveBeenCalled();
  await tapRoomGift();
  expect(sendRoom).toHaveBeenLastCalledWith("token", expect.objectContaining({ giftId: "102", quantity: 10 }));
});

it("语聊房图标连送在余额尚未刷新时也按收礼人数扣减手势预算", async () => {
  vi.useFakeTimers();
  useRoomCatalog(500);
  sendRoom.mockImplementation(async () => new Map(roomRecipients.map(({ userId }) => [userId, `order-${userId}`])));
  await act(async () => { renderer = create(roomSheet()); });
  await press("赠送数量，当前1");
  await press(10);
  await act(async () => { await giftTile("102").onLongPress(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
  expect(sendRoom).toHaveBeenCalledTimes(2);
  expect(sendRoom.mock.calls.every(([, action]) => action.quantity === 1 && action.receiverIds.length === 2)).toBe(true);
  expect(renderer!.root.findByType(AppPrompt).props.message).toBe("钻石余额不足");
  expect(props.onRecharge).not.toHaveBeenCalled();
});

it("语聊房图标连送请求未返回时不叠加请求，松手后只处理已发出的订单", async () => {
  vi.useFakeTimers();
  useRoomCatalog();
  let confirmOrder: (orders: Map<string, string>) => void = () => undefined;
  sendRoom.mockReturnValueOnce(new Promise<Map<string, string>>((resolve) => { confirmOrder = resolve; }));
  await act(async () => { renderer = create(roomSheet()); });
  const tile = giftTile("102");
  await act(async () => { tile.onLongPress(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
  expect(sendRoom).toHaveBeenCalledOnce();
  expect(giftTile("102").disabled).toBe(false);
  await act(async () => {
    tile.onPressOut();
    confirmOrder(new Map([["71", "order-71"], ["82", "order-82"]]));
  });
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(sendRoom).toHaveBeenCalledOnce();
  expect(props.onSent).toHaveBeenCalledOnce();
  expect(props.onClose).not.toHaveBeenCalled();
});

it("语聊房没有选中收礼人时长按礼物不创建订单", async () => {
  vi.useFakeTimers();
  useRoomCatalog();
  await act(async () => { renderer = create(roomSheet(true, [])); });
  await act(async () => { await giftTile("102").onLongPress(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(sendRoom).not.toHaveBeenCalled();
  expect(randomUUID).not.toHaveBeenCalled();
  expect(showToast).toHaveBeenCalledWith("请先选择收礼人");
});

it.each(["离开页面", "切换收礼人"])("语聊房图标连送在%s后停止，恢复原状态也不会自动续送", async (change) => {
  vi.useFakeTimers();
  useRoomCatalog();
  await act(async () => { renderer = create(roomSheet()); });
  await act(async () => { await giftTile("102").onLongPress(); });
  expect(sendRoom).toHaveBeenCalledOnce();
  await act(async () => {
    renderer!.update(change === "离开页面" ? roomSheet(false) : roomSheet(true, [roomRecipients[0]]));
  });
  await act(async () => { renderer!.update(roomSheet()); });
  await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
  expect(sendRoom).toHaveBeenCalledOnce();
  expect(button("赠送礼物").props.disabled).toBe(false);
});

it("语聊房图标连送部分成功后停止，并只播放成功收礼人的礼物", async () => {
  vi.useFakeTimers();
  useRoomCatalog();
  sendRoom.mockResolvedValueOnce(new Map([["71", "order-71"]]));
  await act(async () => { renderer = create(roomSheet()); });
  await act(async () => { await giftTile("102").onLongPress(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
  expect(sendRoom).toHaveBeenCalledOnce();
  expect(renderer!.root.findByType(AppPrompt).props.message).toBe("已成功赠送给1人，1人赠送失败");
  expect(props.onSent).toHaveBeenCalledWith(expect.objectContaining({ recipients: [roomRecipients[0]], quantity: 1 }));
});

it("语聊房图标连送结果未知时停止，重试沿用同一请求号核对订单", async () => {
  vi.useFakeTimers();
  useRoomCatalog();
  randomUUID.mockReturnValueOnce("first-gesture").mockReturnValueOnce("unknown-order").mockReturnValueOnce("retry-gesture");
  sendRoom.mockRejectedValueOnce(new Error("请求超时"));
  await act(async () => { renderer = create(roomSheet()); });
  await act(async () => { await giftTile("102").onLongPress(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(sendRoom).toHaveBeenCalledOnce();
  expect(renderer!.root.findByType(AppPrompt).props.message).toContain("暂未确认送礼结果");
  await act(async () => { renderer!.root.findByType(AppPrompt).props.onConfirm(); });
  await act(async () => { await giftTile("102").onLongPress(); });
  await act(async () => { giftTile("102").onPressOut(); });
  expect(sendRoom.mock.calls[1]).toEqual(sendRoom.mock.calls[0]);
  expect(props.onSent).toHaveBeenCalledOnce();
});

it("语聊房长按每半秒连送，松手立即停止且不会额外送出一笔", async () => {
  vi.useFakeTimers();
  randomUUID.mockReturnValueOnce("hold-1").mockReturnValueOnce("hold-2").mockReturnValueOnce("hold-3").mockReturnValueOnce("tap-1");
  useRoomCatalog();
  const { VoiceRoomGiftPanel } = await import("@/features/voice-room/components/VoiceRoomGiftPanel");
  const sender = { userId: "52", nickname: "小泽" };
  const recipient = { userId: "71", nickname: "小菲" };
  await act(async () => { renderer = create(
    <VoiceRoomGiftPanel {...props} sender={sender} members={[sender, recipient]} roomId="88" bottomInset={16} />,
  ); });
  const list = renderer!.root.findByType(ListHost);
  const star = list.props.data.find((item: { giftId: string }) => item.giftId === "102");
  await act(async () => { list.props.renderItem({ item: star }).props.children.props.onPress(); });
  await press("赠送数量，当前1");
  await press(10);
  const control = button("赠送礼物").props;
  expect(control.delayLongPress).toBe(450);
  await act(async () => {
    control.onPressIn();
    await control.onLongPress();
  });
  expect(button("连送中")).toBeTruthy();
  await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  expect(props.onSent).toHaveBeenCalledTimes(3);
  expect(wallet.balance).toBe(7029);

  await act(async () => { control.onPressOut(); await control.onPress(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
  expect(props.onSent).toHaveBeenCalledTimes(3);
  expect(props.onRecharge).not.toHaveBeenCalled();
  expect(sendRoom.mock.calls.map(([, action]) => action.quantity)).toEqual([10, 10, 10]);
  expect(button("赠送礼物")).toBeTruthy();

  await press("赠送数量，当前10");
  await press(1);
  const tapControl = button("赠送礼物").props;
  await act(async () => { tapControl.onPressIn(); tapControl.onPressOut(); await tapControl.onPress(); });
  expect(props.onSent).toHaveBeenCalledTimes(4);
  expect(wallet.balance).toBe(6930);
});

it("语聊房长按时余额不足会停下，点击后才打开充值", async () => {
  vi.useFakeTimers();
  randomUUID.mockReturnValueOnce("last-affordable");
  useRoomCatalog();
  const { VoiceRoomGiftPanel } = await import("@/features/voice-room/components/VoiceRoomGiftPanel");
  const sender = { userId: "52", nickname: "小泽" };
  const recipient = { userId: "71", nickname: "小菲" };
  await act(async () => {
    wallet.balance = 500;
    renderer = create(<VoiceRoomGiftPanel {...props} sender={sender} members={[sender, recipient]} roomId="88" bottomInset={16} />);
  });
  const control = button("赠送礼物").props;
  await act(async () => { control.onPressIn(); await control.onLongPress(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
  expect(wallet.balance).toBe(200);
  expect(sendRoom).toHaveBeenCalledOnce();
  expect(randomUUID).toHaveBeenCalledOnce();
  expect(props.onRecharge).not.toHaveBeenCalled();

  await act(async () => { control.onPressOut(); await control.onPress(); });
  expect(props.onRecharge).not.toHaveBeenCalled();
  const rechargeControl = button("充值后赠送").props;
  await act(async () => { rechargeControl.onPressIn(); rechargeControl.onPressOut(); await rechargeControl.onPress(); });
  expect(props.onRecharge).toHaveBeenCalledOnce();
});

it("礼物墙数量与实际卡片一致，收礼记录仅本人可见并按时间倒序", async () => {
  const { ProfileGiftWall } = await import("./ProfileGiftWall");
  const firstLitAt = new Date(2026, 10, 20, 10, 15).getTime();
  const gift = { giftId: "91", name: "星光之约", price: 99, iconUrl: "https://example.test/91.png" };
  const unlitGift = { ...gift, giftId: "92", name: "红花", iconUrl: "https://example.test/92.png" };
  const historicalGift = { ...gift, giftId: "93", name: "已下架的礼物" };
  profile.wall = { litGiftCount: 2, totalGiftCount: 2, gifts: [
    { gift, quantity: 5, firstLitAt, lit: true },
    { gift: historicalGift, quantity: 1, firstLitAt, lit: true },
    { gift: unlitGift, quantity: 0, lit: false },
  ] };
  const sender = { userId: props.senderId, nickname: props.senderName };
  profile.history = { pages: [{ records: [
    { id: "private", gift, sender, quantity: 3, source: "私聊", sentAt: firstLitAt },
    { id: "room", gift, sender, quantity: 2, source: "语聊房", sentAt: firstLitAt + 1000 },
  ] }] };
  await act(async () => { renderer = create(<ProfileGiftWall userId="71" isMine={false} />); });
  expect(button("星光之约，已收到5份")).toBeTruthy();
  const headerTexts = renderer!.root.findAllByType("Text" as unknown as ElementType).map((node) => node.props.children);
  expect(headerTexts).toContainEqual(["已点亮 ", expect.objectContaining({ props: expect.objectContaining({ children: 2 }) })]);
  expect(headerTexts).toContainEqual(["未点亮 ", expect.objectContaining({ props: expect.objectContaining({ children: 1 }) })]);
  expect(button("收礼记录")).toBeUndefined();
  const image = renderer!.root.findByType("FilterImage" as unknown as ElementType);
  expect(image.props.source).toEqual({ uri: unlitGift.iconUrl });
  expect(image.props.filters).toEqual([{ name: "feColorMatrix", type: "saturate", values: 0 }]);
  await press("星光之约，已收到5份");
  const values = renderer!.root.findAllByType("Text" as unknown as ElementType).map((node) => node.props.children);
  expect(values).toContain("2026/11/20 10:15");
  await press("关闭详情");

  await act(async () => { renderer!.update(<ProfileGiftWall userId="71" isMine />); });
  await press("收礼记录");
  const history: GiftReceipt[] = renderer!.root.findByType(ListHost).props.data;
  expect(history.map(({ source, quantity }) => [source, quantity])).toEqual([["语聊房", 2], ["私聊", 3]]);
});

it("频道长按礼物每秒送一份并立即预览，松手停止且保留单击数量", async () => {
  vi.useFakeTimers();
  useRoomCatalog();
  const onSendStart = vi.fn(() => vi.fn());
  await act(async () => { renderer = create(channelSheet(true, roomRecipients, onSendStart)); });
  await press("赠送数量，当前1");
  await press(10);
  const tile = giftTile("102");
  expect(tile.accessibilityHint).toBe("长按每秒向选中成员各赠送一个");
  expect(tile.delayLongPress).toBe(1000);
  setTimeout(tile.onLongPress, tile.delayLongPress);
  await act(async () => { await vi.advanceTimersByTimeAsync(999); });
  expect(sendRoom).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(onSendStart).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ gift: expect.objectContaining({ giftId: "102" }), quantity: 1, recipients: roomRecipients }));
  expect(sendRoom).toHaveBeenCalledOnce();
  expect(giftTile("102").disabled).toBe(false);
  expect(button("连送中").props.disabled).toBe(true);
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(sendRoom.mock.calls.map(([, action]) => action.quantity)).toEqual([1, 1, 1]);
  expect(props.onSent).toHaveBeenCalledTimes(3);
  await act(async () => { tile.onPressOut(); tile.onPress(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(sendRoom).toHaveBeenCalledTimes(3);
  expect(button("赠送数量，当前10")).toBeTruthy();
  await tapRoomGift();
  expect(sendRoom).toHaveBeenCalledTimes(3);
  await act(async () => { await vi.advanceTimersByTimeAsync(300); });
  expect(sendRoom).toHaveBeenLastCalledWith("token", expect.objectContaining({ giftId: "102", quantity: 10, receiverIds: ["71", "82"] }));
});

it("频道长按赠送按钮持续连送，松手不额外触发点击订单", async () => {
  vi.useFakeTimers();
  useRoomCatalog();
  await act(async () => { renderer = create(channelSheet()); });
  const control = button("赠送礼物").props;
  expect(control.delayLongPress).toBe(450);
  await act(async () => { control.onPressIn(); control.onLongPress(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  expect(sendRoom).toHaveBeenCalledTimes(3);
  await act(async () => { control.onPressOut(); control.onPress(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
  expect(sendRoom).toHaveBeenCalledTimes(3);
  await tapRoomGift();
  await act(async () => { await vi.advanceTimersByTimeAsync(300); });
  expect(sendRoom).toHaveBeenCalledTimes(4);
});

it("频道长按遇到慢请求跳过后续节拍，松手后不补发", async () => {
  vi.useFakeTimers();
  useRoomCatalog();
  let finish!: (result: Map<string, string>) => void;
  sendRoom.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  await act(async () => { renderer = create(channelSheet()); });
  const tile = giftTile("102");
  await act(async () => { tile.onLongPress(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
  expect(sendRoom).toHaveBeenCalledOnce();
  await act(async () => { tile.onPressOut(); finish(new Map([["71", "a"], ["82", "b"]])); });
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(sendRoom).toHaveBeenCalledOnce();
  expect(props.onSent).toHaveBeenCalledOnce();
});

it.each(["收起面板", "切换收礼人"])("频道长按在%s后停止，恢复页面也不自动续送", async (change) => {
  vi.useFakeTimers();
  useRoomCatalog();
  await act(async () => { renderer = create(channelSheet()); });
  await act(async () => { giftTile("102").onLongPress(); });
  await act(async () => { renderer!.update(change === "收起面板" ? channelSheet(false) : channelSheet(true, [roomRecipients[0]])); });
  await act(async () => { renderer!.update(channelSheet()); });
  await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
  expect(sendRoom).toHaveBeenCalledOnce();
  expect(button("赠送礼物").props.disabled).toBe(false);
});

it("频道点击充值后赠送直接打开充值页，不再提示余额不足", async () => {
  useRoomCatalog(100);
  await act(async () => { renderer = create(channelSheet()); });
  await tapRoomGift("充值后赠送");
  expect(props.onRecharge).toHaveBeenCalledOnce();
  expect(sendRoom).not.toHaveBeenCalled();
  expect(renderer!.root.findByType(AppPrompt).props.visible).toBe(false);
});

it("频道长按余额不足时停止并提示，不自动充值或继续下单", async () => {
  vi.useFakeTimers();
  useRoomCatalog(500);
  await act(async () => { renderer = create(channelSheet()); });
  await act(async () => { giftTile("102").onLongPress(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
  expect(sendRoom).toHaveBeenCalledTimes(2);
  expect(wallet.balance).toBe(104);
  expect(renderer!.root.findByType(AppPrompt).props.message).toBe("钻石余额不足");
  expect(props.onRecharge).not.toHaveBeenCalled();
});

it("频道长按结果未知时停下，主动重试复用原请求号", async () => {
  vi.useFakeTimers();
  useRoomCatalog();
  randomUUID.mockReturnValueOnce("gesture-1").mockReturnValueOnce("uncertain-order").mockReturnValueOnce("gesture-2");
  sendRoom.mockRejectedValueOnce(new Error("请求超时"));
  const cancelPreview = vi.fn();
  await act(async () => { renderer = create(channelSheet(true, roomRecipients, () => cancelPreview)); });
  await act(async () => { giftTile("102").onLongPress(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
  expect(sendRoom).toHaveBeenCalledOnce();
  expect(cancelPreview).toHaveBeenCalledOnce();
  expect(renderer!.root.findByType(AppPrompt).props.message).toContain("暂未确认送礼结果");
  await act(async () => { renderer!.root.findByType(AppPrompt).props.onConfirm(); });
  await act(async () => { giftTile("102").onLongPress(); });
  await act(async () => { giftTile("102").onPressOut(); });
  expect(sendRoom.mock.calls[1]).toEqual(sendRoom.mock.calls[0]);
  expect(props.onSent).toHaveBeenCalledOnce();
});

it("频道未选择收礼人时长按只提示，不发请求", async () => {
  vi.useFakeTimers();
  useRoomCatalog();
  await act(async () => { renderer = create(channelSheet(true, [])); });
  await act(async () => { giftTile("102").onLongPress(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(sendRoom).not.toHaveBeenCalled();
  expect(showToast).toHaveBeenCalledWith("请先选择收礼人");
});

it("频道连续点击第十份立即显示连击，确认前续点并在请求失败后撤回", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(1000);
  useRoomCatalog();
  const { ChannelGiftPanel } = await import("@/features/channel/components/ChannelGiftPanel");
  const { getChannelGiftCombos } = await import("@/features/channel/channel-gift-feedback");
  const { GiftSendRejectedError } = await import("../gift.api");
  const sender = { userId: "52", nickname: "小泽" };
  const mic = { userId: "82", nickname: "小周" };
  const onPendingOrders = vi.fn<(orders: RoomGiftOrder[]) => void>();
  let rejectSend!: (reason: Error) => void;
  sendRoom.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectSend = reject; }));
  await act(async () => {
    renderer = create(<ChannelGiftPanel {...props} ref={createRef<PrivateGiftSheetHandle>()}
      giftOriginRef={() => undefined} sender={sender} micRecipients={[mic]} members={[sender, mic]}
      onPendingOrders={onPendingOrders} visible roomId="88" roomVersion="1" />);
  });
  await press("小周");
  const combos = () => getChannelGiftCombos([], onPendingOrders.mock.lastCall?.[0]);
  for (let count = 0; count < 9; count += 1) {
    await tapRoomGift();
  }
  expect(combos()).toEqual([]);
  await act(async () => { await vi.advanceTimersByTimeAsync(100); });
  await tapRoomGift();
  expect(sendRoom).not.toHaveBeenCalled();
  expect(combos()).toMatchObject([{ quantity: 10, updatedAt: 1100 }]);
  await act(async () => { await vi.advanceTimersByTimeAsync(100); });
  await tapRoomGift();
  expect(combos()).toMatchObject([{ quantity: 11, updatedAt: 1200 }]);
  await act(async () => { await vi.advanceTimersByTimeAsync(100); });
  expect(sendRoom).toHaveBeenCalledExactlyOnceWith("token", expect.objectContaining({ quantity: 11 }));
  await act(async () => { rejectSend(new GiftSendRejectedError("赠送失败")); });
  expect(combos()).toEqual([]);
  expect(props.onSent).not.toHaveBeenCalled();
});

it("频道资料卡预填麦下成员，全部麦序替换选择，连续点击合并人数计费", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => setTimeout(callback, 16));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  useRoomCatalog();
  const { ChannelGiftPanel } = await import("@/features/channel/components/ChannelGiftPanel");
  const sender = { userId: "52", nickname: "小泽" };
  const offMic = { userId: "71", nickname: "小菲" };
  const mic = { userId: "82", nickname: "小周" };
  const otherOffMic = { userId: "83", nickname: "其他麦下成员" };
  const onSent = vi.fn();
  const panel = (visible: boolean, initialRecipient?: typeof offMic) => (
    <ChannelGiftPanel {...props} ref={createRef<PrivateGiftSheetHandle>()}
      giftOriginRef={() => undefined} sender={sender} micRecipients={[mic]} members={[sender, offMic, mic, otherOffMic]}
      initialRecipient={initialRecipient} active={visible} visible={visible} roomId="88" roomVersion="1" onSent={onSent} />
  );
  await act(async () => { renderer = create(panel(true, offMic)); });
  expect(button("小泽")).toBeUndefined();
  expect(button("其他麦下成员")).toBeUndefined();
  expect(button("小菲").props.accessibilityState.checked).toBe(true);
  await press("全部麦序");
  expect(button("小菲").props.accessibilityState.checked).toBe(false);
  expect(button("小周").props.accessibilityState.checked).toBe(true);
  await press("小菲");
  await tapRoomGift();
  await tapRoomGift();
  expect(sendRoom).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(300); });
  expect(onSent).toHaveBeenCalledWith(expect.objectContaining({ recipients: [mic, offMic], quantity: 2 }));
  expect(sendRoom).toHaveBeenCalledExactlyOnceWith("token", expect.objectContaining({
    roomId: "88", source: "ROOM_MEMBER_CARD", receiverIds: ["82", "71"], quantity: 2,
  }));
  expect(props.onClose).toHaveBeenCalledOnce();
  expect(button("小菲").props.accessibilityState.checked).toBe(true);
  await act(async () => { renderer!.update(panel(false, offMic)); });
  await act(async () => { renderer!.update(panel(true)); });
  await act(async () => { await vi.advanceTimersByTimeAsync(16); });
  expect(button("小菲")).toBeUndefined();
  expect(button("小周").props.accessibilityState.checked).toBe(true);
  expect(showToast).not.toHaveBeenCalled();
});

it("频道工具栏只按麦序显示麦上成员，收起再打开保留选择和数量", async () => {
  useRoomCatalog();
  const { ChannelGiftPanel } = await import("@/features/channel/components/ChannelGiftPanel");
  const sender = { userId: "52", nickname: "小泽" };
  const offMic = { userId: "71", nickname: "小菲" };
  const first = { userId: "82", nickname: "一麦" };
  const second = { userId: "83", nickname: "二麦" };
  const panel = (active: boolean) => <ChannelGiftPanel {...props} active={active} visible={active}
    ref={createRef<PrivateGiftSheetHandle>()} giftOriginRef={() => undefined} sender={sender}
    micRecipients={[first, second]} members={[sender, offMic, second, first]} roomId="88" roomVersion="1" />;
  await act(async () => { renderer = create(panel(true)); });
  expect(button("赠送礼物").props.disabled).toBe(false);
  expect(button("全部麦序").props.disabled).toBe(false);
  expect(renderer!.root.findAllByType(PressableHost).filter((node) => node.props.accessibilityRole === "checkbox")
    .map((node) => node.props.accessibilityLabel)).toEqual(["全部麦序", "一麦", "二麦"]);
  expect(button("小菲")).toBeUndefined();
  expect(button("一麦").props.accessibilityState.checked).toBe(false);
  await press("一麦");
  await press("赠送数量，当前1");
  await press(10);
  await act(async () => { renderer!.update(panel(false)); });
  await act(async () => { renderer!.update(panel(true)); });
  expect(button("一麦").props.accessibilityState.checked).toBe(true);
  expect(button("赠送数量，当前10")).toBeTruthy();
});

it("频道资料卡预填成员离房后，系统返回关闭提示保留面板且重开无旧提示", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => setTimeout(callback, 16));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  useRoomCatalog();
  const { ChannelGiftPanel } = await import("@/features/channel/components/ChannelGiftPanel");
  const sender = { userId: "52", nickname: "小泽" };
  const first = { userId: "71", nickname: "小菲" };
  const second = { userId: "82", nickname: "小周" };
  const panel = (micRecipients: typeof first[], members: typeof first[], visible = true) => (
    <ChannelGiftPanel {...props} ref={createRef<PrivateGiftSheetHandle>()} giftOriginRef={() => undefined}
      sender={sender} micRecipients={micRecipients} members={members} initialRecipient={first}
      visible={visible} active={visible} roomId="88" roomVersion="1" />
  );
  await act(async () => { renderer = create(panel([second], [first, second])); });
  expect(button("小菲").props.accessibilityState.checked).toBe(true);
  await act(async () => { renderer!.update(panel([second], [second])); });
  await act(async () => { await vi.advanceTimersByTimeAsync(16); });
  const prompt = () => renderer!.root.findByType(GiftRecipientLeftPrompt);
  expect(prompt().props.visible).toBe(true);
  expect(button("赠送礼物").props.disabled).toBe(true);
  await act(async () => { prompt().findByType("Modal" as ElementType).props.onRequestClose(); });
  expect(prompt().props.visible).toBe(false);
  expect(props.onClose).not.toHaveBeenCalled();
  await press("小周");
  expect(button("赠送礼物").props.disabled).toBe(false);
  await act(async () => { renderer!.update(panel([second], [second], false)); });
  await act(async () => { renderer!.update(panel([second], [second])); });
  expect(prompt().props.visible).toBe(false);
  expect(button("小周").props.accessibilityState.checked).toBe(true);
});

it.each([
  { entry: "工具栏", profile: false },
  { entry: "麦上成员资料卡", profile: true },
])("频道从$entry选中的成员下麦后移出列表，重新上麦时保持未选中", async ({ profile }) => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => setTimeout(callback, 16));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  useRoomCatalog();
  const { ChannelGiftPanel } = await import("@/features/channel/components/ChannelGiftPanel");
  const sender = { userId: "52", nickname: "小泽" };
  const mic = { userId: "82", nickname: "小周" };
  const panel = (micRecipients: typeof mic[]) => (
    <ChannelGiftPanel {...props} ref={createRef<PrivateGiftSheetHandle>()} giftOriginRef={() => undefined}
      sender={sender} micRecipients={micRecipients} members={[sender, mic]}
      initialRecipient={profile ? mic : undefined} initialRecipientOnMic={profile} visible roomId="88" roomVersion="1" />
  );
  await act(async () => { renderer = create(panel([mic])); });
  if (!profile) {
    await press("小周");
  }
  expect(button("赠送礼物").props.disabled).toBe(false);
  await act(async () => { renderer!.update(panel([])); });
  expect(button("小周")).toBeUndefined();
  expect(button("赠送礼物").props.disabled).toBe(true);
  await act(async () => { await vi.advanceTimersByTimeAsync(16); });
  expect(showToast).toHaveBeenCalledExactlyOnceWith("收礼人已下麦，请重新确认赠送对象");
  const prompt = renderer!.root.findByType(GiftRecipientLeftPrompt);
  expect(prompt?.props.visible).toBe(false);
  await act(async () => { renderer!.update(panel([mic])); });
  expect(button("小周").props.accessibilityState.checked).toBe(false);
});

it.each([
  { entry: "工具栏", profile: false, order: "先下麦" },
  { entry: "麦上成员资料卡", profile: true, order: "先下麦" },
  { entry: "工具栏", profile: false, order: "先离房" },
  { entry: "麦上成员资料卡", profile: true, order: "先离房" },
  { entry: "工具栏", profile: false, order: "同时更新" },
  { entry: "麦上成员资料卡", profile: true, order: "同时更新" },
])("频道从 $entry 选中的麦上成员离房， $order 仍弹出离房提示", async ({ profile, order }) => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => setTimeout(callback, 16));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  useRoomCatalog();
  const { ChannelGiftPanel } = await import("@/features/channel/components/ChannelGiftPanel");
  const sender = { userId: "52", nickname: "小泽" };
  const first = { userId: "71", nickname: "小菲" };
  const second = { userId: "82", nickname: "小周" };
  const panel = (micRecipients: typeof first[], members: typeof first[]) => (
    <ChannelGiftPanel {...props} ref={createRef<PrivateGiftSheetHandle>()} giftOriginRef={() => undefined}
      sender={sender} micRecipients={micRecipients} members={members} initialRecipient={profile ? first : undefined}
      initialRecipientOnMic={profile} visible roomId="88" roomVersion="1" />
  );
  await act(async () => { renderer = create(panel([first, second], [sender, first, second])); });
  if (!profile) {
    await press("小菲");
  }
  await press("小周");
  if (order === "先下麦") {
    await act(async () => { renderer!.update(panel([second], [sender, first, second])); });
    await act(async () => { await vi.advanceTimersByTimeAsync(16); });
    expect(button("小菲")).toBeUndefined();
    expect(renderer!.root.findByType(GiftRecipientLeftPrompt).props.visible).toBe(false);
  } else if (order === "先离房") {
    await act(async () => { renderer!.update(panel([first, second], [sender, second])); });
    await act(async () => { await vi.advanceTimersByTimeAsync(16); });
  }
  await act(async () => { renderer!.update(panel([second], [sender, second])); });
  await act(async () => { await vi.advanceTimersByTimeAsync(16); });
  expect(renderer!.root.findByType(GiftRecipientLeftPrompt).props.visible).toBe(true);
  expect(renderer!.root.findByType(PrivateGiftSheet).props.active).toBe(false);
  expect(button("小菲")).toBeUndefined();
  expect(button("小周").props.accessibilityState.checked).toBe(true);
  expect(sendRoom).not.toHaveBeenCalled();
  await press("关闭送礼失败提示");
  expect(props.onClose).not.toHaveBeenCalled();
  expect(button("赠送礼物").props.disabled).toBe(false);
  await act(async () => { renderer!.update(panel([second], [sender, second])); });
  await act(async () => { await vi.advanceTimersByTimeAsync(16); });
  expect(renderer!.root.findByType(GiftRecipientLeftPrompt).props.visible).toBe(false);
  if (order !== "先下麦") {
    expect(showToast).not.toHaveBeenCalled();
  }
});

it.each(["改选对象", "收起面板", "重新上麦", "切换资料卡", "退出活动状态"])(
  "频道下麦后%s，再离房不会弹出过期的收礼人提示", async (action) => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (callback: () => void) => setTimeout(callback, 16));
    vi.stubGlobal("cancelAnimationFrame", clearTimeout);
    useRoomCatalog();
    const { ChannelGiftPanel } = await import("@/features/channel/components/ChannelGiftPanel");
    const sender = { userId: "52", nickname: "小泽" };
    const first = { userId: "71", nickname: "小菲" };
    const second = { userId: "82", nickname: "小周" };
    const panel = (micRecipients: typeof first[], members: typeof first[], visible = true, initialRecipient = first, active = true) => (
      <ChannelGiftPanel {...props} ref={createRef<PrivateGiftSheetHandle>()} giftOriginRef={() => undefined}
        sender={sender} micRecipients={micRecipients} members={members} initialRecipient={initialRecipient}
        initialRecipientOnMic visible={visible} active={active} roomId="88" roomVersion="1" />
    );
    await act(async () => { renderer = create(panel([first, second], [sender, first, second])); });
    await act(async () => { renderer!.update(panel([second], [sender, first, second])); });
    await act(async () => { await vi.advanceTimersByTimeAsync(16); });
    let initialRecipient = first;
    if (action === "改选对象") {
      await press("小周");
    } else if (action === "收起面板") {
      await act(async () => { renderer!.update(panel([second], [sender, first, second], false)); });
    } else if (action === "重新上麦") {
      await act(async () => { renderer!.update(panel([first, second], [sender, first, second])); });
      expect(button("小菲").props.accessibilityState.checked).toBe(false);
    } else if (action === "切换资料卡") {
      initialRecipient = second;
      await act(async () => { renderer!.update(panel([second], [sender, first, second], true, second)); });
    } else {
      await act(async () => { renderer!.update(panel([second], [sender, first, second], true, first, false)); });
    }
    await act(async () => { renderer!.update(panel([second], [sender, second], true, initialRecipient)); });
    await act(async () => { await vi.advanceTimersByTimeAsync(16); });
    expect(renderer!.root.findByType(GiftRecipientLeftPrompt).props.visible).toBe(false);
    expect(sendRoom).not.toHaveBeenCalled();
  },
);

it.each([
  { room: "频道房", scene: "channel-room", panelVisible: true },
  { room: "语聊房", scene: "voice-room", panelVisible: false },
] as const)("$room 飞行与大动效同步开始，素材播完不打断飞行和七瓣礼物圈", async ({ scene, panelVisible }) => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, blob: async () => ({}) })));
  vi.stubGlobal("FileReader", class {
    result = "data:application/octet-stream;base64,c3ZnYQ==";
    onload?: () => void;
    readAsDataURL() {
      this.onload?.();
    }
  });
  const { RoomGiftPlayback } = await import("./RoomGiftPlayback");
  const { GiftAnimation } = await import("./GiftAnimation");
  const { RoomGiftFlight } = await import("./RoomGiftFlight");
  const sender = { userId: "52", nickname: "小泽" };
  const seat = { measureInWindow: vi.fn((measure) => measure(80, 200, 36, 36)) };
  const getSeat = vi.fn((id: string) => id === "82" ? seat as unknown as View : undefined);
  const buttonAnchor = { measureInWindow: vi.fn((measure) => measure(160, 750, 36, 36)) };
  const onFinished = vi.fn();
  await act(async () => {
    renderer = create(
      <RoomGiftPlayback
        entries={[{
          order: {
            id: "local-order",
            sender,
            recipients: [{ userId: "71", nickname: "麦下成员" }, { userId: "82", nickname: "麦上成员" }],
            gift: { giftId: "101", name: "红花", price: 300, iconUrl: "https://example.test/101.png", mobileAnimationUrl: "https://example.test/101.svga", animationSize: "LARGE" },
            quantity: 1,
            sentAt: Date.now(),
          },
          origin: Promise.resolve({ x: 45, y: 550 }),
        }]}
        scene={scene}
        viewport={{ top: 88, bottom: 80 }}
        senderId={sender.userId}
        getSeat={getSeat}
        micRecipientIds={new Set(["82"])}
        giftButtonRef={{ current: buttonAnchor as unknown as View }}
        panelVisible={panelVisible}
        onFinished={onFinished}
      />,
      { createNodeMock: (element) => (element.props as { collapsable?: boolean }).collapsable === false
        ? { measureInWindow: (measure: (x: number, y: number, width: number, height: number) => void) => measure(0, 0, 375, 812) }
        : null },
    );
  });
  expect(renderer!.root.findAllByType(AnimationImageHost)).toHaveLength(0);
  const hasLoadingHint = () => renderer!.root.findAll((node) => node.type === "Text" as ElementType
    && node.props.children === "动效加载中…").length > 0;
  expect(hasLoadingHint()).toBe(false);
  await act(async () => { await vi.advanceTimersByTimeAsync(350); });
  expect(hasLoadingHint()).toBe(true);
  await act(async () => {
    const player = renderer!.root.findByType("WebView" as ElementType);
    player.props.onMessage({ nativeEvent: { data: JSON.stringify({ type: "ready" }) } });
    player.props.onMessage({ nativeEvent: { data: JSON.stringify({ type: "started", id: "local-order" }) } });
  });
  expect(hasLoadingHint()).toBe(false);
  expect(getSeat).not.toHaveBeenCalledWith("71");
  expect(getSeat).toHaveBeenCalledWith("82");
  expect(seat.measureInWindow).toHaveBeenCalledOnce();
  expect(buttonAnchor.measureInWindow).toHaveBeenCalledTimes(panelVisible ? 0 : 1);
  const stage = renderer!.root.findByType(GiftAnimation).parent!;
  const flight = renderer!.root.findByType(RoomGiftFlight).parent!;
  expect(stage.props.style[0].zIndex).toBeGreaterThan(flight.props.style.zIndex);
  expect(stage.props.pointerEvents).toBe("box-none");
  expect(renderer!.root.findAllByType(AnimationImageHost).some(({ props: image }) => image.style?.width === 68)).toBe(true);
  expect(renderer!.root.findAllByType(AnimationImageHost)).toHaveLength(8);
  expect(button("跳过礼物动效")).toBeUndefined();
  await act(async () => {
    renderer!.root.findByType("WebView" as ElementType).props.onMessage({ nativeEvent: { data: JSON.stringify({ type: "finished", id: "local-order" }) } });
  });
  expect(renderer!.root.findAllByType(AnimationImageHost)).toHaveLength(8);
  await act(async () => { await vi.advanceTimersByTimeAsync(2399); });
  expect(onFinished).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(onFinished).toHaveBeenCalledWith("local-order");
});

it.each(["channel-room", "voice-room"] as const)("%s 无动画资源不挂中央效果，仅保留原有飞行和头像光圈", async (scene) => {
  vi.useFakeTimers();
  const { RoomGiftPlayback } = await import("./RoomGiftPlayback");
  const { StaticGiftEffect } = await import("./GiftAnimation");
  const { RoomGiftFlight } = await import("./RoomGiftFlight");
  const onFinished = vi.fn();
  const iconUrl = "https://example.test/static-only.png";
  const seat = { measureInWindow: (measure: (x: number, y: number, width: number, height: number) => void) => measure(80, 200, 36, 36) } as View;
  const order: RoomGiftOrder = {
    id: "static-only", sender: { userId: "52", nickname: "送礼人" }, recipients: [{ userId: "82", nickname: "收礼人" }],
    gift: { giftId: "static", name: "静态礼物", price: 1, staticResourceUrl: iconUrl, animationSize: "LARGE" }, quantity: 1, sentAt: Date.now(),
  };
  const entries = [{ order, origin: Promise.resolve({ x: 100, y: 600 }) }];
  function Playback() {
    const [finished, setFinished] = useState(false);
    return <RoomGiftPlayback entries={finished ? [] : entries} scene={scene} viewport={{ top: 88, bottom: 80 }}
      senderId="52" getSeat={() => seat} micRecipientIds={new Set(["82"])} giftButtonRef={{ current: seat }} panelVisible
      onFinished={(id) => { onFinished(id); setFinished(true); }} />;
  }
  await act(async () => { renderer = create(<Playback />, { createNodeMock: () => seat }); });
  expect(renderer!.root.findAllByType(StaticGiftEffect)).toHaveLength(0);
  expect(renderer!.root.findAllByType(RoomGiftFlight)).toHaveLength(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(2399); });
  expect(onFinished).not.toHaveBeenCalled();
  expect(renderer!.root.findAllByType(StaticGiftEffect)).toHaveLength(0);
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(renderer!.root.findAllByType(RoomGiftFlight)).toHaveLength(0);
  expect(onFinished).toHaveBeenCalledExactlyOnceWith("static-only");
});

it("其他人送给麦下成员的无动画礼物立即完成，不挂图标或弹道", async () => {
  vi.useFakeTimers();
  const { RoomGiftPlayback } = await import("./RoomGiftPlayback");
  const { StaticGiftEffect } = await import("./GiftAnimation");
  const { RoomGiftFlight } = await import("./RoomGiftFlight");
  const onFinished = vi.fn();
  const getSeat = vi.fn();
  const order: RoomGiftOrder = { id: "remote-static", sender: { userId: "99", nickname: "其他人" },
    recipients: [{ userId: "82", nickname: "麦下成员" }], gift: { giftId: "static", name: "静态礼物", price: 1 }, quantity: 1, sentAt: Date.now() };
  const entries = [{ order, origin: Promise.resolve(null) }];
  function Playback() {
    const [finished, setFinished] = useState(false);
    return <RoomGiftPlayback entries={finished ? [] : entries} scene="channel-room" viewport={{ top: 88, bottom: 80 }}
      senderId="52" getSeat={getSeat} micRecipientIds={new Set()} giftButtonRef={{ current: null }} panelVisible={false}
      onFinished={(id) => { onFinished(id); setFinished(true); }} />;
  }
  await act(async () => { renderer = create(<Playback />); });
  expect(renderer!.root.findAllByType(StaticGiftEffect)).toHaveLength(0);
  expect(renderer!.root.findAllByType(RoomGiftFlight)).toHaveLength(0);
  expect(getSeat).not.toHaveBeenCalled();
  expect(onFinished).toHaveBeenCalledExactlyOnceWith("remote-static");
  expect(vi.getTimerCount()).toBe(0);
});

it.each([false, true])("服务端拒绝已离房收礼人时，房间面板弹出专用提示（频道=%s）", async (channel) => {
  vi.useFakeTimers();
  useRoomCatalog();
  const { GiftSendRejectedError } = await import("../gift.api");
  const { VoiceRoomGiftPanel } = await import("@/features/voice-room/components/VoiceRoomGiftPanel");
  const { ChannelGiftPanel } = await import("@/features/channel/components/ChannelGiftPanel");
  const sender = { userId: props.senderId, nickname: props.senderName };
  sendRoom.mockRejectedValueOnce(new GiftSendRejectedError("收礼人已离开房间", false, ["71"]));
  await act(async () => {
    renderer = create(channel
      ? <ChannelGiftPanel {...props} ref={createRef<PrivateGiftSheetHandle>()} giftOriginRef={() => undefined}
        sender={sender} members={[sender, ...roomRecipients]} micRecipients={roomRecipients} initialRecipient={roomRecipients[0]}
        initialRecipientOnMic visible roomId="88" roomVersion="1" />
      : <VoiceRoomGiftPanel {...props} sender={sender} members={[sender, ...roomRecipients]} initialRecipientId="71" roomId="88" bottomInset={16} />);
  });
  await tapRoomGift();
  await act(async () => { await vi.advanceTimersByTimeAsync(300); });
  expect(sendRoom).toHaveBeenCalledOnce();
  expect(renderer!.root.findByType(GiftRecipientLeftPrompt).props.visible).toBe(true);
  expect(props.onSent).not.toHaveBeenCalled();
  expect(button("小菲").props.accessibilityState.checked).toBe(false);
});

it("语聊房部分成功仍回显成功对象，并为离房对象弹出拦截提示", async () => {
  useRoomCatalog();
  const { VoiceRoomGiftPanel } = await import("@/features/voice-room/components/VoiceRoomGiftPanel");
  sendRoom.mockResolvedValueOnce(Object.assign(new Map([["82", "order-82"]]), { leftRecipientIds: ["71"] }));
  await act(async () => { renderer = create(<VoiceRoomGiftPanel {...props}
    sender={{ userId: props.senderId, nickname: props.senderName }} members={roomRecipients} roomId="88" bottomInset={16} />); });
  await tapRoomGift();
  expect(props.onSent).toHaveBeenCalledWith(expect.objectContaining({ recipients: [roomRecipients[1]] }));
  expect(renderer!.root.findByType(GiftRecipientLeftPrompt).props.visible).toBe(true);
});

it("切房后迟到的离房拒绝不能弹到新房间", async () => {
  useRoomCatalog();
  const { GiftSendRejectedError } = await import("../gift.api");
  let reject!: (error: Error) => void;
  sendRoom.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail; }));
  const onRecipientsLeft = vi.fn();
  const panel = (roomId: string) => <PrivateGiftSheet active token="token" senderId="52" senderName="我" onClose={props.onClose} onRecharge={props.onRecharge}
    room={{ roomId, source: "ROOM_BAR", recipients: roomRecipients, recipientBar: null, bottomInset: 0, onSent: props.onSent, onRecipientsLeft }} />;
  await act(async () => { renderer = create(panel("88")); });
  let pending!: Promise<unknown>;
  await act(async () => { pending = button("赠送礼物").props.onPress(); });
  await act(async () => { renderer!.update(panel("99")); });
  await act(async () => { reject(new GiftSendRejectedError("收礼人已离开房间", false, ["71"])); await pending; });
  expect(onRecipientsLeft).not.toHaveBeenCalled();
});
