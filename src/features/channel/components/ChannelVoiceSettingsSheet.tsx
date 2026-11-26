import {
  ChevronDown16Regular,
  Dismiss24Regular,
} from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { useEffect, useRef, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import {
  loadVoiceAudioPrefs,
  saveVoiceAudioPrefs,
  type VoiceAudioDevice,
  type VoiceAudioPrefs,
} from "@/features/voice-room/voice-room-audio-settings";
import {
  setVoiceMicVolume,
  setVoiceNoiseSuppression,
  setVoicePlaybackVolume,
  setVoiceSpeakerphone,
} from "@/features/voice-room/voice-room-rtc";

import { ChannelSheet } from "./ChannelSheet";
import { VolumeSlider } from "./VolumeSlider";

/** 音量图标按开/关状态切换（Figma 3215-120460）：音量 > 0 用「开」形，拖到 0 切「关」形 */
const micOnIcon = require("../../../../assets/svgs/channel-settings-mic.svg");
const micOffIcon = require("../../../../assets/svgs/channel-settings-mic-off.svg");
const speakerOnIcon = require("../../../../assets/svgs/channel-settings-speaker-on.svg");
const speakerOffIcon = require("../../../../assets/svgs/channel-settings-speaker-off.svg");
const checkIcon = require("../../../../assets/svgs/channel-settings-check.svg");

/** Figma 3215:120378 设备下拉气泡：宽 148、圆角 16、投影 */
const DROPDOWN_WIDTH = 148;

/** 防抖落盘间隔：拖动滑条过程中不每次写存储，停手后统一保存 */
const SAVE_DEBOUNCE_MS = 400;

/**
 * 扬声器可选路由。「耳机」实为「关外放、交给系统路由」：插了耳机走耳机，未插时走听筒，
 * 并不保证真有耳机——文案如实标注（根治见根目录 bug_todo.md 第 8 条 A 方案原生设备检测）
 */
const DEVICE_OPTIONS: { value: VoiceAudioDevice; label: string }[] = [
  { value: "phone", label: "手机" },
  { value: "headset", label: "听筒/耳机" },
];

function deviceLabel(value: VoiceAudioDevice) {
  const option = DEVICE_OPTIONS.find((item) => item.value === value);
  return option ? option.label : "手机";
}

/** 设计稿 3308-141517 降噪开关（Switch/Large-38）：轨道 38×20、圆钮 16、四周内边距 2；关态 #CCCCCC，开态品牌红 */
function VoiceSwitch({ value, onToggle }: { value: boolean; onToggle: (next: boolean) => void }) {
  const progress = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    progress.value = withTiming(value ? 1 : 0, { duration: 160, easing: Easing.out(Easing.quad) });
  }, [progress, value]);
  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], ["#CCCCCC", "#FE1F4C"]),
  }));
  const knobStyle = useAnimatedStyle(() => ({
    // 圆钮行程 = 轨道宽 38 − 左右内边距 2×2 − 圆钮宽 16，两端都停在内边距里
    transform: [{ translateX: progress.value * 18 }],
  }));
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      hitSlop={10}
      onPress={() => onToggle(!value)}
      style={styles.switch}
    >
      {/* reanimated 动画样式必须挂在 reanimated 的 Animated.View 上，挂在普通组件会崩 */}
      <Animated.View style={[styles.switchTrack, trackStyle]}>
        <Animated.View style={[styles.switchKnob, knobStyle]} />
      </Animated.View>
    </Pressable>
  );
}

type DeviceRowProps = {
  label: string;
  value: VoiceAudioDevice;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (value: VoiceAudioDevice) => void;
};

