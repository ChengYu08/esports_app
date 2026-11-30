import { beforeEach, describe, expect, it } from "vitest";

import { useNoGrabLobbyGlobalStore } from "./no-grab-lobby-global";

describe("useNoGrabLobbyGlobalStore", () => {
  beforeEach(() => {
    useNoGrabLobbyGlobalStore.setState({
      active: null,
      matchingFocused: false,
      dialogVisible: false,
    });
  });

  it("register 写入活动派单", () => {
    useNoGrabLobbyGlobalStore.getState().register("QM1", "token-1");
    expect(useNoGrabLobbyGlobalStore.getState().active).toEqual({
      requestNo: "QM1",
      token: "token-1",
    });
  });

  it("unregister 仅清空匹配的派单", () => {
    const store = useNoGrabLobbyGlobalStore.getState();
    store.register("QM1", "token-1");
    store.unregister("QM2");
    expect(useNoGrabLobbyGlobalStore.getState().active?.requestNo).toBe("QM1");
    store.unregister("QM1");
    expect(useNoGrabLobbyGlobalStore.getState().active).toBeNull();
  });

  it("回到匹配页时联动关闭全局弹窗", () => {
    const store = useNoGrabLobbyGlobalStore.getState();
    store.setDialogVisible(true);
    store.setMatchingFocused(true);
    expect(useNoGrabLobbyGlobalStore.getState().dialogVisible).toBe(false);
    expect(useNoGrabLobbyGlobalStore.getState().matchingFocused).toBe(true);
  });

  it("离开匹配页时保持弹窗关闭状态", () => {
    const store = useNoGrabLobbyGlobalStore.getState();
    store.setMatchingFocused(true);
    store.setMatchingFocused(false);
    expect(useNoGrabLobbyGlobalStore.getState().dialogVisible).toBe(false);
    expect(useNoGrabLobbyGlobalStore.getState().matchingFocused).toBe(false);
  });
});
