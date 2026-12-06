import { useAuthStore } from "@esports/auth";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import { MotionSelectionIndicator } from "@/shared/motion/MotionSelectionIndicator";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { APP_LINKS } from "@/core/config/links";
import { useStarIap } from "@/features/iap/use-star-iap";
import { requiresSelfRealNameVerification } from "@/features/mine/order-real-name";
import { openInAppWebView } from "@/shared/navigation/open-web-view";
import { getDDinProStyle } from "@/shared/theme/typography";
import { AppPrompt } from "@/shared/ui/AppPrompt";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { Skeleton } from "@/shared/ui/Skeleton";

const headerBg = require("../../../../assets/svgs/star-recharge-bg.svg");
const diamondIcon = require("../../../../assets/svgs/star-recharge-diamond.svg");

const GRID_GAP = 8;
const GRID_PADDING = 16;

function formatAmount(value: number): string {
  return value.toLocaleString("zh-CN");
}

export default function StarRechargeScreen() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const token = useAuthStore((state) => state.accessToken);
  const route = useLocalSearchParams<{ shortfall?: string | string[] }>();
  const rawShortfall = Array.isArray(route.shortfall)
    ? route.shortfall[0]
    : route.shortfall;
  const parsedShortfall = Number(rawShortfall);
  const shortfall =
    Number.isFinite(parsedShortfall) && parsedShortfall > 0
      ? parsedShortfall
      : null;
  const [selectedPackageId, setSelectedPackageId] = useState<string | null>(
    null,
  );
  const [userTouchedSelection, setUserTouchedSelection] = useState(false);
  const [agreementAccepted, setAgreementAccepted] = useState(true);
  const [purchaseFooterHeight, setPurchaseFooterHeight] = useState(0);
  const [prompt, setPrompt] = useState<{
    title: string;
    message: string;
  } | null>(null);

  const handleDelivered = useCallback(() => {
    setPrompt({
      title: "充值成功",
      message: "钻石已到账，可用于平台服务消费。",
    });
  }, []);

  const handlePending = useCallback((result: { message?: string }) => {
    setPrompt({
      title: "充值处理中",
      message: result.message || "交易处理中，请稍后查询钻石余额。",
    });
  }, []);

  const {
    packages,
    products,
    connected,
    ledgerContext,
    status: iapStatus,
    errorMessage: iapErrorMessage,
    purchase,
    reload,
    clearError,
  } = useStarIap({
    token,
    onDelivered: handleDelivered,
    onPending: handlePending,
  });

  const balance = ledgerContext ? Number(ledgerContext.starBalance) : null;
  const packagesLoading = packages.length === 0 && (iapStatus === "idle" || iapStatus === "loading");

  const userSelectedValid =
    userTouchedSelection &&
    selectedPackageId !== null &&
    packages.some((item) => item.productId === selectedPackageId);
  const selectedPackage = userSelectedValid
    ? packages.find((item) => item.productId === selectedPackageId)
    : (packages[1] ?? packages[0]);
  const selectedStoreProduct = products.find(
    (product) => product.id === selectedPackage?.productId,
  );
  const purchaseDisabled =
    !agreementAccepted ||
    !connected ||
    !ledgerContext ||
    selectedStoreProduct === undefined ||
    iapStatus === "loading" ||
    iapStatus === "purchasing" ||
    iapStatus === "pending" ||
    iapStatus === "verifying";
  const cardWidth =
    (windowWidth - GRID_PADDING * 2 - GRID_GAP * 2) / 3;

  const handlePurchaseFooterLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextHeight = event.nativeEvent.layout.height;
      setPurchaseFooterHeight((currentHeight) =>
        currentHeight === nextHeight ? currentHeight : nextHeight,
      );
    },
    [],
  );

  function handleConfirmPurchase() {
    if (!agreementAccepted || !selectedPackage) {
      return;
    }

    if (!selectedStoreProduct) {
      setPrompt({
        title: "商品暂不可用",
        message: "苹果内购商品尚未加载完成，请稍后重试。",
      });
      return;
    }

    clearError();
    purchase(selectedPackage.productId).catch((error: unknown) => {
      setPrompt({
        title: "购买失败",
        message:
          error instanceof Error ? error.message : "购买失败，请稍后重试",
      });
    });
  }

  return (
    <View style={styles.screen}>
      <Image
        source={headerBg}
        contentFit="cover"
        style={[
          styles.headerBg,
          { width: windowWidth, height: (windowWidth * 552) / 750 },
        ]}
      />

      <ScreenHeader
        title="钻石充值"
        onBack={() => router.back()}
        backgroundColor="transparent"
        backIconColor="#0D0D0F"
        titleStyle={styles.headerTitle}
        style={{ paddingTop: insets.top, height: insets.top + 44 }}
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: purchaseFooterHeight + 16 },
        ]}
        showsVerticalScrollIndicator={false}
        style={styles.scroll}
      >
        <View style={styles.balanceSection}>
          <Text style={styles.balanceValue}>
            {balance === null ? "--" : formatAmount(balance)}
          </Text>
          <Text style={styles.balanceLabel}>
            {ledgerContext?.businessEnvironment === "SANDBOX" ? "测试钻石余额" : "我的钻石余额"}
          </Text>
          {ledgerContext?.notice ? <Text style={styles.ledgerNotice}>{ledgerContext.notice}</Text> : null}
        </View>

        <View style={styles.contentSection}>
          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>请选择购买数量</Text>
            <Text style={styles.sectionDescription}>
              {shortfall ? (
                <>
                  还需充值{" "}
                  <Text style={styles.shortfallValue}>
                    {formatAmount(shortfall)}钻石
                  </Text>{" "}
                  以购买本次服务
                </>
              ) : (
                "钻石可用于平台服务消费"
              )}
            </Text>
          </View>

          <View style={styles.packageGrid}>
            {packagesLoading
              ? [0, 1, 2, 3, 4, 5].map((index) => (
                  <Skeleton
                    key={index}
                    width={cardWidth}
                    height={74}
                    radius={8}
                  />
                ))
              : packages.map((item) => {
                  const storeProduct = products.find(
                    (product) => product.id === item.productId,
                  );
                  return (
                    <RechargeOption
                      key={item.productId}
                      width={cardWidth}
                      diamonds={item.stars}
                      price={storeProduct?.displayPrice ?? "--"}
                      selected={selectedPackage?.productId === item.productId}
                      onPress={() => {
                        setSelectedPackageId(item.productId);
                        setUserTouchedSelection(true);
                      }}
                    />
                  );
                })}
          </View>
          {!packagesLoading && packages.length === 0 ? (
            <Text style={styles.sectionDescription}>暂无可充值档位，请稍后重试。</Text>
          ) : null}
          {iapStatus === "error" || iapStatus === "pending" || (!packagesLoading && packages.length === 0) ? (
            <Pressable accessibilityRole="button" onPress={reload} style={styles.retryButton}>
              <Text style={styles.retryText}>{iapStatus === "pending" ? "查询充值结果" : "重新加载"}</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>

      <View
        onLayout={handlePurchaseFooterLayout}
        style={[styles.purchaseFooter, { paddingBottom: insets.bottom + 8 }]}
      >
        <View style={styles.agreementRow}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel="同意盼游电竞购买须知"
            accessibilityState={{ checked: agreementAccepted }}
            haptic="selection"
            hitSlop={6}
            onPress={() => setAgreementAccepted((accepted) => !accepted)}
            style={styles.checkboxHitArea}
          >
            <MotionSelectionIndicator
              borderRadius={8}
              selected={agreementAccepted}
              size={16}
              variant="checkbox"
            />
          </Pressable>
          <Text style={styles.agreementCopy}>
            支付即同意
            <Text
              style={styles.agreementLink}
              onPress={() =>
                openInAppWebView(
                  APP_LINKS.rechargeAgreement,
                  "盼游电竞购买须知",
                )
              }
            >
              《盼游电竞购买须知》
            </Text>
            及其他相关协议
          </Text>
        </View>

        {iapErrorMessage ? (
          <Text style={styles.purchaseError}>{iapErrorMessage}</Text>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: purchaseDisabled }}
          disabled={purchaseDisabled}
          onPress={handleConfirmPurchase}
          style={[
            styles.confirmButton,
            purchaseDisabled && styles.confirmDisabled,
          ]}
        >
          <Text style={styles.confirmText}>
            {iapStatus === "pending"
              ? "充值处理中"
              : iapStatus === "purchasing" || iapStatus === "verifying"
              ? "支付处理中..."
              : `确认支付 ${selectedStoreProduct?.displayPrice ?? ""}`}
          </Text>
        </Pressable>
      </View>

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
          requiresSelfRealNameVerification(prompt?.message ?? "")
            ? "去实名"
            : undefined
        }
        onConfirm={() => {
          setPrompt(null);
          if (requiresSelfRealNameVerification(prompt?.message ?? "")) {
            router.push("/real-name-verification");
          }
        }}
      />
    </View>
  );
}

