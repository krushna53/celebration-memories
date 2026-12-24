/** The editor and its preview frame are two pages of this site; these are the messages between them. */
export type ToFrame = { source: "wedding-editor"; url: string; editing: string };
export type FromFrame = { source: "wedding-preview"; /** A pencil was clicked. */ edit?: string; /** It is low on the opening, which does not scroll. */ low?: boolean; /** What the page says now, by key. */ words?: Record<string, string> };

export const readMessage = <T extends { source: string }>(event: MessageEvent, from: Window | null | undefined, source: T["source"]) =>
  event.origin === window.location.origin && event.source === from && (event.data as T | undefined)?.source === source ? event.data as T : undefined;
