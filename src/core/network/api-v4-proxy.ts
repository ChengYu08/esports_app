import * as Crypto from "expo-crypto";
import { Platform } from "react-native";
import { chacha20poly1305 } from "@noble/ciphers/chacha.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { utf8ToBytes } from "@noble/hashes/utils.js";

import { env } from "@/core/config/env";

const BASE64_URL_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const ENVELOPE_KEYS = [
  "protocol",
  "keyId",
  "requestId",
  "timestamp",
  "salt",
  "nonce",
  "ciphertext",
  "tag",
] as const;
const REQUEST_PATH_WORDS = [
  "amber",
  "birch",
  "cobalt",
  "dawn",
  "ember",
  "frost",
  "grove",
  "harbor",
  "indigo",
  "jade",
  "maple",
  "nova",
  "olive",
  "pixel",
  "river",
  "solar",
  "tulip",
  "velvet",
  "willow",
  "zephyr",
] as const;

export type ApiV4Service = "api_auth" | "api_base" | "oss_base";

export type ApiV4Request = {
  service: ApiV4Service;
  path: string;
  verb: string;
  query?: Record<string, unknown>;
  headers?: Record<string, string>;
  body?: unknown;
  meta?: Record<string, unknown>;
  /** 保留已签名查询串的原始编码，供上游签名算法校验。 */
  preserveQueryEncoding?: boolean;
};

export type ApiV4Response<T = unknown> = {
  status: number;
  data: T;
};

export class ApiV4ProxyError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "ApiV4ProxyError";
  }
}

type V4Envelope = {
  protocol: "v4";
  keyId: string;
  requestId: string;
  timestamp: number;
  salt: string;
  nonce: string;
  ciphertext: string;
  tag: string;
};

type V4Result = {
  status?: number;
  code?: unknown;
  message?: unknown;
  result?: unknown;
  requestId?: unknown;
  success?: unknown;
  extensions?: unknown;
};

function encodeBase64Url(value: Uint8Array): string {
  let output = "";
  for (let index = 0; index < value.length; index += 3) {
    const first = value[index];
    const second = value[index + 1];
    const third = value[index + 2];
    const block = (first << 16) | ((second ?? 0) << 8) | (third ?? 0);

    output += BASE64_URL_ALPHABET[(block >> 18) & 63];
    output += BASE64_URL_ALPHABET[(block >> 12) & 63];
    if (second !== undefined) {
      output += BASE64_URL_ALPHABET[(block >> 6) & 63];
    }
    if (third !== undefined) {
      output += BASE64_URL_ALPHABET[block & 63];
    }
  }
  return output;
}

function decodeBase64Url(value: string, expectedLength?: number): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value) || value.length % 4 === 1) {
    throw new Error("V4 响应编码无效");
  }

  const decoded: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const character of value) {
    const digit = BASE64_URL_ALPHABET.indexOf(character);
    if (digit < 0) {
      throw new Error("V4 响应编码无效");
    }
    buffer = (buffer << 6) | digit;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      decoded.push((buffer >> bits) & 255);
    }
  }

  const result = Uint8Array.from(decoded);
  if (
    encodeBase64Url(result) !== value ||
    (expectedLength !== undefined && result.length !== expectedLength)
  ) {
    throw new Error("V4 响应编码无效");
  }
  return result;
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(
    parts.reduce((total, part) => total + part.length, 0),
  );
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

