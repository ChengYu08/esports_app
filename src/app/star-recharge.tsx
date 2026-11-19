import { useLocalSearchParams } from "expo-router";
import { Platform } from "react-native";

import { MockGiftRechargeScreen } from "@/features/gift/components/MockGiftRechargeScreen";
import StarRechargeAndroidScreen from "@/features/mine/screens/StarRechargeAndroidScreen";
import StarRechargeScreen from "@/features/mine/screens/StarRechargeScreen";

/** Android 走专用充值页；iOS 暂留旧页，由他人替换为 StarRechargeIosScreen。 */
export default function StarRechargeRoute() {
  const { giftMock } = useLocalSearchParams<{ giftMock?: string }>();
  if (__DEV__ && giftMock === "1") {
    return <MockGiftRechargeScreen />;
  }
  if (Platform.OS === "android") {
    return <StarRechargeAndroidScreen />;
  }
  return <StarRechargeScreen />;
}
