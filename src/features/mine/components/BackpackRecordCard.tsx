import { StyleSheet, Text, View } from "react-native";

import {
  BACKPACK_RECORD_STATUS_META,
  getPropTypeName,
  type BackpackRecord,
} from "../backpack";
import { BackpackStatusTag } from "./BackpackPropCard";
import { BackpackCoverImage } from "./BackpackPropPreview";
import { backpackColors } from "./backpack-theme";

// 明细卡预览区 72×72，封面沿用 110 预览区的比例内缩（96/110 → 62.84）
const PREVIEW_SIZE = 72;
const COVER_SIZE = 62.84;

type BackpackRecordCardProps = {
  record: BackpackRecord;
};

/**
 * 设计稿道具明细卡：白底圆角 16、内边距 16；
 * 左侧 72 预览，右侧名称（14/22）→「来源 | 类型」→「有效期 …」（12/18），左上角状态角标。
 */
export function BackpackRecordCard({ record }: BackpackRecordCardProps) {
  const status = BACKPACK_RECORD_STATUS_META[record.status];
  return (
    <View style={styles.card}>
      <View style={styles.preview}>
        <BackpackCoverImage
          uri={record.coverUrl}
          fallbackName={getPropTypeName(record.propType)}
          style={styles.cover}
        />
      </View>
      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={1}>
          {record.name}
        </Text>
        <View style={styles.meta}>
          {record.source ? (
            <>
              <Text style={[styles.metaText, styles.metaSource]} numberOfLines={1}>
                {record.source}
              </Text>
              <View style={styles.metaDivider} />
            </>
          ) : null}
          <Text style={styles.metaText} numberOfLines={1}>
            {getPropTypeName(record.propType)}
          </Text>
        </View>
        <Text style={styles.metaText} numberOfLines={1}>
          {record.periodText}
        </Text>
      </View>
      <BackpackStatusTag label={status.label} tone={status.tone} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    backgroundColor: backpackColors.card,
    borderRadius: 16,
  },
  preview: {
    width: PREVIEW_SIZE,
    height: PREVIEW_SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  cover: { width: COVER_SIZE, height: COVER_SIZE },
  info: { flex: 1, gap: 2 },
  name: {
    color: backpackColors.textPrimary,
    fontSize: 14,
    lineHeight: 22,
  },
  meta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  metaText: {
    color: backpackColors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  // 来源过长时优先截断来源，保住类型与有效期
  metaSource: { flexShrink: 1 },
  metaDivider: {
    width: 0.5,
    height: 8,
    backgroundColor: backpackColors.divider,
  },
});