function getProxyConfig() {
  const keyId = env.apiV4ProxyKeyId;
  const secret = env.apiV4ProxyKeySecret;
  const baseUrl = env.apiV4ProxyBaseUrl;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(keyId)) {
    throw new ApiV4ProxyError("V4 中转 keyId 未配置或格式无效", 0, "PROXY_CONFIG");
  }
  if (utf8ToBytes(secret).length < 32) {
    throw new ApiV4ProxyError("V4 中转密钥未配置或长度不足 32 字节", 0, "PROXY_CONFIG");
  }

  let parsedBaseUrl: URL;
  try {
    parsedBaseUrl = new URL(baseUrl);
  } catch {
    throw new ApiV4ProxyError("V4 中转服务域名未配置或格式无效", 0, "PROXY_CONFIG");
  }
  if (
    (parsedBaseUrl.protocol !== "https:" &&
      !(
        parsedBaseUrl.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(parsedBaseUrl.hostname)
      )) ||
    parsedBaseUrl.username !== "" ||
    parsedBaseUrl.password !== "" ||
    parsedBaseUrl.search !== "" ||
    parsedBaseUrl.hash !== ""
  ) {
    throw new ApiV4ProxyError("V4 中转服务必须使用有效的 HTTPS 域名", 0, "PROXY_CONFIG");
  }

  return {
    keyId,
    secret,
    endpoint: `${parsedBaseUrl.origin}/api/v4`,
  };
}

function getRequestEndpoint(baseEndpoint: string, requestId: string): string {
  const firstWordIndex = requestId.charCodeAt(0) % REQUEST_PATH_WORDS.length;
  const secondWordIndex = requestId.charCodeAt(1) % REQUEST_PATH_WORDS.length;
  const wordPair = `${REQUEST_PATH_WORDS[firstWordIndex]}-${REQUEST_PATH_WORDS[secondWordIndex]}`;
  return `${baseEndpoint}/${wordPair}-${requestId}`;
}

function associatedData(envelope: V4Envelope): Uint8Array {
  return utf8ToBytes(
    JSON.stringify([
      envelope.protocol,
      envelope.keyId,
      envelope.requestId,
      envelope.timestamp,
      envelope.salt,
      envelope.nonce,
    ]),
  );
}

function deriveKey(
  secret: string,
  salt: Uint8Array,
  purpose: "request" | "response",
  keyId: string,
): Uint8Array {
  return hkdf(
    sha256,
    utf8ToBytes(secret),
    salt,
    utf8ToBytes(`proxy-v4/${purpose}/${keyId}`),
    32,
  );
}

function isEnvelope(value: unknown): value is V4Envelope {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    Object.keys(candidate).length === ENVELOPE_KEYS.length &&
    ENVELOPE_KEYS.every((key) => Object.hasOwn(candidate, key)) &&
    candidate.protocol === "v4" &&
    typeof candidate.keyId === "string" &&
    /^[A-Za-z0-9_-]{1,64}$/.test(candidate.keyId) &&
    typeof candidate.requestId === "string" &&
    /^[A-Za-z0-9_-]{8,128}$/.test(candidate.requestId) &&
    typeof candidate.timestamp === "number" &&
    Number.isSafeInteger(candidate.timestamp) &&
    typeof candidate.salt === "string" &&
    typeof candidate.nonce === "string" &&
    typeof candidate.ciphertext === "string" &&
    typeof candidate.tag === "string"
  );
}

export async function encryptApiV4Envelope(
  value: unknown,
  purpose: "request" | "response",
  options: {
    requestId?: string;
    keyId?: string;
    timestamp?: number;
  } = {},
): Promise<V4Envelope> {
  const config = getProxyConfig();
  const random = await Crypto.getRandomBytesAsync(60);
  const requestId = options.requestId ?? encodeBase64Url(random.subarray(44));
  const timestamp = options.timestamp ?? Date.now();
  const keyId = options.keyId ?? config.keyId;

  if (
    !/^[A-Za-z0-9_-]{8,128}$/.test(requestId) ||
    !/^[A-Za-z0-9_-]{1,64}$/.test(keyId) ||
    !Number.isSafeInteger(timestamp)
  ) {
    throw new Error("V4 请求信封字段无效");
  }

  const salt = random.subarray(0, 32);
  const nonce = random.subarray(32, 44);
  const envelope: V4Envelope = {
    protocol: "v4",
    keyId,
    requestId,
    timestamp,
    salt: encodeBase64Url(salt),
    nonce: encodeBase64Url(nonce),
    ciphertext: "",
    tag: "",
  };
  const cipher = chacha20poly1305(
    deriveKey(config.secret, salt, purpose, keyId),
    nonce,
    associatedData(envelope),
  );
  const sealed = cipher.encrypt(utf8ToBytes(JSON.stringify(value)));
  envelope.ciphertext = encodeBase64Url(sealed.subarray(0, sealed.length - 16));
  envelope.tag = encodeBase64Url(sealed.subarray(sealed.length - 16));
  return envelope;
}

