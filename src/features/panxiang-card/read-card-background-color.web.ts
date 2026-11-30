import { CARD_SAMPLE_SIZE, dominantCardColor, FALLBACK_CARD_PRIMARY } from "./panxiang-card-color";

export async function readCardBackgroundColor({ uri }: { uri: string; cacheKey: string }) {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = uri;
  await image.decode();

  const canvas = document.createElement("canvas");
  canvas.width = CARD_SAMPLE_SIZE;
  canvas.height = CARD_SAMPLE_SIZE;
  const context = canvas.getContext("2d");
  if (!context) {
    return FALLBACK_CARD_PRIMARY;
  }
  context.drawImage(image, 0, 0, CARD_SAMPLE_SIZE, CARD_SAMPLE_SIZE);
  return dominantCardColor(context.getImageData(0, 0, CARD_SAMPLE_SIZE, CARD_SAMPLE_SIZE).data);
}
