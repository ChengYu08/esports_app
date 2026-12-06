import { apiClient } from "@/core/network/api-client";
import { clientAuthApi } from "@/features/auth/client-auth.api";
import { companionAgreementApi } from "@/features/mine/api/companion-agreement.api";
import type { CompanionAgreement } from "@/features/mine/api/companion-agreement.contract";
import { useSaveQrCode } from "@/features/mine/hooks/use-save-qr-code";
import { ensureRealNameBeforeVoiceRoomEnter } from "@/features/voice-room/ensure-real-name-before-enter";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import { showToast } from "@/shared/ui/app-toast";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { useAuthStore } from "@esports/auth";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const background = require("../../../../assets/mine/become-bg.png");
const game = require("../../../../assets/mine/become-game.png");
const qr = require("../../../../assets/coms/qrcode-pws.webp");
type Envelope<T> = { code: string; info?: string; data?: T };

export default function BecomePlaymateScreen() {
  const insets = useSafeAreaInsets();
  const token = useAuthStore((state) => state.accessToken);
  const { saving, save } = useSaveQrCode(qr);
  const [preview, setPreview] = useState(false);
  const [agreement, setAgreement] = useState<CompanionAgreement | null>(null);
  const [remaining, setRemaining] = useState(10);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!agreement || remaining <= 0) {
      return;
    }
    const timer = setTimeout(() => setRemaining((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [agreement, remaining]);

  const openApply = async () => {
    if (!token || busy) {
      return;
    }
    setBusy(true);
    try {
      if (useAuthStore.getState().user?.isRealName !== 1) {
        const profile = await clientAuthApi.fetchCurrentUser(token);
        useAuthStore.setState((state) =>
          state.user && state.accessToken === token
            ? { user: { ...state.user, isRealName: profile.isRealName } }
            : state,
        );
      }
      if (
        !(await ensureRealNameBeforeVoiceRoomEnter({
          returnAfterSuccess: true,
        }))
      ) {
        return;
      }
      const result = await apiClient<Envelope<{ total?: number }>>(
        "/client/v1/order/getPageList",
        {
          method: "POST",
          token,
          body: {
            page: 1,
            pageSize: 1,
            action: {
              orderType: "EXAM",
              examRole: "EXAMINEE",
              orderQryStatus: "PROCESSING",
            },
          },
        },
      );
      if (result.code === "SUCCESS" && Number(result.data?.total) > 0) {
        showToast("当前有考核订单未完成，请前往我的订单查看");
        return;
      }
      const status = await companionAgreementApi.status(token);
      if (status.accepted) {
        router.push("/exam-select-game" as Href);
      } else {
        setRemaining(10);
        setAgreement(status.protocol);
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : "加载失败，请重试");
    } finally {
      setBusy(false);
    }
  };
  const accept = async () => {
    if (!token || !agreement || remaining > 0 || busy) {
      return;
    }
    setBusy(true);
    try {
      await companionAgreementApi.accept(token, agreement);
      setAgreement(null);
      router.push("/exam-select-game" as Href);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "确认失败，请重试");
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={styles.root}>
      <Image
        source={background}
        contentFit="fill"
        style={StyleSheet.absoluteFill}
      />
      <ScreenHeader
        title="成为陪练"
        backgroundColor="transparent"
        backIconColor="#fff"
        titleStyle={styles.header}
        style={{ paddingTop: insets.top, height: insets.top + 44 }}
        onBack={() => router.back()}
      />
      <View style={styles.main}>
        <Image source={game} style={styles.game} contentFit="contain" />
        <Text style={styles.title}>成为盼游大神</Text>
        <Text style={styles.description}>
          通过技能考核，加入俱乐部并开通接单技能。考核全流程线上化，选择考官、支付后即可安排考核
        </Text>
        <Pressable onPress={openApply} disabled={busy} style={styles.apply}>
          {busy ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.applyText}>申请技能考核</Text>
          )}
        </Pressable>
      </View>
      <View style={[styles.qrArea, { bottom: insets.bottom + 22 }]}>
        <Pressable
          onPress={() => setPreview(true)}
          accessibilityLabel="预览二维码"
        >
          <Image source={qr} style={styles.qr} />
        </Pressable>
        <Text style={styles.qrLabel}>微信扫码咨询俱乐部/大神入驻事宜</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="保存二维码"
          accessibilityState={{ disabled: saving, busy: saving }}
          disabled={saving}
          onPress={save}
          style={styles.saveButton}
        >
          <Text style={styles.saveText}>
            {saving ? "保存中" : "保存二维码"}
          </Text>
        </Pressable>
      </View>
      <Modal
        visible={preview}
        transparent
        onRequestClose={() => setPreview(false)}
      >
        <Pressable style={styles.overlay} onPress={() => setPreview(false)}>
          <Image source={qr} style={styles.largeQr} contentFit="contain" />
        </Pressable>
      </Modal>
      <Modal
        visible={Boolean(agreement)}
        transparent
        onRequestClose={() => setAgreement(null)}
      >
        <View style={styles.overlay}>
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>大神服务协议</Text>
            <ScrollView style={styles.document}>
              <Text style={styles.body}>{agreement?.content}</Text>
            </ScrollView>
            <View style={styles.actions}>
              <Pressable
                style={styles.cancel}
                onPress={() => setAgreement(null)}
                disabled={busy}
              >
                <Text style={styles.cancelText}>暂不同意</Text>
              </Pressable>
              <Pressable
                style={[
                  styles.agree,
                  (remaining > 0 || busy) && { opacity: 0.5 },
                ]}
                onPress={accept}
                disabled={remaining > 0 || busy}
              >
                <Text style={styles.buttonText}>
                  {remaining > 0
                    ? `我已阅读并同意（${remaining}s）`
                    : "我已阅读并同意"}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
const styles = StyleSheet.create({
  applyText: {
    color: "#FFFFFF",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  cancelText: {
    color: "#0D0D0F",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "600",
  },
  root: { flex: 1, backgroundColor: "#111" },
  header: { color: "#fff", fontWeight: "600" },
  main: {
    position: "absolute",
    top: "30.66%",
    left: 24,
    right: 24,
    alignItems: "center",
  },
  game: { width: 85, height: 64, marginBottom: 24 },
  title: { color: "white", fontSize: 24, fontWeight: "600", marginBottom: 12 },
  description: {
    color: "#ABABAD",
    fontSize: 14,
    lineHeight: 22,
    textAlign: "center",
  },
  apply: {
    backgroundColor: "#FE1F4C",
    borderRadius: 8,
    paddingHorizontal: 24,
    paddingVertical: 10,
    marginTop: 24,
  },
  buttonText: { color: "white", fontSize: 14, fontWeight: "600" },
  qrArea: {
    position: "absolute",
    alignSelf: "center",
    alignItems: "center",
    gap: 8,
  },
  qr: { width: 48, height: 48, borderRadius: 2 },
  qrLabel: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "400",
  },
  saveButton: {
    height: 22,
    paddingHorizontal: 8,
    borderWidth: 0.5,
    borderColor: "rgba(255,255,255,0.6)",
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  saveText: {
    color: "#FFFFFF",
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "400",
  },
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.7)",
    justifyContent: "center",
    alignItems: "center",
  },
  largeQr: { width: 280, height: 280 },
  dialog: {
    width: 295,
    height: 520,
    maxHeight: "80%",
    backgroundColor: "white",
    borderRadius: 12,
    padding: 16,
  },
  dialogTitle: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "600",
    textAlign: "center",
    color: "#0D0D0F",
  },
  document: { flex: 1, marginVertical: 12 },
  body: { fontSize: 14, lineHeight: 22, color: "#656566" },
  actions: { flexDirection: "row", gap: 12 },
  cancel: {
    width: 96,
    height: 36,
    borderWidth: 1,
    borderColor: "#E9E9EB",
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  agree: {
    flex: 1,
    height: 36,
    borderRadius: 6,
    backgroundColor: "#FE1F4C",
    alignItems: "center",
    justifyContent: "center",
  },
});
