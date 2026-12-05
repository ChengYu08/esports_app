import { SessionUserAvatar as UserAvatar } from "@/shared/ui/SessionUserAvatar";
import { useState } from "react";
import { Image } from "expo-image";

const invisibleAvatar = require("../../../../assets/images/ranking-wealth-invisible.png");
const defaultAvatar = require("../../../../assets/images/avatar_default.webp");

export function RankingAvatar({
  uri,
  size = 42,
  userId,
  anonymous = false,
}: {
  uri?: string;
  size?: number;
  userId?: string | number;
  anonymous?: boolean;
}) {
  const [failedUri, setFailedUri] = useState<string>();
  if (anonymous) {
    return <Image source={invisibleAvatar} contentFit="cover" style={{ width: size, height: size, borderRadius: size / 2 }} />;
  }
  return (
    <UserAvatar
      userId={userId}
      source={uri && uri !== failedUri ? { uri } : defaultAvatar}
      size={size}
      imageProps={{ placeholder: defaultAvatar, placeholderContentFit: "cover", recyclingKey: uri || "default", onError: () => setFailedUri(uri) }}
      imageStyle={{ backgroundColor: "#F3F3F5" }}
    />
  );
}
