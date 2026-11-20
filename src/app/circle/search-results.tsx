import { Stack } from "expo-router";

import CircleSearchResultsScreen from "@/features/circle/screens/CircleSearchResultsScreen";

export default function CircleSearchResultsRoute() {
  return (
    <>
      <Stack.Screen options={{ animation: "none" }} />
      <CircleSearchResultsScreen />
    </>
  );
}
