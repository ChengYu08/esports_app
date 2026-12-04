import { CircleMatchSteps } from "@/features/expert-circle/CircleMatchSteps";
import { useMatchTabAction } from "@/features/expert-circle/match-tab-action";
import { CircleMatchHero } from "@/features/expert-circle/CircleMatchHero";
import { useCircleMatchWizard } from "@/features/expert-circle/match-wizard";
import { layout } from "@/shared/theme/tokens";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import { MotionFocus } from "@/shared/motion/MotionFocus";
import { MotionActivityRing } from "@/shared/motion/MotionActivityRing";
import { showToast } from "@/shared/ui/app-toast";
import { useAuthStore } from "@esports/auth";
import { ChevronLeft24Regular } from "@fluentui/react-native-icons";
import { Stack, router, useIsFocused } from "expo-router";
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
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  fetchActiveQuickMatch,
  publishQuickMatch,
} from "@/features/match/api/match.api";
import { isQuickMatchActive } from "@/features/match/api/match.types";
import { ClubSelectSheet } from "@/features/match/components/ClubSelectSheet";
import { MatchLinearGradient } from "@/features/match/components/MatchLinearGradient";
import { openAuditionRoom } from "@/features/match/enter-audition-room";
import { isExistingDispatchConflictMessage } from "@/features/match/existing-dispatch-hint";
import {
  MATCH_REMARK_MAX,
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
import { AppPrompt } from "@/shared/ui/AppPrompt";

const PUBLISH_GRADIENT = ["#FF1F2E", "#FF1F69"] as const;
const FOOTER_CONTENT_BOTTOM = 22;
const REMARK_KEYBOARD_GAP = 12;

export default function MatchPublishScreen({
  embedded = false,
}: { embedded?: boolean } = {}) {
  const focused = useIsFocused();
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
  const form = useMatchForm({
    enabled: focused,
    resetOnDisable: false,
    autoSelectFirstGame: false,
  });
  const wizard = useCircleMatchWizard(form);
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
  }, [form, goMatching, submitting, user]);

  const handlePublish = useCallback(async () => {
    if (!wizard.ready) {
      showToast("请先逐步完成匹配偏好并确认");
      return;
    }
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
  }, [form, runPublish, submitting, wizard.ready]);

  useEffect(() => {
    if (wizard.step !== "remark") {
      Keyboard.dismiss();
    }
  }, [wizard.step]);

  const setTabAction = useMatchTabAction((state) => state.setAction);
  useEffect(() => {
    if (!embedded || !focused) {
      return;
    }
    setTabAction({
      label: submitting ? "匹配中" : "开始匹配",
      busy: submitting,
      disabled:
        restoring || submitting || form.remarkOverLimit || !wizard.ready,
      onPress: handlePublish,
    });
    return () => setTabAction(null);
  }, [
    embedded,
    focused,
    submitting,
    restoring,
    form.remarkOverLimit,
    wizard.ready,
    handlePublish,
    setTabAction,
  ]);

  return (
    <MotionFocus active={focused} style={styles.root}>
      {focused ? <StatusBar style="dark" /> : null}
      {!embedded ? <Stack.Screen options={{ headerShown: false }} /> : null}
      <KeyboardAvoidingView
        style={styles.content}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={0}
      >
        <View style={[styles.nav, { paddingTop: insets.top }]}>
          <View style={styles.navBar}>
            {!embedded ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="返回"
                hitSlop={12}
                onPress={goBack}
                style={styles.backButton}
              >
                <ChevronLeft24Regular
                  color="#343A49"
                  width={24}
                  height={24}
                  style={styles.backIcon}
                />
              </Pressable>
            ) : (
              <View style={styles.navRight} />
            )}
            <Text style={styles.navTitle}>圈内大神匹配</Text>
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
                  {
                    paddingBottom: embedded
                      ? layout.tabBarHeight + insets.bottom + 24
                      : 24,
                  },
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
                <View style={styles.hero}>
                  <CircleMatchHero
                    active={focused}
                    submitting={submitting}
                    stepNumber={wizard.stepNumber}
                    total={wizard.total}
                    ready={wizard.ready}
                    game={form.games.find((game) => game.id === form.gameId)}
                  />
                </View>
                <View ref={remarkFieldRef} collapsable={false}>
                  <CircleMatchSteps
                    form={form}
                    wizard={wizard}
                    disabled={submitting}
                    onOpenClubs={() => setClubSheetVisible(true)}
                    onChooseClub={(club) => {
                      if (form.club?.id !== club.id) {
                        form.selectClub(club);
                      }
                      wizard.complete("club", club.id);
                    }}
                    onRemarkFocus={() => {
                      remarkFocusedRef.current = true;
                    }}
                    onRemarkBlur={() => {
                      remarkFocusedRef.current = false;
                    }}
                  />
                </View>
              </ScrollView>
            </View>

            {keyboardVisible || embedded ? null : (
              <View
                style={[
                  styles.footer,
                  { paddingBottom: insets.bottom + FOOTER_CONTENT_BOTTOM },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="开始匹配圈内大神"
                  accessibilityState={{ busy: submitting, disabled: submitting || form.remarkOverLimit || !wizard.ready }}
                  disabled={submitting || form.remarkOverLimit || !wizard.ready}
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
                      (submitting || form.remarkOverLimit || !wizard.ready) &&
                        styles.publishDisabled,
                    ]}
                  >
                    {submitting ? (
                      <View style={{ width: 24, height: 24, alignItems: "center", justifyContent: "center" }}>
                        <MotionActivityRing active={focused && submitting} size={20} />
                      </View>
                    ) : null}
                    <Text style={styles.publishText}>
                      {submitting
                        ? "正在发起匹配…"
                        : wizard.ready
                          ? "开始匹配"
                          : "完善偏好后开始匹配"}
                    </Text>
                  </MatchLinearGradient>
                </Pressable>
              </View>
            )}
          </>
        )}
      </KeyboardAvoidingView>

      <ClubSelectSheet
        title="选择游戏圈"
        searchPlaceholder="搜索游戏圈名称"
        visible={clubSheetVisible}
        clubs={form.clubs}
        selectedClubId={form.club?.id ?? null}
        loading={form.clubsLoading}
        onClose={() => setClubSheetVisible(false)}
        onConfirm={(nextClub) => {
          if (form.club?.id !== nextClub.id) {
            form.selectClub(nextClub);
          }
          wizard.complete("club", nextClub.id);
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
    </MotionFocus>
  );
}

const styles = StyleSheet.create({
  hero: { marginHorizontal: -16 },
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  content: { flex: 1 },
  nav: { width: "100%" },
  navBar: { height: 44, flexDirection: "row", alignItems: "center" },
  backButton: {
    width: 56,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  backIcon: { width: 24, height: 24 },
  navTitle: {
    flex: 1,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "600",
    color: "#343A49",
    textAlign: "center",
  },
  navRight: { width: 56 },
  restoring: { flex: 1, alignItems: "center", justifyContent: "center" },
  scroll: { flex: 1 },
  scrollFlex: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, gap: 16 },
  footer: { paddingHorizontal: 16, paddingTop: 8 },
  publishWrap: { borderRadius: 8, overflow: "hidden" },
  publishButton: { height: 44, flexDirection: "row", gap: 8, justifyContent: "center", alignItems: "center" },
  publishDisabled: { opacity: 0.45 },
  publishText: {
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  pressed: { opacity: 0.85 },
});
