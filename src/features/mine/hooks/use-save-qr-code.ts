import { Image, type ImageSource } from "expo-image";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as MediaLibrary from "expo-media-library";
import { useState } from "react";
import { Platform } from "react-native";
import { logger } from "@/core/logging/logger";
import { showToast } from "@/shared/ui/app-toast";

/** 保存二维码原图到系统相册：直接从图片资源取像素，不截屏，避免弹层内截图失败或糊图 */
export function useSaveQrCode(source: ImageSource) {
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (saving) {
      return;
    }
    setSaving(true);
    try {
      // Android 10 起写入相册不需要存储权限，只有 iOS 和更老系统要申请
      if (Platform.OS !== "android" || Number(Platform.Version) < 30) {
        const permission = await MediaLibrary.requestPermissionsAsync(true);
        if (!permission.granted) {
          showToast("请在系统设置中允许盼游电竞访问相册");
          return;
        }
      }
      const image = await Image.loadAsync(source);
      const rendered = await ImageManipulator.manipulate(image).renderAsync();
      const { uri } = await rendered.saveAsync({ format: SaveFormat.PNG });
      await MediaLibrary.Asset.create(uri);
      showToast("已保存到相册");
    } catch (error) {
      logger.warn("save qrcode failed", {
        reason: error instanceof Error ? error.message : String(error),
      });
      showToast("保存失败，请稍后重试");
    } finally {
      setSaving(false);
    }
  };

  return { saving, save };
}

