import { Dismiss24Regular } from "@fluentui/react-native-icons";
import { useEffect, useRef, useState } from "react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { MemberPageTheme } from "./member-page-theme";
import { BottomSheet } from "@/shared/ui/BottomSheet";
import { useMemberPrivileges } from "../hooks/use-member-privileges";
import type { MemberPrivilegeCode } from "../api/member.api";

type ContactKind = "number" | "service";
const contactArrow = require("../../../../assets/mine/member/contact-step-arrow.svg");
const contactClose = require("../../../../assets/mine/member/contact-close.svg");
const screenshotIcon = require("../../../../assets/mine/member/contact-screenshot.svg");
const scanIcon = require("../../../../assets/mine/member/contact-scan.svg");

const CONTACT_THEMES = {
  gold: { colors: ["#F2CE9A", "#FAF6ED"], panel: "#FFF7E7", text: "#401F17", hint: "#89746B", pattern: require("../../../../assets/mine/member/contact-pattern-gold.png"), logo: require("../../../../assets/mine/member/contact-logo-gold.png") },
  platinum: { colors: ["#A8C9ED", "#E5EFFF"], panel: "#F1F6FF", text: "#1C3670", hint: "#667380", pattern: require("../../../../assets/mine/member/contact-pattern-blue.png"), logo: require("../../../../assets/mine/member/contact-logo-blue.png") },
  blue: { colors: ["#1D418F", "#3E6ACA"], panel: "#E6ECFF", text: "#1C3670", hint: "#CEDBFF", pattern: require("../../../../assets/mine/member/contact-pattern-blue.png"), logo: require("../../../../assets/mine/member/contact-logo-blue.png") },
  purple: { colors: ["#38265F", "#6A52A0"], panel: "#F0EAFF", text: "#34245E", hint: "#E1D7FF", pattern: require("../../../../assets/mine/member/contact-pattern-blue.png"), logo: require("../../../../assets/mine/member/contact-logo-blue.png") },
  black: { colors: ["#141413", "#1F1E1C"], panel: "#2E2D2B", text: "#FAE8CC", hint: "#FAE8CC", pattern: require("../../../../assets/mine/member/contact-bg-black.png"), logo: require("../../../../assets/mine/member/contact-logo-black.png") },
} as const;

