import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ChannelGiftNotice } from "../channel-gift-feedback";
import { ChannelGiftRecordCard } from "./ChannelGiftRecordCard";

vi.mock("@fluentui/react-native-icons", () => ({ Gift20Regular: "GiftIcon" }));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("react-native", () => ({ View: "View", Text: "Text", StyleSheet: { create: <T,>(value: T) => value } }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const Text = "Text" as ElementType;
const Image = "Image" as ElementType;
const GiftIcon = "GiftIcon" as ElementType;
const record: ChannelGiftNotice = {
  id: "record-1", sentAt: Date.parse("2026-11-13T18:30:00+08:00"),
  sender: { userId: "1", nickname: "盼之电竞-小泽", avatar: "avatar.png" },
  recipients: [{ userId: "2", nickname: "匿名用户" }],
  gift: { giftId: "flower", name: "鲜花", price: 1, iconUrl: "flower.png" }, quantity: 3,
};
let renderer: ReactTestRenderer | undefined;

afterEach(async () => {
  await act(async () => { renderer?.unmount(); });
  renderer = undefined;
});

describe("频道送礼记录卡片", () => {
  it("展示时间、赠送人与收礼人、礼物和数量，不混入聊天头像及标签", async () => {
    await act(async () => { renderer = create(<ChannelGiftRecordCard record={record} />); });
    const texts = renderer!.root.findAllByType(Text).map(node => node.props.children).flat().join("");
    expect(texts).toBe("2026-11-13 18:30:00盼之电竞-小泽送给匿名用户×3");
    expect(renderer!.root.findAllByType(Image)).toHaveLength(1);
    expect(renderer!.root.findByType(Image).props.source).toBe("flower.png");
  });

  it("多人同送保留一条记录和每人份数，长昵称单行省略且保留静态礼物图", async () => {
    const group = { ...record, recipients: [
      { userId: "2", nickname: "很长很长的第一个匿名用户" },
      { userId: "3", nickname: "很长很长的第二个匿名用户" },
    ], gift: { ...record.gift, iconUrl: undefined, staticResourceUrl: "static.png" }, quantity: 177 };
    await act(async () => { renderer = create(<ChannelGiftRecordCard record={group} />); });
    const texts = renderer!.root.findAllByType(Text);
    const recipients = texts.find(node => node.props.children === group.recipients.map(item => item.nickname).join("、"));
    expect(recipients?.props).toMatchObject({ numberOfLines: 1, ellipsizeMode: "tail" });
    expect(texts.map(node => node.props.children).flat().join("")).toContain("×177");
    expect(renderer!.root.findByType(Image).props.source).toBe("static.png");
  });

  it("缺失礼物图片时保留礼物占位和数量", async () => {
    await act(async () => { renderer = create(<ChannelGiftRecordCard record={{ ...record, gift: { ...record.gift, iconUrl: undefined } }} />); });
    expect(renderer!.root.findAllByType(Image)).toHaveLength(0);
    expect(renderer!.root.findAllByType(GiftIcon)).toHaveLength(1);
    expect(renderer!.root.findAllByType(Text).map(node => node.props.children).flat().join("")).toContain("×3");
  });
});