export async function decryptApiV4Envelope(
  value: V4Envelope,
  purpose: "request" | "response",
): Promise<unknown> {
  const config = getProxyConfig();
  if (!isEnvelope(value)) {
    throw new Error("V4 响应信封格式无效");
  }
  const salt = decodeBase64Url(value.salt, 32);
  const nonce = decodeBase64Url(value.nonce, 12);
  const ciphertext = decodeBase64Url(value.ciphertext);
  const tag = decodeBase64Url(value.tag, 16);
  const key = deriveKey(config.secret, salt, purpose, value.keyId);
  const plaintext = chacha20poly1305(key, nonce, associatedData(value)).decrypt(
    concatBytes(ciphertext, tag),
  );
  return JSON.parse(new TextDecoder().decode(plaintext)) as unknown;
}

function appendQueryValue(
  query: Record<string, unknown>,
  key: string,
  value: string,
) {
  if (!Object.hasOwn(query, key)) {
    query[key] = value;
    return;
  }
  const current = query[key];
  if (Array.isArray(current)) {
    current.push(value);
    return;
  }
  query[key] = [current, value];
}

function splitPathAndQuery(
  input: string,
  query: Record<string, unknown> | undefined,
  preserveQueryEncoding: boolean,
) {
  if (!input.startsWith("/") || input.startsWith("//") || input.includes("#")) {
    throw new Error("V4 接口路径格式无效");
  }
  const queryIndex = input.indexOf("?");
  const path = queryIndex === -1 ? input : input.slice(0, queryIndex);
  if (path.includes("..") || path.includes("\\")) {
    throw new Error("V4 接口路径格式无效");
  }

  if (preserveQueryEncoding) {
    return { path: input, query: { ...(query ?? {}) } };
  }

  const combinedQuery: Record<string, unknown> = { ...(query ?? {}) };
  if (queryIndex !== -1) {
    const params = new URLSearchParams(input.slice(queryIndex + 1));
    params.forEach((value, key) => appendQueryValue(combinedQuery, key, value));
  }
  return { path, query: combinedQuery };
}

function restoreUpstreamResponse(value: unknown, service: ApiV4Service): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return value;
  }
  const result = value as V4Result;
  // 业务网关有时将完整业务回包放在 result 中，保留其业务状态和请求 ID。
  const business = result.result;
  if (
    service === "api_base" && result.code === 200 && result.success === true &&
    business && typeof business === "object" &&
    "code" in business && typeof business.code === "string" &&
    "success" in business && typeof business.success === "boolean"
  ) {
    return business;
  }
  const extensions =
    result.extensions &&
    typeof result.extensions === "object" &&
    !Array.isArray(result.extensions)
      ? (result.extensions as Record<string, unknown>)
      : {};
  const restored: Record<string, unknown> = { ...extensions };
  if (result.code !== undefined) {
    restored.code = result.code;
  }
  if (result.message !== undefined) {
    restored.msg = result.message;
    restored.message = result.message;
  }
  if (Object.hasOwn(result, "result")) {
    restored.data = result.result;
  }
  if (result.success !== undefined) {
    restored.success = result.success;
  }
  if (typeof result.requestId === "string") {
    restored.reqId = result.requestId;
    restored.requestId = result.requestId;
  }
  return restored;
}

