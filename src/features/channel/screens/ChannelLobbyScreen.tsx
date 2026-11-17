import { router, useLocalSearchParams } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { EmptyState } from "@/shared/ui/AsyncStates";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";

type ChannelLobbyParams = {
  clubId?: string;
  channelId?: string;
  channelName?: string;
};

/**
 * 频道大厅首页（占位空页）。
 * 从俱乐部页「频道大厅」Tab /「派单大厅」按钮进入；clubId/channelId/channelName
 * 作为入参预留，后续在此承载 PC 端 ClubChannelLobby 的房间目录、语聊房、派单等能力。
 */
export default function ChannelLobbyScreen() {
  const insets = useSafeAreaInsets();
  const { clubId, channelId, channelName } =
    useLocalSearchParams<ChannelLobbyParams>();

  return (
    <View style={styles.screen}>
      <ScreenHeader
        title={channelName || "频道大厅"}
        onBack={() => router.back()}
        style={{ paddingTop: insets.top, height: insets.top + 44 }}
      />
      {/* 占位：频道大厅功能待接入，clubId/channelId 已就位 */}
      <EmptyState message="频道大厅建设中，敬请期待" style={styles.placeholder} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#FFFFFF" },
  placeholder: { marginTop: 120 },
});
