import { createRequire } from "node:module";
import { createRef, type ElementType, type ReactNode } from "react";
import { Keyboard, StyleSheet, type View } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AppPrompt } from "@/shared/ui/AppPrompt";
import type { PrivateGiftSheetHandle } from "./PrivateGiftSheet";

const { send, randomUUID, wallet, useQuery, back, playAudio, audioState } = vi.hoisted(() => ({
  send: vi.fn(),
  randomUUID: vi.fn(() => "gift-request-1"),
  wallet: { balance: 100 },
  useQuery: vi.fn(),
  back: vi.fn(),
  playAudio: vi.fn(),
  audioState: { ready: true },
}));

vi.mock("@/core/network/api-client", () => ({ apiClient: vi.fn() }));
vi.mock("@/core/config/links", () => ({ APP_LINKS: { rechargeAgreement: "https://example.test" } }));
vi.mock("../gift.api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../gift.api")>(),
  sendPrivateGift: send,
}));
vi.mock("expo-crypto", () => ({ randomUUID }));
vi.mock("expo-audio", () => {
  const player = { seekTo: async () => undefined, play: playAudio, get isLoaded() { return audioState.ready; } };
  return { useAudioPlayer: () => player };
});
vi.mock("expo-image", () => ({ Image: "AnimationImage" }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
vi.mock("expo-router", () => ({ router: { back }, useLocalSearchParams: () => ({}) }));
vi.mock("@esports/auth", () => ({
  useAuthStore: (selector: (state: { user: { id: string } }) => unknown) => selector({ user: { id: "52" } }),
}));
vi.mock("@fluentui/react-native-icons", () => ({
  Checkmark16Regular: "Icon", ChevronDown16Regular: "Icon", ChevronRight16Regular: "Icon", GiftRegular: "Icon",
  Couch24Regular: "Icon", Diamond20Filled: "Icon", Dismiss24Regular: "Icon", Gift24Regular: "Icon",
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useInfiniteQuery: () => ({}),
  useQuery: useQuery.mockImplementation(({ queryKey, enabled }: { queryKey: string[]; enabled?: boolean }) => ({
    data: enabled === false ? undefined : queryKey[1] === "wallet" ? wallet.balance : {
      enabled: true,
      categories: [{ categoryId: "gift", name: "礼物", gifts: [{ giftId: "42", name: "粉玫晶束", price: 50 }] }],
      quantities: [3, 5, 10],
    },
  })),
}));
vi.mock("react-native", () => ({
  ActivityIndicator: "Indicator",
  AppState: { currentState: "active", addEventListener: () => ({ remove: vi.fn() }) },
  BackHandler: { addEventListener: () => ({ remove: vi.fn() }) },
  Easing: { linear: vi.fn(), quad: vi.fn(), inOut: vi.fn() },
  Keyboard: { dismiss: vi.fn(), addListener: () => ({ remove: vi.fn() }) },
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
    timing: (_: unknown, { duration }: { duration: number }) => {
      let timer: ReturnType<typeof setTimeout>;
      return {
        start: (done: (result: { finished: boolean }) => void) => { timer = setTimeout(() => done({ finished: true }), duration); },
        stop: () => clearTimeout(timer),
      };
    },
  },
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 44, bottom: 34 }) }));
vi.mock("@/shared/ui/AppPrompt", () => ({ AppPrompt: "Prompt" }));
vi.mock("@/shared/ui/BottomSheet", () => ({
  BottomSheet: ({ visible, children }: { visible: boolean; children: ReactNode }) => visible ? children : null,
}));
vi.mock("@/shared/ui/CachedImage", () => ({ CachedImage: "Image" }));
vi.mock("@/shared/ui/ScreenHeader", () => ({ ScreenHeader: "ScreenHeader" }));
vi.mock("@/shared/ui/app-toast", () => ({ showToast: vi.fn() }));

const requireAsset = createRequire(import.meta.url);
for (const extension of [".png", ".webp", ".m4a", ".svg", ".ttf"]) {
  requireAsset.extensions[extension] = (module) => { module.exports = 1; };
}
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const { PrivateGiftSheet } = await import("./PrivateGiftSheet");
const PressableHost = "Pressable" as unknown as ElementType;
const TextInputHost = "TextInput" as unknown as ElementType;
const ListHost = "List" as unknown as ElementType;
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
  send.mockReset();
  wallet.balance = 100;
  audioState.ready = true;
});

