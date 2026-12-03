import player from "../../../assets/gift/svga-player-web.json";
import zip from "../../../assets/gift/jszip-web.json";

const MAX_PLAYBACK_SECONDS = 5;

// 在隔离的 WebView 中运行随包分发的 SVGAPlayer-Web，仅接收已下载的素材数据。
export function createSvgaGiftDocument(data: string, sourceType: "base64" | "file" = "base64") {
  const source = sourceType === "file" ? data : `data:application/octet-stream;base64,${data}`;
  return `<!doctype html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; media-src data:; connect-src data: file:">
  <style>
    html, body, #stage { width: 100%; height: 100%; margin: 0; overflow: hidden; background: transparent; }
    #stage {
      /* 素材等比铺满后，沿实际可见区域四边渐隐，避免超出部分被裁切时形成硬边。 */
      --gift-horizontal-mask: linear-gradient(to right, transparent 0%, white 25%, white 75%, transparent 100%);
      --gift-vertical-mask: linear-gradient(to bottom, transparent 0%, white 25%, white 75%, transparent 100%);
      --gift-edge-mask: var(--gift-horizontal-mask), var(--gift-vertical-mask);
      -webkit-mask-image: var(--gift-edge-mask);
      mask-image: var(--gift-edge-mask);
      -webkit-mask-composite: source-in;
      mask-composite: intersect;
      -webkit-mask-position: center;
      mask-position: center;
      -webkit-mask-repeat: no-repeat;
      mask-repeat: no-repeat;
      -webkit-mask-size: 100% 100%;
      mask-size: 100% 100%;
    }
    /* 只放大素材内容，底部对齐向上扩展；渐隐仍按外层舞台计算。 */
    #content {
      position: relative;
      width: 100%; height: 100%;
      transform: scale(var(--gift-content-scale, 1));
      transform-origin: center bottom;
    }
  </style>
</head>
<body>
  <div id="stage"><div id="content"></div></div>
  <script>${zip.source}</script>
  <script>${player.source}</script>
  <script>
    let loadFailed = false;
    const report = (type, id) => {
      if (loadFailed) {
        return;
      }
      if (type === 'invalid' || type === 'unavailable') {
        loadFailed = true;
      }
      window.ReactNativeWebView.postMessage(JSON.stringify({ type, id }));
    };
    try {
      // 老版 ZIP 和新版 protobuf 素材共用本地读取，不能把 ZIP 当作 zlib 解压。
      window.JSZipUtils = {
        getBinaryContent(url, callback) {
          const request = new XMLHttpRequest();
          request.open('GET', url, true);
          request.responseType = 'arraybuffer';
          request.onload = () => {
            if ((request.status === 0 || request.status === 200) && request.response?.byteLength) {
              callback(null, request.response);
            } else {
              report('invalid');
            }
          };
          request.onerror = () => report('unavailable');
          request.send();
        }
      };
      // 上游 ZIP 解析使用异步 Promise，损坏素材需要立即退出，不能等准备超时。
      window.addEventListener?.('unhandledrejection', (event) => {
        event.preventDefault();
        report('invalid');
      });
      window.addEventListener?.('error', () => report('invalid'));
      const player = new SVGA.Player('#content');
      player.loops = 1;
      player.setContentMode('AspectFit');
      // 2.3.2 原准备器只识别一种 JPEG 文件头，且图片失败没有出口。
      // 按实际格式创建位图，音轨由下方独立播放，纯矢量素材不等待图片。
      let matteSprites = new Map();
      player._renderer.prepare = function () {
        this._prepared = false;
        this._bitmapCache = {};
        const video = this._owner._videoItem;
        matteSprites = new Map((video.sprites || []).filter((sprite) => sprite.imageKey.endsWith('.matte'))
          .map((sprite) => [sprite.imageKey, sprite]));
        const audioKeys = new Set((video.audios || []).map((track) => track.audioKey));
        const images = Object.entries(video.images || {}).filter(([key, value]) =>
          !audioKeys.has(key) && typeof value === 'string' && !value.startsWith('SUQz'));
        if (images.length === 0) {
          this._prepared = true;
          return;
        }
        let loaded = 0;
        for (const [key, data] of images) {
          const mime = data.startsWith('iVBO') ? 'image/png'
            : data.startsWith('/9j/') ? 'image/jpeg'
            : data.startsWith('UklGR') ? 'image/webp'
            : data.startsWith('R0lGOD') ? 'image/gif' : undefined;
          if (!mime) {
            report('invalid');
            return;
          }
          const image = document.createElement('img');
          image.onload = () => {
            loaded += 1;
            if (loaded === images.length && !loadFailed) {
              this._prepared = true;
            }
          };
          image.onerror = () => report('invalid');
          this._bitmapCache[key.replace('.matte', '')] = image;
          image.src = 'data:' + mime + ';base64,' + data;
        }
      };
      const renderer = player._renderer;
      const drawFrame = renderer.drawFrame;
      let matteCanvas;
      renderer.drawFrame = function (frame) {
        const sprites = this._owner._videoItem.sprites;
        if (!this._prepared || matteSprites.size === 0) {
          return drawFrame.call(this, frame);
        }
        // 上游在蒙版组切换时取错下一组的 key，空 key 会导致 drawSprite(undefined)。
        // 每组先在独立画布合成再应用自身蒙版，避免遮掉已绘制的其他图层。
        const canvas = this._owner._drawingCanvas || this._owner._container;
        const context = canvas.getContext('2d');
        context.clearRect(0, 0, canvas.width, canvas.height);
        matteCanvas = matteCanvas || document.createElement('canvas');
        if (matteCanvas.width !== canvas.width || matteCanvas.height !== canvas.height) {
          matteCanvas.width = canvas.width;
          matteCanvas.height = canvas.height;
        }
        const layer = matteCanvas.getContext('2d');
        let activeMatte;
        const flush = () => {
          if (!activeMatte) {
            return;
          }
          const mask = matteSprites.get(activeMatte);
          const maskFrame = mask?.frames[this._owner._currentFrame];
          if (maskFrame && maskFrame.alpha >= 0.05) {
            layer.globalCompositeOperation = 'destination-in';
            this.drawSprite(mask, layer, frame);
            layer.globalCompositeOperation = 'source-over';
            context.drawImage(matteCanvas, 0, 0);
          }
          activeMatte = undefined;
        };
        for (const sprite of sprites) {
          if (sprite.imageKey.endsWith('.matte')) {
            continue;
          }
          // 部分旧导出器保留已删除蒙版的引用，缺少蒙版时按普通图层兼容。
          const key = matteSprites.has(sprite.matteKey) ? sprite.matteKey : undefined;
          if (key !== activeMatte) {
            flush();
            if (key) {
              layer.clearRect(0, 0, canvas.width, canvas.height);
              activeMatte = key;
            }
          }
          if (sprite.frames[this._owner._currentFrame]) {
            this.drawSprite(sprite, key ? layer : context, frame);
          }
        }
        flush();
      };
      let playbackId;
      let started = false;
      let tracks = [];
      let sourceFps = 20;
      let playbackRate = 1;
      function stopAudio() {
        for (const track of tracks) {
          track.audio.pause();
          track.started = false;
        }
      }
      player.onFinished(() => {
        stopAudio();
        if (playbackId) {
          const id = playbackId;
          playbackId = undefined;
          report('finished', id);
        }
      });
      player.onFrame((frame) => {
        if (!playbackId) {
          return;
        }
        for (const track of tracks) {
          if (frame >= track.endFrame) {
            if (track.started) {
              track.audio.pause();
              track.started = false;
            }
          } else if (!track.started && frame >= track.startFrame) {
            track.started = true;
            // 首个绘制帧可能跳过音轨起点，从对应的音频偏移开始。
            try {
              track.audio.playbackRate = playbackRate;
              track.audio.currentTime = track.startTime / 1000 + (frame - track.startFrame) / sourceFps;
              track.audio.play().catch(() => {});
            } catch {
              // 音轨缺失或解码失败时，礼物动画仍继续播放。
            }
          }
        }
        if (!started) {
          started = true;
          report('started', playbackId);
        }
      });
      new SVGA.Parser().load(${JSON.stringify(source).replace(/</g, "\\u003c")}, (video) => {
        sourceFps = Number.isFinite(video.FPS) && video.FPS > 0 ? video.FPS : 20;
        // SVGA 播放时钟用总帧数与 FPS 计算时长。加速时保留原帧序和音轨偏移。
        const playbackFps = Number.isFinite(video.frames)
          ? Math.max(sourceFps, video.frames / ${MAX_PLAYBACK_SECONDS}) : sourceFps;
        playbackRate = playbackFps / sourceFps;
        video.FPS = playbackFps;
        // SVGA 2.x 的音轨元数据在 audios，内嵌 MP3 数据在 images 中。
        for (const track of video.audios || []) {
          const data = video.images?.[track.audioKey];
          if (typeof data !== 'string' || !data || track.endFrame <= track.startFrame) {
            continue;
          }
          const audio = new Audio();
          audio.preload = 'auto';
          audio.src = 'data:audio/mpeg;base64,' + data;
          tracks.push({ audio, startFrame: track.startFrame, endFrame: track.endFrame,
            startTime: track.startTime || 0, started: false });
        }
        player.setVideoItem(video);
        player.clear();
        // 选礼阶段只解析素材；实际赠送通过批次 ID 启动，连送复用同一个播放器。
        window.__giftPlayback = {
          setPresentation(fillViewport, edgeFadePercent = 25, horizontalEdgeFadePercent = edgeFadePercent, contentScale = 1) {
            // 业务侧按目标区域等比放大铺满；四边渐隐覆盖可见区域，保留素材原有透明度。
            // 横纵方向独立设置，大礼物只在上下渐隐，左右保留素材原有透明度。
            const verticalFade = Number.isFinite(edgeFadePercent) ? Math.max(0, Math.min(50, edgeFadePercent)) : 25;
            const horizontalFade = Number.isFinite(horizontalEdgeFadePercent) ? Math.max(0, Math.min(50, horizontalEdgeFadePercent)) : verticalFade;
            const edgeMask = (direction, fade) => fade > 0
              ? 'linear-gradient(to ' + direction + ', transparent 0%, white ' + fade + '%, white ' + (100 - fade) + '%, transparent 100%)'
              : 'linear-gradient(white, white)';
            const stage = document.getElementById('stage');
            const scale = Number.isFinite(contentScale) ? Math.max(1, Math.min(2, contentScale)) : 1;
            stage.style.setProperty('--gift-content-scale', String(scale));
            stage.style.setProperty('--gift-horizontal-mask', edgeMask('right', horizontalFade));
            stage.style.setProperty('--gift-vertical-mask', edgeMask('bottom', verticalFade));
            player.setContentMode(fillViewport ? 'AspectFill' : 'AspectFit');
          },
          play(id) {
            stopAudio();
            player.stopAnimation(true);
            playbackId = id;
            started = false;
            try {
              player.startAnimation();
            } catch {
              player.stopAnimation(true);
              report('invalid');
            }
          },
          stop() {
            playbackId = undefined;
            stopAudio();
            player.stopAnimation(true);
          }
        };
        // SVGAPlayer-Web 2.3.2 的解析回调早于位图解码完成。
        // 大素材需要等渲染器就绪再启动帧时钟，否则可能整段都没有画面。
        const prepareDeadline = Date.now() + 8000;
        function reportWhenPrepared() {
          if (loadFailed) {
            return;
          }
          if (player._renderer._prepared) {
            report('ready');
          } else if (Date.now() >= prepareDeadline) {
            report('unavailable');
          } else {
            setTimeout(reportWhenPrepared, 50);
          }
        }
        reportWhenPrepared();
      }, () => report('invalid'));
    } catch {
      report('unavailable');
    }
  </script>
</body>
</html>`;
}
