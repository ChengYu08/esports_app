import { create } from "zustand";

import type { ManagedMessage } from "@/features/message/message-state";
import { GiftSendRejectedError, MAX_GIFT_QUANTITY, type PrivateGiftShop, type ShopGift } from "./gift.api";

export const PRIVATE_GIFT_MOCK_ENABLED = typeof __DEV__ !== "undefined" && __DEV__;
export const MOCK_RECHARGE_AMOUNT = 1000;
export const MOCK_BAMBOO_PER_DIAMOND = 100;

export type WalletCurrency = "diamond" | "bamboo";
export type MockWalletTransaction = {
  id: string;
  currency: WalletCurrency;
  title: string;
  type: string;
  amount: number;
  timestamp: number;
};

type MockWallet = {
  bamboo: number;
  transactions: MockWalletTransaction[];
};

const mockWalletStart = Date.now();
const initialWallet: MockWallet = {
  bamboo: 300_000,
  transactions: [
    { id: "1000000402", currency: "diamond", title: "充值钻石", type: "充值钻石", amount: 300, timestamp: mockWalletStart - 86_400_000 },
    { id: "1000000401", currency: "diamond", title: "购买礼物", type: "订单消费", amount: -188, timestamp: mockWalletStart - 86_460_000 },
    { id: "1000000302", currency: "bamboo", title: "礼物打赏", type: "礼物收益", amount: 18800, timestamp: mockWalletStart - 86_520_000 },
    { id: "1000000301", currency: "bamboo", title: "兑换钻石", type: "竹子兑换", amount: -1000, timestamp: mockWalletStart - 86_580_000 },
  ],
};

export type MockGiftMessage = Extract<ManagedMessage, { kind: "gift" }>;
export type RoomGiftRecipient = { userId: string; nickname: string; avatar?: string };
export type MockRoomGiftOrder = {
  id: string;
  sender: RoomGiftRecipient;
  recipients: RoomGiftRecipient[];
  gift: ShopGift;
  quantity: number;
  sentAt: number;
};
export type MockGiftReceipt = {
  id: string;
  sender: RoomGiftRecipient;
  gift: ShopGift;
  quantity: number;
  sentAt: number;
  source: "私聊" | "语聊房" | "频道房";
};

type MockGiftAccount = {
  balance: number;
  messagesByPeer: Record<string, MockGiftMessage[]>;
  playedGiftIds: ReadonlySet<string>;
  pendingGiftPlaybackByPeer: Record<string, MockGiftMessage[]>;
};

const initialAccount: MockGiftAccount = {
  balance: 9999,
  messagesByPeer: {},
  playedGiftIds: new Set(),
  pendingGiftPlaybackByPeer: {},
};

export const useGiftMockStore = create<{
  accounts: Record<string, MockGiftAccount>;
  unavailableGiftIds: ReadonlySet<string>;
  roomOrders: Record<string, MockRoomGiftOrder[]>;
  receiptsByUser: Record<string, MockGiftReceipt[]>;
  wallets: Record<string, MockWallet>;
}>(() => ({ accounts: {}, unavailableGiftIds: new Set(), roomOrders: {}, receiptsByUser: {}, wallets: {} }));

export function useMockGiftBalance(userId: string): number {
  return useGiftMockStore((state) => state.accounts[userId]?.balance ?? initialAccount.balance);
}

export function useMockWallet(userId: string) {
  return useGiftMockStore((state) => state.wallets[userId] ?? initialWallet);
}

function addWalletTransactions(
  wallets: Record<string, MockWallet>,
  userId: string,
  transactions: MockWalletTransaction[],
  bambooChange = 0,
) {
  const wallet = wallets[userId] ?? initialWallet;
  return {
    ...wallets,
    [userId]: { bamboo: wallet.bamboo + bambooChange, transactions: [...transactions, ...wallet.transactions] },
  };
}

