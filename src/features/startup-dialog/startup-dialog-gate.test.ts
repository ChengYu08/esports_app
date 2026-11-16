import { beforeEach, describe, expect, it } from "vitest";

import {
  canPresentStartupDialog,
  markStartupDialogActive,
  markStartupDialogDone,
  useStartupDialogGate,
} from "./startup-dialog-gate";

describe("startup-dialog-gate", () => {
  beforeEach(() => {
    useStartupDialogGate.getState().resetForTests();
  });

  it("默认仅最高优先级 upgrade 可展示", () => {
    expect(canPresentStartupDialog("upgrade")).toBe(true);
    expect(canPresentStartupDialog("teenPromo")).toBe(false);
    expect(canPresentStartupDialog("homePopup")).toBe(false);
  });

  it("upgrade 完成后才可展示 teenPromo，再完成才可展示 homePopup", () => {
    markStartupDialogDone("upgrade");
    expect(canPresentStartupDialog("teenPromo")).toBe(true);
    expect(canPresentStartupDialog("homePopup")).toBe(false);

    markStartupDialogDone("teenPromo");
    expect(canPresentStartupDialog("homePopup")).toBe(true);
  });

  it("强制升级占住 active 且不 done 时下游不可展示", () => {
    markStartupDialogActive("upgrade");
    expect(useStartupDialogGate.getState().slots.upgrade).toBe("active");
    expect(canPresentStartupDialog("teenPromo")).toBe(false);
    expect(canPresentStartupDialog("homePopup")).toBe(false);
  });

  it("跳过中间槽位后开屏可展示", () => {
    markStartupDialogDone("upgrade");
    markStartupDialogDone("teenPromo");
    markStartupDialogActive("homePopup");
    expect(useStartupDialogGate.getState().slots.homePopup).toBe("active");
    markStartupDialogDone("homePopup");
    expect(useStartupDialogGate.getState().slots.homePopup).toBe("done");
  });

  it("markDone 幂等；done 后 markActive 无效", () => {
    markStartupDialogDone("upgrade");
    markStartupDialogDone("upgrade");
    markStartupDialogActive("upgrade");
    expect(useStartupDialogGate.getState().slots.upgrade).toBe("done");
  });

  it("markPending 可将已释放槽位收回", () => {
    markStartupDialogDone("teenPromo");
    useStartupDialogGate.getState().markPending("teenPromo");
    expect(useStartupDialogGate.getState().slots.teenPromo).toBe("pending");
  });
});
