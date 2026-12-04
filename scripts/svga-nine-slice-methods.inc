// 将同一 SVGA 帧切成九块，保留四角尺寸。
- (void)renderNineSliceFrame
{
    if (!_nineSliceEnabled || !_currentVideoItem || _svgaPlayer.bounds.size.width <= 0 || _svgaPlayer.bounds.size.height <= 0) return;
    UIGraphicsBeginImageContextWithOptions(_svgaPlayer.bounds.size, NO, 1.0);
    CGContextRef context = UIGraphicsGetCurrentContext();
    if (!context) { UIGraphicsEndImageContext(); return; }
    [_svgaPlayer.layer renderInContext:context];
    UIImage *image = UIGraphicsGetImageFromCurrentImageContext();
    UIGraphicsEndImageContext();
    if (!image.CGImage) return;
    CGFloat w = _nineContainer.bounds.size.width, h = _nineContainer.bounds.size.height;
    CGFloat sx = MIN(1.0, w / 56.0), sy = MIN(1.0, h / 48.0);
    CGFloat xs[] = {0, 29 * sx, w - 27 * sx, w};
    CGFloat ys[] = {0, 25 * sy, h - 23 * sy, h};
    CGFloat px[] = {0, .41, .62, 1}, py[] = {0, .42, .625, 1};
    [CATransaction begin];
    [CATransaction setDisableActions:YES];
    for (int row = 0; row < 3; row++) {
        for (int col = 0; col < 3; col++) {
            CALayer *layer = _nineLayers[row * 3 + col];
            layer.frame = CGRectMake(xs[col], ys[row], MAX(0, xs[col + 1] - xs[col]), MAX(0, ys[row + 1] - ys[row]));
            layer.contentsRect = CGRectMake(px[col], py[row], px[col + 1] - px[col], py[row + 1] - py[row]);
            layer.contents = (__bridge id)image.CGImage;
            layer.hidden = NO;
        }
    }
    [CATransaction commit];
}