function buildMockGiftShop(): PrivateGiftShop {
  const iconAsset = __DEV__ ? require("../../../assets/gift/mock-rose.png") as number : undefined;
  const categories: PrivateGiftShop["categories"] = [
    {
      categoryId: "gift",
      name: "礼物",
      gifts: [
        { giftId: "mock-rose", name: "粉玫晶束", price: 300, iconAsset, mockAnimationSize: "LARGE" },
        { giftId: "mock-starlight", name: "星光之约", price: 99, iconAsset, mockAnimationSize: "SMALL" },
        { giftId: "mock-heart", name: "心动讯号", price: 199, iconAsset },
        { giftId: "mock-sweet", name: "甜蜜时刻", price: 520, iconAsset, mockAnimationSize: "MEDIUM" },
        { giftId: "mock-flower", name: "繁花绽放", price: 666, iconAsset },
        { giftId: "mock-firework", name: "璀璨烟花", price: 999, iconAsset, mockAnimationSize: "LARGE" },
        { giftId: "mock-moon", name: "月夜祝福", price: 1314, iconAsset },
        { giftId: "mock-galaxy", name: "漫游星河", price: 2999, iconAsset, mockAnimationSize: "MEDIUM" },
      ],
    },
    {
      categoryId: "featured",
      name: "精选",
      gifts: [
        { giftId: "mock-crown", name: "荣耀加冕", price: 12000, iconAsset, mockAnimationSize: "LARGE" },
        { giftId: "mock-spark", name: "闪闪发光", price: 99, iconAsset },
      ],
    },
  ];
  return { enabled: true, categories, quantities: [1, 10, 66, 520] };
}

function filterUnavailableGifts(
  shop: PrivateGiftShop,
  unavailableGiftIds = useGiftMockStore.getState().unavailableGiftIds,
): PrivateGiftShop {
  return {
    ...shop,
    categories: shop.categories.map((category) => ({
      ...category,
      gifts: category.gifts.filter((gift) => !unavailableGiftIds.has(gift.giftId)),
    })),
  };
}

export function getMockPrivateGiftShop() {
  return filterUnavailableGifts(buildMockGiftShop());
}

function buildMockRoomGiftShop(): PrivateGiftShop {
  const shop = buildMockGiftShop();
  const iconAsset = __DEV__ ? require("../../../assets/gift/mock-room-flower.png") as number : undefined;
  const gifts = shop.categories.flatMap((category) => category.gifts).map((gift, index) => ({
    ...gift,
    giftId: `room-${gift.giftId}`,
    name: index === 0 ? "缤纷小红花" : gift.name,
    iconAsset,
  }));
  return { ...shop, categories: [{ categoryId: "room-gifts", name: "礼物", gifts }] };
}

export function getMockRoomGiftShop() {
  return filterUnavailableGifts(buildMockRoomGiftShop());
}

export function getMockChannelGiftShop(): PrivateGiftShop {
  const shop = buildMockRoomGiftShop();
  const gifts = shop.categories[0].gifts;
  return filterUnavailableGifts({
    ...shop,
    categories: [
      { categoryId: "channel-standard", name: "普通", gifts: gifts.slice(0, 8) },
      {
        categoryId: "channel-premium", name: "豪华", gifts: [
          { ...gifts[8], memberExclusiveLabel: "黄金专属" },
          { ...gifts[9], roomBubbleEnabled: false },
        ],
      },
    ],
  });
}

export function getMockGiftWallId(giftId: string) {
  // 红花是房间专属样例，其余带房间前缀的样例与私聊是同一款礼物。
  return giftId === "room-mock-rose" ? giftId : giftId.replace(/^room-/, "");
}

export function getMockGiftWallCatalog(unavailableGiftIds: ReadonlySet<string>) {
  const catalog = new Map<string, ShopGift>();
  for (const shop of [buildMockGiftShop(), buildMockRoomGiftShop()]) {
    for (const gift of filterUnavailableGifts(shop, unavailableGiftIds).categories.flatMap((category) => category.gifts)) {
      const giftId = getMockGiftWallId(gift.giftId);
      if (!catalog.has(giftId)) {
        catalog.set(giftId, { ...gift, giftId });
      }
    }
  }
  return [...catalog.values()];
}

