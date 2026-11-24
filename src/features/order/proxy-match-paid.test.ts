import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ occupancy: vi.fn(), send: vi.fn(), notify: vi.fn(), toast: vi.fn(), dismiss: vi.fn(), create: vi.fn() }));
vi.mock("expo-router", () => ({ router: { dismissTo: mocks.dismiss } }));
vi.mock("@esports/auth", () => ({ useAuthStore: { getState: () => ({ accessToken: "token" }) } }));
vi.mock("@/features/channel/channel-invite", () => ({ buildChannelRoomInviteLink: (club: string, room: string) => `https://example.com/clubs/${club}?tab=channel&roomId=${room}` }));
vi.mock("@/features/voice-room/voice-room-session", () => ({ useVoiceRoomSessionStore: { getState: () => ({ activeRoom: null }) } }));
vi.mock("@/features/voice-room/voice-room-device", () => ({ checkVoiceOccupancy: mocks.occupancy, ensureVoiceDevice: vi.fn() }));
vi.mock("@/features/voice-room/voice-room.api", () => ({ resolveVoiceRoomId: (room: { id?: string } | null) => room?.id, voiceRoomApi: { createRoom: mocks.create } }));
vi.mock("@/features/voice-room/navigate-voice-room", () => ({ navigateToVoiceRoom: vi.fn() }));
vi.mock("@/features/message/rongcloud-im", () => ({ sendRongText: mocks.send }));
vi.mock("@/features/message/message-store", () => ({ messageStore: { getState: () => ({ connectionState: "ready", sendText: mocks.notify }) } }));
vi.mock("@/shared/ui/app-toast", () => ({ showToast: mocks.toast }));

const { afterProxyMatchPaidInviteChannel } = await import("./notify-order-paid");

describe("代客派单支付后邀请频道房间", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.send.mockResolvedValue(undefined);
    mocks.notify.mockResolvedValue(undefined);
  });
  it("向去重后的陪玩发送当前频道房间链接，不创建个人房", async () => {
    mocks.occupancy.mockResolvedValue({ room: { id: "12", roomType: "CHANNEL", clubId: "88" } });
    await afterProxyMatchPaidInviteChannel({ token: "token", companionUserIds: ["11", "12", "11"], returnToOrders: true });
    expect(mocks.dismiss).toHaveBeenCalledOnce();
    expect(mocks.send).toHaveBeenCalledTimes(2);
    expect(mocks.send).toHaveBeenCalledWith("11", "https://example.com/clubs/88?tab=channel&roomId=12");
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("当前没有频道房间时不发送错误链接，也不创建房间", async () => {
    mocks.occupancy.mockResolvedValue({ room: { id: "1", roomType: "PERSONAL" } });
    await afterProxyMatchPaidInviteChannel({ token: "token", companionUserIds: ["11"] });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.toast).toHaveBeenCalledWith(expect.stringContaining("手动邀请"));
  });
});
