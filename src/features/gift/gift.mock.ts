import { create } from "zustand";

import type { ManagedMessage } from "@/features/message/message-state";
import { GiftSendRejectedError, MAX_GIFT_QUANTITY, type PrivateGiftShop } from "./gift.api";

export const PRIVATE_GIFT_MOCK_ENABLED = typeof __DEV__ !== "undefined" && __DEV__;
export const MOCK_RECHARGE_AMOUNT = 1000;

export type MockGiftMessage = Extract<ManagedMessage, { kind: "gift" }>;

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
}>(() => ({ accounts: {}, unavailableGiftIds: new Set() }));

export function useMockGiftBalance(userId: string): number {
  return useGiftMockStore((state) => state.accounts[userId]?.balance ?? initialAccount.balance);
}

export function getMockPrivateGiftShop(): PrivateGiftShop {
  const iconAsset = __DEV__ ? require("../../../assets/gift/mock-rose.png") as number : undefined;
  const { unavailableGiftIds } = useGiftMockStore.getState();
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
  return {
    enabled: true,
    categories: categories.map((category) => ({
      ...category,
      gifts: category.gifts.filter((gift) => !unavailableGiftIds.has(gift.giftId)),
    })),
    quantities: [1, 10, 66, 520],
  };
}

export function takeMockGiftOffSale(giftId: string) {
  useGiftMockStore.setState(({ unavailableGiftIds }) => ({
    unavailableGiftIds: new Set([...unavailableGiftIds, giftId]),
  }));
}

export function rechargeMockGiftBalance(userId: string) {
  useGiftMockStore.setState(({ accounts }) => {
    const account = accounts[userId] ?? initialAccount;
    return { accounts: { ...accounts, [userId]: { ...account, balance: account.balance + MOCK_RECHARGE_AMOUNT } } };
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
  const { accounts } = useGiftMockStore.getState();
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
  });
  return message;
}
