import { ChevronLeft24Regular } from "@fluentui/react-native-icons";
import { router, useIsFocused } from "expo-router";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import PagerView from "react-native-pager-view";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ProxyOrderPanel } from "../components/ProxyOrderPanel";
import { FilterPills } from "../components/FilterPills";
import type { ProxyFilter } from "../proxy-order.api";
import { createPagerSelection } from "@/shared/ui/pager-selection";

const filters: readonly { value: ProxyFilter; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "matching", label: "匹配中" },
  { value: "paid", label: "已支付" },
  { value: "cancelled", label: "已取消" },
  { value: "expired", label: "已过期" },
];

export default function ChannelDispatchRecordsScreen() {
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<ProxyFilter>("all");
  const focused = useIsFocused();
  const pagerRef = useRef<PagerView>(null);
  const [pagerSelection] = useState(createPagerSelection);

  function selectFilter(next: ProxyFilter) {
    const index = filters.findIndex((item) => item.value === next);
    if (index < 0 || next === filter) {
      return;
    }
    pagerSelection.request(index);
    setFilter(next);
    pagerRef.current?.setPage(index);
  }

  return <View style={styles.screen}>
    <View style={{ height: insets.top, backgroundColor: "#FFFFFF" }} />
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="返回" onPress={router.back} hitSlop={12}>
        <ChevronLeft24Regular color="#0D0D0F" width={24} height={24} />
      </Pressable>
      <Text style={styles.title}>派单记录</Text>
      <View style={styles.placeholder} />
    </View>
    <FilterPills items={filters} value={filter} onChange={selectFilter} centerSelected />
    <PagerView ref={pagerRef} style={styles.pager} initialPage={0} onPageScrollStateChanged={(event) => {
      if (event.nativeEvent.pageScrollState === "dragging") {
        pagerSelection.beginDrag();
      }
    }} onPageSelected={(event) => {
      const index = event.nativeEvent.position;
      if (pagerSelection.select(index) && filters[index]) {
        setFilter(filters[index].value);
      }
    }}>
      {filters.map((item) => <View key={item.value} style={styles.page} collapsable={false}>
        <ProxyOrderPanel active={focused && filter === item.value} filter={item.value} bottomPadding={16} />
      </View>)}
    </PagerView>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F5F6F7" },
  header: { height: 44, paddingHorizontal: 16, backgroundColor: "#FFFFFF", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 16, lineHeight: 24, fontWeight: "600", color: "#0D0D0F" },
  placeholder: { width: 24 },
  pager: { flex: 1 },
  page: { flex: 1 },
});
