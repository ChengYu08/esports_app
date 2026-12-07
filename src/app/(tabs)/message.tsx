import MessageScreen from "@/features/message/screens/MessageScreen";
import { RequireAuthenticatedRoute } from "@/shared/navigation/RequireAuthenticatedRoute";

export default function MessageRoute() {
  return (
    <RequireAuthenticatedRoute>
      <MessageScreen />
    </RequireAuthenticatedRoute>
  );
}
