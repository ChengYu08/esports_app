import { LinearGradient } from "expo-linear-gradient";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";

import type { MyActivityCoupon } from "@/features/coupon/api/coupon.types";
import { CouponCard } from "@/features/coupon/components/CouponCard";

type CouponClaimSuccessDialogProps = {
  visible: boolean;
  coupon: MyActivityCoupon | null;
  onClose: () => void;
  /** 「立即使用」：关弹窗后进入用券发布流 */
  onUse?: (coupon: MyActivityCoupon) => void;
};

const DIALOG_WIDTH = 327;
const BUTTON_GRADIENT = ["#FFEE56", "#FFD771"] as const;

/**
 * 抢券成功弹窗（对齐 Figma 3630:140555）。
 * 「立即使用」进入用券流；右上角关闭仅关弹窗。
 */
export function CouponClaimSuccessDialog({
  visible,
  coupon,
  onClose,
  onUse,
}: CouponClaimSuccessDialogProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.dialog}>
          <LinearGradient
            colors={["#0B1C4A", "#163A7A", "#0A1638"]}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={StyleSheet.absoluteFill}
          />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="关闭"
            hitSlop={8}
            onPress={onClose}
            style={styles.closeButton}
          >
            <Text style={styles.closeIcon}>×</Text>
          </Pressable>

          <Text style={styles.title}>恭喜您抢到秒杀优惠！</Text>

          <View style={styles.cardWrap}>
            {coupon ? (
              <View style={styles.cardTilt}>
                <CouponCard coupon={coupon} showAction={false} />
              </View>
            ) : (
              <Text style={styles.loadingText}>卡券加载中...</Text>
            )}
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="立即使用"
            onPress={() => {
              if (coupon && onUse) {
                onClose();
                onUse(coupon);
                return;
              }
              onClose();
            }}
            style={({ pressed }) => [styles.useButton, pressed && styles.usePressed]}
          >
            <LinearGradient
              colors={[...BUTTON_GRADIENT]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={styles.useGradient}
            >
              <Text style={styles.useText}>立即使用</Text>
            </LinearGradient>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.65)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  dialog: {
    width: DIALOG_WIDTH,
    borderRadius: 12,
    overflow: "hidden",
    paddingTop: 40,
    paddingBottom: 24,
    paddingHorizontal: 16,
    alignItems: "center",
  },
  closeButton: {
    position: "absolute",
    top: 12,
    right: 12,
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
  closeIcon: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 28,
    lineHeight: 28,
    fontWeight: "300",
  },
  title: {
    fontSize: 18,
    lineHeight: 26,
    fontWeight: "500",
    color: "#FFE93C",
    textAlign: "center",
    marginBottom: 20,
  },
  cardWrap: {
    width: "100%",
    minHeight: 90,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 24,
  },
  cardTilt: {
    width: "100%",
    transform: [{ rotate: "3deg" }],
  },
  loadingText: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 14,
  },
  useButton: {
    width: 145,
    height: 36,
    borderRadius: 8,
    overflow: "hidden",
  },
  useGradient: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  useText: {
    color: "#FF5900",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "600",
  },
  usePressed: {
    opacity: 0.85,
  },
});
