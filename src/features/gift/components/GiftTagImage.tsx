import { useState } from "react";
import { StyleSheet } from "react-native";

import { CachedImage } from "@/shared/ui/CachedImage";

const TAG_HEIGHT = 13;

export function GiftTagImage({ uri }: { uri: string }) {
  // 标签图片变更时重置尺寸，避免复用上一张图片的宽度。
  return <GiftTagContent key={uri} uri={uri} />;
}

function GiftTagContent({ uri }: { uri: string }) {
  const [width, setWidth] = useState<number | null>(null);

  return (
    <CachedImage
      source={{ uri }}
      contentFit="contain"
      onLoad={({ source }) => {
        if (Number.isFinite(source.width) && Number.isFinite(source.height) && source.width > 0 && source.height > 0) {
          setWidth(TAG_HEIGHT * source.width / source.height);
        }
      }}
      style={[styles.tag, { width: width ?? TAG_HEIGHT, opacity: width === null ? 0 : 1 }]}
    />
  );
}

const styles = StyleSheet.create({
  tag: { position: "absolute", right: 3, top: 3, height: TAG_HEIGHT },
});
