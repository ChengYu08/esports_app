export enum ImpactFeedbackStyle {
  Light = "Light",
  Medium = "Medium",
}

export enum NotificationFeedbackType {
  Success = "Success",
  Warning = "Warning",
  Error = "Error",
}

export function impactAsync(): Promise<void> {
  return Promise.resolve();
}

export function notificationAsync(): Promise<void> {
  return Promise.resolve();
}

export function selectionAsync(): Promise<void> {
  return Promise.resolve();
}