function RechargeOption({
  width,
  diamonds,
  price,
  selected,
  onPress,
}: {
  width: number;
  diamonds: string;
  price: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${diamonds} 钻石，${price}`}
      onPress={onPress}
      style={[
        styles.packageCard,
        { width },
        selected && styles.packageCardSelected,
      ]}
    >
      <View style={styles.packageAmount}>
        <Image
          source={diamondIcon}
          contentFit="contain"
          style={styles.packageIcon}
        />
        <Text style={styles.packageDiamonds}>{diamonds}</Text>
      </View>
      <Text style={styles.packagePrice}>{price}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F5F6F7" },
  headerBg: {
    position: "absolute",
    top: 0,
    left: 0,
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
  ledgerNotice: {
    color: "#A36316",
    fontSize: 12,
    lineHeight: 18,
  },
  retryButton: { alignSelf: "flex-start", paddingVertical: 8 },
  retryText: { color: "#FE1F4C", fontSize: 14, lineHeight: 22 },
  scroll: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  contentSection: {
    marginTop: 12,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: GRID_PADDING,
    paddingTop: 16,
    paddingBottom: 12,
    gap: 12,
  },
  sectionHeading: { gap: 4 },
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
    flexDirection: "row",
    flexWrap: "wrap",
    gap: GRID_GAP,
    ...getDDinProStyle(600),
  },
  packageCard: {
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
  packageAmount: { flexDirection: "row", alignItems: "center", gap: 4 },
  packageIcon: { width: 16, height: 16 },
  packageDiamonds: {
    color: "#0A0A0A",
    fontSize: 18,
    lineHeight: 22,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  packagePrice: {
    color: "#656566",
    fontSize: 12,
    lineHeight: 18,
  },
  purchaseFooter: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 8,
  },
  agreementRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 4,
    paddingVertical: 8,
  },
  checkboxHitArea: { width: 16, height: 18, justifyContent: "flex-start" },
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
  purchaseError: {
    color: "#D9363E",
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
  confirmButton: {
    height: 42,
    borderRadius: 8,
    backgroundColor: "#FE1F4C",
    alignItems: "center",
    justifyContent: "center",
  },
  confirmDisabled: { opacity: 0.45 },
  confirmText: {
    color: "#FFFFFF",
    fontSize: 14,
    lineHeight: 22,
    ...getDDinProStyle(500),
  },
});
