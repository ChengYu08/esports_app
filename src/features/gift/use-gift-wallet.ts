import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";

import { fetchGiftWallet, GIFT_WALLET_QUERY } from "./gift.api";
import { PRIVATE_GIFT_MOCK_ENABLED } from "./gift.mock";

export function useGiftWallet() {
  const token = useAuthStore((state) => state.accessToken);
  const focused = useIsFocused();
  return useQuery({
    queryKey: [...GIFT_WALLET_QUERY, token],
    queryFn: ({ signal }) => fetchGiftWallet(token!, signal),
    enabled: !PRIVATE_GIFT_MOCK_ENABLED && Boolean(token) && focused,
  });
}
