import { NativeModule, requireOptionalNativeModule } from "expo";

import type {
  CarrierAuthMethods,
  CarrierAuthModuleEvents,
  CarrierAuthResult,
  CarrierAuthTokens,
} from "./CarrierAuth.types";

export declare class CarrierAuthModule
  extends NativeModule<CarrierAuthModuleEvents>
  implements CarrierAuthMethods
{
  checkLoginAvailableAsync(tokens: CarrierAuthTokens, authSDKKey: string): Promise<boolean>;
  authorizeAsync(tokens: CarrierAuthTokens, authSDKKey: string): Promise<CarrierAuthResult>;
  cancelAsync(): Promise<void>;
}

// Expo Go 未包含本地原生模块，允许登录页继续展示其它登录方式。
export default requireOptionalNativeModule<CarrierAuthModule>("CarrierAuth");
