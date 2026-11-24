import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { ScrollView, StyleSheet, useWindowDimensions } from "react-native";
import RenderHTML from "react-native-render-html";
import { EmptyState, ErrorState, LoadingState } from "@/shared/ui/AsyncStates";
import { CardPage } from "./CardPage";
import { CARD_QUERY_KEY, panxiangCardApi } from "./panxiang-card.api";

export default function PanxiangCardProtocolScreen() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  const { width } = useWindowDimensions();
  const intro = kind === "intro";
  const code = intro ? "panxiang_card_intro" : "panxiang_card_agreement";
  const query = useQuery({
    queryKey: [...CARD_QUERY_KEY, "protocol", code],
    queryFn: ({ signal }) => panxiangCardApi.protocol(code, signal),
  });
  const content = query.data?.content?.trim();
  return (
    <CardPage title={intro ? "盼享卡说明" : "店存卡服务协议"}>
      {query.isLoading ? <LoadingState /> : query.isError ? <ErrorState onRetry={() => query.refetch()} /> : content ? (
        <ScrollView contentContainerStyle={styles.content}>
          <RenderHTML
            contentWidth={Math.max(1, width - 40)}
            source={{ html: content }}
            baseStyle={styles.text}
          />
        </ScrollView>
      ) : <EmptyState message={intro ? "盼享卡说明暂未发布" : "店存卡服务协议暂未发布"} />}
    </CardPage>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20 },
  text: { color: "#222226", fontSize: 14, lineHeight: 24 },
});
