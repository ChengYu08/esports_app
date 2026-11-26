import { confirmCardRechargeDelivery } from "@/features/panxiang-card/card-recharge-return";
import { useAuthStore } from "@esports/auth";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { env } from "@/core/config/env";
import { APP_LINKS } from "@/core/config/links";
import {
  getAndroidCustomRechargeConfig,
  getCustomRechargeStars,
} from "@/features/mine/android-recharge-amount";
import { fetchStarBalance } from "@/features/mine/api/companion-order.api";
import {
  createAppPayOrder,
  createPayOrder,
  fetchRechargeConfig,
  type RechargeChannel,
  type RechargePlan,
} from "@/features/mine/api/recharge.api";
import { WechatPayQrModal } from "@/features/mine/components/WechatPayQrModal";
import { requiresSelfRealNameVerification } from "@/features/mine/order-real-name";
import { openInAppWebView } from "@/shared/navigation/open-web-view";
import { getDDinProStyle } from "@/shared/theme/typography";
import { AppPrompt } from "@/shared/ui/AppPrompt";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import AlipayPayment from "../../../../modules/alipay-payment";

const headerBg = require("../../../../assets/images/star-recharge-header-bg.png");
const alipayIcon = require("../../../../assets/images/star-recharge-alipay.png");
const wechatIcon = require("../../../../assets/images/star-recharge-wechat.png");

const MIN_CUSTOM_YUAN = 1;
const MAX_CUSTOM_INPUT_DIGITS = 9;

function formatAmount(value: number): string {
  return String(value);
}

function toNumber(value: number | string | undefined): number | null {
  if (value === undefined || value === null || value === "") return null;
  const next = Number(value);
  return Number.isFinite(next) ? next : null;
}

function isWechatChannel(channel: RechargeChannel): boolean {
  const haystack = [
    channel.key,
    channel.label,
    channel.payChannel,
    channel.payWay,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes("wechat") || haystack.includes("微信");
}

function channelIconSource(channel: RechargeChannel) {
  return isWechatChannel(channel) ? wechatIcon : alipayIcon;
}

function channelStableKey(channel: RechargeChannel, index: number): string {
  return channel.key || `${channel.payChannel ?? "channel"}-${index}`;
}

function chunkPlans<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    rows.push(items.slice(i, i + size));
  }
  return rows;
}