function readProtocolError(value: unknown): ApiV4ProxyError | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const payload = value as Record<string, unknown>;
  if (payload.protocol !== "v4") {
    return null;
  }
  return new ApiV4ProxyError(
    typeof payload.message === "string" ? payload.message : "V4 中转请求失败",
    typeof payload.status === "number" ? payload.status : 400,
    typeof payload.code === "string" ? payload.code : undefined,
  );
}

export async function requestApiV4(
  request: ApiV4Request,
  options: { timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<ApiV4Response> {
  const config = getProxyConfig();
  const { path, query } = splitPathAndQuery(
    request.path,
    request.query,
    request.preserveQueryEncoding ?? false,
  );
  const verb = request.verb.toUpperCase();
  if (!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(verb)) {
    throw new Error(`V4 不支持 ${verb} 请求`);
  }

  const payload: Record<string, unknown> = {
    service: request.service,
    path,
    verb,
    query,
    headers: request.headers ?? {},
    meta: request.meta ?? {},
  };
  if (request.body !== undefined) {
    payload.body = request.body;
  }

  const envelope = await encryptApiV4Envelope(payload, "request");
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? 15_000,
  );
  const onAbort = () => controller.abort();
  if (options.signal?.aborted) {
    controller.abort();
  } else {
    options.signal?.addEventListener("abort", onAbort, { once: true });
  }

  try {
    const endpoint = getRequestEndpoint(config.endpoint, envelope.requestId);
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        // 外层平台仅用于中转响应替换，内部业务平台标识保持原值。
        platform: Platform.OS,
      },
      body: JSON.stringify(envelope),
      signal: controller.signal,
    });
    const responseText = await response.text();
    if (response.status === 205 && responseText === "") {
      return { status: response.status, data: null };
    }

    let wire: unknown;
    try {
      wire = JSON.parse(responseText) as unknown;
    } catch {
      throw new ApiV4ProxyError("V4 中转响应无法解析", response.status);
    }

    if (!isEnvelope(wire)) {
      const protocolError = readProtocolError(wire);
      if (protocolError) {
        return { status: response.status, data: wire };
      }
      if (response.status < 200 || response.status >= 300) {
        return { status: response.status, data: wire };
      }
      throw new ApiV4ProxyError("V4 中转响应格式无效", response.status);
    }
    if (wire.requestId !== envelope.requestId) {
      throw new ApiV4ProxyError("V4 中转响应请求标识不匹配", response.status);
    }

    const decoded = await decryptApiV4Envelope(wire, "response");
    return {
      status: response.status,
      data: restoreUpstreamResponse(decoded, request.service),
    };
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", onAbort);
  }
}

export function createSsoApiV4Transport() {
  return async (request: {
    path: string;
    method: string;
    headers: Record<string, string>;
    data?: unknown;
    meta?: Record<string, unknown>;
    signal?: AbortSignal;
    timeoutMs?: number;
  }): Promise<ApiV4Response> => {
    const response = await requestApiV4(
      {
        service: "api_auth",
        path: request.path,
        verb: request.method,
        headers: request.headers,
        body: request.data,
        meta: request.meta,
      },
      { signal: request.signal, timeoutMs: request.timeoutMs },
    );
    if (
      request.path === "/api/auth/oauth2/token" &&
      response.status >= 200 &&
      response.status < 300 &&
      response.data &&
      typeof response.data === "object" &&
      !Array.isArray(response.data)
    ) {
      const body = response.data as Record<string, unknown>;
      const token = body.data;
      if (
        body.success !== false &&
        token &&
        typeof token === "object" &&
        !Array.isArray(token) &&
        typeof (token as Record<string, unknown>).access_token === "string"
      ) {
        // OAuth 上游直接返回 token；V4 将其放在 result，解包后成为 data。
        return { status: response.status, data: token };
      }
    }
    return response;
  };
}

export const ssoApiV4Transport = createSsoApiV4Transport();
