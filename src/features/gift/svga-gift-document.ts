import player from "../../../assets/gift/svga-player-web.json";

const MAX_PLAYBACK_SECONDS = 5;

// 在隔离的 WebView 中运行随包分发的 SVGAPlayer-Web，仅接收已下载的素材数据。
export function createSvgaGiftDocument(base64: string) {
  return `<!doctype html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; media-src data:; connect-src data:">
  <style>
    html, body, #stage { width: 100%; height: 100%; margin: 0; overflow: hidden; background: transparent; }
    #stage {
      --gift-edge-mask: linear-gradient(to right, transparent 0%, white 25%, white 75%, transparent 100%),
        linear-gradient(to bottom, transparent 0%, white 25%, white 75%, transparent 100%);
      --gift-mask-size: min(100vw, calc(100vh * var(--gift-aspect))) min(100vh, calc(100vw / var(--gift-aspect)));
      -webkit-mask-image: var(--gift-edge-mask);
      mask-image: var(--gift-edge-mask);
      -webkit-mask-composite: source-in;
      mask-composite: intersect;
      -webkit-mask-position: center;
      mask-position: center;
      -webkit-mask-repeat: no-repeat;
      mask-repeat: no-repeat;
      -webkit-mask-size: var(--gift-mask-size, 100% 100%);
      mask-size: var(--gift-mask-size, 100% 100%);
    }
  </style>
</head>
<body>
  <div id="stage"></div>
  <script>${player.source}</script>
  <script>
    const report = (type, id) => window.ReactNativeWebView.postMessage(JSON.stringify({ type, id }));
    try {
      const player = new SVGA.Player('#stage');
      player.loops = 1;
      player.setContentMode('AspectFit');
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
      new SVGA.Parser().load('data:application/octet-stream;base64,' + ${JSON.stringify(base64)}, (video) => {
        // 遮罩跟随等比适配后的素材边界，竖版素材两侧留白不参与渐隐。
        const { width, height } = video.videoSize || {};
        const aspect = width / height;
        if (Number.isFinite(aspect) && aspect > 0) {
          document.getElementById('stage').style.setProperty('--gift-aspect', String(aspect));
        }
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
          play(id) {
            stopAudio();
            player.stopAnimation(true);
            playbackId = id;
            started = false;
            player.startAnimation();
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
