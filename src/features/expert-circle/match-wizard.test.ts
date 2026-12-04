import { describe, expect, it } from "vitest";
import {
  INITIAL_MATCH_WIZARD,
  MATCH_STEPS,
  getMatchWizardView,
  matchWizardReducer,
  type MatchWizardFields,
  type MatchWizardState,
} from "./match-wizard";

const fields: MatchWizardFields = {
  gameId: "game",
  club: { id: "club" },
  modeId: "mode",
  levelId: "level",
  serviceId: "service",
  showCompanionPreference: false,
  companionPreference: null,
  gender: 0,
  quantity: 1,
  voice: "不试音",
  remark: "",
  remarkOverLimit: false,
};
function confirmed(
  overrides: Partial<MatchWizardFields> = {},
): MatchWizardState {
  const current = { ...fields, ...overrides };
  const values = {
    game: current.gameId!,
    club: current.club!.id,
    mode: current.modeId!,
    level: current.levelId!,
    service: current.serviceId!,
    companions: String(current.companionPreference),
    gender: String(current.gender),
    quantity: String(current.quantity),
    voice: current.voice,
    remark: current.remark.trim(),
  };
  return MATCH_STEPS.filter(
    (step) => step !== "companions" || current.showCompanionPreference,
  ).reduce(
    (state, step) =>
      matchWizardReducer(state, {
        type: "complete",
        step,
        value: values[step],
      }),
    INITIAL_MATCH_WIZARD,
  );
}

describe("渐进式匹配的确认与回退", () => {
  it("默认值不会当作用户已经确认，首次只显示选择游戏", () => {
    expect(getMatchWizardView(INITIAL_MATCH_WIZARD, fields)).toMatchObject({
      step: "game",
      stepNumber: 1,
      completed: 0,
      ready: false,
    });
  });
  it("只确认游戏后进入圈子，不能越过中间步骤到确认页", () => {
    const selected = matchWizardReducer(INITIAL_MATCH_WIZARD, {
      type: "complete",
      step: "game",
      value: "game",
    });
    const jumped = matchWizardReducer(selected, {
      type: "visit",
      step: "review",
    });
    expect(getMatchWizardView(jumped, fields)).toMatchObject({
      step: "club",
      stepNumber: 2,
      completed: 1,
      ready: false,
    });
  });
  it("填写并确认全部九步后才可发布，空备注可以显式跳过", () => {
    expect(getMatchWizardView(confirmed(), fields)).toMatchObject({
      step: "review",
      stepNumber: 9,
      completed: 9,
      total: 9,
      ready: true,
    });
  });
  it("选择需要单双大神的服务后必须确认人数，不能沿用自动默认值", () => {
    const current = {
      ...fields,
      showCompanionPreference: true,
      companionPreference: 2,
    };
    expect(getMatchWizardView(confirmed(), current)).toMatchObject({
      step: "companions",
      stepNumber: 6,
      completed: 5,
      total: 10,
      ready: false,
    });
    expect(getMatchWizardView(confirmed(current), current)).toMatchObject({
      stepNumber: 10,
      total: 10,
      ready: true,
    });
  });
  it("返回修改未确认的数量时禁止发布，进度停在数量这一步", () => {
    const editing = matchWizardReducer(confirmed(), {
      type: "visit",
      step: "quantity",
    });
    expect(getMatchWizardView(editing, fields)).toMatchObject({
      stepNumber: 7,
      completed: 9,
      ready: false,
    });
    expect(
      getMatchWizardView(editing, { ...fields, quantity: 3 }),
    ).toMatchObject({
      step: "quantity",
      stepNumber: 7,
      completed: 6,
      ready: false,
    });
  });
  it("切换游戏撤销全部下游确认，即使随后碰巧得到相同服务也不能跳步", () => {
    const changed = matchWizardReducer(confirmed(), {
      type: "complete",
      step: "game",
      value: "other",
    });
    expect(
      getMatchWizardView(changed, { ...fields, gameId: "other" }),
    ).toMatchObject({ step: "club", completed: 1, ready: false });
    expect(changed.answers.service).toBeUndefined();
  });
  it("重新选择相同游戏不会丢失已确认内容，仍逐步返回确认页", () => {
    const unchanged = matchWizardReducer(confirmed(), {
      type: "complete",
      step: "game",
      value: "game",
    });
    expect(getMatchWizardView(unchanged, fields)).toMatchObject({
      step: "club",
      stepNumber: 2,
      completed: 9,
      ready: false,
    });
  });
  it("已确认五项再回到第一步，显示进度回到1/9并保留原选择", () => {
    const answers = confirmed().answers;
    const partial: MatchWizardState = {
      cursor: "gender",
      answers: {
        game: answers.game,
        club: answers.club,
        mode: answers.mode,
        level: answers.level,
        service: answers.service,
      },
    };
    const editing = matchWizardReducer(partial, { type: "visit", step: "game" });
    expect(getMatchWizardView(editing, fields)).toMatchObject({
      step: "game",
      stepNumber: 1,
      completed: 5,
      total: 9,
      ready: false,
    });
    expect(editing.answers).toEqual(partial.answers);
  });
  it("连续返回和重新前进时，显示进度跟随当前步骤而不是历史确认数", () => {
    let state = confirmed();
    for (const [step, stepNumber] of [
      ["voice", 8],
      ["quantity", 7],
      ["gender", 6],
      ["game", 1],
    ] as const) {
      state = matchWizardReducer(state, { type: "visit", step });
      expect(getMatchWizardView(state, fields)).toMatchObject({
        step,
        stepNumber,
        completed: 9,
        ready: false,
      });
    }
    state = matchWizardReducer(state, {
      type: "complete",
      step: "game",
      value: "game",
    });
    expect(getMatchWizardView(state, fields)).toMatchObject({
      step: "club",
      stepNumber: 2,
      completed: 9,
      ready: false,
    });
  });
  it("显示最后一步不代表已确认，只有进入确认页才能提示开始匹配", () => {
    const state = matchWizardReducer(confirmed(), {
      type: "visit",
      step: "remark",
    });
    expect(getMatchWizardView(state, fields)).toMatchObject({
      step: "remark",
      stepNumber: 9,
      total: 9,
      ready: false,
    });
    const reviewed = matchWizardReducer(state, {
      type: "complete",
      step: "remark",
      value: "",
    });
    expect(getMatchWizardView(reviewed, fields)).toMatchObject({
      step: "review",
      stepNumber: 9,
      ready: true,
    });
  });
  it("后台选项失效或备注超限会撤销就绪状态", () => {
    expect(
      getMatchWizardView(confirmed(), { ...fields, modeId: null }),
    ).toMatchObject({ step: "mode", completed: 2, ready: false });
    expect(
      getMatchWizardView(confirmed(), { ...fields, remarkOverLimit: true }),
    ).toMatchObject({ step: "remark", completed: 8, ready: false });
  });
});
