import { storage } from "@/core/storage/storage";

/** 音频输出/采集倾向：phone=手机扬声器（外放），headset=耳机（系统路由） */
export type VoiceAudioDevice = "phone" | "headset";

/** 房间语音个人设置（对齐 PC 端 useRtc 的 saveRoomPreferences 语义：本地持久化，重进自动生效） */
export type VoiceAudioPrefs = {
  /** 麦克风采集音量（0-100，影响远端听到的响度） */
  micVolume: number;
  /** 扬声器播放音量（0-400，100 为原始音量） */
  playbackVolume: number;
  /** AI 降噪开关 */
  noiseSuppression: boolean;
  /** 音频输出路由：true=手机外放扬声器，false=听筒/耳机（由系统按连接状态路由） */
  speakerphone: boolean;
  /** 麦克风设备倾向：移动端采集设备由系统路由管理，这里仅记忆用户选择 */
  micDevice: VoiceAudioDevice;
};

const VOICE_AUDIO_PREFS_KEY = "voice_room_audio_prefs_v1";

export const VOICE_AUDIO_PREFS_DEFAULTS: VoiceAudioPrefs = {
  micVolume: 100,
  playbackVolume: 100,
  noiseSuppression: true,
  speakerphone: true,
  micDevice: "phone",
};

export function clampMicVolume(volume: number) {
  if (!Number.isFinite(volume)) return VOICE_AUDIO_PREFS_DEFAULTS.micVolume;
  return Math.max(0, Math.min(100, Math.round(volume)));
}

export function clampPlaybackVolume(volume: number) {
  if (!Number.isFinite(volume)) return VOICE_AUDIO_PREFS_DEFAULTS.playbackVolume;
  return Math.max(0, Math.min(400, Math.round(volume)));
}

function normalizePrefs(raw: Partial<VoiceAudioPrefs> | null | undefined): VoiceAudioPrefs {
  if (!raw) return { ...VOICE_AUDIO_PREFS_DEFAULTS };
  return {
    micVolume: clampMicVolume(Number(raw.micVolume ?? VOICE_AUDIO_PREFS_DEFAULTS.micVolume)),
    playbackVolume: clampPlaybackVolume(Number(raw.playbackVolume ?? VOICE_AUDIO_PREFS_DEFAULTS.playbackVolume)),
    noiseSuppression: raw.noiseSuppression ?? VOICE_AUDIO_PREFS_DEFAULTS.noiseSuppression,
    speakerphone: raw.speakerphone ?? VOICE_AUDIO_PREFS_DEFAULTS.speakerphone,
    micDevice: raw.micDevice === "headset" ? "headset" : "phone",
  };
}

/** 读取本地语音偏好；无记录或解析失败时返回默认值 */
export async function loadVoiceAudioPrefs(): Promise<VoiceAudioPrefs> {
  try {
    const raw = await storage.get(VOICE_AUDIO_PREFS_KEY);
    return normalizePrefs(raw ? (JSON.parse(raw) as Partial<VoiceAudioPrefs>) : null);
  } catch {
    return { ...VOICE_AUDIO_PREFS_DEFAULTS };
  }
}

/** 合并写入本地语音偏好，返回合并后的完整值 */
export async function saveVoiceAudioPrefs(patch: Partial<VoiceAudioPrefs>): Promise<VoiceAudioPrefs> {
  const current = await loadVoiceAudioPrefs();
  const next = normalizePrefs({ ...current, ...patch });
  try {
    await storage.set(VOICE_AUDIO_PREFS_KEY, JSON.stringify(next));
  } catch {
    // 存储失败时设置仍然本次生效，下次进房回落默认值
  }
  return next;
}
