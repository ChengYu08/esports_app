export type TrackEventType = "click" | "pageView" | "custom" | "exposure";
export type TrackEventName = "page_view" | "login_success" | "register_success";
export type TrackProperties = Record<string, unknown> & { pageUrl?: string };

export interface TrackPayload {
  pageUrl: string;
  timestamp: number;
  eventType: TrackEventType;
  trackParams: Record<string, unknown> & { eventName: TrackEventName };
}

export interface Tracker {
  init(): void;
  destroy(): void;
  visitPage(pathname: string): void;
  track(eventType: TrackEventType, eventName: TrackEventName, properties?: TrackProperties): void;
}
