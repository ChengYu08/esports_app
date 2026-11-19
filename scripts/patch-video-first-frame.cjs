/* global __dirname */
const fs = require("node:fs");
const path = require("node:path");

// beta.12 的 Android 就绪事件早于画面上屏，改为首帧渲染完成后发送。
const packageDir = path.join(__dirname, "..", "node_modules", "react-native-video");
const version = require(path.join(packageDir, "package.json")).version;
if (version !== "7.0.0-beta.12") {
  throw new Error(`请检查 react-native-video ${version} 的首帧事件实现，再更新补丁。`);
}

function patchFile(relativePath, original, replacement) {
  const file = path.join(packageDir, relativePath);
  const source = fs.readFileSync(file, "utf8");
  if (source.includes(replacement)) {
    return;
  }
  if (!source.includes(original)) {
    throw new Error(`播放器源码与预期不一致，无法应用首帧补丁：${relativePath}`);
  }
  fs.writeFileSync(file, source.replace(original, replacement));
}

patchFile(
  "android/src/main/java/com/twg/video/hybrids/videoplayer/HybridVideoPlayer.kt",
  `          eventEmitter.onReadyToDisplay()
        }
        Player.STATE_ENDED`,
  `          // 首帧事件由 onRenderedFirstFrame 发送，准备完成不代表画面已经显示。
        }
        Player.STATE_ENDED`,
);
patchFile(
  "android/src/main/java/com/twg/video/hybrids/videoplayer/HybridVideoPlayer.kt",
  "  private val playerListener = object : Player.Listener {",
  `  private val playerListener = object : Player.Listener {
    override fun onRenderedFirstFrame() {
      eventEmitter.onReadyToDisplay()
    }
`,
);

// iOS 重新绑定已预加载的播放器时，也检查当前图层是否已有可显示首帧。
patchFile(
  "ios/view/VideoComponentViewObserver.swift",
  "observe(\\.isReadyForDisplay, options: [.new])",
  "observe(\\.isReadyForDisplay, options: [.initial, .new])",
);

console.log("已确认播放器真实首帧事件补丁。");
