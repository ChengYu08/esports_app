/* global __dirname */
const fs = require("node:fs");
const path = require("node:path");

// SDK 57 的启动链接可能在导航容器挂载前更新状态，提交后再通知未处理链接。
const packageDir = path.join(__dirname, "..", "node_modules", "expo-router");
const version = require(path.join(packageDir, "package.json")).version;
if (version !== "57.0.22") {
  throw new Error(`请检查 Expo Router ${version} 的启动链接问题后更新补丁。`);
}
const file = path.join(packageDir, "build", "fork", "useLinking.native.js");
let source = fs.readFileSync(file, "utf8");
const marker = "const initialLinkMounted = (0, react_1.useRef)(false);";
if (!source.includes(marker)) {
  const hook = "    const independent = (0, native_1.useNavigationIndependentTree)();";
  const original = "                            onUnhandledLinking((0, extractPathFromURL_1.extractExpoPathFromURL)(prefixes, url));";
  if (!source.includes(hook) || !source.includes(original)) {
    throw new Error("Expo Router 启动链接源码与预期不一致，无法应用补丁。");
  }
  source = source.replace(hook, `${hook}
    ${marker}
    const pendingInitialLink = (0, react_1.useRef)(null);
    (0, react_1.useEffect)(() => {
        initialLinkMounted.current = true;
        if (pendingInitialLink.current !== null) {
            const pending = pendingInitialLink.current;
            pendingInitialLink.current = null;
            onUnhandledLinking(pending);
        }
        return () => { initialLinkMounted.current = false; };
    }, [onUnhandledLinking]);`);
  source = source.replace(original, `                            const path = (0, extractPathFromURL_1.extractExpoPathFromURL)(prefixes, url);
                            if (initialLinkMounted.current) {
                                onUnhandledLinking(path);
                            } else {
                                pendingInitialLink.current = path;
                            }`);
  fs.writeFileSync(file, source);
  console.log("已应用 Expo Router 启动链接挂载时序补丁。");
}
