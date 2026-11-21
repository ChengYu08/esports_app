import { clientAuthApi } from "@/features/auth/client-auth.api";
import { uploadClientObject } from "@/features/auth/oss-upload";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { showToast } from "@/shared/ui/app-toast";
import { useAuthStore } from "@esports/auth";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { Image } from "expo-image";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, AppState, KeyboardAvoidingView, Linking, Modal, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
    clubApplyRequest,
    type ClubApplyContactQrCodeVO,
    type ClubApplySubmitVO,
    type ClubApplyTemplateVO,
    type ClubApplyVO,
} from "./club-apply.api";
type Field = {
  key: string;
  label: string;
  file?: boolean;
  optional?: boolean;
  max?: number;
  rule?: "phone" | "int" | "decimal";
  template?: keyof ClubApplyTemplateVO;
};
const fields: Field[] = [
  { key: "mainBodyName", label: "经营主体名称", max: 100 },
  { key: "legalIdCardFrontUrl", label: "法人身份证正面", file: true },
  { key: "legalIdCardBackUrl", label: "法人身份证反面", file: true },
  { key: "legalPhone", label: "法人手机号", max: 11, rule: "phone" },
  { key: "businessLicenseUrl", label: "营业执照", file: true },
  { key: "clubName", label: "俱乐部名称", max: 20 },
  { key: "actualManagerName", label: "实际负责人", max: 20 },
  { key: "actualManagerWechat", label: "负责人微信", max: 20 },
  { key: "actualManagerPhone", label: "负责人手机号", max: 11, rule: "phone" },
  { key: "managerIdCardFrontUrl", label: "负责人身份证正面", file: true },
  { key: "managerIdCardBackUrl", label: "负责人身份证反面", file: true },
  {
    key: "entryRegisterFileUrl",
    label: "入驻登记表",
    file: true,
    optional: true,
    template: "entryRegisterTemplateUrl",
  },
  {
    key: "servicePriceListUrl",
    label: "服务价目表",
    file: true,
    optional: true,
  },
  {
    key: "afterSaleServiceUrl",
    label: "售后服务标准",
    file: true,
    optional: true,
  },
  {
    key: "authorizationLetterUrl",
    label: "授权委托书",
    file: true,
    optional: true,
    template: "authorizationTemplateUrl",
  },
  {
    key: "companionCount",
    label: "陪练数量（人）",
    optional: true,
    rule: "int",
  },
  {
    key: "monthlyTurnover",
    label: "当月流水（元）",
    optional: true,
    rule: "decimal",
  },
];
const message = (error: unknown) =>
  error instanceof Error ? error.message : "操作失败，请重试";
