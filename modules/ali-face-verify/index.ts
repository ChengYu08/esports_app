// Re-export the native module. On web, it resolves to AliFaceVerifyModule.web.ts;
// on native platforms to AliFaceVerifyModule.ts.
export { default } from './src/AliFaceVerifyModule';
export * from './src/AliFaceVerify.Types';
