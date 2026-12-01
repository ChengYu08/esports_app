import { useCallback, useEffect, useRef } from "react";
import { FlatList, StyleSheet, Text, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";

import type { ChannelGiftNotice } from "../channel-gift-feedback";
import { ChannelGiftRecordCard } from "./ChannelGiftRecordCard";

type Props = {
  active: boolean;
  records: ChannelGiftNotice[];
  loading: boolean;
  failed: boolean;
  refreshing: boolean;
  onRefresh: () => unknown;
  onLoadMore: () => unknown;
};
const keepVisibleRecord = { minIndexForVisible: 0 };

export function ChannelGiftRecordList({ active, records, loading, failed, refreshing, onRefresh, onLoadMore }: Props) {
  const listRef = useRef<FlatList<ChannelGiftNotice>>(null);
  const frame = useRef<number | null>(null);
  const followLatest = useRef(true);
  const hasDragged = useRef(false);
  const cancelScroll = useCallback(() => {
    if (frame.current !== null) {
      cancelAnimationFrame(frame.current);
      frame.current = null;
    }
  }, []);
  const scrollToLatest = useCallback(() => {
    if (!active || !followLatest.current) {
      return;
    }
    cancelScroll();
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      listRef.current?.scrollToEnd({ animated: false });
    });
  }, [active, cancelScroll]);

  useEffect(() => {
    // 每次切入重新定位，异步数据和虚拟列表后续排版由内容尺寸回调补齐。
    followLatest.current = true;
    hasDragged.current = false;
    scrollToLatest();
    return cancelScroll;
  }, [scrollToLatest, cancelScroll]);

  function pauseFollowing() {
    followLatest.current = false;
    cancelScroll();
  }
  function beginDrag() {
    hasDragged.current = true;
    pauseFollowing();
  }
  function finishScroll({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) {
    const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
    followLatest.current = contentSize.height - contentOffset.y - layoutMeasurement.height < 80;
  }
  function loadOlderRecords() {
    // 历史页追加在列表顶部；自动滚到底部不触发历史翻页。
    if (active && hasDragged.current) {
      onLoadMore();
    }
  }

  return (
    <FlatList
      ref={listRef}
      style={styles.list}
      data={records}
      onLayout={scrollToLatest}
      onContentSizeChange={scrollToLatest}
      onScrollBeginDrag={beginDrag}
      onScrollEndDrag={finishScroll}
      onMomentumScrollBegin={pauseFollowing}
      onMomentumScrollEnd={finishScroll}
      onStartReached={loadOlderRecords}
      onStartReachedThreshold={0.2}
      maintainVisibleContentPosition={keepVisibleRecord}
      onRefresh={onRefresh}
      refreshing={refreshing}
      keyExtractor={(item) => item.id}
      ListEmptyComponent={<Text style={styles.empty}>{failed ? "送礼记录加载失败，下拉重试" : loading ? "加载中…" : "暂无送礼记录"}</Text>}
      renderItem={({ item }) => <ChannelGiftRecordCard record={item} />}
    />
  );
}

const styles = StyleSheet.create({
  list: { flex: 1, marginHorizontal: 16, marginTop: 12 },
  empty: { color: "rgba(255,255,255,0.6)", fontSize: 14, textAlign: "center", marginTop: 32 },
});
