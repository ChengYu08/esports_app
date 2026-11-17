import { create } from "zustand";

/** 冷启动串行弹窗槽位：升级 > 青少年促销 > 首页开屏。 */
export type StartupDialogSlot = "upgrade" | "teenPromo" | "homePopup";

export type StartupDialogSlotStatus = "pending" | "active" | "done";

const SLOT_ORDER: readonly StartupDialogSlot[] = [
  "upgrade",
  "teenPromo",
  "homePopup",
] as const;

type StartupDialogGateState = {
  slots: Record<StartupDialogSlot, StartupDialogSlotStatus>;
  canPresent: (slot: StartupDialogSlot) => boolean;
  markActive: (slot: StartupDialogSlot) => void;
  markDone: (slot: StartupDialogSlot) => void;
  /**
   * 将槽位收回为 pending（例如游客先释放 teen 后登录又需促销，
   * 且下游 home 尚未开始时）。
   */
  markPending: (slot: StartupDialogSlot) => void;
  /** 仅测试：重置全部槽位。 */
  resetForTests: () => void;
};

function createInitialSlots(): Record<StartupDialogSlot, StartupDialogSlotStatus> {
  return {
    upgrade: "pending",
    teenPromo: "pending",
    homePopup: "pending",
  };
}

function higherSlotsDone(
  slots: Record<StartupDialogSlot, StartupDialogSlotStatus>,
  slot: StartupDialogSlot,
): boolean {
  const index = SLOT_ORDER.indexOf(slot);
  for (let i = 0; i < index; i += 1) {
    if (slots[SLOT_ORDER[i]] !== "done") {
      return false;
    }
  }
  return true;
}

export const useStartupDialogGate = create<StartupDialogGateState>((set, get) => ({
  slots: createInitialSlots(),

  canPresent: (slot) => higherSlotsDone(get().slots, slot),

  markActive: (slot) => {
    const current = get().slots[slot];
    if (current === "done") {
      return;
    }
    set({
      slots: {
        ...get().slots,
        [slot]: "active",
      },
    });
  },

  markDone: (slot) => {
    if (get().slots[slot] === "done") {
      return;
    }
    set({
      slots: {
        ...get().slots,
        [slot]: "done",
      },
    });
  },

  markPending: (slot) => {
    set({
      slots: {
        ...get().slots,
        [slot]: "pending",
      },
    });
  },

  resetForTests: () => {
    set({ slots: createInitialSlots() });
  },
}));

export function canPresentStartupDialog(slot: StartupDialogSlot): boolean {
  return useStartupDialogGate.getState().canPresent(slot);
}

export function markStartupDialogActive(slot: StartupDialogSlot): void {
  useStartupDialogGate.getState().markActive(slot);
}

export function markStartupDialogDone(slot: StartupDialogSlot): void {
  useStartupDialogGate.getState().markDone(slot);
}
