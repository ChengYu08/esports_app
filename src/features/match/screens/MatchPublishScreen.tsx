import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import { showToast } from "@/shared/ui/app-toast";
import { useAuthStore } from "@esports/auth";
import { ChevronLeft24Regular } from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { Stack, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import {
    ActivityIndicator,
    Keyboard,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
    fetchActiveQuickMatch,
    publishQuickMatch,
} from "@/features/match/api/match.api";
import { isQuickMatchActive } from "@/features/match/api/match.types";
import { ClubSelectSheet } from "@/features/match/components/ClubSelectSheet";
import { FieldLabel } from "@/features/match/components/FieldLabel";
import { MatchClubSelectChip } from "@/features/match/components/MatchClubSelectChip";
import { MatchGameOptionChip } from "@/features/match/components/MatchGameOptionChip";
import { MatchLinearGradient } from "@/features/match/components/MatchLinearGradient";
import { MatchOptionChip } from "@/features/match/components/MatchOptionChip";
import { MatchStepper } from "@/features/match/components/MatchStepper";
import { openAuditionRoom } from "@/features/match/enter-audition-room";
import { isExistingDispatchConflictMessage } from "@/features/match/existing-dispatch-hint";
import {
    MATCH_COMPANION_PREFERENCE_OPTIONS,
    MATCH_GENDER_OPTIONS,
    MATCH_REMARK_MAX,
    MATCH_VOICE_OPTIONS,
    useMatchForm,
} from "@/features/match/hooks/use-match-form";
import { useRestoreActiveMatch } from "@/features/match/hooks/use-quick-match-session";
import { preloadMatchFindingVideo } from "@/features/match/match-finding-player";
import {
    ensureRealNameBeforeVoiceRoomEnter,
    promptSelfRealNameIfNeeded,
} from "@/features/voice-room/ensure-real-name-before-enter";
import { exitOccupiedVoiceRoom } from "@/features/voice-room/exit-voice-room";
import { getOccupiedVoiceRoom } from "@/features/voice-room/voice-room-device";
import { resolveVoiceRoomId } from "@/features/voice-room/voice-room.api";
import type { VoiceRoomDetail } from "@/features/voice-room/voice-room.types";
import { getDDinProStyle } from "@/shared/theme/typography";
import { AppPrompt } from "@/shared/ui/AppPrompt";

const bgPublishDark = require("../../../../assets/images/bg_publish_dark.webp");

const PUBLISH_GRADIENT = ["#FF1F2E", "#FF1F69"] as const;
const FOOTER_CONTENT_BOTTOM = 22;
const REMARK_KEYBOARD_GAP = 12;

function HintText({ text }: { text: string }) {
  return <Text style={styles.hintText}>{text}</Text>;
}

export default function MatchPublishScreen() {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView>(null);
  const scrollAreaRef = useRef<View>(null);
  const remarkFieldRef = useRef<View>(null);
  const scrollOffsetRef = useRef(0);
  const remarkFocusedRef = useRef(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [clubSheetVisible, setClubSheetVisible] = useState(false);
  const [exitRoomPromptVisible, setExitRoomPromptVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const pendingPublishRef = useRef<(() => Promise<void>) | null>(null);
  const joinedRoomRef = useRef<VoiceRoomDetail | null>(null);
  const checkingJoinedRoomRef = useRef(false);

  const user = useAuthStore((state) => state.user);
  const form = useMatchForm();
  const { restoring } = useRestoreActiveMatch();

  useEffect(() => {
    void preloadMatchFindingVideo().catch(() => undefined);
  }, []);

  const ensureRemarkAboveKeyboard = useCallback(() => {
    const scrollView = scrollRef.current;
    const scrollArea = scrollAreaRef.current;
    const remarkField = remarkFieldRef.current;
    if (!scrollView || !scrollArea || !remarkField) return;

    scrollArea.measureInWindow((_sx, scrollY, _sw, scrollHeight) => {
      remarkField.measureInWindow((_x, y, _width, height) => {
        const fieldBottom = y + height;
        const visibleBottom = scrollY + scrollHeight;
        const delta = fieldBottom - visibleBottom + REMARK_KEYBOARD_GAP;
        if (delta <= 0) return;
        scrollView.scrollTo({
          y: Math.max(0, scrollOffsetRef.current + delta),
          animated: true,
        });
      });
    });
  }, []);

  useEffect(() => {
    const showEvent =
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent =
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";

    const showSub = Keyboard.addListener(showEvent, () =>
      setKeyboardVisible(true),
    );
    const hideSub = Keyboard.addListener(hideEvent, () =>
      setKeyboardVisible(false),
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    if (!keyboardVisible || !remarkFocusedRef.current) return;
    const timer = setTimeout(
      ensureRemarkAboveKeyboard,
      Platform.OS === "android" ? 64 : 32,
    );
    return () => clearTimeout(timer);
  }, [keyboardVisible, ensureRemarkAboveKeyboard]);

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }, []);

  const goMatching = useCallback(
    (
      requestNo: string,
      expireTime?: string,
      game?: { id: string; name: string; iconUrl?: string } | null,
    ) => {
      router.replace({
        pathname: "/match/matching/[requestNo]",
        params: {
          requestNo,
          ...(expireTime ? { expireTime } : {}),
          ...(game?.id && game.name
            ? {
                gameId: game.id,
                gameName: game.name,
                ...(game.iconUrl ? { gameIconUrl: game.iconUrl } : {}),
              }
            : {}),
        },
      });
    },
    [],
  );

  const runPublish = useCallback(async () => {
    if (!form.token) {
      showToast("请先登录");
      return;
    }
    if (!form.club?.id) {
      showToast("请先选择俱乐部");
      return;
    }
    if (!form.gameId || !form.modeId || !form.levelId || !form.serviceId) {
      showToast("请完整选择服务模式");
      return;
    }
    if (form.showCompanionPreference && !form.companionPreference) {
      showToast("请选择单大神或双大神");
      return;
    }
    if (form.remarkOverLimit) {
      showToast(`备注最多${MATCH_REMARK_MAX}字`);
      return;
    }
    if (submitting) return;

    const needVoice = form.voice === "需试音";
    if (needVoice && !(await ensureRealNameBeforeVoiceRoomEnter())) {
      return;
    }
    setSubmitting(true);
    try {
      const joinedRoom = joinedRoomRef.current;
      joinedRoomRef.current = null;
      const joinedRoomId = joinedRoom ? resolveVoiceRoomId(joinedRoom) : null;
      if (needVoice && joinedRoom && joinedRoomId && user?.id) {
        await exitOccupiedVoiceRoom(
          {
            roomId: joinedRoomId,
            roomVersion: joinedRoom.roomVersion ?? "1",
            creatorUserId: joinedRoom.creatorUserId,
            rongChatroomId: joinedRoom.rongChatroomId,
          },
          String(user.id),
          form.token,
        );
      }

      const result = await publishQuickMatch(
        {
          clubId: Number(form.club.id),
          publishType: "BUYER",
          gameId: Number(form.gameId),
          gameModeId: Number(form.modeId),
          gameLevelId: Number(form.levelId),
          gameServiceId: Number(form.serviceId),
          genderRequirement: form.gender,
          quantity: form.quantity,
          needVoice,
          companionPreference: form.showCompanionPreference
            ? form.companionPreference || undefined
            : undefined,
          remark: form.remark.trim() || undefined,
        },
        form.token,
      );

      const selectedGame = form.games.find((item) => item.id === form.gameId);
      if (needVoice) {
        // 需试音：直接进试音房，不落匹配等待页；选人由房内「选择大神」再 push
        // replace：替换发布页，避免组队房返回又回到发布表单（与不试音 goMatching 一致）
        await openAuditionRoom(result.requestNo, form.token, {
          expireTime: result.expireTime,
          game: selectedGame ?? null,
        });
      } else {
        goMatching(result.requestNo, result.expireTime, selectedGame ?? null);
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "发布失败，请重试";
      // publish 返回未实名：需试音/不试音都弹「去实名」
      if (await promptSelfRealNameIfNeeded(message)) {
        return;
      }
      // 已有未过期派单：查 active → ensure 进试音房；进房失败再回退匹配中页。
      if (isExistingDispatchConflictMessage(message)) {
        try {
          const active = await fetchActiveQuickMatch(form.token);
          if (active && isQuickMatchActive(active)) {
            const activeGame =
              active.gameId && active.gameName
                ? { id: active.gameId, name: active.gameName }
                : null;
            if (active.needVoice === false) {
              goMatching(active.requestNo, active.expireTime, activeGame);
              return;
            }
            const entered = await openAuditionRoom(
              active.requestNo,
              form.token,
              {
                expireTime: active.expireTime,
                game: activeGame,
              },
            );
            if (!entered) {
              goMatching(active.requestNo, active.expireTime, activeGame);
            }
            return;
          }
        } catch {
          // 恢复查询失败则落回原错误文案
        }
      }
      showToast(message);
    } finally {
      setSubmitting(false);
    }
  }, [form, goMatching, submitting, user?.id]);

  const handlePublish = useCallback(async () => {
    // 先完成表单必填校验，再查组队房，避免未选俱乐部等就弹退房提示
    if (!form.token) {
      showToast("请先登录");
      return;
    }
    if (!form.club?.id) {
      showToast("请先选择俱乐部");
      return;
    }
    if (!form.gameId || !form.modeId || !form.levelId || !form.serviceId) {
      showToast("请完整选择服务模式");
      return;
    }
    if (form.showCompanionPreference && !form.companionPreference) {
      showToast("请选择单大神或双大神");
      return;
    }
    if (form.remarkOverLimit) {
      showToast(`备注最多${MATCH_REMARK_MAX}字`);
      return;
    }

    if (form.voice !== "需试音") {
      joinedRoomRef.current = null;
      void runPublish();
      return;
    }
    if (checkingJoinedRoomRef.current || submitting) return;
    checkingJoinedRoomRef.current = true;
    try {
      const joined = await getOccupiedVoiceRoom(form.token);
      const joinedId = resolveVoiceRoomId(joined);
      if (joined && joinedId) {
        joinedRoomRef.current = joined;
        pendingPublishRef.current = runPublish;
        setExitRoomPromptVisible(true);
        return;
      }
      joinedRoomRef.current = null;
      void runPublish();
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "查询组队房状态失败，请重试",
      );
    } finally {
      checkingJoinedRoomRef.current = false;
    }
  }, [form, runPublish, submitting]);

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <Stack.Screen options={{ headerShown: false }} />
      <Image
        source={bgPublishDark}
        style={styles.background}
        contentFit="fill"
        pointerEvents="none"
      />
      <KeyboardAvoidingView
        style={styles.content}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={0}
      >
        <View style={[styles.nav, { paddingTop: insets.top }]}>
          <View style={styles.navBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="返回"
              hitSlop={12}
              onPress={goBack}
              style={styles.backButton}
            >
              <ChevronLeft24Regular
                color="white"
                width={24}
                height={24}
                style={styles.backIcon}
              />
            </Pressable>
            <Text style={styles.navTitle}>一键匹配</Text>
            <View style={styles.navRight} />
          </View>
        </View>

        {restoring ? (
          <View style={styles.restoring}>
            <ActivityIndicator color="#FE4267" />
          </View>
        ) : (
          <>
            <View ref={scrollAreaRef} style={styles.scroll} collapsable={false}>
              <ScrollView
                ref={scrollRef}
                style={styles.scrollFlex}
                contentContainerStyle={[
                  styles.scrollContent,
                  keyboardVisible && { paddingBottom: 48 },
                ]}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                showsVerticalScrollIndicator={false}
                onScroll={(event) => {
                  scrollOffsetRef.current = event.nativeEvent.contentOffset.y;
                }}
                scrollEventThrottle={16}
              >
                <View style={styles.field}>
                  <FieldLabel label="游戏" required />
                  <View style={styles.gameOptions}>
                    {form.gamesLoading ? (
                      <ActivityIndicator color="#FE4267" />
                    ) : form.games.length === 0 ? (
                      <HintText
                        text={form.token ? "暂无可选游戏" : "请先登录"}
                      />
                    ) : (
                      form.games.map((game) => (
                        <MatchGameOptionChip
                          key={game.id}
                          label={game.name}
                          icon={
                            game.iconUrl ? { uri: game.iconUrl } : undefined
                          }
                          iconFallback
                          selected={form.gameId === game.id}
                          onPress={() => form.selectGame(game.id)}
                        />
                      ))
                    )}
                  </View>
                </View>

                <View style={styles.field}>
                  <FieldLabel label="俱乐部" required />
                  <View style={styles.options}>
                    {form.clubsLoading && !form.club ? (
                      <ActivityIndicator color="#FE4267" />
                    ) : (
                      <MatchClubSelectChip
                        label={form.club?.name ?? "请选择俱乐部"}
                        selected={Boolean(form.club)}
                        onPress={() => {
                          if (!form.gameId) {
                            showToast("请先选择游戏");
                            return;
                          }
                          setClubSheetVisible(true);
                        }}
                      />
                    )}
                  </View>
                </View>

                {form.club ? (
                  <View style={styles.field}>
                    <FieldLabel label="模式" required />
                    <View style={styles.options}>
                      {form.modesLoading ? (
                        <ActivityIndicator color="#FE4267" />
                      ) : form.modes.length === 0 ? (
                        <HintText text="该俱乐部暂无可用模式" />
                      ) : (
                        form.modes.map((mode) => (
                          <MatchOptionChip
                            key={mode.id}
                            label={mode.name}
                            selected={form.modeId === mode.id}
                            onPress={() => form.selectMode(mode.id)}
                          />
                        ))
                      )}
                    </View>
                  </View>
                ) : null}

                {form.modeId ? (
                  <View style={styles.field}>
                    <FieldLabel label="等级" required />
                    <View style={styles.options}>
                      {form.levelsLoading ? (
                        <ActivityIndicator color="#FE4267" />
                      ) : form.levels.length === 0 ? (
                        <HintText text="暂无可用等级" />
                      ) : (
                        form.levels.map((level) => (
                          <MatchOptionChip
                            key={level.id}
                            label={level.name}
                            selected={form.levelId === level.id}
                            onPress={() => form.selectLevel(level.id)}
                          />
                        ))
                      )}
                    </View>
                  </View>
                ) : null}

                {form.levelId ? (
                  <View style={styles.field}>
                    <FieldLabel label="服务" required />
                    <View style={styles.options}>
                      {form.servicesLoading ? (
                        <ActivityIndicator color="#FE4267" />
                      ) : form.services.length === 0 ? (
                        <HintText text="暂无可用服务" />
                      ) : (
                        form.services.map((service) => (
                          <MatchOptionChip
                            key={service.id}
                            label={service.name}
                            selected={form.serviceId === service.id}
                            onPress={() => form.selectService(service.id)}
                          />
                        ))
                      )}
                    </View>
                  </View>
                ) : null}

                {form.serviceId ? (
                  <View style={styles.field}>
                    <FieldLabel label="性别" required />
                    <View style={styles.options}>
                      {MATCH_GENDER_OPTIONS.map((option) => (
                        <MatchOptionChip
                          key={option.value}
                          label={option.label}
                          selected={form.gender === option.value}
                          onPress={() => form.setGender(option.value)}
                        />
                      ))}
                    </View>
                  </View>
                ) : null}

                {form.showCompanionPreference ? (
                  <View style={styles.field}>
                    <FieldLabel label="大神人数" required />
                    <View style={styles.options}>
                      {MATCH_COMPANION_PREFERENCE_OPTIONS.map((option) => (
                        <MatchOptionChip
                          key={option.value}
                          label={option.label}
                          selected={form.companionPreference === option.value}
                          onPress={() =>
                            form.setCompanionPreference(option.value)
                          }
                        />
                      ))}
                    </View>
                  </View>
                ) : null}

                <View style={[styles.field, styles.fieldCenter]}>
                  <FieldLabel label="数量" required />
                  <MatchStepper
                    value={form.quantity}
                    onChange={form.setQuantity}
                  />
                </View>

                <View style={styles.field}>
                  <FieldLabel label="试音" required />
                  <View style={styles.options}>
                    {MATCH_VOICE_OPTIONS.map((option) => (
                      <MatchOptionChip
                        key={option}
                        label={option}
                        selected={form.voice === option}
                        onPress={() => form.setVoice(option)}
                      />
                    ))}
                  </View>
                </View>

                <View
                  ref={remarkFieldRef}
                  style={[styles.field, styles.fieldCenter]}
                  collapsable={false}
                >
                  <FieldLabel label="备注" />
                  <View style={styles.remarkBox}>
                    <TextInput
                      value={form.remark}
                      onChangeText={form.setRemark}
                      placeholder="填写要求"
                      placeholderTextColor="rgba(255,255,255,0.3)"
                      style={styles.remarkInput}
                      maxLength={MATCH_REMARK_MAX + 1}
                      onFocus={() => {
                        remarkFocusedRef.current = true;
                      }}
                      onBlur={() => {
                        remarkFocusedRef.current = false;
                      }}
                      cursorColor="#FE1F4C"
                    />
                  </View>
                </View>
                {form.remarkOverLimit ? (
                  <Text style={styles.remarkError}>
                    备注最多{MATCH_REMARK_MAX}字
                  </Text>
                ) : null}

                <View style={[styles.field, styles.fieldCenter]}>
                  <FieldLabel label="预估价格" required />
                  <View style={styles.priceRow}>
                    <Text style={styles.priceText}>
                      {form.estimatedPriceText}
                    </Text>
                    <Text style={styles.diamondUnit}>钻石</Text>
                  </View>
                </View>
              </ScrollView>
            </View>

            {keyboardVisible ? null : (
              <View
                style={[
                  styles.footer,
                  { paddingBottom: insets.bottom + FOOTER_CONTENT_BOTTOM },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="立即发布，匹配大神"
                  disabled={submitting || form.remarkOverLimit}
                  onPress={handlePublish}
                  style={({ pressed }) => [
                    styles.publishWrap,
                    pressed && styles.pressed,
                  ]}
                >
                  <MatchLinearGradient
                    colors={PUBLISH_GRADIENT}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={[
                      styles.publishButton,
                      (submitting || form.remarkOverLimit) &&
                        styles.publishDisabled,
                    ]}
                  >
                    <Text style={styles.publishText}>
                      {submitting ? "发布中..." : "立即发布，匹配大神"}
                    </Text>
                  </MatchLinearGradient>
                </Pressable>
              </View>
            )}
          </>
        )}
      </KeyboardAvoidingView>

      <ClubSelectSheet
        visible={clubSheetVisible}
        clubs={form.clubs}
        selectedClubId={form.club?.id ?? null}
        loading={form.clubsLoading}
        onClose={() => setClubSheetVisible(false)}
        onConfirm={(nextClub) => {
          form.selectClub(nextClub);
          setClubSheetVisible(false);
        }}
      />

      <AppPrompt
        visible={exitRoomPromptVisible}
        title="提示"
        message="发布试音需求将退出或关闭当前组队房及原设备语音，房主关闭时其他成员也将退出，然后在本设备开启新的试音房，是否继续？"
        confirmText="继续"
        cancelText="取消"
        onCancel={() => {
          setExitRoomPromptVisible(false);
          pendingPublishRef.current = null;
          joinedRoomRef.current = null;
        }}
        onConfirm={() => {
          setExitRoomPromptVisible(false);
          const task = pendingPublishRef.current;
          pendingPublishRef.current = null;
          if (task) void task();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#0C0C2E",
  },
  background: {
    ...StyleSheet.absoluteFill,
  },
  content: {
    flex: 1,
  },
  nav: {
    width: "100%",
  },
  navBar: {
    height: 44,
    flexDirection: "row",
    alignItems: "center",
  },
  backButton: {
    width: 56,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  backIcon: {
    width: 24,
    height: 24,
  },
  navTitle: {
    flex: 1,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "600",
    color: "#FFFFFF",
    textAlign: "center",
  },
  navRight: {
    width: 56,
  },
  restoring: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: {
    flex: 1,
  },
  scrollFlex: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: 24,
    paddingBottom: 24,
    paddingHorizontal: 16,
    gap: 24,
  },
  field: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  fieldCenter: {
    alignItems: "center",
  },
  options: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
  },
  gameOptions: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
  },
  hintText: {
    fontSize: 12,
    lineHeight: 18,
    color: "rgba(255,255,255,0.4)",
  },
  remarkBox: {
    flex: 1,
    height: 32,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.1)",
    paddingHorizontal: 12,
    justifyContent: "center",
  },
  remarkInput: {
    fontSize: 12,
    lineHeight: 18,
    height: 32,
    color: "#FFFFFF",
    padding: 0,
    textAlignVertical: "center",
  },
  remarkError: {
    marginLeft: 56,
    marginTop: -16,
    fontSize: 11,
    lineHeight: 16,
    color: "#FE4267",
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  priceText: {
    fontSize: 18,
    lineHeight: 22,
    color: "#FFFFFF",
    ...getDDinProStyle(600),
  },
  diamondUnit: {
    fontSize: 11,
    fontWeight: "400",
    color: "#979799",
    lineHeight: 16,
    marginLeft: 2,
  },
  footer: {
    paddingTop: 8,
    paddingHorizontal: 16,
    gap: 12,
  },
  publishWrap: {
    width: "100%",
  },
  publishButton: {
    height: 42,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  publishDisabled: {
    opacity: 0.5,
  },
  publishText: {
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
    color: "#FFFFFF",
  },
  pressed: {
    opacity: 0.85,
  },
});