export default function ClubApplyScreen() {
  const token = useAuthStore((s) => s.accessToken);
  const owner = useAuthStore((s) => s.user?.id);
  // 切换账号时重新挂载，隔离表单及迟到请求。
  return (
    <ClubApplyContent
      key={`${owner}:${token}`}
      token={token || ""}
      owner={owner || ""}
    />
  );
}
function ClubApplyContent({ token, owner }: { token: string; owner: string }) {
  const insets = useSafeAreaInsets();
  const [application, setApplication] = useState<ClubApplyVO | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [templates, setTemplates] = useState<ClubApplyTemplateVO>({});
  const [contact, setContact] = useState<ClubApplyContactQrCodeVO>({});
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [optional, setOptional] = useState(false);
  const [same, setSame] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState("");
  const [contactVisible, setContactVisible] = useState(false);
  const [saved, setSaved] = useState("");
  const lock = useRef(false);
  const keyRef = useRef("");
  const storageKey = (current: ClubApplyVO | null) =>
    `club-apply:${owner}:${current?.id || "new"}:${current?.version ?? 0}`;
  const currentAccount = () => useAuthStore.getState().accessToken === token;
  const restore = async (current: ClubApplyVO | null) => {
    const server = Object.fromEntries(
      fields.map((f) => [
        f.key,
        String(current?.[f.key as keyof ClubApplyVO] ?? ""),
      ]),
    );
    let data = server;
    try {
      const draft = JSON.parse(
        (await AsyncStorage.getItem(storageKey(current))) || "null",
      );
      if (draft?.values && typeof draft.values === "object") {
        data = Object.fromEntries(
          fields.map((f) => [
            f.key,
            typeof draft.values[f.key] === "string"
              ? draft.values[f.key]
              : server[f.key],
          ]),
        );
        keyRef.current =
          typeof draft.idempotencyKey === "string" ? draft.idempotencyKey : "";
        setSaved(draft.saved || "");
      }
    } catch {
      /* 无效草稿回退服务端资料 */
    }
    setValues(data);
    setSame(
      !current ||
        Boolean(
          data.legalPhone &&
          data.legalPhone === data.actualManagerPhone &&
          data.legalIdCardFrontUrl === data.managerIdCardFrontUrl &&
          data.legalIdCardBackUrl === data.managerIdCardBackUrl,
        ),
    );
  };
  const initialize = async () => {
    if (!token) {
      setLoading(false);
      setFailed(true);
      return;
    }
    setLoading(true);
    setFailed(false);
    try {
      const current = await clubApplyRequest<ClubApplyVO | null>(
        token,
        "overview",
      );
      if (!currentAccount()) {
        return;
      }
      setApplication(current);
      setEditing(false);
      if (!current) {
        await restore(null);
      }
      const results = await Promise.allSettled([
        clubApplyRequest<ClubApplyTemplateVO>(token, "template"),
        clubApplyRequest<ClubApplyContactQrCodeVO>(token, "contactQrCode"),
      ]);
      if (results[0].status === "fulfilled") {
        setTemplates(results[0].value || {});
      }
      if (results[1].status === "fulfilled") {
        setContact(results[1].value || {});
      }
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };
  useFocusEffect(
    useCallback(() => {
      initialize();
    }, [token]),
  ); // eslint-disable-line react-hooks/exhaustive-deps
  useFocusEffect(
    useCallback(() => {
      if (!application || application.auditStatus === 3 || editing) {
        return;
      }
      let active = true;
      let refreshing = false;
      const refresh = async () => {
        if (AppState.currentState !== "active" || refreshing || lock.current) {
          return;
        }
        refreshing = true;
        try {
          const next = await clubApplyRequest<ClubApplyVO | null>(
            token,
            "overview",
          );
          if (active && currentAccount() && next) {
            setApplication(next);
          }
        } catch {
          /* 网络恢复后继续刷新 */
        } finally {
          refreshing = false;
        }
      };
      const interval = setInterval(refresh, 30000);
      const listener = AppState.addEventListener("change", (state) => {
        if (state === "active") {
          refresh();
        }
      });
      return () => {
        active = false;
        clearInterval(interval);
        listener.remove();
      };
    }, [application?.id, application?.auditStatus, editing, token]),
  ); // eslint-disable-line react-hooks/exhaustive-deps
  const data: Record<string, string> = {
    ...values,
    ...(same
      ? {
          actualManagerPhone: values.legalPhone || "",
          managerIdCardFrontUrl: values.legalIdCardFrontUrl || "",
          managerIdCardBackUrl: values.legalIdCardBackUrl || "",
        }
      : {}),
  };
  const persist = async () => {
    if (!keyRef.current) {
      keyRef.current = createRequestKey();
    }
    const time = new Date().toLocaleString("zh-CN", { hour12: false });
    await AsyncStorage.setItem(
      storageKey(application),
      JSON.stringify({
        values: data,
        idempotencyKey: keyRef.current,
        saved: time,
      }),
    );
    setSaved(time);
  };
  const save = async () => {
    try {
      await persist();
      showToast("草稿已保存");
    } catch (error) {
      showToast(message(error));
    }
  };
  const upload = async (field: Field) => {
    if (lock.current) {
      return;
    }
    lock.current = true;
    setUploading(field.key);
    try {
      const image = field.key.includes("IdCard");
      const result = await DocumentPicker.getDocumentAsync({
        type: image ? "image/*" : "*/*",
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) {
        return;
      }
      const asset = result.assets[0];
      const file = new File(asset.uri);
      if (!file.exists || file.size >= 20 * 1024 * 1024) {
        throw new Error("请选择小于 20MB 的文件");
      }
      if (image && !asset.mimeType?.startsWith("image/")) {
        throw new Error("身份证请上传图片文件");
      }
      const sts = await clientAuthApi.getOssSts(token, "111", [asset.name]);
      const objectKey = sts.objectList?.[0];
      if (!objectKey) {
        throw new Error("上传凭证缺少文件路径");
      }
      const url = await uploadClientObject(sts, objectKey, {
        uri: asset.uri,
        mimeType: asset.mimeType || "application/octet-stream",
      });
      if (currentAccount()) {
        setValues((old) => ({ ...old, [field.key]: url }));
      }
    } catch (error) {
      showToast(message(error));
    } finally {
      lock.current = false;
      setUploading("");
    }
  };
  const submit = async () => {
    if (lock.current) {
      return;
    }
    for (const field of fields) {
      const value = (data[field.key] || "").trim();
      if (!field.optional && !value) {
        showToast(`请完善${field.label}`);
        return;
      }
      if (
        value &&
        ((field.rule === "phone" && !/^1\d{10}$/.test(value)) ||
          (field.rule === "int" && !/^\d+$/.test(value)) ||
          (field.rule === "decimal" && !/^\d+(\.\d{1,2})?$/.test(value)))
      ) {
        showToast(`请填写正确的${field.label}`);
        return;
      }
    }
    lock.current = true;
    setBusy(true);
    try {
      await persist();
      const body = {
        ...Object.fromEntries(
          Object.entries(data).map(([k, v]) => [k, v.trim()]),
        ),
        companionCount: data.companionCount
          ? Number(data.companionCount)
          : undefined,
        monthlyTurnover: data.monthlyTurnover
          ? Number(data.monthlyTurnover)
          : undefined,
        idempotencyKey: keyRef.current,
        ...(application
          ? { applyId: application.id, version: application.version }
          : {}),
      };
      const result = await clubApplyRequest<ClubApplySubmitVO>(
        token,
        application ? "resubmit" : "submit",
        body,
      );
      if (!currentAccount()) {
        return;
      }
      setApplication({
        id: result.applyId,
        auditStatus: result.auditStatus || 1,
      });
      setEditing(false);
      await AsyncStorage.removeItem(storageKey(application));
      keyRef.current = "";
      setSaved("");
      showToast("提交成功");
      await initialize();
    } catch (error) {
      showToast(message(error));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const openUrl = async (url: string) => {
    try {
      if (!/^https?:\/\//i.test(url)) {
        throw new Error("链接无效");
      }
      await Linking.openURL(url);
    } catch (error) {
      showToast(message(error));
    }
  };
  const form = !application || editing;
  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScreenHeader title="俱乐部入驻" onBack={() => router.back()} />
      {loading ? (
        <ActivityIndicator style={styles.loading} color="#FE1F4C" />
      ) : failed ? (
        <View style={styles.content}>
          <Text>申请资料加载失败</Text>
          {
            <ActionButton
              label={"重新加载"}
              onPress={initialize}
              primary={false}
              disabled={busy || !!uploading}
            />
          }
        </View>
      ) : (
        <>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.content}
          >
            {form ? (
              <>
                <Text style={styles.title}>申请入驻俱乐部</Text>
                <Text style={styles.hint}>
                  请填写真实资料。材料不限格式，身份证需为图片，单个文件小于
                  20MB。
                </Text>
                {!!saved && <Text style={styles.hint}>已保存 {saved}</Text>}
                {application?.auditStatus === 4 && (
                  <Text style={styles.warning}>
                    审核未通过：
                    {application.auditRemark || "请联系商务了解详情"}
                    。请修改后重新提交。
                  </Text>
                )}
                {fields
                  .filter(
                    (f) =>
                      (!f.optional || optional) &&
                      !(
                        same &&
                        [
                          "actualManagerPhone",
                          "managerIdCardFrontUrl",
                          "managerIdCardBackUrl",
                        ].includes(f.key)
                      ),
                  )
                  .map((field) => (
                    <View key={field.key} style={styles.field}>
                      <Text style={styles.label}>
                        {field.label}
                        {field.optional ? "（选填）" : " *"}
                      </Text>
                      {field.file ? (
                        <>
                          {!!data[field.key] && (
                            <>
                              {field.key.includes("IdCard") && (
                                <Image
                                  source={{ uri: data[field.key] }}
                                  style={styles.preview}
                                  contentFit="contain"
                                />
                              )}
                              <Text numberOfLines={1} style={styles.hint}>
                                已上传：{decodeName(data[field.key])}
                              </Text>
                              <View style={styles.row}>
                                {
                                  <ActionButton
                                    label={"查看材料"}
                                    onPress={() => openUrl(data[field.key])}
                                    primary={false}
                                    disabled={busy || !!uploading}
                                  />
                                }
                                {
                                  <ActionButton
                                    label={"移除"}
                                    onPress={() =>
                                      setValues((old) => ({
                                        ...old,
                                        [field.key]: "",
                                      }))
                                    }
                                    primary={false}
                                    disabled={busy || !!uploading}
                                  />
                                }
                              </View>
                            </>
                          )}
                          {
                            <ActionButton
                              label={
                                uploading === field.key
                                  ? "上传中…"
                                  : data[field.key]
                                    ? "重新上传"
                                    : "选择文件"
                              }
                              onPress={() => upload(field)}
                              primary={false}
                              disabled={busy || !!uploading}
                            />
                          }
                          {field.template && templates[field.template] && (
                            <ActionButton
                              label={"下载模板"}
                              onPress={() =>
                                openUrl(templates[field.template!]!)
                              }
                              primary={false}
                              disabled={busy || !!uploading}
                            />
                          )}
                        </>
                      ) : (
                        <TextInput
                          accessibilityLabel={field.label}
                          editable={!busy && !uploading}
                          value={values[field.key] || ""}
                          maxLength={field.max}
                          keyboardType={
                            field.rule === "phone"
                              ? "phone-pad"
                              : field.rule
                                ? "decimal-pad"
                                : "default"
                          }
                          placeholder={`请输入${field.label}`}
                          style={styles.input}
                          onChangeText={(text) =>
                            setValues((old) => ({ ...old, [field.key]: text }))
                          }
                        />
                      )}
                      {field.key === "actualManagerWechat" && (
                        <View style={styles.samePerson}>
                          <View style={styles.row}>
                            <Text style={styles.label}>
                              法人与负责人为同一人
                            </Text>
                            <Switch
                              value={same}
                              disabled={busy || !!uploading}
                              onValueChange={setSame}
                              trackColor={{ true: "#FE1F4C" }}
                            />
                          </View>
                          <Text style={styles.hint}>
                            开启后自动复用法人手机号与身份证，姓名和微信仍需填写。
                          </Text>
                        </View>
                      )}
                    </View>
                  ))}
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{
                    expanded: optional,
                    disabled: busy || !!uploading,
                  }}
                  disabled={busy || !!uploading}
                  onPress={() => setOptional(!optional)}
                  style={[
                    styles.optionalToggle,
                    (busy || !!uploading) && styles.disabled,
                  ]}
                >
                  <Text style={styles.optionalText}>
                    {optional ? "收起" : "可补充"}
                  </Text>
                  <Text style={styles.optionalText}>
                    {optional ? "⌃" : "›"}
                  </Text>
                </Pressable>
              </>
            ) : (
              <View style={styles.result}>
                <Text style={styles.title}>
                  {application.auditStatus === 4
                    ? "审核未通过"
                    : application.auditStatus === 3
                      ? "入驻成功！"
                      : "申请提交成功！"}
                </Text>
                <Text style={styles.hint}>
                  {application.auditStatus === 4
                    ? application.auditRemark || "请联系商务了解详情"
                    : application.auditStatus === 3
                      ? "俱乐部已入驻，管理操作请前往 PC 端俱乐部后台。"
                      : application.auditStatus === 2
                        ? "商务正在对接，请留意工作人员联系。"
                        : "申请已提交，请耐心等待审核。"}
                </Text>
                {application.auditStatus === 4 && (
                  <ActionButton
                    label={"修改资料并重新提交"}
                    onPress={async () => {
                      await restore(application);
                      setEditing(true);
                    }}
                    primary={true}
                    disabled={busy || !!uploading}
                  />
                )}
                {
                  <ActionButton
                    label={"刷新进度"}
                    onPress={initialize}
                    primary={false}
                    disabled={busy || !!uploading}
                  />
                }
                {
                  <ActionButton
                    label={"返回首页"}
                    onPress={() => router.replace("/")}
                    primary={false}
                    disabled={busy || !!uploading}
                  />
                }
              </View>
            )}
          </ScrollView>
          <View
            style={[
              styles.footer,
              { paddingBottom: Math.max(insets.bottom, 12) },
            ]}
          >
            <ActionButton
              label="联系商务"
              onPress={() => setContactVisible(true)}
              primary={false}
              disabled={busy || !!uploading}
            />
            {form && (
              <>
                <ActionButton
                  label="保存草稿"
                  onPress={save}
                  primary={false}
                  disabled={busy || !!uploading}
                />
                <ActionButton
                  label={
                    busy ? "提交中…" : application ? "重新提交" : "提交申请"
                  }
                  onPress={submit}
                  primary={true}
                  disabled={busy || !!uploading}
                />
              </>
            )}
          </View>
        </>
      )}
      <Modal
        visible={contactVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setContactVisible(false)}
      >
        <View style={styles.backdrop}>
          <View style={styles.dialog}>
            <Text style={styles.title}>联系商务</Text>
            <Text style={styles.hint}>
              {contact.tip || "如有疑问，请扫码联系商务。"}
            </Text>
            {contact.qrCodeUrl ? (
              <Image
                source={{ uri: contact.qrCodeUrl }}
                style={styles.qr}
                contentFit="contain"
              />
            ) : (
              <Text style={styles.hint}>商务二维码暂未配置，请稍后重试。</Text>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => setContactVisible(false)}
              style={styles.button}
            >
              <Text style={styles.accent}>关闭</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}
function createRequestKey() {
  return `club_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}
function ActionButton({
  label,
  onPress,
  primary,
  disabled,
}: {
  label: string;
  onPress: () => unknown;
  primary: boolean;
  disabled: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        primary && styles.primary,
        disabled && styles.disabled,
      ]}
    >
      <Text style={primary ? styles.white : styles.accent}>{label}</Text>
    </Pressable>
  );
}
function decodeName(url: string) {
  try {
    return decodeURIComponent(url.split("?")[0].split("/").pop() || "材料");
  } catch {
    return "材料";
  }
}
const styles = StyleSheet.create({
  samePerson: { gap: 8, marginTop: 8 },
  optionalToggle: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 44,
  },
  optionalText: { color: "#888888", fontSize: 13, lineHeight: 20 },
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  loading: { flex: 1 },
  content: { padding: 24, gap: 16, paddingBottom: 32 },
  title: { fontSize: 20, fontWeight: "600", color: "#151515" },
  hint: { fontSize: 14, color: "#666666", lineHeight: 22 },
  label: { fontSize: 14, color: "#151515", fontWeight: "500", flexShrink: 1 },
  field: { gap: 8, marginTop: 8 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: "#E6E6E6",
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 14,
    color: "#151515",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    justifyContent: "space-between",
  },
  button: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: "#FFF0F3",
    alignItems: "center",
    justifyContent: "center",
  },
  primary: { backgroundColor: "#FE1F4C", flex: 1 },
  accent: { color: "#FE1F4C", fontSize: 14, fontWeight: "500" },
  white: { color: "#FFFFFF", fontSize: 14, fontWeight: "500" },
  disabled: { opacity: 0.5 },
  footer: {
    flexDirection: "row",
    gap: 8,
    padding: 12,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderColor: "#EEEEEE",
  },
  warning: {
    color: "#C81D42",
    backgroundColor: "#FFF0F3",
    padding: 16,
    lineHeight: 22,
  },
  preview: {
    width: "100%",
    height: 160,
    backgroundColor: "#F7F7F7",
    borderRadius: 8,
  },
  result: { paddingVertical: 48, gap: 24 },
  backdrop: {
    flex: 1,
    backgroundColor: "#00000066",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  dialog: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 24,
    width: "100%",
    gap: 16,
  },
  qr: { width: 200, height: 200, alignSelf: "center" },
});
