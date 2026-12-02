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

/** 优惠券列表筛选胶囊 Tab（对齐 Figma L2 Tabs/Option Tab） */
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
            <Text
              style={[styles.label, active ? styles.labelActive : styles.labelIdle]}
            >
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  // Figma：灰底 + pl16 + option 间距 12
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingLeft: 16,
    paddingRight: 16,
    paddingVertical: 12,
    backgroundColor: "#F2F2F2",
  },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 0.5,
    alignItems: "center",
    justifyContent: "center",
  },
  // 选中：Brand-01 底 + Brand-05 边 + Brand-08 字
  tabActive: {
    backgroundColor: "#FFF5F7",
    borderColor: "#FF99AD",
  },
  // 未选中：白底白边（相对灰底可见），避免无边框时尺寸跳动
  tabIdle: {
    backgroundColor: "#FFFFFF",
    borderColor: "#FFFFFF",
  },
  label: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
    includeFontPadding: false,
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
