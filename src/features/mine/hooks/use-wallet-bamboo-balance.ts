import { PRIVATE_GIFT_MOCK_ENABLED, useMockWallet } from "@/features/gift/gift.mock";
import { useQuery } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";
import { companionManagementApi } from "../api/companion-management.api";
import { useManagementAccount } from "./use-companion-management";

export function useWalletBambooBalance() {
  const account = useManagementAccount();
  const focused = useIsFocused();
  const mockWallet = useMockWallet(account.context.userId);
  const wallet = useQuery({
    queryKey: [...account.queryKey, "wallet"],
    queryFn: ({ signal }) => companionManagementApi.wallet(account.token, signal),
    enabled: !PRIVATE_GIFT_MOCK_ENABLED && account.enabled && focused,
  });

  if (PRIVATE_GIFT_MOCK_ENABLED && account.context.userId) {
    return mockWallet.bamboo;
  }
  return account.enabled ? (wallet.data?.withdrawablePan ?? null) : null;
}
