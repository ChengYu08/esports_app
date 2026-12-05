/* global __dirname */
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..", "node_modules", "rn-newarch-svga-player");
const version = require(path.join(root, "package.json")).version;
if (version !== "1.1.16") {
  throw new Error(`请检查 SVGA 播放器 ${version} 后更新九宫格补丁`);
}
function patch(file, changes) {
  const full = path.join(root, file);
  let source = fs.readFileSync(full, "utf8");
  for (const [before, after] of changes) {
    if (source.includes(after)) {
      continue;
    }
    if (!source.includes(before)) {
      throw new Error(`SVGA 补丁未找到预期代码：${file}`);
    }
    source = source.replace(before, after);
  }
  fs.writeFileSync(full, source);
}
if (!fs.readFileSync(path.join(root, "SvgaPlayer.tsx"), "utf8").includes("'nineSlice' | 'fill'")) {
  patch("SvgaPlayer.tsx", [["align?: 'top' | 'bottom' | 'center';", "align?: 'top' | 'bottom' | 'center' | 'nineSlice';"]]);
  patch("SvgaPlayer.tsx", [["align?: 'top' | 'bottom' | 'center' | 'nineSlice';", "align?: 'top' | 'bottom' | 'center' | 'nineSlice' | 'fill';"]]);
}
if (!fs.readFileSync(path.join(root, "src/specs/SvgaPlayerNativeComponent.ts"), "utf8").includes("'nineSlice' | 'fill'")) {
  patch("src/specs/SvgaPlayerNativeComponent.ts", [["WithDefault<'top' | 'bottom' | 'center', 'center'>", "WithDefault<'top' | 'bottom' | 'center' | 'nineSlice', 'center'>"]]);
  patch("src/specs/SvgaPlayerNativeComponent.ts", [["WithDefault<'top' | 'bottom' | 'center' | 'nineSlice', 'center'>", "WithDefault<'top' | 'bottom' | 'center' | 'nineSlice' | 'fill', 'center'>"]]);
}
const methods = fs.readFileSync(path.join(__dirname, "svga-nine-slice-methods.inc"), "utf8");
const androidMethods = fs.readFileSync(path.join(__dirname, "svga-nine-slice-android.inc"), "utf8");
const androidSourceMethods = fs.readFileSync(path.join(__dirname, "svga-nine-slice-android-source.inc"), "utf8");
const androidFile = path.join(root, "android/src/main/java/com/svgaplayer/RNSvgaPlayer.kt");
let androidSource = fs.readFileSync(androidFile, "utf8");
const androidStart = androidSource.includes("  var sourceGeneration: Int = 0")
  ? androidSource.indexOf("  var sourceGeneration: Int = 0")
  : androidSource.indexOf("  var nineSliceEnabled: Boolean = false");
if (androidStart >= 0) {
  const androidEnd = androidSource.indexOf("  var currentState: String? = null", androidStart);
  if (androidEnd < 0) {
    throw new Error("SVGA Android 九宫格补丁结束位置未找到");
  }
  androidSource = androidSource.slice(0, androidStart) + androidMethods + androidSource.slice(androidEnd);
  fs.writeFileSync(androidFile, androidSource);
}
patch("android/src/main/java/com/svgaplayer/RNSvgaPlayer.kt", [
  ["import android.content.Context", "import android.content.Context\nimport android.graphics.Bitmap\nimport android.graphics.Canvas\nimport android.graphics.Color\nimport android.graphics.Paint\nimport android.graphics.Rect\nimport android.graphics.RectF\nimport kotlin.math.roundToInt\nimport com.opensource.svgaplayer.SVGADrawable"],
  ["  var currentState: String? = null", androidMethods + "  var currentState: String? = null"],
]);
patch("android/src/main/java/com/svgaplayer/RNSvgaPlayerManager.kt", [
  ["    view.clearsAfterDetached = clearsAfterStop", "    view.clearsAfterDetached = if (view.nineSliceEnabled) false else clearsAfterStop"],
]);
const managerFile = path.join(root, "android/src/main/java/com/svgaplayer/RNSvgaPlayerManager.kt");
let managerSource = fs.readFileSync(managerFile, "utf8");
const oldAlign = '    view.nineSliceEnabled = align == "nineSlice"\n    val scaleType = when (align) {';
const plainAlign = '    val scaleType = when (align) {';
const newAlign = '    val useNineSlice = align == "nineSlice"\n    if (view.nineSliceEnabled && !useNineSlice) {\n      view.stopAnimation(false)\n      view.setVideoItem(null)\n    }\n    view.nineSliceEnabled = useNineSlice\n    view.clearsAfterDetached = if (useNineSlice) false else view.clearsAfterStop\n    val scaleType = when (align) {';
if (!managerSource.includes(newAlign)) {
  const previous = managerSource.includes(oldAlign) ? oldAlign : plainAlign;
  if (!managerSource.includes(previous)) {
    throw new Error("SVGA Android 对齐设置未找到");
  }
  managerSource = managerSource.replace(previous, newAlign);
}
const sourceStart = managerSource.includes("  // 已解析的气泡素材按地址缓存")
  ? managerSource.indexOf("  // 已解析的气泡素材按地址缓存")
  : managerSource.indexOf('  @ReactProp(name = "source")');
