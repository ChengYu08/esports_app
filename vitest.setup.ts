// RN 全局量在 node 测试环境不存在；expo-modules-core 等库的模块级判断（如日志开关）
// 依赖 __DEV__，缺失会导致引入原生模块封装的组件在单测里直接抛 ReferenceError。
(globalThis as { __DEV__?: boolean }).__DEV__ = true;
