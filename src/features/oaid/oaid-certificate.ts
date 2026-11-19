import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { logger } from '@/core/logging/logger';
import { apiClient } from '@/core/network/api-client';
import ExpoAppToolkit from '../../../modules/expo-app-toolkit';

const CERT_QUERY_PATH = '/client/v1/oaidCert/public/query';

type ApiResponse<T> = {
  code?: string;
  data?: T | null;
  info?: string;
  success?: boolean;
};

type OaidCertificateUpdate = {
  applicationId: string;
  certVersion: number;
  downloadUrl: string;
  md5: string;
  fileName: string;
  expiresAt: string;
};

let updateCheck: Promise<void> | null = null;
let statusListenerRegistered = false;

function debugLog(message: string, context?: Record<string, string | number | boolean>) {
  logger.debug(message, context);
}

/** 隐私同意后检查 OAID 证书；新证书保存后在下次冷启动时使用。 */
export function checkOaidCertificateUpdate(): Promise<void> {
  if (Platform.OS !== 'android' || !ExpoAppToolkit || updateCheck) {
    return updateCheck ?? Promise.resolve();
  }

  updateCheck = (async () => {
    try {
      if (!statusListenerRegistered) {
        ExpoAppToolkit.addListener('onOaidCertificateStatus', (status) => {
          debugLog('oaid.certificate_initialization', status);
        });
        statusListenerRegistered = true;
      }
      const state = ExpoAppToolkit.getOaidCertificateState();
      if (!state.applicationId) {
        debugLog('oaid.certificate_check_skipped', { reason: 'missing_application_id' });
        return;
      }
      debugLog('oaid.certificate_check_start', {
        assetsCertVersion: state.assetsCertVersion,
        localCertVersion: state.localCertVersion,
      });
      if (state.initializationStatus) {
        debugLog('oaid.certificate_initialization', {
          status: state.initializationStatus,
          source: state.initializationSource,
          version: state.initializationVersion,
          reason: state.initializationReason,
          cleared: state.certificateCleared,
        });
      }
      const response = await apiClient<ApiResponse<OaidCertificateUpdate>>(CERT_QUERY_PATH, {
        method: 'POST',
        body: {
          applicationId: state.applicationId,
        },
        timeoutMs: 15_000,
        skipAuthSideEffects: true,
      });
      if (response?.success !== true || response.code !== 'SUCCESS') {
        debugLog('oaid.certificate_check_failed', { reason: 'invalid_response' });
        return;
      }
      // 服务端配置了 non_null，空数据可能省略 data 字段。
      if (response.data == null) {
        const cleared = await ExpoAppToolkit.clearOaidCertificate(state.storedCertVersion, state.storedCertMd5);
        debugLog('oaid.certificate_clear_result', { cleared });
        debugLog('oaid.certificate_update_unavailable');
        return;
      }
      const certificate = response.data;
      if (!certificate || certificate.applicationId !== state.applicationId ||
          !Number.isInteger(certificate.certVersion) || !certificate.downloadUrl ||
          !/^[a-f\d]{32}$/i.test(certificate.md5) || !certificate.fileName) {
        debugLog('oaid.certificate_check_failed', { reason: 'invalid_certificate' });
        return;
      }
      const current = ExpoAppToolkit.getOaidCertificateState();
      if (certificate.certVersion <= Math.max(current.assetsCertVersion, current.localCertVersion)) {
        debugLog('oaid.certificate_update_skipped', { reason: 'version_not_newer' });
        return;
      }
      if (certificate.certVersion === current.failedCertVersion &&
          certificate.md5.toLowerCase() === current.failedCertMd5.toLowerCase()) {
        debugLog('oaid.certificate_update_skipped', { reason: 'previous_initialization_failed' });
        return;
      }
      debugLog('oaid.certificate_update_available', { certVersion: certificate.certVersion });
      const temporary = new File(Paths.cache, `oaid-cert-${Date.now()}.tmp`);
      try {
        const downloaded = await File.downloadFileAsync(certificate.downloadUrl, temporary);
        const actualMd5 = await ExpoAppToolkit.md5File(downloaded.uri);
        if (actualMd5.toLowerCase() !== certificate.md5.toLowerCase()) {
          debugLog('oaid.certificate_install_failed', { reason: 'md5_mismatch' });
          return;
        }
        const installed = await ExpoAppToolkit.installOaidCertificate(
          certificate.applicationId,
          certificate.certVersion,
          downloaded.uri,
          certificate.md5,
          certificate.fileName,
        );
        debugLog('oaid.certificate_install_result', { certVersion: certificate.certVersion, installed });
      } finally {
        if (temporary.exists) temporary.delete();
      }
    } catch (error) {
      debugLog('oaid.certificate_check_failed', { errorType: error instanceof Error ? error.name : 'unknown' });
      // 证书更新是静默的可选操作，失败时继续使用本地可用证书。
    }
  })();
  return updateCheck;
}
