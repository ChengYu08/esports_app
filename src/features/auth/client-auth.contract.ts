import type { AvatarFrame } from '@esports/auth';
import type { UserBadge } from '@/types/user-badge';
import type { UserAppearance } from '@/types/user-appearance';

export type ClientApiResponse<T> = {
  success: boolean;
  code: string;
  info?: string;
  data: T;
};

export type ClientLoginResult = { token: string; register: boolean };

/** 当前会话的语音释放状态。 */
export type ClientSessionStatus = { voiceReleaseRequired: boolean };

export type ClientUserInfo = {
  prettyNo?: string | number | null;
  id: number;
  nickname: string;
  headImage: string;
  memberOverview?: { memberUserBenefits?: { appearance?: { avatarFrame?: AvatarFrame | null; chatBubble?: AvatarFrame | null; badges?: UserBadge[] | null } | null } | null } | null;
  phone?: string;
  gender?: number;
  birth?: string;
  signature?: string;
  isRealName?: number;
  realName?: string;
  idCardNo?: string;
  clubInfo?: { id: number; clubName: string; logoUrl: string; status: number; memberStatus: number } | null;
  positions?: { code: string; description: string }[];
  /** 我的页功能入口（SidebarMenuEnum code，按展示顺序） */
  sidebarMenus?: string[];
  starBalance?: number | string;
};

export type ClientProfileUpdate = {
  nickname?: string;
  headImage?: string;
  gender?: number;
  birth?: string;
  signature?: string;
};

export type ClientOssSts = {
  endpoint: string;
  bucketName: string;
  accessKeyId: string;
  accessKeySecret: string;
  securityToken: string;
  regionId: string;
  domain: string;
  objectList?: string[];
};

export type ClientImToken = { token: string };
export type ClientUserProfile = {
  wealthInvisible?: boolean;
  id: string;
  nickname: string;
  headImage: string;
  nicknameEffectCode?: string | null;
  appearance?: UserAppearance | null;
  /** 官方客服标识："1" 是客服；旧后端可能不下发该字段，缺省视为非客服 */
  customerService?: string;
};

export type ClientCancellationStatus = {
  inCooling: boolean;
  coolEndTime?: string | null;
  remainDays?: number;
  coolingDays?: number;
};

export type AuthRequestOptions = {
  method: 'POST';
  body?: unknown;
  token?: string;
  /** H5 client endpoints require the legacy PZ signature headers. */
  signed?: boolean;
};

export type AuthRequester = <T>(path: string, options?: AuthRequestOptions) => Promise<ClientApiResponse<T>>;

export function unwrap<T>(response: ClientApiResponse<T>): T {
  if (!response.success || response.code !== 'SUCCESS') throw new Error(response.info || '请求失败');
  return response.data;
}

// 数据类端点：后端成功包络可能省略 data，缺失时不能把 undefined 当业务数据返回。
export function requireData<T>(response: ClientApiResponse<T>): T {
  const data = unwrap(response);
  if (data === undefined || data === null) throw new Error('响应数据缺失，请稍后重试');
  return data;
}

const SESSION_CHECK_MIN_INTERVAL_MS = 5_000;

