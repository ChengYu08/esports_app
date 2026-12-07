import OrderScreen from "@/features/order/screens/OrderScreen";
import { RequireAuthenticatedRoute } from "@/shared/navigation/RequireAuthenticatedRoute";

export default function OrderRoute() {
  return (
    <RequireAuthenticatedRoute>
      <OrderScreen />
    </RequireAuthenticatedRoute>
  );
}
