import { PRIVATE_GIFT_MOCK_ENABLED } from "@/features/gift/gift.mock";
import { router } from "expo-router";

export function openWalletRecharge() {
  if (PRIVATE_GIFT_MOCK_ENABLED) {
    router.push({ pathname: "/star-recharge", params: { giftMock: "1" } });
    return;
  }
  router.push("/star-recharge");
}
