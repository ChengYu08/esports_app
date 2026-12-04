import { create } from "zustand";

type MatchTabAction = { label: string; disabled: boolean; busy?: boolean; onPress: () => void };
export const useMatchTabAction = create<{
  action: MatchTabAction | null;
  setAction: (action: MatchTabAction | null) => void;
}>((set) => ({ action: null, setAction: (action) => set({ action }) }));
