import MineScreen from "@/features/mine/screens/MineScreen";
import { RequireAuthenticatedRoute } from "@/shared/navigation/RequireAuthenticatedRoute";

export default function MineRoute() {
  return (
    <RequireAuthenticatedRoute>
      <MineScreen />
    </RequireAuthenticatedRoute>
  );
}
