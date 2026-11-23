import type { HomeContentTab } from "@/features/home/home-tabs";
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";

import HomeScreen from "@/features/home/screens/HomeScreen";
import { MatchQuickOrderFab } from "@/features/match/components/MatchQuickOrderFab";

export default function DiscoverTabScreen() {
  const params = useLocalSearchParams<{
    contentTab?: string | string[];
    requestId?: string | string[];
  }>();
  const contentTab = Array.isArray(params.contentTab)
    ? params.contentTab[0]
    : params.contentTab;
  const requestId = Array.isArray(params.requestId)
    ? params.requestId[0]
    : params.requestId;
  const initialContentTab: HomeContentTab | undefined =
    contentTab === "club" || contentTab === "god" ? contentTab : undefined;

  return (
    <View style={styles.root}>
      <HomeScreen
        key={requestId ?? "discover"}
        initialContentTab={initialContentTab}
      />
      <MatchQuickOrderFab />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