export function createClientAuthContract(requester: AuthRequester) {
  let sessionCheckRequest: { token: string; task: Promise<ClientSessionStatus> } | null = null;
  let lastSessionCheck: { token: string; startedAt: number } | null = null;
  return {
    async exchangeIdToken(idToken: string, registerWay = 'SMS_CODE', previousToken?: string) {
      return requireData(await requester<ClientLoginResult>('/client/v1/user/public/login/idtoken', {
        method: 'POST', body: { action: { idToken, registerWay, ...(previousToken ? { previousToken } : {}) } },
      }));
    },
    checkSession(token: string): Promise<ClientSessionStatus> {
      if (sessionCheckRequest?.token === token) {
        return sessionCheckRequest.task;
      }
      const now = Date.now();
      const startedAt = lastSessionCheck?.token === token
        ? Math.max(now, lastSessionCheck.startedAt + SESSION_CHECK_MIN_INTERVAL_MS) : now;
      const reservation = { token, startedAt };
      lastSessionCheck = reservation;
      const task = (async () => {
        if (startedAt > now) {
          await new Promise(resolve => setTimeout(resolve, startedAt - now));
        }
        if (lastSessionCheck !== reservation) {
          throw new Error('登录状态已变化，请重试');
        }
        reservation.startedAt = Date.now();
        return requester<ClientSessionStatus>('/client/v1/user/session/check', {
          method: 'POST', token,
        });
      })().then(response => {
        const status = requireData(response);
        if (typeof status.voiceReleaseRequired !== 'boolean') {
          throw new Error('会话检查响应缺少语音释放状态');
        }
        return status;
      }).finally(() => {
        if (sessionCheckRequest?.task === task) {
          sessionCheckRequest = null;
        }
      });
      sessionCheckRequest = { token, task };
      return task;
    },
    async fetchCurrentUser(token: string) {
      return requireData(await requester<ClientUserInfo>('/client/v1/user/login/info', {
        method: 'POST', token,
      }));
    },
    async updateProfile(token: string, data: ClientProfileUpdate) {
      return requireData(await requester<ClientUserInfo>('/client/v1/user/update/profile', {
        method: 'POST', token, body: { action: data },
      }));
    },
    async getOssSts(token: string, bizType: string, objectNames: string[]) {
      return requireData(await requester<ClientOssSts>('/client/v1/oss/sts', {
        method: 'POST', token, body: { action: { bizType, objectNames } },
      }));
    },
    async realNameVerify(token: string, data: { name: string; num: string }) {
      return unwrap(await requester<unknown>('/client/v1/user/elementSmartVerify', {
        method: 'POST', token, body: { action: data },
      }));
    },
    async logout(token: string) {
      return unwrap(await requester<unknown>('/client/v1/user/logout', {
        method: 'POST', token,
      }));
    },
    async applyCancellation(token: string) {
      await unwrap(await requester<unknown>('/client/v1/user/cancellation/apply', {
        method: 'POST', token,
      }));
    },
    async queryCancellationStatus(token: string) {
      return requireData(await requester<ClientCancellationStatus>('/client/v1/user/cancellation/query', {
        method: 'POST', token,
      }));
    },
    async sendAccountCancellationSms(token: string) {
      return unwrap(await requester<unknown>('/client/v1/user/cancellation/sms/send', {
        method: 'POST', token,
      }));
    },
    async cancelAccount(token: string, smsCode: string) {
      // 返回冷静期截止时间（yyyy-MM-dd HH:mm:ss）；token 随后吊销无法再查，须以此展示
      return requireData(await requester<string>('/client/v1/user/cancellation/verify', {
        method: 'POST', token,
        body: { action: { code: smsCode } },
      }));
    },
    async getImToken(token: string) {
      return requireData(await requester<ClientImToken>('/client/v1/im/token', {
        method: 'POST', token,
      }));
    },
    async getUserProfile(token: string, userId: string) {
      return requireData(await requester<ClientUserProfile>(`/client/v1/user/profile/${encodeURIComponent(userId)}`, {
        method: 'POST', token,
      }));
    },
    /**
     * 批量查询用户资料。后端批量接口未定稿前的占位实现：循环调用单个资料接口，
     * 并发 5、单用户失败跳过（成功的写缓存，失败的由资料缓存下一轮重试）。
     * 批量接口定稿后整函数替换为单次调用，签名与语义不变。
     */
    async getUserProfiles(token: string, userIds: string[]) {
      const profiles: ClientUserProfile[] = [];
      for (let index = 0; index < userIds.length; index += 5) {
        const slice = userIds.slice(index, index + 5);
        const settled = await Promise.all(
          slice.map(async (userId) => {
            try {
              return await this.getUserProfile(token, userId);
            } catch {
              return null;
            }
          }),
        );
        for (const profile of settled) {
          if (profile) profiles.push(profile);
        }
      }
      return profiles;
    },
    async getUserOnlineStatus(token: string, userIds: string[]) {
      return requireData(await requester<Record<string, number>>('/client/v1/user/profile/online-status', {
        method: 'POST', token, body: userIds,
      }));
    },
  };
}
