import { useAuthStore } from "@esports/auth";
import { Image } from "expo-image";
import { Stack, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, StyleSheet, Text, View } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import AliFaceVerify from "../../../modules/ali-face-verify";
import { logger } from "@/core/logging/logger";
import { faceVerifyApi } from "@/features/face-verify/face-verify.api";
import {
  faceResultFailureMessage,
  faceVerifyErrorMessage,
  sdkFailureMessage,
  shouldGuideRealName,
  type FaceVerifyPhase,
} from "@/features/face-verify/face-verify-flow";
import { refreshAuthSession } from "@/features/mine/real-name-session";
import { showToast } from "@/shared/ui/app-toast";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { colors } from "@/shared/theme/tokens";
import { SuccessMotion } from "@/shared/motion/SuccessMotion";

const backIcon = require("../../../assets/svgs/icon-back.svg");
const errorIcon = require("../../../assets/svgs/real-name-error.svg");

const LOADING_TEXT: Partial<Record<FaceVerifyPhase, string>> = {
  starting: "正在发起人脸认证…",
  verifying: "请根据提示完成刷脸",
  checking: "正在确认认证结果…",
};

/**
 * 人脸认证全屏页：页面内部自含「start → SDK 刷脸 → result 确认」完整流程。
 * 入口由业务方按需接线；certifyId 一次性，重新认证必须重新 start。
 */
