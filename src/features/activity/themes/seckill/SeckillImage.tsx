import { Image, type ImageProps } from "expo-image";
import { useState } from "react";

type Props = Omit<ImageProps, "source"> & { uri: string; fallbackUri: string };

/** 远程图片不可用时使用对应的默认图片，新地址会重新尝试。 */
export function SeckillImage({ uri, fallbackUri, ...props }: Props) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const displayedUri = failedUri === uri ? fallbackUri : uri;
  return <Image {...props} source={{ uri: displayedUri }} onError={() => {
    if (displayedUri !== fallbackUri) setFailedUri(uri);
  }} />;
}
