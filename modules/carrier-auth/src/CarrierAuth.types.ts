export type CarrierAuthState =
  | "checking"
  | "available"
  | "authorizing"
  | "cancelled"
  | "unavailable";

export type CarrierAuthStateChange = { state: CarrierAuthState };

export type CarrierAuthModuleEvents = {
  onStateChange: (event: CarrierAuthStateChange) => void;
};

export type CarrierAuthTokens = {
  jwtToken: string;
  accessToken: string;
};

export type CarrierAuthResult = {
  spToken: string;
  phone?: string;
};

export interface CarrierAuthMethods {
  checkLoginAvailableAsync(tokens: CarrierAuthTokens, authSDKKey: string): Promise<boolean>;
  authorizeAsync(tokens: CarrierAuthTokens, authSDKKey: string): Promise<CarrierAuthResult>;
  cancelAsync(): Promise<void>;
}
