import AsyncStorage from '@react-native-async-storage/async-storage';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

import { env } from '@/core/config/env';
import { logger } from '@/core/logging/logger';

const DIAGNOSTIC_KEY = 'esports.rongcloud.diagnostic';
let started = false;

export function credentialSummary(value: string) {
  return {
    length: value.length,
    sha256: bytesToHex(sha256(utf8ToBytes(value))),
    hasWhitespace: /\s/.test(value),
    isRedacted: value === '[REDACTED]',
  };
}

/** 开发版单次对照：保存指纹，绝不保存登录凭证或融云凭证原文。 */
export async function diagnoseRongCloudCredential(
  accessToken: string,
  imToken: string,
) {
  if (!__DEV__ || started) {
    return;
  }
  started = true;
  const summary = credentialSummary(imToken);
  const result: Record<string, string | number | boolean> = {
    checkedAt: new Date().toISOString(),
    environment: env.environment,
    proxyBaseUrl: env.apiV4ProxyBaseUrl,
    upstreamBaseUrl: env.apiBaseUrl,
    appKeySha256: credentialSummary(env.rongCloudAppKey).sha256,
    credentialLength: summary.length,
    credentialSha256: summary.sha256,
    credentialHasWhitespace: summary.hasWhitespace,
    credentialIsRedacted: summary.isRedacted,
    comparison: 'pending',
  };
  logger.info('rong_diagnostic.started', result);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    // 与 apiClient 保持相同请求头，仅跳过 v4 中转，不影响实际连接使用的凭证。
    const response = await fetch(
      `${env.apiBaseUrl.replace(/\/$/, '')}/client/v1/im/token`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Referer: env.referer,
          PZPlatform: env.ssoClientAppId,
          token: accessToken,
        },
        signal: controller.signal,
      },
    );
    result.directStatus = response.status;
    const body: unknown = await response.json();
    const payload = body as { code?: unknown; data?: { token?: unknown } } | null;
    const direct = payload?.data?.token;
    if (response.ok && payload?.code === 'SUCCESS' && typeof direct === 'string' && direct) {
      const directSummary = credentialSummary(direct);
      result.directLength = directSummary.length;
      result.directSha256 = directSummary.sha256;
      result.comparison = direct === imToken ? 'identical' : 'different';
    } else {
      result.comparison = 'direct-response-unavailable';
    }
  } catch (error) {
    result.comparison = 'direct-request-failed';
    result.errorName = error instanceof Error ? error.name : 'UnknownError';
  } finally {
    clearTimeout(timeout);
  }
  // 不同请求可能签发不同凭证，只有 identical 能直接排除本次 v4 字符变化。
  logger.info('rong_diagnostic.result', result);
  await AsyncStorage.setItem(DIAGNOSTIC_KEY, JSON.stringify(result)).catch(() => {
    logger.warn('rong_diagnostic.persist_failed');
  });
}
