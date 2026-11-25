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
    const report = (state) => window.ReactNativeWebView.postMessage(state);
    try {
      const player = new SVGA.Player('#stage');
      player.loops = 1;
      player.setContentMode('AspectFit');
      player.onFinished(() => report('finished'));
      let started = false;
      player.onFrame(() => {
        if (!started) {
          started = true;
          report('started');
        }
      });
      new SVGA.Parser().load('data:application/octet-stream;base64,' + ${JSON.stringify(base64)}, (video) => {
        player.setVideoItem(video);
        player.startAnimation();
      }, () => report('unavailable'));
    } catch {
      report('unavailable');
    }
  </script>
</body>
</html>`;
}
