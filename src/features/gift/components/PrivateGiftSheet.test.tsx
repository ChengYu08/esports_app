import { createRequire } from "node:module";
import { createRef, type ElementType } from "react";
import { Keyboard, StyleSheet } from "react-native";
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
vi.mock("expo-router", () => ({ router: { back } }));
vi.mock("@esports/auth", () => ({
  useAuthStore: (selector: (state: { user: { id: string } }) => unknown) => selector({ user: { id: "52" } }),
}));
vi.mock("@fluentui/react-native-icons", () => ({ ChevronDown16Regular: "Icon", ChevronRight16Regular: "Icon", GiftRegular: "Icon" }));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useQuery: useQuery.mockImplementation(({ queryKey }: { queryKey: string[] }) => ({
    data: queryKey[1] === "balance" ? wallet.balance : {
      enabled: true,
      categories: [{ categoryId: "gift", name: "礼物", gifts: [{ giftId: "42", name: "粉玫晶束", price: 50 }] }],
      quantities: [3, 5, 10],
    },
  })),
}));
vi.mock("react-native", () => ({
  ActivityIndicator: "Indicator",
  BackHandler: { addEventListener: () => ({ remove: vi.fn() }) },
  Keyboard: { dismiss: vi.fn() },
  FlatList: "List", Pressable: "Pressable", ScrollView: "ScrollView", Text: "Text", TextInput: "TextInput", View: "View",
  Platform: { OS: "ios" },
  StyleSheet: {
    create: <T,>(styles: T) => styles,
    absoluteFill: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
    hairlineWidth: 1,
  },
  useWindowDimensions: () => ({ height: 812 }),
  Animated: {
    Value: class { interpolate() { return 0; } },
    View: "AnimatedView",
    timing: (_: unknown, { duration }: { duration: number }) => {
      let timer: ReturnType<typeof setTimeout>;
      return {
        start: (done: (result: { finished: boolean }) => void) => { timer = setTimeout(() => done({ finished: true }), duration); },
        stop: () => clearTimeout(timer),
      };
    },
  },
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 44 }) }));
vi.mock("@/shared/ui/AppPrompt", () => ({ AppPrompt: "Prompt" }));
vi.mock("@/shared/ui/CachedImage", () => ({ CachedImage: "Image" }));
vi.mock("@/shared/ui/ScreenHeader", () => ({ ScreenHeader: "ScreenHeader" }));
vi.mock("@/shared/ui/app-toast", () => ({ showToast: vi.fn() }));

const requireAsset = createRequire(import.meta.url);
for (const extension of [".png", ".webp", ".m4a"]) {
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
  await press("模拟充值 1000 钻石");
  expect(back).toHaveBeenCalledOnce();
  await act(async () => { renderer!.update(render()); });
  expect(button("精选").props.accessibilityState.selected).toBe(true);
  expect(button("赠送数量，当前10")).toBeTruthy();
  await act(async () => { await Promise.all([button("赠送礼物").props.onPress(), button("赠送礼物").props.onPress()]); });

  const { accounts } = useGiftMockStore.getState();
  const sent = accounts["52"].messagesByPeer["71"][0];
  expect(accounts["52"].balance).toBe(100);
  expect(sent).toMatchObject({ kind: "gift", giftName: "闪闪发光", quantity: 10, isMine: true });
  expect(accounts["71"].messagesByPeer["52"]).toEqual([{ ...sent, isMine: false }]);
  expect(accounts["71"].balance).toBe(9999);
  expect(send).not.toHaveBeenCalled();
  expect(props.onSent).toHaveBeenCalledExactlyOnceWith(sent);
  expect(props.onClose).toHaveBeenCalledOnce();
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
  expect(image.parent?.props.style).toContainEqual(expect.objectContaining({ maxWidth: 176, maxHeight: 224 }));
  await act(async () => { image.props.onError(); });
  expect(renderer!.root.findByType(AnimationImageHost).props.autoplay).toBeUndefined();
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
  expect(finish).toHaveBeenCalledOnce();
  expect(playAudio).not.toHaveBeenCalled();
});

it("中号动效在居中的独立窗口内等比播放", async () => {
  const { sendMockPrivateGift } = await loadMockSheet();
  const { MockGiftAnimation } = await import("./MockGiftAnimation");
  const gift = sendMockPrivateGift({ ...props, giftId: "mock-sweet", quantity: 1, requestNo: "medium" });
  await act(async () => { renderer = create(<MockGiftAnimation gift={gift} preload onFinished={vi.fn()} />); });
  const image = renderer!.root.findByType(AnimationImageHost);
  expect(image.parent?.props.style).toContainEqual(expect.objectContaining({
    width: "82%", height: "76%", maxWidth: 288, maxHeight: 384,
  }));
  expect(image.parent?.props.pointerEvents).toBe("none");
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