function buildMockProfileGiftReceipts(): MockGiftReceipt[] {
  const catalog = new Map(getMockGiftWallCatalog(new Set()).map((gift) => [gift.giftId, gift]));
  const samples = [
    { giftId: "mock-rose", nickname: "小满", quantity: 10, daysAgo: 1, source: "私聊" },
    { giftId: "mock-heart", nickname: "栗子", quantity: 3, daysAgo: 2, source: "私聊" },
    { giftId: "room-mock-rose", nickname: "阿泽", quantity: 6, daysAgo: 3, source: "语聊房" },
  ] as const;
  const now = Date.now();
  return samples.flatMap(({ giftId, nickname, quantity, daysAgo, source }) => {
    const gift = catalog.get(giftId);
    if (!gift) {
      return [];
    }
    const id = `mock-profile-${giftId}`;
    return [{
      id, gift, quantity, source,
      sender: { userId: id, nickname },
      sentAt: now - daysAgo * 24 * 60 * 60 * 1000,
    }];
  });
}

// 主页样例和本次运行收到的礼物一起展示，独立于钱包和消息。
export const MOCK_PROFILE_GIFT_RECEIPTS = PRIVATE_GIFT_MOCK_ENABLED ? buildMockProfileGiftReceipts() : [];

export function getMockGiftWall(receipts: MockGiftReceipt[], catalog: ShopGift[]) {
  const stats = new Map<string, { gift: ShopGift; quantity: number; firstLitAt: number }>();
  for (const receipt of receipts) {
    const giftId = getMockGiftWallId(receipt.gift.giftId);
    const previous = stats.get(giftId);
    stats.set(giftId, {
      gift: { ...receipt.gift, giftId },
      quantity: (previous?.quantity ?? 0) + receipt.quantity,
      firstLitAt: Math.min(previous?.firstLitAt ?? receipt.sentAt, receipt.sentAt),
    });
  }
  const lit = [];
  const unlit = [];
  for (const gift of catalog) {
    const entry = stats.get(gift.giftId);
    if (entry) {
      lit.push({ ...entry, gift });
      stats.delete(gift.giftId);
    } else {
      unlit.push(gift);
    }
  }
  // 已下架的礼物保留收礼详情和点亮状态。
  return { lit: [...lit, ...stats.values()], unlit };
}

export function sendMockRoomGift({
  roomKey, sender, recipients, giftId, quantity, requestNo, channel = false,
}: {
  roomKey: string;
  sender: RoomGiftRecipient;
  recipients: RoomGiftRecipient[];
  giftId: string;
  quantity: number;
  requestNo: string;
  channel?: boolean;
}): MockRoomGiftOrder {
  const { accounts, roomOrders, receiptsByUser, wallets } = useGiftMockStore.getState();
  const account = accounts[sender.userId] ?? initialAccount;
  const orders = roomOrders[roomKey] ?? [];
  const id = `mock-room-gift-${requestNo}`;
  const existing = orders.find((order) => order.id === id);
  if (existing) {
    return existing;
  }
  const targets = [...new Map(recipients.map((recipient) => [recipient.userId, recipient])).values()]
    .filter((recipient) => recipient.userId && recipient.userId !== "invite" && recipient.userId !== sender.userId);
  if (!roomKey || !sender.userId || !targets.length) {
    throw new GiftSendRejectedError("请选择收礼人");
  }
  const shop = channel ? getMockChannelGiftShop() : getMockRoomGiftShop();
  const gift = shop.categories.flatMap((category) => category.gifts).find((item) => item.giftId === giftId);
  if (!gift) {
    throw new GiftSendRejectedError("该礼物已下架，请重新选择", true);
  }
  if (gift.memberExclusiveLabel) {
    throw new GiftSendRejectedError(`该礼物为${gift.memberExclusiveLabel}`);
  }
  const total = gift.price * quantity * targets.length;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_GIFT_QUANTITY || !Number.isSafeInteger(total)) {
    throw new GiftSendRejectedError("赠送数量无效");
  }
  if (account.balance < total) {
    throw new GiftSendRejectedError("钻石余额不足");
  }

  const order = { id, sender, recipients: targets, gift, quantity, sentAt: Date.now() };
  const nextReceipts = { ...receiptsByUser };
  for (const { userId } of targets) {
    const receipt: MockGiftReceipt = { id, sender, gift, quantity, sentAt: order.sentAt, source: channel ? "频道房" : "语聊房" };
    nextReceipts[userId] = [...(receiptsByUser[userId] ?? []), receipt];
  }
  useGiftMockStore.setState({
    accounts: { ...accounts, [sender.userId]: { ...account, balance: account.balance - total } },
    roomOrders: { ...roomOrders, [roomKey]: [...orders, order] },
    receiptsByUser: nextReceipts,
    wallets: addWalletTransactions(wallets, sender.userId, [{
      id, currency: "diamond", title: "购买礼物", type: "订单消费", amount: -total, timestamp: order.sentAt,
    }]),
  });
  return order;
}

