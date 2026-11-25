import { Pressable, StyleSheet, Text, View } from "react-native";

import type { CouponListTab } from "@/features/coupon/api/coupon.types";

const TABS: { key: CouponListTab; label: string }[] = [
  { key: "ALL", label: "全部" },
  { key: "EXPIRED", label: "已过期" },
  { key: "USED", label: "已使用" },
];

type CouponStatusTabsProps = {
  value: CouponListTab;
  onChange: (tab: CouponListTab) => void;
};

/** 优惠券列表筛选胶囊 Tab（对齐 Figma L2 Option Tab） */
export function CouponStatusTabs({ value, onChange }: CouponStatusTabsProps) {
  return (
    <View style={styles.row}>
      {TABS.map((tab) => {
        const active = tab.key === value;
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            hitSlop={4}
            onPress={() => onChange(tab.key)}
            style={[styles.tab, active ? styles.tabActive : styles.tabIdle]}
          >
            <Text style={[styles.label, active ? styles.labelActive : styles.labelIdle]}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#FFFFFF",
    minHeight: 36,
  },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  tabActive: {
    backgroundColor: "#FFF5F7",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#FF99AD",
  },
  tabIdle: {
    backgroundColor: "#F0F1F2",
  },
  label: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
  labelActive: {
    color: "#FE1F4C",
    fontWeight: "500",
  },
  labelIdle: {
    color: "#656566",
    fontWeight: "400",
  },
});
