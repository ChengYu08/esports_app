import { useLocalSearchParams } from "expo-router";

import { OrderDetailScreen } from "@/features/order/screens/OrderDetailScreen";
import type { OrderScope } from "@/features/order/order.types";

export default function OrderDetailRoute() {
  const { id, scope: scopeParam, selectTransferTeam } = useLocalSearchParams<{
    id: string;
    scope?: string;
    selectTransferTeam?: string;
  }>();
  const scope: OrderScope = scopeParam === "accept" ? "accept" : "place";
  return <OrderDetailScreen key={id} id={id} scope={scope} selectTransferTeam={selectTransferTeam === "1"} />;
}