export default function StarRechargeAndroidScreen() {
  const insets = useSafeAreaInsets();
  const token = useAuthStore((state) => state.accessToken);
  const profileBalance = useAuthStore((state) => state.user?.starBalance);
  const route = useLocalSearchParams<{ shortfall?: string | string[]; cardRechargeId?: string }>();
  const { cardRechargeId } = route;
  const rawShortfall = Array.isArray(route.shortfall)
    ? route.shortfall[0]
    : route.shortfall;
  const parsedShortfall = Number(rawShortfall);
  const shortfall =
    Number.isFinite(parsedShortfall) && parsedShortfall > 0
      ? parsedShortfall
      : null;
  const parsedProfileBalance =
    profileBalance === undefined ? null : Number(profileBalance);
  const [balance, setBalance] = useState<number | null>(() =>
    parsedProfileBalance !== null && Number.isFinite(parsedProfileBalance)
      ? parsedProfileBalance
      : null,
  );
  const [plans, setPlans] = useState<RechargePlan[]>([]);
  const [channels, setChannels] = useState<RechargeChannel[]>([]);
  const [customConfig, setCustomConfig] = useState<ReturnType<
    typeof getAndroidCustomRechargeConfig
  >>(null);
  const [customYuanText, setCustomYuanText] = useState("");
  const [selectedPlanIndex, setSelectedPlanIndex] = useState<number | null>(0);
  const [selectedChannelKey, setSelectedChannelKey] = useState<string | null>(
    null,
  );
  const [configResult, setConfigResult] = useState<{
    token: string;
    error: string | null;
  } | null>(null);
  const [agreementAccepted, setAgreementAccepted] = useState(true);
  const [prompt, setPrompt] = useState<{
    title: string;
    message: string;
  } | null>(null);
  const [paying, setPaying] = useState(false);
  const [wechatOrder, setWechatOrder] = useState<{
    qrCode: string;
    moneyAmount: number;
    starAmount: number | string;
  } | null>(null);

  useEffect(() => {
    // Official recommendation: register the merchant appId on the payment
    // page for anti-fraud and faster cashier launch. Optional per docs.
    if (!token || !env.alipayAppId) return;
    AlipayPayment?.registerAppAsync(env.alipayAppId).catch(() => undefined);
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    void fetchStarBalance(token)
      .then((nextBalance) => {
        if (active) setBalance(nextBalance);
      })
      .catch(() => {
        // Keep the last known profile balance if refreshing fails.
      });
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!token) {
      return;
    }
    let active = true;
    void fetchRechargeConfig(token, "ANDROID")
      .then((config) => {
        if (!active) return;
        const nextPlans = Array.isArray(config.plans) ? config.plans : [];
        const nextChannels = Array.isArray(config.channels)
          ? config.channels
          : [];
        setPlans(nextPlans);
        setChannels(nextChannels);
        setCustomConfig(getAndroidCustomRechargeConfig(config));
        setCustomYuanText("");
        setSelectedPlanIndex(0);
        setSelectedChannelKey(
          nextChannels.length > 0 ? channelStableKey(nextChannels[0], 0) : null,
        );
        setConfigResult({ token, error: null });
      })
      .catch((error: unknown) => {
        if (!active) return;
        const message =
          error instanceof Error && error.message
            ? error.message
            : "充值配置加载失败";
        setPlans([]);
        setChannels([]);
        setSelectedChannelKey(null);
        setConfigResult({ token, error: message });
      });
    return () => {
      active = false;
    };
  }, [token]);

  const configLoading = Boolean(token && configResult?.token !== token);
  const configError = !token
    ? "请先登录后再充值"
    : configResult?.error ?? null;
  const customSelected = selectedPlanIndex === null;
  const customMoney = Number(customYuanText);
  const customStars = customConfig
    ? getCustomRechargeStars(customMoney, customConfig)
    : "0";
  let customAmountError: string | null = null;
  if (customConfig && customYuanText) {
    if (customMoney < MIN_CUSTOM_YUAN) {
      customAmountError = `最少充值 ${MIN_CUSTOM_YUAN} 元`;
    } else if (customMoney > customConfig.maxAmount) {
      customAmountError = `单次充值不能超过 ${formatAmount(customConfig.maxAmount)} 元`;
    }
  }
  const selectedPlan = customSelected ? undefined : plans[selectedPlanIndex];
  const selectedMoney = customSelected
    ? customMoney
    : (toNumber(selectedPlan?.moneyAmount) ?? 0);
  const selectedStar = customSelected
    ? customStars
    : (toNumber(selectedPlan?.starAmount) ?? 0);
  const selectedChannel = channels.find(
    (channel, index) => channelStableKey(channel, index) === selectedChannelKey,
  );
  const planRows = useMemo(() => chunkPlans(plans, 3), [plans]);
  const canConfirm =
    agreementAccepted &&
    !configLoading &&
    !configError &&
    (customSelected
      ? customConfig !== null && customYuanText !== "" && customAmountError === null
      : selectedPlan !== undefined);

  function handleCustomFocus() {
    setSelectedPlanIndex(null);
  }

  function handleCustomAmountChange(value: string) {
    if (!/^\d*$/.test(value) || value.length > MAX_CUSTOM_INPUT_DIGITS) {
      return;
    }
    setCustomYuanText(value.replace(/^0+(?=\d)/, ""));
  }

  function selectPlan(index: number) {
    Keyboard.dismiss();
    setCustomYuanText("");
    setSelectedPlanIndex(index);
  }

  async function handleConfirmPay() {
    if (paying || !token || !canConfirm) {
      return;
    }
    if (!selectedChannel) {
      setPrompt({ title: "提示", message: "请先选择支付方式" });
      return;
    }
    Keyboard.dismiss();
    const amounts = { moneyAmount: selectedMoney, starAmount: selectedStar };
    if (isWechatChannel(selectedChannel)) {
      setPaying(true);
      try {
        const order = await createPayOrder(token, {
          payChannel: selectedChannel.payChannel,
          payWay: selectedChannel.payWay,
          payTypeEnum: selectedChannel.payTypeEnum,
          ...amounts,
        });
        if (!order.qrCode) {
          setPrompt({
            title: "支付失败",
            message: "未获取到支付订单信息，请稍后再试。",
          });
          return;
        }
        setWechatOrder({ qrCode: order.qrCode, ...amounts });
      } catch (error) {
        const message =
          error instanceof Error && error.message
            ? error.message
            : "支付失败，请重试。";
        setPrompt({ title: "支付失败", message });
      } finally {
        setPaying(false);
      }
      return;
    }
    if (!AlipayPayment) {
      setPrompt({
        title: "提示",
        message: "当前版本暂不支持支付宝支付，请更新 App 后重试。",
      });
      return;
    }
    setPaying(true);
    try {
      const order = await createAppPayOrder(token, {
        payChannel: selectedChannel.payChannel ?? "ALIPAY",
        payWay: selectedChannel.payWay ?? "ALIPAY_APP",
        ...amounts,
      });
      if (!order.orderStr) {
        setPrompt({
          title: "支付失败",
          message: "未获取到支付订单信息，请稍后再试。",
        });
        return;
      }
      const result = await AlipayPayment.payAsync(
        order.orderStr,
        // 沙箱支付，暂无法使用
        false,
      );
      if (result.code === "SUCCESS") {
        confirmCardRechargeDelivery(cardRechargeId);
        setPrompt({ title: "支付成功", message: "钻石已到账。" });
        fetchStarBalance(token)
          .then((nextBalance) => setBalance(nextBalance))
          .catch(() => undefined);
      } else if (result.code === "DEALING") {
        setPrompt({
          title: "支付处理中",
          message: result.message ?? "支付处理中，请稍后在订单中查看结果。",
        });
      } else if (result.code === "CANCELLED") {
        setPrompt({ title: "支付取消", message: "已取消本次支付。" });
      } else {
        setPrompt({
          title: "支付失败",
          message: result.message ?? "支付失败，请重试。",
        });
      }
    } catch (error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : "支付失败，请重试。";
      setPrompt({ title: "支付失败", message });
    } finally {
      setPaying(false);
    }
  }

  return (
    <View style={styles.screen}>
      <Image
        source={headerBg}
        contentFit="cover"
        style={styles.headerBg}
        pointerEvents="none"
      />

      <ScreenHeader
        title="钻石充值"
        onBack={() => router.back()}
        backgroundColor="transparent"
        backIconColor="#0D0D0F"
        titleStyle={styles.headerTitle}
        style={{ paddingTop: insets.top, height: insets.top + 44 }}
      />

      <View style={styles.balanceSection}>
        <Text style={styles.balanceValue}>
          {balance === null ? "--" : formatAmount(balance)}
        </Text>
        <Text style={styles.balanceLabel}>我的钻石余额</Text>
      </View>

      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>请选择购买数量</Text>
            <Text style={styles.sectionDescription}>
              {shortfall ? (
                <>
                  还需充值
                  <Text style={styles.shortfallValue}>
                    {formatAmount(shortfall)}钻石
                  </Text>
                  以购买本次服务
                </>
              ) : (
                "钻石可用于平台服务消费"
              )}
            </Text>
          </View>

          {configLoading ? (
            <View style={styles.stateBox}>
              <ActivityIndicator color="#FE1F4C" />
            </View>
          ) : configError ? (
            <View style={styles.stateBox}>
              <Text style={styles.stateText}>{configError}</Text>
            </View>
          ) : plans.length === 0 ? (
            <View style={styles.stateBox}>
              <Text style={styles.stateText}>暂无可用充值档位</Text>
            </View>
          ) : (
            <View style={[
              styles.packageGrid,
              customConfig && styles.packageGridWithCustom,
            ]}>
              {planRows.map((row, rowIndex) => (
                <View key={`row-${rowIndex}`} style={styles.packageRow}>
                  {row.map((item, colIndex) => {
                    const index = rowIndex * 3 + colIndex;
                    const diamonds = toNumber(item.starAmount) ?? 0;
                    const price = toNumber(item.moneyAmount) ?? 0;
                    return (
                      <RechargeOption
                        key={`plan-${index}`}
                        diamonds={diamonds}
                        price={price}
                        selected={selectedPlanIndex === index}
                        onPress={() => selectPlan(index)}
                      />
                    );
                  })}
                  {row.length < 3
                    ? Array.from({ length: 3 - row.length }).map(
                        (_, filler) => (
                          <View
                            key={`filler-${rowIndex}-${filler}`}
                            style={styles.packageFiller}
                          />
                        ),
                      )
                    : null}
                </View>
              ))}
            </View>
          )}
          {customConfig && !configLoading && !configError ? (
            <View style={styles.customAmountSection}>
              <View style={[
                styles.customAmountRow,
                customSelected && styles.packageCardSelected,
              ]}>
                <View style={styles.packageAmount}>
                  <Text style={styles.packageDiamonds}>{customStars}</Text>
                  <Text style={styles.diamondUnit}>钻石</Text>
                </View>
                <TextInput
                  accessibilityLabel="输入人民币金额"
                  autoComplete="off"
                  editable={!paying}
                  inputMode="numeric"
                  onChangeText={handleCustomAmountChange}
                  onFocus={handleCustomFocus}
                  placeholder="输入人民币金额"
                  placeholderTextColor="#CACACC"
                  returnKeyType="done"
                  style={styles.customAmountInput}
                  underlineColorAndroid="transparent"
                  value={customYuanText}
                />
              </View>
              {customSelected && customAmountError ? (
                <Text accessibilityLiveRegion="polite" style={styles.customAmountError}>
                  {customAmountError}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>

        <View style={styles.card}>
          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>请选择支付方式</Text>
          </View>
          {configLoading ? (
            <View style={styles.stateBox}>
              <ActivityIndicator color="#FE1F4C" />
            </View>
          ) : configError || channels.length === 0 ? (
            <View style={[styles.stateBox, styles.channelEmpty]}>
              <Text style={styles.stateText}>
                {configError ?? "暂无可用支付方式"}
              </Text>
            </View>
          ) : (
            channels.map((channel, index) => {
              const key = channelStableKey(channel, index);
              const selected = selectedChannelKey === key;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={channel.label || key}
                  onPress={() => setSelectedChannelKey(key)}
                  style={[
                    styles.channelRow,
                    index < channels.length - 1 && styles.channelRowBorder,
                  ]}
                >
                  <View style={styles.channelMain}>
                    <Image
                      source={channelIconSource(channel)}
                      contentFit="contain"
                      style={styles.channelIcon}
                    />
                    <Text style={styles.channelLabel}>
                      {channel.label || key}
                    </Text>
                  </View>
                  <RadioMark selected={selected} />
                </Pressable>
              );
            })
          )}
        </View>
      </ScrollView>

      <View
        style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 8) }]}
      >
        <View style={styles.agreementRow}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel="同意盼之电竞购买须知"
            accessibilityState={{ checked: agreementAccepted }}
            hitSlop={6}
            onPress={() => setAgreementAccepted((accepted) => !accepted)}
            style={styles.checkboxHitArea}
          >
            <RadioMark selected={agreementAccepted} size={16} />
          </Pressable>
          <Text style={styles.agreementCopy}>
            支付即同意
            <Text
              style={styles.agreementLink}
              onPress={() =>
                openInAppWebView(
                  APP_LINKS.rechargeAgreement,
                  "盼之电竞购买须知",
                )
              }
            >
              《盼之电竞购买须知》
            </Text>
            及其他相关协议
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !canConfirm || paying }}
          disabled={!canConfirm || paying}
          onPress={handleConfirmPay}
          style={[
            styles.confirmButton,
            !canConfirm && styles.confirmDisabled,
            paying && styles.confirmDisabled,
          ]}
        >
          <Text style={styles.confirmText}>
            {paying ? "支付中…" : `确认支付 ¥${formatAmount(selectedMoney)}`}
          </Text>
        </Pressable>
      </View>

      <WechatPayQrModal
        visible={wechatOrder !== null}
        qrCode={wechatOrder?.qrCode ?? ""}
        moneyAmount={wechatOrder?.moneyAmount ?? 0}
        starAmount={wechatOrder?.starAmount ?? 0}
        onClose={() => {
          setWechatOrder(null);
          if (!token) return;
          void fetchStarBalance(token)
            .then((nextBalance) => setBalance(nextBalance))
            .catch(() => undefined);
        }}
      />

      <AppPrompt
        visible={prompt !== null}
        title={prompt?.title ?? "提示"}
        message={prompt?.message ?? ""}
        cancelText={
          requiresSelfRealNameVerification(prompt?.message ?? "")
            ? "我知道了"
            : undefined
        }
        onCancel={() => setPrompt(null)}
        confirmText={
          cardRechargeId && prompt?.title === "支付成功"
            ? "继续"
            : requiresSelfRealNameVerification(prompt?.message ?? "")
              ? "去实名"
              : undefined
        }
        onConfirm={() => {
          setPrompt(null);
          if (cardRechargeId && prompt?.title === "支付成功") {
            router.back();
          } else if (requiresSelfRealNameVerification(prompt?.message ?? "")) {
            router.push("/real-name-verification");
          }
        }}
      />
    </View>
  );
}

