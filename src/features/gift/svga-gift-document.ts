import player from "../../../assets/gift/svga-player-web.json";

// 在隔离的 WebView 中运行随包分发的 SVGAPlayer-Web，仅接收已下载的素材数据。
export function createSvgaGiftDocument(base64: string) {
  return `<!doctype html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; connect-src data:">
  <style>html, body, #stage { width: 100%; height: 100%; margin: 0; overflow: hidden; background: transparent; }</style>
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
      player.onFinished(() => {
        if (playbackId) {
          const id = playbackId;
          playbackId = undefined;
          report('finished', id);
        }
      });
      player.onFrame(() => {
        if (playbackId && !started) {
          started = true;
          report('started', playbackId);
        }
      });
      new SVGA.Parser().load('data:application/octet-stream;base64,' + ${JSON.stringify(base64)}, (video) => {
        player.setVideoItem(video);
        player.clear();
        // 选礼阶段只解析素材；实际赠送通过批次 ID 启动，连送复用同一个播放器。
        window.__giftPlayback = {
          play(id) {
            player.stopAnimation(true);
            playbackId = id;
            started = false;
            player.startAnimation();
          },
          stop() {
            playbackId = undefined;
            player.stopAnimation(true);
          }
        };
        report('ready');
      }, () => report('unavailable'));
    } catch {
      report('unavailable');
    }
  </script>
</body>
</html>`;
}
