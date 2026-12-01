import { SessionUserAvatar as UserAvatar } from "@/shared/ui/SessionUserAvatar";
import { useState } from "react";

const defaultAvatar = require("../../../../assets/images/avatar_default.webp");

export function RankingAvatar({
  uri,
  size = 42,
  userId,
}: {
  uri?: string;
  size?: number;
  userId?: string | number;
}) {
  const [failedUri, setFailedUri] = useState<string>();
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