export function takeMockGiftOffSale(giftId: string) {
  useGiftMockStore.setState(({ unavailableGiftIds }) => ({
    unavailableGiftIds: new Set([...unavailableGiftIds, giftId]),
  }));
}

export function rechargeMockGiftBalance(userId: string, amount = MOCK_RECHARGE_AMOUNT) {
  if (!userId || !Number.isSafeInteger(amount) || amount <= 0) {
    throw new GiftSendRejectedError("充值数量无效");
  }
  useGiftMockStore.setState(({ accounts, wallets }) => {
    const account = accounts[userId] ?? initialAccount;
    const balance = account.balance + amount;
    if (!Number.isSafeInteger(balance)) {
      throw new GiftSendRejectedError("钻石余额超过上限");
    }
    const timestamp = Date.now();
    const id = `mock-recharge-${timestamp}-${(wallets[userId] ?? initialWallet).transactions.length}`;
    return {
      accounts: { ...accounts, [userId]: { ...account, balance } },
      wallets: addWalletTransactions(wallets, userId, [{
        id, currency: "diamond", title: "充值钻石", type: "充值钻石", amount, timestamp,
      }]),
    };
  });
}

export function exchangeMockBamboo(userId: string, diamonds: number) {
  const bamboo = diamonds * MOCK_BAMBOO_PER_DIAMOND;
  if (!userId || !Number.isSafeInteger(bamboo) || !Number.isSafeInteger(diamonds) || diamonds <= 0) {
    throw new GiftSendRejectedError("请输入有效的兑换数量");
  }
  useGiftMockStore.setState(({ accounts, wallets }) => {
    const account = accounts[userId] ?? initialAccount;
    const wallet = wallets[userId] ?? initialWallet;
    if (wallet.bamboo < bamboo) {
      throw new GiftSendRejectedError("竹子余额不足");
    }
    const balance = account.balance + diamonds;
    if (!Number.isSafeInteger(balance)) {
      throw new GiftSendRejectedError("钻石余额超过上限");
    }
    const timestamp = Date.now();
    const id = `mock-exchange-${timestamp}-${wallet.transactions.length}`;
    return {
      accounts: { ...accounts, [userId]: { ...account, balance } },
      wallets: addWalletTransactions(wallets, userId, [
        { id, currency: "diamond", title: "兑换钻石", type: "竹子兑换", amount: diamonds, timestamp },
        { id, currency: "bamboo", title: "兑换钻石", type: "竹子兑换", amount: -bamboo, timestamp },
      ], -bamboo),
    };
  });
}

export function enqueueMockGiftPlayback(userId: string, peerId: string, visibleIds: string[]) {
  if (!visibleIds.length) {
    return;
  }
  const { accounts } = useGiftMockStore.getState();
  const account = accounts[userId];
  const messages = account?.messagesByPeer[peerId];
  if (!account || !messages?.length) {
    return;
  }
  const pending = account.pendingGiftPlaybackByPeer[peerId] ?? [];
  const queuedIds = new Set(pending.map((message) => message.id));
  const newlyVisible = visibleIds.flatMap((id) => {
    if (queuedIds.has(id) || account.playedGiftIds.has(id)) {
      return [];
    }
    const gift = messages.find((message) => message.id === id && !message.isMine);
    if (!gift) {
      return [];
    }
    queuedIds.add(id);
    return [gift];
  });
  if (newlyVisible.length) {
    useGiftMockStore.setState({
      accounts: {
        ...accounts,
        [userId]: {
          ...account,
          pendingGiftPlaybackByPeer: { ...account.pendingGiftPlaybackByPeer, [peerId]: [...pending, ...newlyVisible] },
        },
      },
    });
  }
}

