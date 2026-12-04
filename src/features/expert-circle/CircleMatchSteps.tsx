import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, { FadeInDown, ReduceMotion, useReducedMotion } from "react-native-reanimated";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import { motionDuration, motionEasing } from "@/shared/motion/tokens";
import {
  MATCH_COMPANION_PREFERENCE_OPTIONS,
  MATCH_GENDER_OPTIONS,
  MATCH_REMARK_MAX,
  MATCH_VOICE_OPTIONS,
  type useMatchForm,
} from "@/features/match/hooks/use-match-form";
import type { MatchClub } from "@/features/match/api/match.types";
import {
  MatchGameOptionChip,
  MatchOptionChip,
  MatchStepper,
} from "./CircleMatchControls";
import type { MatchStep, useCircleMatchWizard } from "./match-wizard";

type MatchForm = ReturnType<typeof useMatchForm>;
type Wizard = ReturnType<typeof useCircleMatchWizard>;
const STEP_ENTER = FadeInDown.duration(motionDuration.contentEnter)
  .easing(motionEasing.out)
  .withInitialValues({ opacity: 0, transform: [{ translateY: 8 }] })
  .reduceMotion(ReduceMotion.System);
const TITLES: Record<MatchStep | "review", string> = {
  game: "选择游戏",
  club: "选择游戏圈",
  mode: "选择游戏模式",
  level: "选择游戏等级",
  service: "选择服务",
  companions: "选择大神人数",
  gender: "选择大神性别",
  quantity: "选择服务数量",
  voice: "是否需要试音",
  remark: "还有什么想告诉大神？",
  review: "确认你的匹配偏好",
};
const LABELS: Record<MatchStep, string> = {
  game: "游戏",
  club: "游戏圈",
  mode: "模式",
  level: "等级",
  service: "服务",
  companions: "大神人数",
  gender: "性别",
  quantity: "数量",
  voice: "试音",
  remark: "备注",
};

function StepAction({
  label,
  onPress,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[styles.next, disabled && styles.disabled]}
    >
      <Text style={styles.nextText}>{label}</Text>
    </Pressable>
  );
}

