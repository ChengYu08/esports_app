import { Image, type ImageLoadEventData } from "expo-image";
import { useState } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import type { UserBadge } from "@/types/user-badge";

type UserBadgesProps = {
  /** 用户已佩戴的徽章，按接口顺序展示，适用于本人和其他用户。 */
  badges?: readonly UserBadge[] | null;
  height?: number;
  style?: StyleProp<ViewStyle>;
};

function BadgeImage({ uri, height }: { uri: string; height: number }) {
  const [ratio, setRatio] = useState(1);
  const [failed, setFailed] = useState(false);

  function handleLoad(event: ImageLoadEventData) {
    const { width, height: sourceHeight } = event.source;
    if (Number.isFinite(width) && Number.isFinite(sourceHeight) && width > 0 && sourceHeight > 0) {
      setRatio(width / sourceHeight);
    }
  }

  if (failed) {
    return null;
  }
  return <Image source={{ uri }} cachePolicy="memory-disk" contentFit="contain" onLoad={handleLoad} onError={() => setFailed(true)} style={{ width: height * ratio, height }} />;
}

/** 展示最多四枚徽章；高度由调用方指定，宽度按图片比例自适应。 */
export function UserBadges({ badges, height = 14, style }: UserBadgesProps) {
  const visible = (badges ?? []).filter((badge) => typeof badge?.coverUrl === "string" && badge.coverUrl.trim()).slice(0, 4);
  if (!visible.length || !Number.isFinite(height) || height <= 0) {
    return null;
  }
  return (
    <View accessibilityLabel="用户徽章" style={[styles.row, style]}>
      {visible.map((badge, index) => <BadgeImage key={`${badge.propId ?? index}:${badge.coverUrl}`} uri={badge.coverUrl!.trim()} height={height} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 2, overflow: "hidden", flexShrink: 1 },
});