function RadioMark({
  selected,
  size = 20,
}: {
  selected: boolean;
  size?: number;
}) {
  return (
    <View
      style={[
        styles.radio,
        { width: size, height: size, borderRadius: size / 2 },
        selected && styles.radioSelected,
      ]}
    >
      {selected ? <Text style={styles.radioMark}>✓</Text> : null}
    </View>
  );
}

function RechargeOption({
  diamonds,
  price,
  selected,
  onPress,
}: {
  diamonds: number;
  price: number;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${diamonds} 钻石，${price} 元`}
      onPress={onPress}
      style={[styles.packageCard, selected && styles.packageCardSelected]}
    >
      <View style={styles.packageAmount}>
        <Text style={styles.packageDiamonds}>{formatAmount(diamonds)}</Text>
        <Text style={styles.diamondUnit}>钻石</Text>
      </View>
      <Text style={styles.packagePrice}>¥{formatAmount(price)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F5F6F7" },
  headerBg: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 276,
  },
  headerTitle: {
    color: "#0D0D0F",
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "600",
  },
  balanceSection: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 12,
    alignItems: "center",
    gap: 4,
  },
  balanceValue: {
    color: "#0D0D0F",
    fontSize: 32,
    lineHeight: 38,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  balanceLabel: {
    color: "#656566",
    fontSize: 12,
    lineHeight: 18,
  },
  body: { flex: 1 },
  bodyContent: {
    gap: 8,
    paddingBottom: 8,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    overflow: "hidden",
  },
  sectionHeading: {
    gap: 4,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
  },
  sectionTitle: {
    color: "#0A0A0A",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "600",
  },
  sectionDescription: {
    color: "#979799",
    fontSize: 12,
    lineHeight: 18,
  },
  shortfallValue: { color: "#FE4267" },
  packageGrid: {
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  packageGridWithCustom: { paddingBottom: 8 },
  packageRow: { flexDirection: "row", gap: 8 },
  packageCard: {
    flex: 1,
    minHeight: 68,
    paddingHorizontal: 12,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    borderRadius: 8,
    backgroundColor: "#F5F6F7",
    borderWidth: 1,
    borderColor: "transparent",
  },
  packageCardSelected: {
    borderColor: "#FF708D",
    backgroundColor: "#FFF5F7",
  },
  packageFiller: { flex: 1 },
  packageAmount: { flexDirection: "row", alignItems: "center", gap: 4 },
  packageDiamonds: {
    color: "#0A0A0A",
    fontSize: 18,
    lineHeight: 22,
    fontVariant: ["tabular-nums"],
    ...getDDinProStyle(600),
  },
  diamondUnit: {
    fontSize: 11,
    fontWeight: "400",
    color: "#979799",
    lineHeight: 16,
    marginLeft: 2,
  },
  packagePrice: {
    color: "#656566",
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
  customAmountSection: { marginHorizontal: 16, marginBottom: 12, gap: 4 },
  customAmountRow: {
    minHeight: 40,
    paddingHorizontal: 15,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "transparent",
    backgroundColor: "#F5F6F7",
  },
  customAmountInput: {
    flex: 1,
    minHeight: 38,
    padding: 0,
    color: "#0A0A0A",
    fontSize: 14,
    textAlign: "right",
  },
  customAmountError: { color: "#FE1F4C", fontSize: 12, lineHeight: 18 },
  channelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  channelRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E9E9EB",
  },
  channelMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  channelIcon: { width: 24, height: 24 },
  channelLabel: {
    color: "#0D0D0F",
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "500",
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#CACACC",
    alignItems: "center",
    justifyContent: "center",
  },
  radioSelected: {
    borderColor: "#FE1F4C",
    backgroundColor: "#FE1F4C",
  },
  radioMark: {
    color: "#FFFFFF",
    fontSize: 11,
    lineHeight: 13,
    fontWeight: "700",
  },
  stateBox: {
    minHeight: 72,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  channelEmpty: { paddingTop: 0 },
  stateText: {
    color: "#979799",
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
  footer: {
    backgroundColor: "#FFFFFF",
    paddingTop: 8,
  },
  agreementRow: {
    minHeight: 18,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 4,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  checkboxHitArea: {
    width: 16,
    height: 16,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  agreementCopy: {
    flex: 1,
    color: "#7F7F80",
    fontSize: 12,
    lineHeight: 18,
  },
  agreementLink: {
    color: "#0D0D0F",
    fontSize: 12,
    lineHeight: 18,
  },
  confirmButton: {
    marginHorizontal: 16,
    marginTop: 8,
    height: 42,
    borderRadius: 8,
    backgroundColor: "#FE1F4C",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  confirmDisabled: { opacity: 0.45 },
  confirmText: {
    color: "#FFFFFF",
    fontSize: 14,
    lineHeight: 22,
    ...getDDinProStyle(500),
  },
});
