import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  BACKPACK_RECORD_FILTERS,
  filterBackpackRecords,
  toBackpackRecord,
  type BackpackRecordFilter,
} from "../backpack";
import { BackpackFeedback } from "../components/BackpackFeedback";
import { BackpackRecordCard } from "../components/BackpackRecordCard";
import { BackpackPager } from "../components/BackpackPager";
import { backpackColors } from "../components/backpack-theme";
import { useBackpackList } from "../hooks/use-backpack";
import { ListFallbackState } from "@/shared/ui/AsyncStates";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";

/**
 * 道具明细：按「全部 / 使用中 / 已过期 / 已回收」查看道具的来源、类型与有效期。
 * 数据与「我的背包」共用列表缓存；列表接口只返回生效中的道具，
 * 「已过期 / 已回收」待服务端提供历史记录接口后接入，当前为空态。
 */
export default function BackpackDetailScreen() {
  const insets = useSafeAreaInsets();
  const list = useBackpackList();
  const [filter, setFilter] = useState<BackpackRecordFilter>("all");

  const renderBody = (visible: ReturnType<typeof filterBackpackRecords>): ReactNode => {
    if (list.status === "loading") {
      return <BackpackFeedback message="正在加载记录…" loading />;
    }
    if (list.status === "relogin") {
      return (
        <BackpackFeedback
          message="登录后查看您的道具明细"
          actionLabel="去登录"
          onAction={() => router.push("/login")}
        />
      );
    }
    if (list.status === "error") {
      return (
        <BackpackFeedback
          message={list.error || "道具明细加载失败"}
          actionLabel="重新加载"
          onAction={list.reload}
        />
      );
    }
    if (visible.length === 0) {
      return <ListFallbackState kind="empty" />;
    }
    return (
      <View style={styles.list}>
        {visible.map((record) => (
          <BackpackRecordCard key={record.id} record={record} />
        ))}
      </View>
    );
  };


  return (
    <View style={styles.screen}>
      <ScreenHeader
        title="道具明细"
        onBack={() => router.back()}
        titleStyle={styles.title}
        backgroundColor={backpackColors.pageBg}
        style={{ paddingTop: insets.top, height: insets.top + 44 }}
      />
      <BackpackPager options={BACKPACK_RECORD_FILTERS} value={filter} onChange={setFilter} renderPage={(pageFilter) => {
        const visible = filterBackpackRecords(list.items.map(toBackpackRecord), pageFilter);
        const hasContent = list.status === "ready" && visible.length > 0;
        return (
          <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, { paddingBottom: hasContent ? insets.bottom + 16 : insets.bottom }]} showsVerticalScrollIndicator={false}>
            {renderBody(visible)}
          </ScrollView>
        );
      }} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: backpackColors.pageBg },
  title: { fontWeight: "600" },
  scroll: { flex: 1 },
  content: { flexGrow: 1 },
  // 页签下留 8，卡片间距 8
  list: { paddingTop: 8, paddingHorizontal: 16, gap: 8 },
});
