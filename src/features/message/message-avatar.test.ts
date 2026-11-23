import { describe, expect, it } from "vitest";

import {
    DISPATCH_ASSISTANT_AVATAR,
    ORDER_ASSISTANT_AVATAR,
    resolveConversationAvatar,
} from "./message-avatar";

describe("resolveConversationAvatar", () => {
  const defaultAvatar = 42;

  it("uses the Order Assistant avatar asset", () => {
    expect(
      resolveConversationAvatar(undefined, defaultAvatar, "rc_p_50000002"),
    ).toBe(ORDER_ASSISTANT_AVATAR);
  });

  it("uses the Dispatch Assistant avatar asset", () => {
    expect(DISPATCH_ASSISTANT_AVATAR).toBe(
      "https://djoss.jiaolongge.cn/dj-oss-upload/pc/public/chat/dispatch-assistant.png",
    );
    expect(
      resolveConversationAvatar(undefined, defaultAvatar, "rc_p_50000001"),
    ).toBe(DISPATCH_ASSISTANT_AVATAR);
    expect(
      resolveConversationAvatar(undefined, defaultAvatar, "50000001"),
    ).toBe(DISPATCH_ASSISTANT_AVATAR);
  });

  it("uses the default avatar for other system conversations", () => {
    expect(
      resolveConversationAvatar(undefined, defaultAvatar, "rc_p_50000000"),
    ).toBe(defaultAvatar);
  });

  it("keeps a provided avatar for other conversations", () => {
    expect(
      resolveConversationAvatar(
        "https://cdn.example.com/customer-service.png",
        defaultAvatar,
      ),
    ).toBe("https://cdn.example.com/customer-service.png");
  });
});
