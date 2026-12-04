import { useCallback, useReducer } from "react";
import {
  getCircleMatchProgress,
  type CircleMatchFields,
} from "./match-progress";

export const MATCH_STEPS = [
  "game",
  "club",
  "mode",
  "level",
  "service",
  "companions",
  "gender",
  "quantity",
  "voice",
  "remark",
] as const;
export type MatchStep = (typeof MATCH_STEPS)[number];
export type MatchWizardFields = CircleMatchFields & {
  gender: number;
  quantity: number;
  voice: string;
  remark: string;
  remarkOverLimit: boolean;
};
export type MatchWizardState = {
  cursor: MatchStep | "review";
  answers: Partial<Record<MatchStep, string>>;
};
export const INITIAL_MATCH_WIZARD: MatchWizardState = {
  cursor: "game",
  answers: {},
};
type WizardAction =
  | { type: "complete"; step: MatchStep; value: string }
  | { type: "visit"; step: MatchStep | "review" };

/** 改动上游答案时同时撤销下游确认，不能用旧答案直接发布。 */
export function matchWizardReducer(
  state: MatchWizardState,
  action: WizardAction,
): MatchWizardState {
  if (action.type === "visit") {
    return { ...state, cursor: action.step };
  }
  const index = MATCH_STEPS.indexOf(action.step);
  const answers = { ...state.answers };
  if (answers[action.step] !== action.value) {
    for (const step of MATCH_STEPS.slice(index + 1)) {
      delete answers[step];
    }
  }
  answers[action.step] = action.value;
  return { answers, cursor: MATCH_STEPS[index + 1] ?? "review" };
}

export function getMatchWizardView(
  state: MatchWizardState,
  fields: MatchWizardFields,
) {
  const steps = MATCH_STEPS.filter(
    (step) => step !== "companions" || fields.showCompanionPreference,
  );
  const values: Record<MatchStep, string> = {
    game: fields.gameId ?? "",
    club: fields.club?.id ?? "",
    mode: fields.modeId ?? "",
    level: fields.levelId ?? "",
    service: fields.serviceId ?? "",
    companions: fields.companionPreference
      ? String(fields.companionPreference)
      : "",
    gender: String(fields.gender),
    quantity: String(fields.quantity),
    voice: fields.voice,
    remark: fields.remark.trim(),
  };
  let completed = 0;
  for (const step of steps) {
    const valid =
      step === "remark"
        ? !fields.remarkOverLimit
        : step === "quantity"
          ? Number.isInteger(fields.quantity) && fields.quantity >= 1
          : values[step] !== "";
    if (
      !valid ||
      state.answers[step] === undefined ||
      state.answers[step] !== values[step]
    ) {
      break;
    }
    completed += 1;
  }
  // 服务没有单双大神配置时，跳过该步骤，进入性别偏好。
  const cursor =
    state.cursor === "companions" && !fields.showCompanionPreference
      ? "gender"
      : state.cursor;
  const requested = cursor === "review" ? steps.length : steps.indexOf(cursor);
  const index = Math.min(Math.max(0, requested), completed);
  const step: MatchStep | "review" =
    index >= steps.length ? "review" : steps[index];
  return {
    steps,
    step,
    index,
    // 展示进度跟随当前步骤；历史确认数仅用于校验，返回修改时不清空选择。
    stepNumber: Math.min(index + 1, steps.length),
    completed,
    total: steps.length,
    ready:
      step === "review" &&
      completed === steps.length &&
      getCircleMatchProgress(fields).ready,
  };
}

export function useCircleMatchWizard(fields: MatchWizardFields) {
  const [state, dispatch] = useReducer(
    matchWizardReducer,
    INITIAL_MATCH_WIZARD,
  );
  const view = getMatchWizardView(state, fields);
  const complete = useCallback((step: MatchStep, value: string) => {
    dispatch({ type: "complete", step, value });
  }, []);
  const visit = useCallback((step: MatchStep | "review") => {
    dispatch({ type: "visit", step });
  }, []);
  return { ...view, complete, visit, answers: state.answers };
}