export function takeNextMockGiftPlayback(userId: string, peerId: string): MockGiftMessage | undefined {
  const { accounts } = useGiftMockStore.getState();
  const account = accounts[userId];
  const queue = account?.pendingGiftPlaybackByPeer[peerId];
  if (!account || !queue?.length) {
    return undefined;
  }
  const [gift, ...pending] = queue;
  useGiftMockStore.setState({
    accounts: {
      ...accounts,
      [userId]: {
        ...account,
        pendingGiftPlaybackByPeer: { ...account.pendingGiftPlaybackByPeer, [peerId]: pending },
        playedGiftIds: new Set([...account.playedGiftIds, gift.id]),
      },
    },
  });
  return gift;
}

type MockGiftSend = {
  senderId: string;
  senderName: string;
  receiverId: string;
  receiverName: string;
  giftId: string;
  quantity: number;
  requestNo: string;
};

export function sendMockPrivateGift({
  senderId, senderName, receiverId, receiverName, giftId, quantity, requestNo,
}: MockGiftSend): MockGiftMessage {
  const { accounts, receiptsByUser, wallets } = useGiftMockStore.getState();
  const sender = accounts[senderId] ?? initialAccount;
  const receiver = accounts[receiverId] ?? initialAccount;
  const senderMessages = sender.messagesByPeer[receiverId] ?? [];
  const receiverMessages = receiver.messagesByPeer[senderId] ?? [];
  const id = `mock-gift-${requestNo}`;
  const existing = senderMessages.find((message) => message.id === id);
  if (existing) {
    return existing;
  }
  if (!senderId || !receiverId || senderId === receiverId) {
    throw new GiftSendRejectedError("收礼人无效");
  }
  // 面板使用打开时的快照，扣款前以当前在售配置为准。
  const gift = getMockPrivateGiftShop().categories.flatMap((category) => category.gifts)
    .find((item) => item.giftId === giftId);
  if (!gift) {
    throw new GiftSendRejectedError("该礼物已下架，请重新选择", true);
  }
  const total = gift.price * quantity;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_GIFT_QUANTITY || !Number.isSafeInteger(total)) {
    throw new GiftSendRejectedError("赠送数量无效");
  }
  if (sender.balance < total) {
    throw new GiftSendRejectedError("钻石余额不足");
  }

  const now = new Date();
  const message: MockGiftMessage = {
    kind: "gift",
    id,
    senderName,
    receiverName,
    giftName: gift.name,
    iconAsset: gift.iconAsset,
    mockAnimationSize: gift.mockAnimationSize,
    quantity,
    isMine: true,
    status: "sent",
    sentAt: now.getTime(),
    time: now.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }),
  };
  useGiftMockStore.setState({
    accounts: {
      ...accounts,
      [senderId]: {
        ...sender,
        balance: sender.balance - total,
        messagesByPeer: { ...sender.messagesByPeer, [receiverId]: [...senderMessages, message] },
      },
      [receiverId]: {
        ...receiver,
        messagesByPeer: { ...receiver.messagesByPeer, [senderId]: [...receiverMessages, { ...message, isMine: false }] },
      },
    },
    receiptsByUser: {
      ...receiptsByUser,
      [receiverId]: [...(receiptsByUser[receiverId] ?? []), {
        id, sender: { userId: senderId, nickname: senderName }, gift, quantity, sentAt: message.sentAt, source: "私聊",
      }],
    },
    wallets: addWalletTransactions(wallets, senderId, [{
      id, currency: "diamond", title: "购买礼物", type: "订单消费", amount: -total, timestamp: message.sentAt,
    }]),
  });
  return message;
}