afterEach(async () => {
  await act(async () => { renderer?.unmount(); });
  renderer = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function button(label: string | number) {
  return renderer!.root.findAllByType(PressableHost).find((node) => (
    node.props.accessibilityLabel === label ||
    node.findAllByType("Text" as unknown as ElementType).some((text) => text.props.children === label)
  ))!;
}

async function press(label: string | number) {
  await act(async () => { await button(label).props.onPress(); });
}

async function loadMockSheet() {
  vi.stubGlobal("__DEV__", true);
  vi.stubEnv("EXPO_PUBLIC_GIFT_MOCK", "1");
  vi.resetModules();
  const { PrivateGiftSheet: MockPrivateGiftSheet } = await import("./PrivateGiftSheet");
  const mock = await import("../gift.mock");
  return { MockPrivateGiftSheet, ...mock };
}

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

it("按后台分类顺序展示，已打开面板中的下架礼物会被拦截并刷新", async () => {
  const { MockPrivateGiftSheet, useGiftMockStore, takeMockGiftOffSale } = await loadMockSheet();
  await act(async () => { renderer = create(<MockPrivateGiftSheet {...props} />); });
  const ids = () => renderer!.root.findByType(ListHost).props.data.map((gift: { giftId: string }) => gift.giftId);
  expect(ids().slice(0, 3)).toEqual(["mock-rose", "mock-starlight", "mock-heart"]);
  await press("精选");
  expect(ids()).toEqual(["mock-crown", "mock-spark"]);
  await press("礼物");

  takeMockGiftOffSale("mock-rose");
  expect(ids()[0]).toBe("mock-rose");
  await press("赠送礼物");
  expect(renderer!.root.findByType(AppPrompt).props.message).toContain("已下架");
  expect(ids()[0]).toBe("mock-starlight");
  expect(button("赠送礼物").props.disabled).toBe(true);
  expect(useGiftMockStore.getState().accounts).toEqual({});
  expect(props.onSent).not.toHaveBeenCalled();
});

it("模拟充值返回后保留所选分类和数量，手动送出后双方各新增一张 ×10 卡片", async () => {
  const { MockPrivateGiftSheet, useGiftMockStore } = await loadMockSheet();
  const { MockGiftRechargeScreen } = await import("./MockGiftRechargeScreen");
  const render = (recharge = false) => (
    <>
      <MockPrivateGiftSheet {...props} active={!recharge} />
      {recharge ? <MockGiftRechargeScreen /> : null}
    </>
  );
  await act(async () => {
    useGiftMockStore.setState({
      accounts: { "52": { balance: 90, messagesByPeer: {}, playedGiftIds: new Set(), pendingGiftPlaybackByPeer: {} } },
    });
    renderer = create(render());
  });
  await press("精选");
  const list = renderer!.root.findByType(ListHost);
  const tile = list.props.renderItem({ item: list.props.data[1] });
  await act(async () => { tile.props.children.props.onPress(); });
  await press("赠送数量，当前1");
  await press(10);
  await press("充值后赠送");
  expect(props.onRecharge).toHaveBeenCalledOnce();
  expect(props.onClose).not.toHaveBeenCalled();

  await act(async () => { renderer!.update(render(true)); });
  expect(button("确认支付 ¥100").props.disabled).toBe(true);
  await act(async () => { renderer!.root.findByType(TextInputHost).props.onChangeText("100.1"); });
  await press("同意盼之电竞购买须知");
  await press("确认支付 ¥100.1");
  expect(back).toHaveBeenCalledOnce();
  await act(async () => { renderer!.update(render()); });
  expect(button("精选").props.accessibilityState.selected).toBe(true);
  expect(button("赠送数量，当前10")).toBeTruthy();
  await act(async () => { await Promise.all([button("赠送礼物").props.onPress(), button("赠送礼物").props.onPress()]); });

  const { accounts, wallets } = useGiftMockStore.getState();
  const sent = accounts["52"].messagesByPeer["71"][0];
  expect(accounts["52"].balance).toBe(101);
  expect(sent).toMatchObject({ kind: "gift", giftName: "闪闪发光", quantity: 10, isMine: true });
  expect(accounts["71"].messagesByPeer["52"]).toEqual([{ ...sent, isMine: false }]);
  expect(accounts["71"].balance).toBe(9999);
  expect(wallets["52"].transactions.slice(0, 2).map(({ currency, amount }) => [currency, amount]))
    .toEqual([["diamond", -990], ["diamond", 1001]]);
  expect(send).not.toHaveBeenCalled();
  expect(props.onSent).toHaveBeenCalledExactlyOnceWith(sent);
  expect(props.onClose).toHaveBeenCalledOnce();
});

it("竹子兑换校验余额，余额和两种货币的流水同时更新", async () => {
  const { useGiftMockStore } = await loadMockSheet();
  const { WalletExchangeDialog } = await import("@/features/mine/components/WalletExchangeDialog");
  const onSuccess = vi.fn();
  await act(async () => {
    renderer = create(<WalletExchangeDialog userId="52" token="token" balance={300_000} onSuccess={onSuccess} onClose={vi.fn()} />);
  });
  const input = renderer!.root.findByType(TextInputHost);
  await act(async () => { input.props.onChangeText("3001"); });
  expect(button("确认兑换").props.disabled).toBe(true);
  expect(useGiftMockStore.getState().wallets).toEqual({});

  await act(async () => { input.props.onChangeText("5"); });
  await act(async () => {
    button("确认兑换").props.onPress();
    button("确认兑换").props.onPress();
  });
  const { accounts, wallets } = useGiftMockStore.getState();
  expect(accounts["52"].balance).toBe(10004);
  expect(wallets["52"].bamboo).toBe(299500);
  expect(wallets["52"].transactions.slice(0, 2).map(({ currency, amount }) => [currency, amount]))
    .toEqual([["diamond", 5], ["bamboo", -500]]);
  expect(onSuccess).toHaveBeenCalledOnce();
});

it.each([true, false])("全动效直接挂载自动播放，音频是否已就绪 %s", async (audioReady) => {
  vi.useFakeTimers();
  audioState.ready = audioReady;
  const { sendMockPrivateGift } = await loadMockSheet();
  const { MockGiftAnimation } = await import("./MockGiftAnimation");
  const finish = vi.fn();
  const gift = sendMockPrivateGift({ ...props, giftId: "mock-rose", quantity: 10, requestNo: "once" });
  await act(async () => { renderer = create(<MockGiftAnimation gift={null} preload onFinished={finish} />); });
  expect(renderer!.root.findByType(AnimationImageHost).props.autoplay).toBe(false);
  await act(async () => { renderer!.update(<MockGiftAnimation gift={gift} preload onFinished={finish} />); });
  const image = renderer!.root.findByType(AnimationImageHost);
  expect(image.props.autoplay).toBe(true);
  expect(image.parent?.props.style).toContainEqual({ width: "100%", height: "100%" });
  await act(async () => { image.props.onDisplay(); image.props.onDisplay(); });
  expect(playAudio).toHaveBeenCalledTimes(audioReady ? 1 : 0);
  await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
  expect(finish).toHaveBeenCalledOnce();
});

it("全动效资源加载失败时降级为 1.5 秒静态动效", async () => {
  vi.useFakeTimers();
  const { sendMockPrivateGift } = await loadMockSheet();
  const { MockGiftAnimation } = await import("./MockGiftAnimation");
  const finish = vi.fn();
  const gift = sendMockPrivateGift({ ...props, giftId: "mock-starlight", quantity: 1, requestNo: "fallback" });
  await act(async () => { renderer = create(<MockGiftAnimation gift={gift} preload onFinished={finish} />); });
  const image = renderer!.root.findByType(AnimationImageHost);
  expect(image.parent?.props.style).toContainEqual({ width: "51.5%", height: "51.5%" });
  await act(async () => { image.props.onError(); });
  expect(renderer!.root.findByType(AnimationImageHost).props.autoplay).toBeUndefined();
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
  expect(finish).toHaveBeenCalledOnce();
  expect(playAudio).not.toHaveBeenCalled();
});

it.each([
  ["mock-rose", "100%"],
  ["mock-sweet", "76%"],
  ["mock-starlight", "51.5%"],
])("私聊礼物 %s 在居中的 %s 热区内等比播放", async (giftId, region) => {
  const { sendMockPrivateGift } = await loadMockSheet();
  const { MockGiftAnimation } = await import("./MockGiftAnimation");
  const gift = sendMockPrivateGift({ ...props, giftId, quantity: 1, requestNo: "region" });
  await act(async () => { renderer = create(<MockGiftAnimation gift={gift} preload onFinished={vi.fn()} />); });
  const image = renderer!.root.findByType(AnimationImageHost);
  expect(image.parent?.props.style).toContainEqual({ width: region, height: region });
  expect(image.parent?.props.pointerEvents).toBe("none");
  expect(image.parent?.parent?.props.style).toContainEqual(expect.objectContaining({ alignItems: "center", justifyContent: "center" }));
  expect(image.props.contentFit).toBe("contain");
});

it("收礼卡片进入可见区才播放，离开页面或滚回同一张卡片不会重播", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => setTimeout(callback, 16));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  const { sendMockPrivateGift } = await loadMockSheet();
  const { useMockGiftPlayback } = await import("../use-mock-gift-playback");
  const order = sendMockPrivateGift({ ...props, giftId: "mock-rose", quantity: 10, requestNo: "received" });
  function PlaybackProbe({ canPlay }: { canPlay: boolean }) {
    const { playingGift, finish, updateViewableGifts } = useMockGiftPlayback({
      userId: props.receiverId, conversationId: props.senderId, canPlay,
    });
    return (
      <>
        <PressableHost accessibilityLabel="进入可见区" onPress={() => updateViewableGifts([order.id])} />
        <PressableHost accessibilityLabel="移出可见区" onPress={() => updateViewableGifts([])} />
        {playingGift ? <PressableHost accessibilityLabel={playingGift.id} onPress={finish} /> : null}
      </>
    );
  }

  await act(async () => { renderer = create(<PlaybackProbe canPlay={false} />); });
  expect(button(order.id)).toBeUndefined();
  await press("进入可见区");
  await act(async () => { await vi.advanceTimersByTimeAsync(16); });
  expect(button(order.id)).toBeUndefined();

  await act(async () => { renderer!.update(<PlaybackProbe canPlay />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(16); });
  expect(button(order.id)).toBeTruthy();
  await press(order.id);
  await press("移出可见区");
  await press("进入可见区");
  await act(async () => { await vi.advanceTimersByTimeAsync(16); });
  expect(button(order.id)).toBeUndefined();

  await act(async () => { renderer!.update(<PlaybackProbe key="reopened" canPlay />); });
  await press("进入可见区");
  await act(async () => { await vi.advanceTimersByTimeAsync(16); });
  expect(button(order.id)).toBeUndefined();
});

it("连续收礼首次可见就排队，快速划出后仍按首次可见顺序各播一次", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => setTimeout(callback, 16));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  const { sendMockPrivateGift } = await loadMockSheet();
  const { useMockGiftPlayback } = await import("../use-mock-gift-playback");
  const [first, second, third, unseen] = ["first", "second", "third", "unseen"].map((requestNo) => (
    sendMockPrivateGift({ ...props, giftId: "mock-rose", quantity: 1, requestNo }).id
  ));

  function PlaybackProbe({ canPlay }: { canPlay: boolean }) {
    const { playingGift, finish, updateViewableGifts } = useMockGiftPlayback({
      userId: props.receiverId, conversationId: props.senderId, canPlay,
    });
    return (
      <>
        <PressableHost accessibilityLabel="报告可见卡片" onPress={updateViewableGifts} />
        {playingGift ? <PressableHost accessibilityLabel={playingGift.id} onPress={finish} /> : null}
      </>
    );
  }

  await act(async () => { renderer = create(<PlaybackProbe canPlay />); });
  const report = () => button("报告可见卡片").props.onPress;
  await act(async () => { report()([first]); });
  await act(async () => { await vi.advanceTimersByTimeAsync(16); });
  expect(button(first)).toBeTruthy();
  await act(async () => {
    report()([second, second]);
    report()([]);
    report()([third, second]);
    report()([]);
  });
  await act(async () => { await vi.advanceTimersByTimeAsync(16); });
  expect(button(first)).toBeTruthy();
  expect(button(second)).toBeUndefined();

  await press(first);
  await act(async () => { await vi.advanceTimersByTimeAsync(16); });
  expect(button(second)).toBeTruthy();
  expect(button(third)).toBeUndefined();

  await press(second);
  await act(async () => { renderer!.update(<PlaybackProbe key="reopened" canPlay={false} />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(16); });
  expect(button(third)).toBeUndefined();
  await act(async () => { renderer!.update(<PlaybackProbe key="reopened" canPlay />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(16); });
  expect(button(third)).toBeTruthy();
  await press(third);

  await act(async () => { report()([first, second, third]); });
  await act(async () => { await vi.advanceTimersByTimeAsync(16); });
  for (const id of [first, second, third, unseen]) {
    expect(button(id)).toBeUndefined();
  }
});

it("语聊房可全麦或单选，按人数计费，送出后保留面板和选择", async () => {
  const { useGiftMockStore } = await loadMockSheet();
  const { VoiceRoomGiftPanel } = await import("@/features/voice-room/components/VoiceRoomGiftPanel");
  const sender = { userId: "52", nickname: "小泽" };
  const members = [sender, { userId: "71", nickname: "小菲" }, { userId: "82", nickname: "小周" }, { userId: "invite", nickname: "邀请用户" }];
  const roomKey = "88:1";
  const onSent = vi.fn();
  await act(async () => { renderer = create(
    <VoiceRoomGiftPanel {...props} sender={sender} members={members} roomId="88" roomKey={roomKey} bottomInset={16} onSent={onSent} />,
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
  await act(async () => { await Promise.all([button("赠送礼物").props.onPress(), button("赠送礼物").props.onPress()]); });

  expect(useGiftMockStore.getState().accounts["52"].balance).toBe(3999);
  expect(useGiftMockStore.getState().roomOrders[roomKey]).toMatchObject([{
    recipients: members.slice(1, 3), quantity: 10, gift: { giftId: "room-mock-rose", name: "缤纷小红花" },
  }]);
  expect(onSent).toHaveBeenCalledOnce();
  expect(props.onClose).not.toHaveBeenCalled();
  expect(button("赠送数量，当前10")).toBeTruthy();
  expect(button("全麦").props.accessibilityState.checked).toBe(true);
  await press("充值后赠送");
  expect(props.onRecharge).toHaveBeenCalledOnce();
  expect(button("赠送数量，当前10")).toBeTruthy();
  expect(button("全麦").props.accessibilityState.checked).toBe(true);
  expect(useGiftMockStore.getState().roomOrders[roomKey]).toHaveLength(1);
  expect(send).not.toHaveBeenCalled();
});

it("资料卡预选成员离房后会取消选择并阻止赠送", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => setTimeout(callback, 16));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  await loadMockSheet();
  const { VoiceRoomGiftPanel } = await import("@/features/voice-room/components/VoiceRoomGiftPanel");
  const { showToast } = await import("@/shared/ui/app-toast");
  const sender = { userId: "52", nickname: "小泽" };
  const first = { userId: "71", nickname: "小菲" };
  const second = { userId: "82", nickname: "小周" };
  const panel = (members: typeof first[]) => (
    <VoiceRoomGiftPanel {...props} sender={sender} members={members} roomId="88" roomKey="88:1" bottomInset={16} initialRecipientId="71" />
  );
  await act(async () => { renderer = create(panel([sender, first, second])); });
  expect(button("小菲").props.accessibilityState.checked).toBe(true);
  expect(button("小周").props.accessibilityState.checked).toBe(false);
  await act(async () => { renderer!.update(panel([sender, second])); });
  expect(button("请选择收礼人").props.disabled).toBe(true);
  await act(async () => { await vi.advanceTimersByTimeAsync(16); });
  expect(showToast).toHaveBeenCalledWith("小菲 已离开房间");
});

it("语聊房面板打开后首批成员同步时默认选中，主动取消后可重新选择并赠送", async () => {
  const { useGiftMockStore } = await loadMockSheet();
  const { VoiceRoomGiftPanel } = await import("@/features/voice-room/components/VoiceRoomGiftPanel");
  const sender = { userId: "52", nickname: "小泽" };
  const recipient = { userId: "71", nickname: "11-女玩" };
  const panel = (members: typeof sender[]) => (
    <VoiceRoomGiftPanel {...props} sender={sender} members={members} roomId="88" roomKey="88:1" bottomInset={16} />
  );
  await act(async () => { renderer = create(panel([sender])); });
  expect(button("请选择收礼人").props.disabled).toBe(true);

  await act(async () => { renderer!.update(panel([sender, recipient])); });
  expect(button("全麦").props.accessibilityState.checked).toBe(true);
  expect(button("11-女玩").props.accessibilityState.checked).toBe(true);
  const list = renderer!.root.findByType(ListHost);
  const starlight = list.props.data.find((item: { giftId: string }) => item.giftId === "room-mock-starlight");
  await act(async () => { list.props.renderItem({ item: starlight }).props.children.props.onPress(); });
  await press("赠送数量，当前1");
  await press(66);

  await press("11-女玩");
  await act(async () => { renderer!.update(panel([sender, { ...recipient }])); });
  expect(button("请选择收礼人").props.disabled).toBe(true);
  expect(button("全麦").props.accessibilityState.checked).toBe(false);
  expect(useGiftMockStore.getState().roomOrders["88:1"]).toBeUndefined();

  await press("11-女玩");
  await press("赠送礼物");
  const { accounts, roomOrders } = useGiftMockStore.getState();
  expect(accounts["52"].balance).toBe(3465);
  expect(roomOrders["88:1"]).toMatchObject([{ recipients: [recipient], quantity: 66 }]);
});

it("语聊房长按每半秒连送，松手立即停止且不会额外送出一笔", async () => {
  vi.useFakeTimers();
  randomUUID.mockReturnValueOnce("hold-1").mockReturnValueOnce("hold-2").mockReturnValueOnce("hold-3").mockReturnValueOnce("tap-1");
  const { useGiftMockStore } = await loadMockSheet();
  const { VoiceRoomGiftPanel } = await import("@/features/voice-room/components/VoiceRoomGiftPanel");
  const sender = { userId: "52", nickname: "小泽" };
  const recipient = { userId: "71", nickname: "小菲" };
  await act(async () => { renderer = create(
    <VoiceRoomGiftPanel {...props} sender={sender} members={[sender, recipient]} roomId="88" roomKey="88:1" bottomInset={16} />,
  ); });
  const list = renderer!.root.findByType(ListHost);
  const star = list.props.data.find((item: { giftId: string }) => item.giftId === "room-mock-starlight");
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
  expect(useGiftMockStore.getState().accounts["52"].balance).toBe(7029);

  await act(async () => { control.onPressOut(); await control.onPress(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
  expect(props.onSent).toHaveBeenCalledTimes(3);
  expect(props.onRecharge).not.toHaveBeenCalled();
  expect(useGiftMockStore.getState().roomOrders["88:1"].map(({ quantity }) => quantity)).toEqual([10, 10, 10]);
  expect(button("赠送礼物")).toBeTruthy();

  await press("赠送数量，当前10");
  await press(1);
  const tapControl = button("赠送礼物").props;
  await act(async () => { tapControl.onPressIn(); tapControl.onPressOut(); await tapControl.onPress(); });
  expect(props.onSent).toHaveBeenCalledTimes(4);
  expect(useGiftMockStore.getState().accounts["52"].balance).toBe(6930);
});

it("语聊房长按时余额不足会停下，点击后才打开充值", async () => {
  vi.useFakeTimers();
  randomUUID.mockReturnValueOnce("last-affordable");
  const { useGiftMockStore } = await loadMockSheet();
  const { VoiceRoomGiftPanel } = await import("@/features/voice-room/components/VoiceRoomGiftPanel");
  const sender = { userId: "52", nickname: "小泽" };
  const recipient = { userId: "71", nickname: "小菲" };
  await act(async () => {
    useGiftMockStore.setState({ accounts: {
      "52": { balance: 500, messagesByPeer: {}, playedGiftIds: new Set(), pendingGiftPlaybackByPeer: {} },
    } });
    renderer = create(<VoiceRoomGiftPanel {...props} sender={sender} members={[sender, recipient]} roomId="88" roomKey="88:1" bottomInset={16} />);
  });
  const control = button("赠送礼物").props;
  await act(async () => { control.onPressIn(); await control.onLongPress(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
  expect(useGiftMockStore.getState().accounts["52"].balance).toBe(200);
  expect(useGiftMockStore.getState().roomOrders["88:1"]).toHaveLength(1);
  expect(randomUUID).toHaveBeenCalledOnce();
  expect(props.onRecharge).not.toHaveBeenCalled();

  await act(async () => { control.onPressOut(); await control.onPress(); });
  expect(props.onRecharge).not.toHaveBeenCalled();
  const rechargeControl = button("充值后赠送").props;
  await act(async () => { rechargeControl.onPressIn(); rechargeControl.onPressOut(); await rechargeControl.onPress(); });
  expect(props.onRecharge).toHaveBeenCalledOnce();
});

it("私聊和语聊房同款礼物累积点亮，收礼记录仅本人可见并按时间倒序", async () => {
  vi.useFakeTimers();
  const firstAt = new Date(2026, 10, 20, 10, 15, 30);
  vi.setSystemTime(firstAt);
  const {
    getMockGiftWall, getMockGiftWallCatalog, sendMockPrivateGift, sendMockRoomGift, takeMockGiftOffSale, useGiftMockStore,
  } = await loadMockSheet();
  const { ProfileGiftWall } = await import("./ProfileGiftWall");
  const sender = { userId: props.senderId, nickname: props.senderName };
  const recipient = { userId: props.receiverId, nickname: props.receiverName };
  const other = { userId: "82", nickname: "小周" };

  await act(async () => { renderer = create(<ProfileGiftWall userId={recipient.userId} isMine={false} />); });
  expect(button("粉玫晶束，已收到10份")).toBeTruthy();
  expect(button("心动讯号，已收到3份")).toBeTruthy();
  expect(button("缤纷小红花，已收到6份")).toBeTruthy();
  expect(useGiftMockStore.getState().accounts).toEqual({});
  expect(useGiftMockStore.getState().receiptsByUser).toEqual({});

  const privateOrder = { ...props, giftId: "mock-starlight", quantity: 3, requestNo: "wall-private" };
  await act(async () => {
    sendMockPrivateGift(privateOrder);
    sendMockPrivateGift(privateOrder);
  });
  vi.setSystemTime(new Date(2026, 10, 20, 10, 16, 30));
  const roomOrder = {
    roomKey: "88:1", sender, recipients: [recipient, other], giftId: "room-mock-starlight", quantity: 2, requestNo: "wall-room",
  };
  await act(async () => {
    sendMockRoomGift(roomOrder);
    sendMockRoomGift(roomOrder);
  });

  const { receiptsByUser, unavailableGiftIds } = useGiftMockStore.getState();
  const receipts = receiptsByUser[recipient.userId];
  expect(receipts.map(({ source }) => source)).toEqual(["私聊", "语聊房"]);
  expect(receiptsByUser[other.userId]).toHaveLength(1);
  expect(receiptsByUser[sender.userId]).toBeUndefined();
  const wall = getMockGiftWall(receipts, getMockGiftWallCatalog(unavailableGiftIds));
  expect(wall.lit).toMatchObject([{ gift: { giftId: "mock-starlight" }, quantity: 5, firstLitAt: firstAt.getTime() }]);
  expect(wall.unlit.some(({ giftId }) => giftId === "mock-starlight")).toBe(false);

  expect(button("收礼记录")).toBeUndefined();
  await press("星光之约，已收到5份");
  const values = renderer!.root.findAllByType("Text" as unknown as ElementType).map((node) => node.props.children);
  expect(values).toContain("2026/11/20 10:15");
  await press("关闭详情");

  await act(async () => {
    takeMockGiftOffSale("mock-starlight");
    takeMockGiftOffSale("room-mock-starlight");
    renderer!.update(<ProfileGiftWall userId={recipient.userId} isMine />);
  });
  expect(button("星光之约，已收到5份")).toBeTruthy();
  await press("收礼记录");
  const history = renderer!.root.findByType(ListHost).props.data as typeof receipts;
  expect(history.map(({ source, quantity }) => [source, quantity])).toEqual([
    ["语聊房", 2], ["私聊", 3], ["私聊", 10], ["私聊", 3], ["语聊房", 6],
  ]);
  await act(async () => {
    sendMockPrivateGift({ ...props, giftId: "mock-rose", quantity: 1, requestNo: "wall-sample" });
  });
  expect(button("粉玫晶束，已收到11份")).toBeTruthy();
});

it("频道房从资料卡预填麦下成员，全麦只切换麦上成员，合计按实选人数计费", async () => {
  const { useGiftMockStore } = await loadMockSheet();
  const { ChannelGiftPanel } = await import("@/features/channel/components/ChannelGiftPanel");
  const sender = { userId: "52", nickname: "小泽" };
  const offMic = { userId: "71", nickname: "小菲" };
  const mic = { userId: "82", nickname: "小周" };
  const onSent = vi.fn();
  const roomKey = "channel:88:1";
  await act(async () => {
    renderer = create(
      <ChannelGiftPanel
        {...props}
        ref={createRef<PrivateGiftSheetHandle>()}
        giftOriginRef={() => undefined}
        sender={sender}
        micRecipients={[mic]}
        memberIds={new Set([offMic.userId, mic.userId])}
        initialRecipient={offMic}
        initialRecipientOnMic={false}
        roomId="88" roomKey={roomKey}
        onSent={onSent}
      />,
    );
  });
  expect(button("小菲").props.accessibilityState.checked).toBe(true);
  expect(button("小周").props.accessibilityState.checked).toBe(false);
  await press("全麦");
  expect(button("小菲").props.accessibilityState.checked).toBe(true);
  expect(button("小周").props.accessibilityState.checked).toBe(true);
  await press("赠送数量，当前1");
  await press(10);
  await press("赠送礼物");
  expect(useGiftMockStore.getState().roomOrders[roomKey]).toMatchObject([{ recipients: [offMic, mic], quantity: 10 }]);
  expect(useGiftMockStore.getState().accounts[sender.userId].balance).toBe(3999);
  expect(useGiftMockStore.getState().receiptsByUser[offMic.userId][0].source).toBe("频道房");
  await press("充值后赠送");
  expect(props.onRecharge).toHaveBeenCalledOnce();
  expect(button("赠送数量，当前10")).toBeTruthy();
  expect(button("小菲").props.accessibilityState.checked).toBe(true);
});

it("频道房取消已下麦的预选，离房弹窗要求重新确认", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => setTimeout(callback, 16));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  await loadMockSheet();
  const { ChannelGiftPanel } = await import("@/features/channel/components/ChannelGiftPanel");
  const { showToast } = await import("@/shared/ui/app-toast");
  const sender = { userId: "52", nickname: "小泽" };
  const first = { userId: "71", nickname: "小菲" };
  const second = { userId: "82", nickname: "小周" };
  const panel = (micRecipients: typeof first[], memberIds: string[]) => (
    <ChannelGiftPanel
      {...props}
      ref={createRef<PrivateGiftSheetHandle>()}
      giftOriginRef={() => undefined}
      sender={sender}
      micRecipients={micRecipients}
      memberIds={new Set(memberIds)}
      initialRecipient={first}
      initialRecipientOnMic
      roomId="88" roomKey="channel:88:1"
    />
  );
  await act(async () => { renderer = create(panel([first, second], ["71", "82"])); });
  await act(async () => { renderer!.update(panel([second], ["71", "82"])); });
  expect(button("请选择收礼人").props.disabled).toBe(true);
  await act(async () => { await vi.advanceTimersByTimeAsync(16); });
  expect(showToast).toHaveBeenCalledWith("收礼成员已下麦，请重新确认赠送对象");
  await press("小周");
  await act(async () => { renderer!.update(panel([], ["71"])); });
  await act(async () => { await vi.advanceTimersByTimeAsync(16); });
  const prompt = renderer!.root.findAllByType(AppPrompt).find(({ props: item }) => item.title === "成员已离房");
  expect(prompt?.props.visible).toBe(true);
  expect(button("请选择收礼人").props.disabled).toBe(true);
});

it.each([
  { room: "频道房", scene: "channel-room", panelVisible: true },
  { room: "语聊房", scene: "voice-room", panelVisible: false },
] as const)("$room 跳过大动效后仍飞向麦位，只测量在麦成员的落点", async ({ scene, panelVisible }) => {
  vi.useFakeTimers();
  await loadMockSheet();
  const { RoomGiftPlayback } = await import("./RoomGiftPlayback");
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
            gift: { giftId: "room-mock-rose", name: "红花", price: 300, iconAsset: 1, mockAnimationSize: "LARGE" },
            quantity: 1,
            sentAt: Date.now(),
          },
          origin: Promise.resolve({ x: 45, y: 550 }),
        }]}
        preload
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
  expect(getSeat).not.toHaveBeenCalled();
  await press("跳过礼物动效");
  await act(async () => { await vi.advanceTimersByTimeAsync(199); });
  expect(getSeat).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(getSeat).toHaveBeenCalledWith("71");
  expect(getSeat).toHaveBeenCalledWith("82");
  expect(seat.measureInWindow).toHaveBeenCalledOnce();
  expect(buttonAnchor.measureInWindow).toHaveBeenCalledTimes(panelVisible ? 0 : 1);
  expect(renderer!.root.findAllByType(AnimationImageHost).some(({ props: image }) => image.style?.width === 36)).toBe(true);
  await act(async () => { await vi.advanceTimersByTimeAsync(1300); });
  expect(onFinished).toHaveBeenCalledWith("local-order");
});
