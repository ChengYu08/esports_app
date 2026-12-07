import { expect, it, vi } from "vitest";
import { createProfileContract } from "./profile.contract";

it("详情每次返回最新装扮，包括卸下后的空状态", async () => {
  const requester = vi.fn()
    .mockResolvedValueOnce({ code: "SUCCESS", data: { userId: 1, appearance: { avatarFrame: { propId: "16" }, badges: [{ propId: "2" }] } } })
    .mockResolvedValueOnce({ code: "SUCCESS", data: { userId: 1, appearance: { avatarFrame: null, badges: [] } } });
  const api = createProfileContract(requester);
  expect((await api.fetchProfileDetail({ userId: "1" })).appearance).toEqual({ avatarFrame: { propId: "16" }, badges: [{ propId: "2" }] });
  expect((await api.fetchProfileDetail({ userId: "1" })).appearance).toEqual({ avatarFrame: null, badges: [] });
  expect(requester).toHaveBeenCalledTimes(2);
});
