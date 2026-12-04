import { Image, type ImageRef } from "expo-image";
import { useRef, useState } from "react";
import { PixelRatio, StyleSheet, View, type LayoutChangeEvent } from "react-native";

type Props = {
  uri: string;
  onLoaded: (uri: string) => void;
  onLoadError: (uri: string) => void;
  fill?: boolean;
  imageRef?: ImageRef;
};

// 与 PC 端的素材切分比例和边框宽度保持一致。
const SOURCE_X = [0, 0.41, 0.62, 1];
const SOURCE_Y = [0, 0.42, 0.625, 1];

function edges(length: number, start: number, end: number) {
  const scale = Math.min(1, length / (start + end));
  return [0, PixelRatio.roundToNearestPixel(start * scale), PixelRatio.roundToNearestPixel(length - end * scale), length];
}

/** 将素材分为九块，只延展边缘和中心，避免整张图片随文本放大。 */
export function NineSliceChatBubbleBackground({ uri, imageRef, onLoaded, onLoadError, fill = false }: Props) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [failed, setFailed] = useState(false);
  const failedRef = useRef(false);
  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((current) => current.width === width && current.height === height ? current : { width, height });
  };
  const x = edges(size.width, 29, 27);
  const y = edges(size.height, 25, 23);

  if (failed) {
    return null;
  }

  return (
    <View pointerEvents="none" onLayout={onLayout} style={fill ? StyleSheet.absoluteFill : styles.background}>
      {size.width > 0 && size.height > 0 && SOURCE_Y.slice(0, 3).flatMap((sourceTop, row) =>
        SOURCE_X.slice(0, 3).map((sourceLeft, column) => {
          const width = x[column + 1] - x[column];
          const height = y[row + 1] - y[row];
          if (width <= 0 || height <= 0) {
            return null;
          }
          const imageWidth = width / (SOURCE_X[column + 1] - sourceLeft);
          const imageHeight = height / (SOURCE_Y[row + 1] - sourceTop);
          return (
            <View key={`${row}-${column}`} style={{ position: "absolute", overflow: "hidden", left: x[column], top: y[row], width, height }}>
              <Image
                source={imageRef ?? { uri }}
                contentFit="fill"
                style={{ position: "absolute", width: imageWidth, height: imageHeight, left: -sourceLeft * imageWidth, top: -sourceTop * imageHeight }}
                onLoad={row === 1 && column === 1 ? () => {
                  if (!failedRef.current) {
                    onLoaded(uri);
                  }
                } : undefined}
                onError={() => {
                  if (!failedRef.current) {
                    failedRef.current = true;
                    setFailed(true);
                    onLoadError(uri);
                  }
                }}
              />
            </View>
          );
        }),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  background: { position: "absolute", top: -8, right: -10, bottom: -8, left: -10 },
});