export function FaceVerificationScreen() {
  const insets = useSafeAreaInsets();
  const token = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  // 提取为独立变量，保证 useCallback 依赖与 React Compiler 推断一致
  const userPhone = user?.phone;
  const [phase, setPhase] = useState<FaceVerifyPhase>("starting");
  const [failureMessage, setFailureMessage] = useState("");
  // 每次发起递增，用于丢弃取消/重入后的迟到回调，避免旧流程覆盖新状态
  const runIdRef = useRef(0);
  const certifyIdRef = useRef<string | null>(null);

  const confirmResult = useCallback(
    async (runId: number) => {
      const certifyId = certifyIdRef.current;
      if (!token || !certifyId) {
        return;
      }
      setPhase("checking");
      try {
        const result = await faceVerifyApi.faceVerifyResult(token, certifyId);
        if (runId !== runIdRef.current) {
          return;
        }
        if (result.status === "PASSED") {
          await refreshAuthSession(token, userPhone);
          setPhase("success");
        } else if (result.status === "INIT") {
          // 不自动轮询，提示确认中并保留手动查询入口
          setPhase("pending");
        } else if (result.status === "EXPIRED") {
          showToast(faceResultFailureMessage(result));
          setFailureMessage(faceResultFailureMessage(result));
          setPhase("failure");
        } else {
          logger.warn("face_verify.server_result_failed", {
            status: result.status,
            subCode: result.subCode,
            message: result.message,
          });
          setFailureMessage(faceResultFailureMessage(result));
          setPhase("failure");
        }
      } catch (error) {
        if (runId !== runIdRef.current) {
          return;
        }
        // 查询失败不结束流程，保留手动查询入口
        logger.warn("face_verify.result_query_failed", {
          message: error instanceof Error ? error.message : String(error),
        });
        setPhase("pending");
        showToast(faceVerifyErrorMessage(error));
      }
    },
    [token, userPhone],
  );

  const startVerification = useCallback(async () => {
    const runId = ++runIdRef.current;
    certifyIdRef.current = null;
    setPhase("starting");
    setFailureMessage("");
    try {
      if (!token) {
        throw new Error("登录状态已失效，请重新登录");
      }
      if ((Platform.OS !== "android" && Platform.OS !== "ios") || !AliFaceVerify) {
        throw new Error("当前版本暂不支持人脸验证，请升级 App");
      }
      // install 在 _layout 已随隐私同意预热过，这里幂等兜底
      const installed = await AliFaceVerify.install();
      if (runId !== runIdRef.current) {
        return;
      }
      if (!installed) {
        throw new Error("人脸认证初始化失败，请稍后重试");
      }
      const metaInfo = await AliFaceVerify.getMetaInfo();
      if (runId !== runIdRef.current) {
        return;
      }
      const startResult = await faceVerifyApi.faceVerifyStart(token, {
        metaInfo,
        clientType: Platform.OS === "ios" ? "IOS" : "ANDROID",
      });
      if (runId !== runIdRef.current) {
        return;
      }
      if (startResult.status === "PASSED") {
        await refreshAuthSession(token, userPhone);
        setPhase("success");
        return;
      }
      certifyIdRef.current = startResult.certifyId;
      setPhase("verifying");
      const sdkResult = await AliFaceVerify.verifyFace(startResult.certifyId);
      if (runId !== runIdRef.current) {
        return;
      }
      if (!sdkResult.success) {
        logger.warn("face_verify.sdk_failed", {
          code: sdkResult.code,
          reason: sdkResult.reason,
        });
        setFailureMessage(sdkFailureMessage(sdkResult));
        setPhase("failure");
        return;
      }
      await confirmResult(runId);
    } catch (error) {
      if (runId !== runIdRef.current) {
        return;
      }
      logger.warn("face_verify.start_failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      setFailureMessage(faceVerifyErrorMessage(error));
      setPhase("failure");
    }
  }, [confirmResult, token, userPhone]);

  // 仅首次进入页面自动发起；依赖变化（如刷新用户信息）不重跑
  const startedRef = useRef(false);
  useEffect(() => {
    if (startedRef.current) {
      return;
    }
    startedRef.current = true;
    void startVerification();
  }, [startVerification]);

  const goBack = () => {
    router.back();
  };

  const retry = () => {
    void startVerification();
  };

  const goRealName = () => {
    router.push("/real-name-verification");
  };

  const manualCheck = () => {
    void confirmResult(runIdRef.current);
  };

  const loadingText = LOADING_TEXT[phase];

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <Stack.Screen options={{ headerShown: false }} />
      <ScreenHeader
        title="人脸认证"
        onBack={goBack}
        backIcon={backIcon}
        titleStyle={styles.title}
        style={{ paddingTop: insets.top, height: insets.top + 44 }}
      />
      {loadingText ? (
        <View style={styles.loadingBody}>
          <ActivityIndicator size="large" color={colors.brand} />
          <Text style={styles.loadingText}>{loadingText}</Text>
        </View>
      ) : phase === "success" ? (
        <View style={styles.resultBody}>
          <SuccessMotion size={120} />
          <Text style={styles.resultTitle}>已完成人脸认证</Text>
        </View>
      ) : phase === "pending" ? (
        <View style={styles.resultBody}>
          <ActivityIndicator size="large" color={colors.brand} />
          <Text style={styles.resultTitle}>认证结果确认中</Text>
          <Text style={styles.pendingHint}>
            认证结果处理可能稍有延迟，您可以稍后手动查询
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="查询结果"
            onPress={manualCheck}
            style={[styles.primaryButton, styles.pendingPrimaryButton]}
          >
            <Text style={styles.primaryButtonText}>查询结果</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.resultBody}>
          <Image source={errorIcon} style={styles.resultIcon} />
          <Text style={styles.resultTitle}>认证失败</Text>
          <Text style={styles.failureReason}>{failureMessage}</Text>
          <View style={styles.failureActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="返回"
              onPress={goBack}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>返回</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={shouldGuideRealName(failureMessage) ? "去实名认证" : "重新认证"}
              onPress={shouldGuideRealName(failureMessage) ? goRealName : retry}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>
                {shouldGuideRealName(failureMessage) ? "去实名认证" : "重新认证"}
              </Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#FFF" },
  title: {
    color: "#0A0A0A",
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "500",
  },
  loadingBody: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    paddingHorizontal: 16,
  },
  loadingText: {
    color: "#666666",
    fontSize: 14,
    lineHeight: 22,
  },
  resultBody: {
    flex: 1,
    alignItems: "center",
    paddingTop: 48,
    paddingHorizontal: 16,
  },
  resultIcon: { width: 48, height: 48 },
  resultTitle: {
    color: "#0A0A0A",
    fontSize: 18,
    lineHeight: 26,
    fontWeight: "500",
    textAlign: "center",
    marginTop: 16,
  },
  pendingHint: {
    color: "#999999",
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
    marginTop: 8,
  },
  failureReason: {
    color: "#999999",
    fontSize: 14,
    lineHeight: 22,
    textAlign: "center",
    marginTop: 8,
  },
  failureActions: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 12,
    marginTop: 48,
  },
  secondaryButton: {
    width: 120,
    height: 36,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFF",
    borderWidth: 1,
    borderColor: "#EBEBEB",
  },
  secondaryButtonText: {
    color: "#0A0A0A",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  primaryButton: {
    width: 120,
    height: 36,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.brand,
  },
  pendingPrimaryButton: {
    marginTop: 32,
  },
  primaryButtonText: {
    color: "#FFF",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
});
