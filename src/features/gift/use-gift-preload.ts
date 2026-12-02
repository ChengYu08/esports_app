import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { fetchGiftShop, type GiftShopType, type ShopGift } from "./gift.api";
import { prefetchGiftCatalog } from "./gift-prefetch";

/** 登录后进入房间/私聊才订阅网络；空闲且非计费 Wi-Fi 下预取，后台和离开页面立即释放。 */
export function useGiftPreload({ active, token, shopType, scopeKey }: {
  active: boolean; token: string; shopType: GiftShopType; scopeKey: string;
}) {
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  const [idleScope, setIdleScope] = useState("");
  const [wifi, setWifi] = useState(false);
  const [prepared, setPrepared] = useState<{ scopeKey: string; token: string; gift: ShopGift }>();
  const foreground = active && appActive && Boolean(token && scopeKey);

  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => setAppActive(state === "active"));
    return () => listener.remove();
  }, []);
  useEffect(() => {
    if (!foreground) {
      return;
    }
    let mounted = true;
    let unsubscribe: (() => void) | undefined;
    let idle: number | undefined;
    const timer = setTimeout(() => {
      const ready = () => { if (mounted) { setIdleScope(scopeKey); } };
      if (typeof requestIdleCallback === "function") {
        idle = requestIdleCallback(ready, { timeout: 3000 });
      } else {
        ready();
      }
    }, 1500);
    import("@react-native-community/netinfo").then(({ default: NetInfo }) => {
      if (mounted) {
        unsubscribe = NetInfo.addEventListener((state) => {
          if (mounted) {
            setWifi(state.type === "wifi" && state.isConnected === true && state.isInternetReachable !== false
              && state.details?.isConnectionExpensive === false);
          }
        });
      }
    }).catch(() => {});
    return () => {
      mounted = false;
      clearTimeout(timer);
      if (idle !== undefined) {
        cancelIdleCallback(idle);
      }
      unsubscribe?.();
      setWifi(false);
      setIdleScope("");
    };
  }, [foreground, scopeKey]);

  const enabled = foreground && wifi && idleScope === scopeKey;
  const shop = useQuery({
    queryKey: ["gift", "shop", shopType, token],
    queryFn: ({ signal }) => fetchGiftShop(token, shopType, signal),
    enabled, staleTime: 60_000, retry: false,
  });
  useEffect(() => {
    if (!enabled || !shop.data) {
      return;
    }
    const controller = new AbortController();
    prefetchGiftCatalog(shop.data, controller.signal, (gift) => {
      if (!controller.signal.aborted) {
        setPrepared({ scopeKey, token, gift });
      }
    }).catch(() => {});
    return () => {
      controller.abort();
      setPrepared(undefined);
    };
  }, [enabled, scopeKey, shop.data, token]);
  return {
    foreground,
    warmGift: enabled && prepared?.scopeKey === scopeKey && prepared.token === token ? prepared.gift : undefined,
  };
}
