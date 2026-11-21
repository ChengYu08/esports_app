type AnimationCallback = (finished?: boolean) => void;

export type SharedValue<T> = {
  get: () => T;
  set: (value: T | ((current: T) => T)) => void;
  value: T;
};

function layoutBuilder() {
  const builder = {
    delay: () => builder,
    damping: () => builder,
    duration: () => builder,
    easing: () => builder,
    mass: () => builder,
    reduceMotion: () => builder,
    randomDelay: () => builder,
    springify: () => builder,
    stiffness: () => builder,
    withInitialValues: () => builder,
  };
  return builder;
}

export const FadeIn = layoutBuilder();
export const FadeInDown = layoutBuilder();
export const FadeInUp = layoutBuilder();
export const FadeOut = layoutBuilder();
export const FadeOutUp = layoutBuilder();
export const LinearTransition = layoutBuilder();
export const ZoomIn = layoutBuilder();

export const ReduceMotion = { System: "system" } as const;
export const Extrapolation = { CLAMP: "clamp" } as const;
export const Easing = {
  bezier: () => "easing",
  ease: "ease",
  linear: "linear",
  quad: "quad",
  out: (value: unknown) => value,
  inOut: (value: unknown) => value,
};

export function useSharedValue<T>(initial: T): SharedValue<T> {
  let current = initial;
  return {
    get: () => current,
    set: (value) => {
      current = typeof value === "function"
        ? (value as (previous: T) => T)(current)
        : value;
    },
    get value() {
      return current;
    },
    set value(value: T) {
      current = value;
    },
  };
}

export function useAnimatedStyle<T>(factory: () => T): T {
  return factory();
}

export function useDerivedValue<T>(factory: () => T): SharedValue<T> {
  return useSharedValue(factory());
}

export function useAnimatedScrollHandler<T>(handler: T): T {
  return handler;
}

export function useEvent<T>(handler: T): T {
  return handler;
}

export function useReducedMotion(): boolean {
  return false;
}

export function cancelAnimation() {}

export function withTiming<T>(
  value: T,
  _config?: unknown,
  callback?: AnimationCallback,
): T {
  callback?.(true);
  return value;
}

export function withSpring<T>(
  value: T,
  _config?: unknown,
  callback?: AnimationCallback,
): T {
  callback?.(true);
  return value;
}

export function withDelay<T>(_delay: number, value: T): T {
  return value;
}

export function withRepeat<T>(value: T): T {
  return value;
}

export function withSequence<T>(...values: T[]): T {
  return values[values.length - 1];
}

export function interpolate(
  value: number,
  input: number[],
  output: number[],
): number {
  if (input.length < 2 || output.length < 2) {
    return output[0] ?? value;
  }
  const ratio = (value - input[0]) / (input[input.length - 1] - input[0]);
  return output[0] + (output[output.length - 1] - output[0]) * ratio;
}

export function interpolateColor(_value: number, _input: number[], output: string[]): string {
  return output[0];
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function runOnJS<T extends (...args: never[]) => unknown>(callback: T): T {
  return callback;
}

const Animated = {
  View: "AnimatedView",
  Text: "AnimatedText",
  ScrollView: "AnimatedScrollView",
  FlatList: "AnimatedFlatList",
  createAnimatedComponent: <T>(component: T): T => component,
};

export default Animated;
