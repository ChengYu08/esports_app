import type { PrivateGiftShop, ShopGift } from "./gift.api";
import { loadSvgaDocument } from "./svga-gift-cache";

const MAX_GIFTS = 2;
const MAX_FILE_BYTES = 18 * 1024 * 1024;
const SESSION_BYTES = 32 * 1024 * 1024;

/** 接口没有热门统计，按商店展示顺序取前两种可赠送动效，只下载、不解码。 */
export async function prefetchGiftCatalog(catalog: PrivateGiftShop, signal: AbortSignal, onPrepared?: (gift: ShopGift) => void) {
  if (!catalog.enabled || signal.aborted) {
    return;
  }
  const gifts = catalog.categories.flatMap(({ gifts }) => gifts
    .filter((gift) => !gift.memberExclusiveLabel && /^https?:\/\//i.test(gift.mobileAnimationUrl ?? ""))
  );
  const urls = [...new Set(gifts.map((gift) => gift.mobileAnimationUrl!))].slice(0, MAX_GIFTS);
  let remaining = SESSION_BYTES;
  let prepared = false;
  for (const url of urls) {
    if (signal.aborted || remaining <= 0) {
      break;
    }
    try {
      await loadSvgaDocument(url, {
        priority: "background", signal, maxBytes: Math.min(remaining, MAX_FILE_BYTES),
        onBytes: (bytes) => { remaining -= bytes; },
      });
      // 只把第一份成功下载的素材交给当前页面的唯一舞台，提前解码但不播放。
      if (!prepared && !signal.aborted) {
        prepared = true;
        onPrepared?.(gifts.find((gift) => gift.mobileAnimationUrl === url)!);
      }
    } catch {
      // 预取失败不影响聊天和送礼；正式播放允许重试。
    }
  }
}
