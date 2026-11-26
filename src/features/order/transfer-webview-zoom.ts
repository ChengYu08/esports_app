/** 俱乐部后台按桌面宽度布局，初次显示适配屏宽并允许继续缩放。 */
export const CLUB_ADMIN_ZOOM_SCRIPT = `
(function () {
  var viewport = document.querySelector('meta[name="viewport"]');
  if (!viewport) {
    viewport = document.createElement('meta');
    viewport.name = 'viewport';
    document.head.appendChild(viewport);
  }
  var screenWidth = window.screen && window.screen.width;
  var initialScale = screenWidth > 0 ? Math.min(1, Math.max(0.1, screenWidth / 1280)) : 0.3;
  viewport.setAttribute('content', 'width=1280, initial-scale=' + initialScale + ', minimum-scale=0.1, maximum-scale=5, user-scalable=yes');
})();
true;
`;