export function MemberSettingsSheet({ visible, onClose, themeKey }: {
  visible: boolean;
  onClose: () => void;
  themeKey: MemberPageTheme["key"];
}) {
  const insets = useSafeAreaInsets();
  const contactTheme = CONTACT_THEMES[themeKey === "silver" ? "platinum" : themeKey];
  const { query, services, mutation } = useMemberPrivileges(visible);
  const [contact, setContact] = useState<{ kind: ContactKind; qrUrl: string } | null>(null);
  const [qrFailed, setQrFailed] = useState(false);
  const [qrLoaded, setQrLoaded] = useState(false);
  const [hint, setHint] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (toastTimer.current) {
      clearTimeout(toastTimer.current);
    }
  }, []);
  const showHint = (message: string) => {
    if (toastTimer.current) {
      clearTimeout(toastTimer.current);
    }
    setHint(message);
    toastTimer.current = setTimeout(() => {
      setHint("");
      toastTimer.current = null;
    }, 2000);
  };
  const openContact = (kind: ContactKind) => {
    if (services.isFetching || services.isPending) {
      showHint("正在加载权益设置，请稍候");
      return;
    }
    if (services.isError || !services.data) {
      showHint("权益设置加载失败，正在重试");
      services.refetch();
      return;
    }
    const method = kind === "number" ? "PRETTY_NUMBER" : "WECOM";
    const details = services.data.serviceDetails.filter((item) => item?.exclusiveServiceMethod === method);
    if (details.length === 0) {
      showHint("当前会员等级未开通该权益");
      return;
    }
    const qrUrl = details.find((item) => typeof item.qrImageUrl === "string" && item.qrImageUrl.trim())?.qrImageUrl?.trim();
    if (!qrUrl) {
      showHint("客服二维码暂未配置，请稍后再试");
      return;
    }
    if (toastTimer.current) {
      clearTimeout(toastTimer.current);
      toastTimer.current = null;
    }
    setHint("");
    setQrFailed(false);
    setQrLoaded(false);
    setContact({ kind, qrUrl });
  };
  const closeSettings = () => {
    if (toastTimer.current) {
      clearTimeout(toastTimer.current);
      toastTimer.current = null;
    }
    setHint("");
    setContact(null);
    onClose();
  };

  const switchRow = (title: string, description: string, code: MemberPrivilegeCode) => {
    const item = query.data?.find((entry) => entry.privilegeCode === code);
    const enabled = item?.enabled === true;
    const disabled = query.isFetching || mutation.isPending || !query.isSuccess;
    const locked = query.isSuccess && !item;
    return (
    <Pressable accessibilityRole="switch" accessibilityLabel={title} accessibilityState={{ checked: enabled, disabled }} disabled={disabled} onPress={() => {
      if (!item) {
        showHint(`当前会员等级未开通${title}权益`);
        return;
      }
      mutation.mutate({ code, enabled: !enabled });
    }} style={[styles.row, (disabled || locked) && styles.disabled]}>
      <View style={styles.copy}><Text style={styles.name}>{title}</Text><Text style={styles.description}>{description}</Text></View>
      <View style={[styles.switch, enabled && styles.switchOn]}><View style={[styles.knob, enabled && styles.knobOn]} /></View>
    </Pressable>
  ); };
  const contactRow = (kind: ContactKind, title: string, description: string, button: string) => (
    <Pressable accessibilityRole="button" onPress={() => openContact(kind)} style={styles.row}>
      <View style={styles.copy}><Text style={styles.name}>{title}</Text><Text style={styles.description}>{description}</Text></View>
      <View style={styles.button}><Text style={styles.buttonText}>{button}</Text></View>
    </Pressable>
  );

  return (
    <BottomSheet visible={visible} onClose={closeSettings} onRequestClose={() => contact ? setContact(null) : closeSettings()} contentStyle={styles.sheet} overlay={contact ? (
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setContact(null)} accessibilityLabel="关闭二维码" />
        <LinearGradient colors={contactTheme.colors} style={styles.qrCard}>
          <Image source={contactTheme.pattern} contentFit="fill" style={themeKey === "black" ? styles.blackBackground : styles.pattern} />
          <Image source={contactTheme.logo} contentFit="contain" style={styles.logo} />
          <Text style={[styles.qrTitle, { color: contactTheme.hint }]}>{contact.kind === "number" ? "尊享会员专属靓号" : "您的专属管家 1V1 在线服务"}</Text>
          <View style={[styles.qrPanel, { backgroundColor: contactTheme.panel }]}>
            <Text style={[styles.qrCaption, { color: contactTheme.text }]}>{contact.kind === "number" ? "获取盼之专属靓号" : "获取盼之专属服务"}{"\n请添加客服企微"}</Text>
            <View style={styles.qrImage}>
              {qrFailed ? <Text style={styles.qrError}>二维码加载失败</Text> : (
                <>
                  {!qrLoaded ? <Text style={styles.qrLoading}>加载中…</Text> : null}
                  <Image source={{ uri: contact.qrUrl }} contentFit="contain" cachePolicy="none" style={styles.qrCode} onLoad={() => setQrLoaded(true)} onError={() => setQrFailed(true)} accessibilityLabel="客服二维码" />
                </>
              )}
            </View>
          </View>
          <View style={styles.steps}>
            <View style={styles.step}><Image source={screenshotIcon} contentFit="contain" tintColor={themeKey === "black" ? "#FAEFE4" : contactTheme.hint} style={styles.stepIcon} /><Text style={[styles.stepText, { color: contactTheme.hint }]}>手机截屏{"\n"}保存到相册</Text></View>
            <Image source={contactArrow} contentFit="contain" tintColor={contactTheme.hint} style={styles.stepArrow} />
            <View style={styles.step}><Image source={scanIcon} contentFit="contain" tintColor={themeKey === "black" ? "#FAEFE4" : contactTheme.hint} style={styles.stepIcon} /><Text style={[styles.stepText, { color: contactTheme.hint }]}>微信扫一扫{"\n"}添加客服</Text></View>
          </View>
        </LinearGradient>
        <Pressable onPress={() => setContact(null)} accessibilityRole="button" accessibilityLabel="关闭二维码" style={styles.closeCircle}><Image source={contactClose} style={styles.closeIcon} /></Pressable>
      </View>
    ) : hint ? (
      <View pointerEvents="none" style={styles.hintOverlay}>
        <Text accessibilityRole="alert" style={styles.hintText}>{hint}</Text>
      </View>
    ) : undefined}>
      <View style={styles.header}><Text style={styles.title}>权益设置</Text><Pressable onPress={closeSettings} accessibilityRole="button" accessibilityLabel="关闭" hitSlop={8}><Dismiss24Regular color="#7F7F80" /></Pressable></View>
      {query.isError ? <Pressable accessibilityRole="button" onPress={() => { query.refetch(); }} style={styles.row}><Text style={styles.description}>权益设置加载失败，点击重试</Text></Pressable> : null}
      {switchRow("昵称变色", query.isSuccess && !query.data?.some((item) => item.privilegeCode === "NICKNAME_COLOR") ? "当前等级未开通该特权" : "关闭后昵称变为普通模式", "NICKNAME_COLOR")}
      {switchRow("财富隐身", query.isSuccess && !query.data?.some((item) => item.privilegeCode === "WEALTH_INVISIBLE") ? "当前等级未开通该特权" : "开启后将在神豪榜匿名展示", "WEALTH_INVISIBLE")}
      {contactRow("number", "靓号 ID 展示", "扫描二维码添加客服获取靓号", "获取靓号")}
      {contactRow("service", "专属服务", "扫描二维码添加客服开启专属服务", "去添加")}
      <View style={{ height: insets.bottom + 16 }} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: { borderTopLeftRadius: 12, borderTopRightRadius: 12, overflow: "hidden" },
  header: { height: 56, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: "#0D0D0F", fontSize: 16, lineHeight: 24, fontWeight: "600" },
  row: { padding: 16, flexDirection: "row", alignItems: "center", gap: 16 },
  disabled: { opacity: 0.55 },
  copy: { flex: 1, gap: 2 },
  name: { color: "#0D0D0F", fontSize: 14, lineHeight: 22, fontWeight: "500" },
  description: { color: "#656566", fontSize: 12, lineHeight: 18 },
  switch: { width: 38, height: 20, borderRadius: 10, backgroundColor: "#CCCCCC", padding: 2 },
  switchOn: { backgroundColor: "#FE1F4C" },
  knob: { width: 16, height: 16, borderRadius: 8, backgroundColor: "#FFFFFF" },
  knobOn: { alignSelf: "flex-end" },
  button: { borderRadius: 99, backgroundColor: "#FE1F4C", paddingHorizontal: 12, paddingVertical: 4 },
  buttonText: { color: "#FFFFFF", fontSize: 12, lineHeight: 18, fontWeight: "500" },
  overlay: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "center", alignItems: "center" },
  qrCard: { width: 271, height: 455, borderRadius: 12, overflow: "hidden", alignItems: "center" },
  pattern: { position: "absolute", top: 0, left: 0, width: 271, height: 288 },
  blackBackground: { position: "absolute", top: 0, left: 0, width: 271, height: 455 },
  logo: { position: "absolute", top: 32, width: 76, height: 22 },
  qrTitle: { position: "absolute", top: 66, fontSize: 16, lineHeight: 22, fontWeight: "500", textAlign: "center" },
  qrPanel: { position: "absolute", top: 112, width: 223, height: 247, borderRadius: 12, alignItems: "center", borderWidth: 0.5, borderColor: "rgba(255,255,255,0.15)" },
  qrCaption: { position: "absolute", top: 16, fontSize: 11, lineHeight: 16, fontWeight: "500", textAlign: "center" },
  qrImage: { position: "absolute", top: 64, width: 159, height: 159, borderRadius: 4, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  qrCode: { width: 151, height: 151 },
  qrError: { color: "#979799", fontSize: 12 },
  qrLoading: { position: "absolute", color: "#979799", fontSize: 12 },
  steps: { position: "absolute", top: 375, left: 54, right: 54, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  step: { alignItems: "center", gap: 4 },
  stepIcon: { width: 24, height: 24 },
  stepText: { fontSize: 9, lineHeight: 14, fontWeight: "600", textAlign: "center" },
  stepArrow: { width: 36, height: 5.7735, marginBottom: 10.1 },
  closeCircle: { marginTop: 16, width: 40, height: 40 },
  closeIcon: { width: 40, height: 40 },
  hintOverlay: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, alignItems: "center", justifyContent: "center" },
  hintText: { overflow: "hidden", borderRadius: 8, backgroundColor: "rgba(0, 0, 0, 0.7)", paddingHorizontal: 16, paddingVertical: 10, color: "#FFFFFF", fontSize: 14, textAlign: "center" },
});
