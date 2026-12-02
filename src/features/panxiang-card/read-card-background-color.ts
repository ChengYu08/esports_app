import { File } from "expo-file-system";
import { Image } from "expo-image";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { decode, toRGBA8 } from "upng-js";
import { CARD_SAMPLE_SIZE, dominantCardColor } from "./panxiang-card-color";

export async function readCardBackgroundColor(source: { uri: string; cacheKey: string }) {
  // 共享展示用的原图缓存，仅在取色时将原图缩成 40 × 40。
  const original = await Image.loadAsync(source);
  const context = ImageManipulator.manipulate(original);
  const thumbnail = await context.resize({ width: CARD_SAMPLE_SIZE, height: CARD_SAMPLE_SIZE }).renderAsync();
  const { uri } = await thumbnail.saveAsync({ format: SaveFormat.PNG });
  const file = new File(uri);

  try {
    const [pixels] = toRGBA8(decode(await file.arrayBuffer()));
    const data = new Uint8Array(pixels);
    const mask = dominantCardColor(data, false);
    const button = dominantCardColor(data);
    return mask && button ? { mask, button } : null;
  } finally {
    if (file.exists) {
      file.delete();
    }
  }
}