/** 每次只显示一个问题；最后确认后仍需由用户点击底部按钮才会发布。 */
export function CircleMatchSteps({
  form,
  wizard,
  onOpenClubs,
  onChooseClub,
  onRemarkFocus,
  onRemarkBlur,
  disabled,
}: {
  form: MatchForm;
  wizard: Wizard;
  onOpenClubs: () => void;
  onChooseClub: (club: MatchClub) => void;
  onRemarkFocus: () => void;
  onRemarkBlur: () => void;
  disabled: boolean;
}) {
  const reducedMotion = useReducedMotion();
  const step = wizard.step;
  const query =
    step === "game"
      ? {
          loading: form.gamesLoading,
          error: form.gamesError,
          retry: form.retryGames,
          count: form.games.length,
        }
      : step === "club"
        ? {
            loading: form.clubsLoading,
            error: form.clubsError,
            retry: form.retryClubs,
            count: form.clubs.length,
          }
        : step === "mode"
          ? {
              loading: form.modesLoading,
              error: form.modesError,
              retry: form.retryModes,
              count: form.modes.length,
            }
          : step === "level"
            ? {
                loading: form.levelsLoading,
                error: form.levelsError,
                retry: form.retryLevels,
                count: form.levels.length,
              }
            : step === "service"
              ? {
                  loading: form.servicesLoading,
                  error: form.servicesError,
                  retry: form.retryServices,
                  count: form.services.length,
                }
              : null;
  const values: Record<MatchStep, string> = {
    game: form.games.find((item) => item.id === form.gameId)?.name ?? "未选择",
    club: form.club?.name ?? "未选择",
    mode: form.modes.find((item) => item.id === form.modeId)?.name ?? "未选择",
    level:
      form.levels.find((item) => item.id === form.levelId)?.name ?? "未选择",
    service: form.selectedService?.name ?? "未选择",
    companions: form.companionPreference === 2 ? "双大神" : "单大神",
    gender:
      MATCH_GENDER_OPTIONS.find((item) => item.value === form.gender)?.label ??
      "不限",
    quantity: `${form.quantity}${form.selectedService?.billingUnitName || "份"}`,
    voice: form.voice,
    remark: form.remark.trim() || "暂无特别要求",
  };
  const previous = wizard.steps[wizard.index - 1];
  const previousSteps =
    step === "review" ? [] : wizard.steps.slice(0, wizard.index);
  const content = () => {
    if (query?.loading) {
      return (
        <View style={styles.empty}>
          <ActivityIndicator color="#FF315A" />
          <Text style={styles.hint}>正在加载选项…</Text>
        </View>
      );
    }
    if (query?.error) {
      return (
        <View style={styles.empty}>
          <Text style={styles.hint}>加载失败，请重试</Text>
          <StepAction
            label="重试加载选项"
            onPress={() => {
              query.retry();
            }}
          />
        </View>
      );
    }
    if (query?.count === 0) {
      return (
        <View style={styles.empty}>
          <Text style={styles.hint}>
            暂无可选内容{previous ? "，可以返回上一步重新选择" : ""}
          </Text>
          <StepAction
            label="刷新选项"
            onPress={() => {
              query.retry();
            }}
          />
        </View>
      );
    }
    if (step === "game") {
      return (
        <View style={styles.options}>
          {form.games.map((game) => (
            <MatchGameOptionChip
              key={game.id}
              label={game.name}
              icon={game.iconUrl ? { uri: game.iconUrl } : undefined}
              iconFallback
              selected={
                wizard.answers.game === game.id && form.gameId === game.id
              }
              onPress={() => {
                if (form.gameId !== game.id) {
                  form.selectGame(game.id);
                }
                wizard.complete("game", game.id);
              }}
            />
          ))}
        </View>
      );
    }
    if (step === "club") {
      return (
        <>
          <View style={styles.options}>
            {form.clubs.slice(0, 6).map((club) => (
              <MatchOptionChip
                key={club.id}
                label={club.name}
                selected={form.club?.id === club.id}
                onPress={() => onChooseClub(club)}
              />
            ))}
          </View>
          {form.clubs.length > 6 ? (
            <StepAction label="搜索或查看更多游戏圈" onPress={onOpenClubs} />
          ) : null}
        </>
      );
    }
    if (step === "mode" || step === "level" || step === "service") {
      const items =
        step === "mode"
          ? form.modes
          : step === "level"
            ? form.levels
            : form.services;
      const selected =
        step === "mode"
          ? form.modeId
          : step === "level"
            ? form.levelId
            : form.serviceId;
      const choose =
        step === "mode"
          ? form.selectMode
          : step === "level"
            ? form.selectLevel
            : form.selectService;
      return (
        <View style={styles.options}>
          {items.map((item) => (
            <MatchOptionChip
              key={item.id}
              label={item.name}
              selected={selected === item.id}
              onPress={() => {
                if (selected !== item.id) {
                  choose(item.id);
                }
                wizard.complete(step, item.id);
              }}
            />
          ))}
        </View>
      );
    }
    if (step === "companions") {
      return (
        <View style={styles.options}>
          {MATCH_COMPANION_PREFERENCE_OPTIONS.map((option) => (
            <MatchOptionChip
              key={option.value}
              label={option.label}
              selected={form.companionPreference === option.value}
              onPress={() => {
                form.setCompanionPreference(option.value);
                wizard.complete("companions", String(option.value));
              }}
            />
          ))}
        </View>
      );
    }
    if (step === "gender") {
      return (
        <View style={styles.options}>
          {MATCH_GENDER_OPTIONS.map((option) => (
            <MatchOptionChip
              key={option.value}
              label={option.label}
              selected={form.gender === option.value}
              onPress={() => {
                form.setGender(option.value);
                wizard.complete("gender", String(option.value));
              }}
            />
          ))}
        </View>
      );
    }
    if (step === "quantity") {
      return (
        <View style={styles.centered}>
          <View style={styles.quantityRow}>
            <MatchStepper value={form.quantity} onChange={form.setQuantity} />
            <Text style={styles.hint}>
              {form.selectedService?.billingUnitName || "份"}
            </Text>
          </View>
          <Text style={styles.estimate}>
            预估 {form.estimatedPriceText} 钻石
          </Text>
          <StepAction
            label="确认数量，下一步"
            onPress={() => wizard.complete("quantity", String(form.quantity))}
          />
        </View>
      );
    }
    if (step === "voice") {
      return (
        <View style={styles.options}>
          {MATCH_VOICE_OPTIONS.map((option) => (
            <MatchOptionChip
              key={option}
              label={option}
              selected={form.voice === option}
              onPress={() => {
                form.setVoice(option);
                wizard.complete("voice", option);
              }}
            />
          ))}
        </View>
      );
    }
    if (step === "remark") {
      return (
        <View style={styles.remark}>
          <TextInput
            accessibilityLabel="匹配要求"
            value={form.remark}
            onChangeText={form.setRemark}
            multiline
            maxLength={MATCH_REMARK_MAX + 1}
            placeholder="可选，例如打法、时间或其他要求"
            placeholderTextColor="#A1A5AF"
            style={styles.input}
            cursorColor="#FF315A"
            onFocus={onRemarkFocus}
            onBlur={onRemarkBlur}
          />
          <Text style={[styles.counter, form.remarkOverLimit && styles.error]}>
            {form.remark.length}/{MATCH_REMARK_MAX}
          </Text>
          <StepAction
            label={
              form.remark.trim() ? "完成填写，查看确认" : "暂不填写，查看确认"
            }
            disabled={form.remarkOverLimit}
            onPress={() => wizard.complete("remark", form.remark.trim())}
          />
        </View>
      );
    }
    return (
      <View>
        <View style={styles.summary}>
          {wizard.steps.map((key) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={`修改${LABELS[key]}`}
              onPress={() => wizard.visit(key)}
              style={styles.summaryItem}
            >
              <Text style={styles.summaryLabel}>{LABELS[key]}</Text>
              <Text numberOfLines={2} style={styles.summaryValue}>
                {values[key]}
              </Text>
              <Text style={styles.edit}>修改</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.price}>
          预估 <Text style={styles.priceNumber}>{form.estimatedPriceText}</Text>{" "}
          钻石
        </Text>
        <Text style={styles.hint}>确认无误后，点击下方「开始匹配」</Text>
      </View>
    );
  };
  return (
    <View pointerEvents={disabled ? "none" : "auto"} style={styles.card}>
      {previousSteps.length > 0 ? (
        <Animated.View entering={STEP_ENTER} style={styles.selectedSection}>
          <Text style={styles.selectedHeading}>已选内容</Text>
          <View style={styles.selectedItems}>
            {previousSteps.map((key) => (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={`修改已选${LABELS[key]}：${values[key]}`}
                disabled={disabled}
                onPress={() => wizard.visit(key)}
                style={styles.selectedItem}
              >
                <Text style={styles.selectedLabel}>{LABELS[key]}</Text>
                <Text numberOfLines={1} style={styles.selectedValue}>
                  {values[key]}
                </Text>
                <Text style={styles.selectedEdit}>修改</Text>
              </Pressable>
            ))}
          </View>
        </Animated.View>
      ) : null}
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={styles.title}>
          {TITLES[step]}
        </Text>
        <Text style={styles.count}>
          {step === "review" ? "已就绪" : `${wizard.stepNumber}/${wizard.total}`}
        </Text>
      </View>
      <Animated.View
        key={step}
        entering={reducedMotion ? undefined : STEP_ENTER}
      >
        {content()}
      </Animated.View>
      {previous ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="上一步"
          onPress={() => wizard.visit(previous)}
          style={styles.back}
        >
          <Text style={styles.backText}>‹ 上一步</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#F6F7F9", borderRadius: 12, padding: 16, gap: 16 },
  selectedSection: {
    gap: 9,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#E0E5E9",
  },
  selectedHeading: { color: "#9399A5", fontSize: 11 },
  selectedItems: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  selectedItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    maxWidth: "100%",
    backgroundColor: "#EAF7F2",
    borderWidth: 1,
    borderColor: "#D4EAE1",
    borderRadius: 7,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  selectedLabel: { color: "#7D928A", fontSize: 10 },
  selectedValue: {
    color: "#287D69",
    fontSize: 12,
    fontWeight: "500",
    flexShrink: 1,
  },
  selectedEdit: { color: "#7D928A", fontSize: 10 },
  heading: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  title: { flex: 1, color: "#303543", fontSize: 16, fontWeight: "600" },
  count: { fontSize: 11, color: "#9399A5" },
  options: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    justifyContent: "center",
  },
  centered: { alignItems: "center", gap: 14 },
  quantityRow: { flexDirection: "row", gap: 10, alignItems: "center" },
  next: {
    alignSelf: "center",
    backgroundColor: "#FF315A",
    borderRadius: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
    marginTop: 14,
  },
  nextText: { color: "#FFF", fontSize: 12, fontWeight: "600" },
  disabled: { opacity: 0.4 },
  empty: { alignItems: "center", gap: 12, paddingVertical: 14 },
  hint: { color: "#9399A5", fontSize: 12, textAlign: "center", lineHeight: 18 },
  estimate: { color: "#727989", fontSize: 12 },
  back: { alignSelf: "flex-start", paddingVertical: 6, paddingRight: 16 },
  backText: { color: "#7D8492", fontSize: 12 },
  remark: { gap: 6 },
  input: {
    backgroundColor: "#FFF",
    borderRadius: 8,
    minHeight: 76,
    padding: 12,
    color: "#343A49",
    fontSize: 13,
    textAlignVertical: "top",
  },
  counter: { textAlign: "right", fontSize: 10, color: "#969BA7" },
  error: { color: "#FF315A" },
  summary: { gap: 8 },
  summaryItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#E5E8EE",
  },
  summaryLabel: { width: 58, color: "#9399A5", fontSize: 12 },
  summaryValue: { flex: 1, color: "#343A49", fontSize: 12 },
  edit: { color: "#159F86", fontSize: 11 },
  price: {
    color: "#7D8492",
    fontSize: 12,
    textAlign: "center",
    marginVertical: 18,
  },
  priceNumber: { color: "#FF315A", fontSize: 20, fontWeight: "700" },
});