/** 设备选择行：右侧当前值 + 下箭头，点击弹出设备下拉气泡 */
function DeviceRow({ label, value, open, onOpenChange, onSelect }: DeviceRowProps) {
  return (
    <View>
      <Pressable
        accessibilityLabel={`选择${label}`}
        accessibilityRole="button"
        onPress={() => onOpenChange(!open)}
        style={styles.deviceRow}
      >
        <Text style={styles.deviceLabel}>{label}</Text>
        <View style={styles.deviceValue}>
          <Text style={styles.deviceValueText}>{deviceLabel(value)}</Text>
          {/* 设计稿下拉箭头 18×18（fluent 基础字形 16，显式放大对齐） */}
          <ChevronDown16Regular color="#0A0A0A" width={18} height={18} />
        </View>
      </Pressable>
      {open ? (
        <View style={styles.dropdown}>
          {DEVICE_OPTIONS.map((option) => (
            <Pressable
              key={option.value}
              accessibilityLabel={option.label}
              accessibilityRole="button"
              onPress={() => {
                onSelect(option.value);
                onOpenChange(false);
              }}
              style={styles.dropdownOption}
            >
              <Text style={styles.dropdownOptionText}>{option.label}</Text>
              {value === option.value ? <Image source={checkIcon} style={styles.dropdownCheck} contentFit="contain" /> : null}
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** 静态设备行：无可选项时仅展示当前路由来源（麦克风设备由系统路由管理，选择无实际效果，见 bug_todo.md 第 8 条） */
function StaticDeviceRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.deviceRow}>
      <Text style={styles.deviceLabel}>{label}</Text>
      <Text style={styles.deviceValueText}>{value}</Text>
    </View>
  );
}

type ChannelVoiceSettingsSheetProps = {
  visible: boolean;
  onClose: () => void;
};

/**
 * 频道大厅「更多设置」语音设置面板（Figma 3141-154792）。
 * 语义对齐 PC 端 ChannelAudioSettings：音量/降噪/路由拖动即实时生效并落盘本地偏好，
 * 「取消」回滚到打开面板时的快照，「完成」保留当前设置。
 */
export function ChannelVoiceSettingsSheet({ visible, onClose }: ChannelVoiceSettingsSheetProps) {
  const insets = useSafeAreaInsets();
  const [prefs, setPrefs] = useState<VoiceAudioPrefs | null>(null);
  // 打开面板时的快照：「取消」回滚基准
  const snapshotRef = useRef<VoiceAudioPrefs | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [openDropdown, setOpenDropdown] = useState<"speaker" | null>(null);

  useEffect(() => {
    if (!visible) {
      return;
    }
    let active = true;
    setOpenDropdown(null);
    loadVoiceAudioPrefs().then((loaded) => {
      if (!active) return;
      snapshotRef.current = loaded;
      setPrefs(loaded);
    });
    return () => {
      active = false;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [visible]);

  /** 立即落盘（开关/设备选择类低频操作） */
  function persistNow(next: VoiceAudioPrefs) {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
    void saveVoiceAudioPrefs(next);
  }

  /** 防抖落盘（滑条拖动类高频操作） */
  function persistDebounced(next: VoiceAudioPrefs) {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      void saveVoiceAudioPrefs(next);
    }, SAVE_DEBOUNCE_MS);
  }

  function changeMicVolume(value: number) {
    if (!prefs) return;
    const next = { ...prefs, micVolume: value };
    setPrefs(next);
    setVoiceMicVolume(value);
    persistDebounced(next);
  }

  function changePlaybackVolume(value: number) {
    if (!prefs) return;
    const next = { ...prefs, playbackVolume: value };
    setPrefs(next);
    setVoicePlaybackVolume(value);
    persistDebounced(next);
  }

  function changeNoiseSuppression(enabled: boolean) {
    if (!prefs) return;
    const next = { ...prefs, noiseSuppression: enabled };
    setPrefs(next);
    setVoiceNoiseSuppression(enabled);
    persistNow(next);
  }

  function changeSpeakerphone(enabled: boolean) {
    if (!prefs) return;
    const next = { ...prefs, speakerphone: enabled };
    setPrefs(next);
    setVoiceSpeakerphone(enabled);
    persistNow(next);
  }

  /** 取消：把实时改过的设置回放到打开面板时的快照 */
  function revertToSnapshot() {
    const snapshot = snapshotRef.current;
    if (prefs && snapshot) {
      if (prefs.micVolume !== snapshot.micVolume) setVoiceMicVolume(snapshot.micVolume);
      if (prefs.playbackVolume !== snapshot.playbackVolume) setVoicePlaybackVolume(snapshot.playbackVolume);
      if (prefs.noiseSuppression !== snapshot.noiseSuppression) setVoiceNoiseSuppression(snapshot.noiseSuppression);
      if (prefs.speakerphone !== snapshot.speakerphone) setVoiceSpeakerphone(snapshot.speakerphone);
    }
    if (snapshot) {
      persistNow(snapshot);
      setPrefs(snapshot);
    }
    onClose();
  }

  return (
    <ChannelSheet
      visible={visible && prefs !== null}
      onClose={revertToSnapshot}
      contentStyle={styles.sheet}
      scrollable
      footer={prefs ? (
        // 底部操作区贴着面板底部，按钮下方留 insets.bottom + 16
        <View style={[styles.buttonRow, { paddingBottom: 16 + insets.bottom }]}>
          <Pressable accessibilityLabel="取消" onPress={revertToSnapshot} style={[styles.button, styles.cancelButton]}>
            <Text style={styles.cancelText}>取消</Text>
          </Pressable>
          <Pressable
            accessibilityLabel="完成"
            onPress={() => {
              persistNow(prefs);
              onClose();
            }}
            style={[styles.button, styles.confirmButton]}
          >
            <Text style={styles.confirmText}>完成</Text>
          </Pressable>
        </View>
      ) : null}
    >
      {prefs ? (
        <View style={styles.container}>
          {/* 下拉气泡展开时拦截内容区的点击，点外部收起气泡（底部操作区在其外，按钮可直接点） */}
          {openDropdown ? (
            <Pressable accessibilityLabel="收起设备选择" style={styles.dropdownBackdrop} onPress={() => setOpenDropdown(null)} />
          ) : null}

          <View style={styles.titleRow}>
            <Text style={styles.title}>更多设置</Text>
            <Pressable accessibilityLabel="关闭更多设置" hitSlop={8} onPress={revertToSnapshot} style={styles.closeButton}>
              <Dismiss24Regular color="#0D0D0F" />
            </Pressable>
          </View>

          <View style={styles.contentGap}>
            <View style={styles.card}>
              {/* 采集设备由系统路由管理、选项无实际效果，先静态展示；待 A 方案（bug_todo.md 第 8 条）原生检测落地后恢复可选 */}
              <StaticDeviceRow label="麦克风设备" value="跟随系统" />
              <View style={styles.divider} />
              <View style={styles.sliderRow}>
                <Image source={prefs.micVolume > 0 ? micOnIcon : micOffIcon} style={styles.sliderIcon} contentFit="contain" />
                <View style={styles.slider}>
                  <VolumeSlider
                    accessibilityLabel="麦克风音量"
                    max={100}
                    value={prefs.micVolume}
                    onChange={changeMicVolume}
                  />
                </View>
              </View>
            </View>

            <View style={styles.card}>
              <DeviceRow
                label="扬声器设备"
                value={prefs.speakerphone ? "phone" : "headset"}
                open={openDropdown === "speaker"}
                onOpenChange={(open) => setOpenDropdown(open ? "speaker" : null)}
                onSelect={(device) => changeSpeakerphone(device === "phone")}
              />
              <View style={styles.divider} />
              <View style={styles.sliderRow}>
                <Image source={prefs.playbackVolume > 0 ? speakerOnIcon : speakerOffIcon} style={styles.sliderIcon} contentFit="contain" />
                <View style={styles.slider}>
                  <VolumeSlider
                    accessibilityLabel="扬声器音量"
                    max={400}
                    value={prefs.playbackVolume}
                    onChange={changePlaybackVolume}
                  />
                </View>
              </View>
            </View>

            <View style={styles.noiseRow}>
              <Text style={styles.noiseLabel}>降噪</Text>
              <VoiceSwitch value={prefs.noiseSuppression} onToggle={changeNoiseSuppression} />
            </View>
          </View>
        </View>
      ) : null}
    </ChannelSheet>
  );
}

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: "#F5F6F7",
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
  },
  container: {
    position: "relative",
  },
  dropdownBackdrop: {
    // RN 0.86 已移除 StyleSheet.absoluteFillObject，直接展开等价的四边绝对定位属性
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1,
  },
  // 标题区白底 + 顶部圆角（设计稿 3308-141517：标题条白色、面板主体灰底 #F5F6F7），高 56 = 16 + 24 + 16
  titleRow: {
    height: 56,
    justifyContent: "center",
    paddingLeft: 16,
    paddingRight: 12,
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
  },
  title: {
    color: "#0D0D0F",
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "600",
  },
  closeButton: {
    position: "absolute",
    right: 12,
    top: 12,
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  contentGap: {
    gap: 8,
    zIndex: 2,
  },
  // 卡片白底、左右内边距 16，上下不留内边距（设备行、滑条行各自带上下内边距 16，行高 54，设计稿 3308-141517）；
  // zIndex 让卡片内向下溢出的设备下拉气泡盖住后面绘制的降噪行（RN 的 zIndex 只在同一父节点的兄弟间排序）
  card: {
    zIndex: 1,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 16,
  },
  deviceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 16,
    minHeight: 54,
  },
  deviceLabel: {
    color: "#0A0A0A",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  deviceValue: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  deviceValueText: {
    color: "#0A0A0A",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "400",
  },
  // 相对设备行定位（外层容器即整行，高 54）：气泡顶在行内文字下方 4（16 + 22 + 4），
  // 右缘与卡片内容区右缘对齐，即距面板右边 16（设计稿 3308-141517：x=211、y=98）
  dropdown: {
    position: "absolute",
    right: 0,
    top: 42,
    width: DROPDOWN_WIDTH,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    paddingVertical: 8,
    zIndex: 3,
    // 阴影 iOS
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 30,
    // 阴影 Android
    elevation: 8,
  },
  dropdownOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  dropdownOptionText: {
    color: "#0A0A0A",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "400",
  },
  dropdownCheck: {
    width: 18,
    height: 18,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "#E9E9EB",
  },
  sliderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 16,
  },
  sliderIcon: {
    width: 24,
    height: 24,
  },
  slider: {
    flex: 1,
  },
  noiseRow: {
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  noiseLabel: {
    color: "#0D0D0F",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  // 触控区域与轨道同尺寸；背景色与圆角画在轨道上（见 switchTrack），圆钮始终在轨道内边距里
  switch: {
    width: 38,
    height: 20,
  },
  switchTrack: {
    flex: 1,
    borderRadius: 999,
    padding: 2,
    flexDirection: "row",
    alignItems: "center",
  },
  switchKnob: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
  },
  buttonRow: {
    flexDirection: "row",
    gap: 12,
    // Figma 按钮区 padding "8px 16px 0px"：白区内按钮上方留 8pt 内边距
    paddingHorizontal: 16,
    paddingTop: 8,
    // 与上方内容的灰色间隔必须用 marginTop（背景外），padding 会被白底盖住；设计稿 3308-141517 内容底到按钮区为 20
    marginTop: 20,
    backgroundColor: "#FFFFFF",
    zIndex: 2,
  },
  button: {
    flex: 1,
    height: 42,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelButton: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E9E9EB",
  },
  cancelText: {
    color: "#0D0D0F",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  confirmButton: {
    backgroundColor: "#FE1F4C",
  },
  confirmText: {
    color: "#FFFFFF",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
});
