import { beforeEach, describe, expect, it } from "vitest";

import { useChannelWindow } from "./channel-window";

describe("频道窗口状态", () => {
  beforeEach(() => {
    useChannelWindow.getState().close();
  });

  it("从胶囊恢复同一频道时保留窗口参数", () => {
    const params = { clubId: "1", channelId: "2", roomId: "3" };
    useChannelWindow.getState().open(params);
    useChannelWindow.getState().minimize();
    useChannelWindow.getState().open({ clubId: "1", channelId: "2", roomId: "4" }, "icon");
    expect(useChannelWindow.getState().params).toBe(params);
    expect(useChannelWindow.getState().mode).toBe("open");
  });

  it("打开其他频道时替换旧窗口参数", () => {
    useChannelWindow.getState().open({ clubId: "1", channelId: "2" });
    useChannelWindow.getState().minimize();
    useChannelWindow.getState().open({ clubId: "3", channelId: "4" }, "icon");
    expect(useChannelWindow.getState().params).toEqual({ clubId: "3", channelId: "4" });
  });
});
