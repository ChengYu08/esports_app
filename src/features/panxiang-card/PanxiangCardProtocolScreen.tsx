import { useLocalSearchParams } from "expo-router";
import { ProtocolWebView } from "@/shared/ui/ProtocolWebView";
import { CardPage } from "./CardPage";

export default function PanxiangCardProtocolScreen() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  const intro = kind === "intro";
  const code = intro ? "panxiang_card_intro" : "panxiang_card_agreement";
  return (
    <CardPage title={intro ? "盼享卡说明" : "盼享卡服务协议"}>
      <ProtocolWebView key={code} code={code} />
    </CardPage>
  );
}