const sourceEnd = managerSource.indexOf('  @ReactProp(name = "loops"', sourceStart);
if (sourceStart < 0 || sourceEnd < 0) {
  throw new Error("SVGA Android 素材加载流程未找到");
}
managerSource = managerSource.slice(0, sourceStart) + androidSourceMethods + managerSource.slice(sourceEnd);
fs.writeFileSync(managerFile, managerSource);
patch("ios/RCTSvgaPlayer.mm", [
  ["    SVGAVideoEntity * _currentVideoItem;", "    SVGAVideoEntity * _currentVideoItem;\n    UIView *_nineContainer;\n    NSMutableArray<CALayer *> *_nineLayers;\n    BOOL _nineSliceEnabled;"],
  ["    self.contentView = _svgaPlayer;", "    _nineContainer = [[UIView alloc] init];\n    _nineContainer.clipsToBounds = YES;\n    [_nineContainer addSubview:_svgaPlayer];\n    _nineLayers = [NSMutableArray array];\n    for (int i = 0; i < 9; i++) { CALayer *layer = [CALayer layer]; layer.hidden = YES; [_nineContainer.layer addSublayer:layer]; [_nineLayers addObject:layer]; }\n    self.contentView = _nineContainer;"],
  ["  _svgaPlayer.frame = self.bounds;\n}", "  _nineContainer.frame = self.bounds;\n  if (_nineSliceEnabled && _currentVideoItem.videoSize.width > 0 && _currentVideoItem.videoSize.height > 0) {\n    CGSize size = _currentVideoItem.videoSize;\n    CGFloat scale = MIN(1.0, 512.0 / MAX(size.width, size.height));\n    _svgaPlayer.frame = CGRectMake(-size.width * scale - 1, 0, size.width * scale, size.height * scale);\n    [self renderNineSliceFrame];\n  } else { _svgaPlayer.frame = self.bounds; }\n}"],
  ["    UIViewContentMode contentMode;\n\n    // 根据 align", "    UIViewContentMode contentMode;\n    _nineSliceEnabled = align == RNSvgaPlayerAlign::NineSlice;\n    for (CALayer *layer in _nineLayers) { layer.hidden = !_nineSliceEnabled; }\n    [self setNeedsLayout];\n\n    // 根据 align"],
  ["-(void) svgaPlayerDidAnimatedToFrame:(NSInteger)frame{", methods + "-(void) svgaPlayerDidAnimatedToFrame:(NSInteger)frame{\n    [self renderNineSliceFrame];"],
  ["    _currentVideoItem = nil;\n    _currentSource = nil;", "    _currentVideoItem = nil;\n    _currentSource = nil;\n    for (CALayer *layer in _nineLayers) { layer.contents = nil; }"],
]);
patch("ios/RCTSvgaPlayer.mm", [
  ["    BOOL _nineSliceEnabled;", "    BOOL _nineSliceEnabled;\n    NSUInteger _loadGeneration;"],
  ["    SVGAParser *parser = [[SVGAParser alloc] init];", "    _loadGeneration += 1;\n    SVGAParser *parser = [[SVGAParser alloc] init];"],
  ["- (void)cleanup\n{\n", "- (void)cleanup\n{\n    _loadGeneration += 1;\n"],
  ["    // 停止动画并清理所有资源\n    if (_svgaPlayer) {\n        [_svgaPlayer stopAnimation];", "    // 停止动画并清理所有资源\n    if (_svgaPlayer) {\n        _svgaPlayer.delegate = nil;\n        [_svgaPlayer stopAnimation];"],
  ["        // 注意：不设置 delegate = nil，这样动画完成事件仍能正常回调\n        // delegate 只在 finalCleanup (dealloc) 时设置为 nil", "        // 下次素材加载成功时重新设置 delegate。"],
]);
const iosFile = path.join(root, "ios/RCTSvgaPlayer.mm");
let iosSource = fs.readFileSync(iosFile, "utf8");
const iosLoadMethods = [
  ["- (void)loadSVGAFromURL:", "- (void)loadSVGAFromFileURL:"],
  ["- (void)loadSVGAFromFileURL:", "- (void)loadSVGAFromBundle:"],
  ["- (void)loadSVGAFromBundle:", "// Command methods"],
];
for (const [startMarker, endMarker] of iosLoadMethods) {
  const start = iosSource.indexOf(startMarker);
  const end = iosSource.indexOf(endMarker, start + startMarker.length);
  if (start < 0 || end < 0) {
    throw new Error(`SVGA 异步加载方法未找到：${startMarker}`);
  }
  let method = iosSource.slice(start, end);
  if (!method.includes("NSUInteger loadGeneration = _loadGeneration;")) {
    const dispatch = "dispatch_async(dispatch_get_main_queue(), ^{";
    if (!method.includes(dispatch)) {
      throw new Error(`SVGA 异步加载回调未找到：${startMarker}`);
    }
    method = method.replace("\n{\n", "\n{\n    NSUInteger loadGeneration = _loadGeneration;\n");
    method = method.replaceAll(dispatch, dispatch + "\n            if (self->_loadGeneration != loadGeneration) { return; }");
    iosSource = iosSource.slice(0, start) + method + iosSource.slice(end);
  }
}
const itemAssignment = "[self->_svgaPlayer setVideoItem:videoItem];";
const itemAssignmentPatched = itemAssignment + "\n                [self setNeedsLayout];\n                [self layoutIfNeeded];";
if (!iosSource.includes(itemAssignmentPatched)) {
  if (!iosSource.includes(itemAssignment)) {
    throw new Error("SVGA 播放器加载流程已变更");
  }
  iosSource = iosSource.replaceAll(itemAssignment, itemAssignmentPatched);
}
const nineStart = iosSource.indexOf("// 将同一 SVGA 帧切成九块");
const nineEnd = iosSource.indexOf("-(void) svgaPlayerDidAnimatedToFrame:", nineStart);
if (nineStart >= 0 && nineEnd > nineStart) {
  iosSource = iosSource.slice(0, nineStart) + methods + iosSource.slice(nineEnd);
}
fs.writeFileSync(iosFile, iosSource);
patch("android/src/main/java/com/svgaplayer/RNSvgaPlayerManager.kt", [["      \"center\" -> ImageView.ScaleType.FIT_CENTER", "      \"fill\" -> ImageView.ScaleType.FIT_XY\n      \"center\" -> ImageView.ScaleType.FIT_CENTER"]]);
patch("ios/RCTSvgaPlayer.mm", [["    } else if (align == RNSvgaPlayerAlign::Bottom) {\n        contentMode = UIViewContentModeBottom;", "    } else if (align == RNSvgaPlayerAlign::Bottom) {\n        contentMode = UIViewContentModeBottom;\n    } else if (align == RNSvgaPlayerAlign::Fill) {\n        contentMode = UIViewContentModeScaleToFill;"]]);
console.log("已应用 iOS 和 Android SVGA 动态九宫格补丁。");
