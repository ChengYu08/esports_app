import { NativeModule, registerWebModule, requireNativeModule } from "expo";

import type {
  CarrierAuthMethods,
  CarrierAuthModuleEvents,
  CarrierAuthResult,
  CarrierAuthTokens,
} from "./CarrierAuth.types";

export class CarrierAuthModule
  extends NativeModule<CarrierAuthModuleEvents>
  implements CarrierAuthMethods
{
  checkLoginAvailableAsync(_tokens: CarrierAuthTokens, _authSDKKey: string): Promise<boolean> {
    return Promise.resolve(false);
  }

  authorizeAsync(_tokens: CarrierAuthTokens, _authSDKKey: string): Promise<CarrierAuthResult> {
    return Promise.reject(new Error("原生一键登录仅支持 Android/iOS development build"));
  }

  cancelAsync(): Promise<void> {
    return Promise.resolve();
  }
}

registerWebModule(CarrierAuthModule, "CarrierAuth");
export default requireNativeModule<CarrierAuthModule>("CarrierAuth");
