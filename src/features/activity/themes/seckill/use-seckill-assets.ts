import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { AppState } from "react-native";

import { apiClient } from "@/core/network/api-client";
import { ACTIVITY_SECKILL_ASSETS } from "./assets";

const CONFIG_KEY = "pzdj_app_activity_seckill_assets";
export type SeckillAssets = { -readonly [K in keyof typeof ACTIVITY_SECKILL_ASSETS]: string };

export function parseSeckillAssets(raw: string | null | undefined): SeckillAssets {
  const result: SeckillAssets = { ...ACTIVITY_SECKILL_ASSETS };
  try {
    const value: unknown = JSON.parse(raw || "null");
    if (!value || typeof value !== "object" || Array.isArray(value)) return result;
    for (const key of Object.keys(result) as (keyof SeckillAssets)[]) {
      const url = (value as Record<string, unknown>)[key];
      if (typeof url !== "string") continue;
      try {
        const parsed = new URL(url.trim());
        if (parsed.protocol === "https:" || parsed.protocol === "http:") result[key] = url.trim();
      } catch {
        // 无效地址使用默认图片。
      }
    }
  } catch {
    // 无效配置使用默认图片。
  }
  return result;
}

async function fetchAssets(): Promise<SeckillAssets> {
  const response = await apiClient<{ code?: string; data?: string | null; info?: string }>(
    `/client/v1/commonConfig/public/get?key=${CONFIG_KEY}`,
    { method: "GET", timeoutMs: 5000, skipAuthSideEffects: true },
  );
  if (response.code !== "SUCCESS") throw new Error(response.info || "活动图片配置加载失败");
  return parseSeckillAssets(response.data);
}

const FIRST_SCREEN_TIMEOUT_MS = 8000;

/** 预加载成功后再返回整套资源，避免首屏出现新旧图片切换。 */
export async function prepareSeckillAssets(
  loadConfig: () => Promise<SeckillAssets>,
  is880Price: boolean,
  prefetch: (urls: string[]) => Promise<boolean> = (urls) => Image.prefetch(urls, "disk"),
  timeoutMs = FIRST_SCREEN_TIMEOUT_MS,
): Promise<SeckillAssets> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      (async () => {
        const assets = await loadConfig();
        const urls = [assets.bg, is880Price ? assets.title88 : assets.title99, is880Price ? assets.price880 : assets.price990];
        if (!await prefetch(urls)) {
          return { ...ACTIVITY_SECKILL_ASSETS };
        }
        return assets;
      })(),
      new Promise<SeckillAssets>((resolve) => {
        timer = setTimeout(() => resolve({ ...ACTIVITY_SECKILL_ASSETS }), timeoutMs);
      }),
    ]);
  } catch {
    return { ...ACTIVITY_SECKILL_ASSETS };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function useSeckillAssets(is880Price: boolean): SeckillAssets | null {
  const [ready, setReady] = useState<{ assets: SeckillAssets; is880Price: boolean } | null>(null);
  const query = useQuery({ queryKey: ["activity", "seckill-assets"], queryFn: fetchAssets, enabled: false, retry: false });
  const refetch = query.refetch;
  useFocusEffect(useCallback(() => {
    let active = true;
    let generation = 0;
    let previous = AppState.currentState;
    const refresh = () => {
      const current = ++generation;
      setReady(null);
      prepareSeckillAssets(async () => {
        const result = await refetch({ cancelRefetch: false, throwOnError: true });
        if (!result.data) throw new Error("活动图片配置为空");
        return result.data;
      }, is880Price).then((assets) => {
        if (active && current === generation) setReady({ assets, is880Price });
      });
    };
    if (previous === "active") refresh();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active" && previous !== "active") refresh();
      previous = state;
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [refetch, is880Price]));
  return ready?.is880Price === is880Price ? ready.assets : null;
}
