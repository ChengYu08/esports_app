import { SessionUserAvatar as UserAvatar } from "@/shared/ui/SessionUserAvatar";
import { useState } from "react";
import { StyleSheet } from "react-native";

const defaultAvatar = require("../../../../assets/images/avatar_default.webp");

export function CourtAvatar({ uri, size = 30, userId }: { uri?: string; size?: number; userId?: string | number }) {
  const [failedUri, setFailedUri] = useState<string>();
  const trimmedUri = uri?.trim();
  const avatarUri = trimmedUri?.startsWith("//") ? `https:${trimmedUri}` : trimmedUri;

  return (
    <UserAvatar userId={userId} source={avatarUri && avatarUri !== failedUri ? { uri: avatarUri } : defaultAvatar} size={size} imageStyle={styles.avatar} imageProps={{ placeholder: defaultAvatar, placeholderContentFit: "cover", recyclingKey: avatarUri || "default", onError: () => setFailedUri(avatarUri) }} />
  );
}

const styles = StyleSheet.create({
  avatar: {
    backgroundColor: "#EEEEEE",
    borderColor: "rgba(255,255,255,0.6)",
    borderWidth: 0.5,
    flexShrink: 0,
  },
});
