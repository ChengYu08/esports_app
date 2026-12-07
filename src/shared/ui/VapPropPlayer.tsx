import { useEffect, useRef, useState, type ComponentType } from "react";
import type { ViewProps } from "react-native";
import { getAssembledVapResource, peekAssembledVapResource } from "@/shared/prop-resource-cache";

type Props = Pick<ViewProps, "style" | "pointerEvents"> & {
  source: string;
  mode?: "fit" | "fill" | "nineSlice";
  loops?: number;
  onLoaded?: () => void;
  onFinished?: () => void;
  onError?: () => void;
};

type NativeProps = Omit<Props, "onLoaded" | "onFinished"> & {
  onLoad: () => void;
  onFinish: () => void;
};

let nativeView: ComponentType<NativeProps> | undefined;

/** 只将组装好的沙盒文件交给原生播放器。 */
export function VapPropPlayer(props: Props) {
  return <VapPlayback key={props.source} {...props} />;
}

function VapPlayback({ source, mode = "fit", loops = 0, onLoaded, onFinished, onError, ...viewProps }: Props) {
  const [playback, setPlayback] = useState<{ uri: string; Player: ComponentType<NativeProps> }>();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const settled = useRef(false);
  const firstFrame = useRef(false);
  const callbacks = useRef({ onLoaded, onFinished, onError });
  useEffect(() => {
    callbacks.current = { onLoaded, onFinished, onError };
  }, [onLoaded, onFinished, onError]);

  useEffect(() => {
    const controller = new AbortController();
    settled.current = false;
    firstFrame.current = false;
    async function prepare() {
      if (!nativeView) {
        const { requireNativeView, requireOptionalNativeModule } = await import("expo");
        if (!requireOptionalNativeModule("MemberVap")) {
          throw new Error("当前原生包未安装 VAP 播放器");
        }
        nativeView = requireNativeView<NativeProps>("MemberVap");
      }
      const uri = peekAssembledVapResource(source) ?? await getAssembledVapResource(source, controller.signal);
      if (!controller.signal.aborted) {
        setPlayback({ uri, Player: nativeView });
        timer.current = setTimeout(() => {
          settled.current = true;
          setPlayback(undefined);
          callbacks.current.onError?.();
        }, 8_000);
      }
    }
    prepare().catch(() => {
      if (!controller.signal.aborted) {
        settled.current = true;
        callbacks.current.onError?.();
      }
    });
    return () => {
      settled.current = true;
      controller.abort();
      clearTimeout(timer.current);
    };
  }, [source]);

  if (!playback) {
    return null;
  }

  return <playback.Player
    {...viewProps}
    source={playback.uri}
    mode={mode}
    loops={loops}
    onLoad={() => {
      if (settled.current || firstFrame.current) {
        return;
      }
      firstFrame.current = true;
      clearTimeout(timer.current);
      callbacks.current.onLoaded?.();
    }}
    onFinish={() => {
      if (settled.current) {
        return;
      }
      settled.current = true;
      clearTimeout(timer.current);
      setPlayback(undefined);
      if (firstFrame.current) {
        callbacks.current.onFinished?.();
      } else {
        callbacks.current.onError?.();
      }
    }}
    onError={() => {
      if (settled.current) {
        return;
      }
      settled.current = true;
      clearTimeout(timer.current);
      setPlayback(undefined);
      callbacks.current.onError?.();
    }}
  />;
}
