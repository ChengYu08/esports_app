import { useLocalSearchParams } from "expo-router";
import { ExamOrderDetailScreen } from "@/features/order/screens/ExamOrderDetailScreen";

export default function ExamOrderDetailRoute() {
  const { id, role } = useLocalSearchParams<{ id: string; role: string }>();
  return <ExamOrderDetailScreen id={id} role={role === "EXAMINER" ? "EXAMINER" : "EXAMINEE"} />;
}
