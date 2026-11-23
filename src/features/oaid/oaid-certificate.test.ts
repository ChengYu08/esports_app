import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  getState: vi.fn(),
  clear: vi.fn(),
  install: vi.fn(),
  md5: vi.fn(),
  download: vi.fn(),
  remove: vi.fn(),
  addListener: vi.fn(),
}));

vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('@/core/logging/logger', () => ({ logger: { debug: vi.fn() } }));
vi.mock('@/core/network/api-client', () => ({ apiClient: mocks.api }));
vi.mock('../../../modules/expo-app-toolkit', () => ({
  default: {
    getOaidCertificateState: mocks.getState,
    clearOaidCertificate: mocks.clear,
    installOaidCertificate: mocks.install,
    md5File: mocks.md5,
    addListener: mocks.addListener,
  },
}));
vi.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  File: class {
    static downloadFileAsync = mocks.download;
    uri = 'file:///cache/certificate.tmp';
    exists = true;
    delete = mocks.remove;
  },
}));

const md5 = 'a'.repeat(32);
const state = {
  applicationId: 'com.example.app', assetsCertVersion: 1, localCertVersion: 2,
  storedCertVersion: 2, storedCertMd5: md5, failedCertVersion: 0, failedCertMd5: '',
  initializationStatus: '', initializationSource: '', initializationVersion: 0,
  initializationReason: '', certificateCleared: false,
};
const certificate = {
  applicationId: state.applicationId, certVersion: 3, downloadUrl: 'https://example.test/cert',
  md5, fileName: 'cert.pem', expiresAt: '2020-01-01',
};

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  mocks.getState.mockReturnValue(state);
  mocks.download.mockResolvedValue({ uri: 'file:///cache/certificate.tmp' });
  mocks.md5.mockResolvedValue(md5);
  mocks.install.mockResolvedValue(true);
  mocks.clear.mockResolvedValue(true);
});

describe('OAID 证书更新', () => {
  it('成功返回空数据时清理对应的本地证书', async () => {
    mocks.api.mockResolvedValue({ success: true, code: 'SUCCESS' });
    const { checkOaidCertificateUpdate } = await import('./oaid-certificate');
    await checkOaidCertificateUpdate();
    expect(mocks.clear).toHaveBeenCalledWith(2, md5);
    expect(mocks.api.mock.calls[0][1].body).toEqual({ applicationId: state.applicationId });
  });

  it('请求失败时保留本地证书', async () => {
    mocks.api.mockRejectedValue(new Error('network'));
    const { checkOaidCertificateUpdate } = await import('./oaid-certificate');
    await checkOaidCertificateUpdate();
    expect(mocks.clear).not.toHaveBeenCalled();
  });

  it('更高版本下载并校验后安装，不因到期时间阻止安装', async () => {
    mocks.api.mockResolvedValue({ success: true, code: 'SUCCESS', data: certificate });
    const { checkOaidCertificateUpdate } = await import('./oaid-certificate');
    await checkOaidCertificateUpdate();
    expect(mocks.install).toHaveBeenCalledWith(state.applicationId, 3, 'file:///cache/certificate.tmp', md5, 'cert.pem');
    expect(mocks.remove).toHaveBeenCalled();
  });

  it('相同版本、初始化失败的证书和 MD5 不匹配时不安装', async () => {
    mocks.api.mockResolvedValue({ success: true, code: 'SUCCESS', data: { ...certificate, certVersion: 2 } });
    let module = await import('./oaid-certificate');
    await module.checkOaidCertificateUpdate();
    expect(mocks.download).not.toHaveBeenCalled();

    vi.resetModules();
    mocks.getState.mockReturnValue({ ...state, failedCertVersion: 3, failedCertMd5: md5 });
    mocks.api.mockResolvedValue({ success: true, code: 'SUCCESS', data: certificate });
    module = await import('./oaid-certificate');
    await module.checkOaidCertificateUpdate();
    expect(mocks.download).not.toHaveBeenCalled();

    vi.resetModules();
    mocks.getState.mockReturnValue(state);
    mocks.md5.mockResolvedValue('b'.repeat(32));
    module = await import('./oaid-certificate');
    await module.checkOaidCertificateUpdate();
    expect(mocks.install).not.toHaveBeenCalled();
    expect(mocks.remove).toHaveBeenCalled();
  });
});
