import { Capacitor, registerPlugin } from "@capacitor/core";

interface ListenerHandle {
  remove: () => Promise<void>;
}

interface ShareTargetPlugin {
  getSharedText(): Promise<{ id: number; text: string | null }>;
  addListener(event: "sharedText", callback: (data: { id: number; text: string }) => void): Promise<ListenerHandle>;
}

interface Subscriber {
  scope: string;
  listener: (text: string) => void;
}

interface QueuedShare {
  id: number;
  text: string;
  scope: string;
  sequence: number;
}

const ShareTarget = registerPlugin<ShareTargetPlugin>("ShareTarget");
const subscribers = new Set<Subscriber>();

// One native listener feeds all mounted chats. Serialising its lifecycle avoids
// a stale native listener winning a warm share during an async remove/add.
let nativeHandle: ListenerHandle | null = null;
let nativeWork: Promise<void> = Promise.resolve();
let drainNativeQueue = false;
let drainScope: string | null = null;
let queuedShare: QueuedShare | null = null;
let lastScope: string | null = null;
let sequence = 0;
let shareEpoch = 0;
let coldReads = 0;
const deliveredShareIds = new Set<number>();

export function nativeSharingAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}

function currentScope(): string | null {
  if (subscribers.size === 0) return lastScope;
  const scopes = new Set([...subscribers].map((subscriber) => subscriber.scope));
  // With several different mounted chats there is no safe warm-share target.
  return scopes.size === 1 ? scopes.values().next().value! : null;
}

function flushQueuedShare(): void {
  if (!queuedShare || coldReads > 0 || subscribers.size === 0) return;

  const matches = [...subscribers].filter((subscriber) => subscriber.scope === queuedShare!.scope);
  if (matches.length === 0) {
    // A sole remaining subscriber represents an actor/order switch. Never let
    // that identity consume text held for the previous identity.
    if (subscribers.size === 1) queuedShare = null;
    return;
  }
  // Duplicate mounts of the same chat must not both consume one native share.
  if (matches.length !== 1) return;
  const target = matches[0];
  const share = queuedShare;
  queuedShare = null;
  if (share.id > 0 && deliveredShareIds.has(share.id)) return;
  lastScope = target.scope;
  target.listener(share.text);
  if (share.id > 0) {
    deliveredShareIds.add(share.id);
    if (deliveredShareIds.size > 64) {
      const oldest = deliveredShareIds.values().next().value;
      if (oldest !== undefined) deliveredShareIds.delete(oldest);
    }
  }
}

function receiveSharedText(id: number, value: string, scope: string | null, shareSequence = ++sequence): void {
  const text = value.trim();
  // A null scope is possible only with several different mounted chats: there
  // is no privacy-safe arbitrary recipient. Never hold untagged text for a
  // later account/order to inherit. Cold/no-listener shares always have scope.
  if (!text || !scope || (id > 0 && deliveredShareIds.has(id))) return;
  // A warm event can arrive while the older cold queue is being read. Keep the
  // newest share, and never deliver that older response after the warm one.
  if (queuedShare && queuedShare.sequence > shareSequence) return;
  queuedShare = { id, text, scope, sequence: shareSequence };
  flushQueuedShare();
}

function syncNativeListener(): Promise<void> {
  const run = async () => {
    if (!nativeSharingAvailable()) return;

    if (nativeHandle) {
      if (subscribers.size === 0) {
        const removing = nativeHandle;
        nativeHandle = null;
        await removing.remove();
      }
      return;
    }

    // drainNativeQueue stays true when the last subscriber closes before
    // addListener resolves, so removal still drains old-identity cold text.
    if (subscribers.size === 0 && !drainNativeQueue) return;

    const coldScope = drainScope ?? currentScope();
    const coldSequence = ++sequence;
    const listenerEpoch = shareEpoch;
    coldReads += 1;
    let handle: ListenerHandle | null = null;
    try {
      handle = await ShareTarget.addListener("sharedText", (data) => {
        if (listenerEpoch !== shareEpoch) return;
        const eventScope = currentScope();
        const eventSequence = ++sequence;
        // Native queues before notifying. Acknowledge by taking that queued
        // value. If a cold read consumed it first, the event still carries the
        // same ID/text, so fallback delivery is safe and deduplicated by ID.
        void ShareTarget.getSharedText().then((result) => {
          if (listenerEpoch !== shareEpoch) return;
          if (result.text?.trim()) receiveSharedText(result.id, result.text, eventScope, eventSequence);
          else if (data.text?.trim()) receiveSharedText(data.id, data.text, eventScope, eventSequence);
        }).catch(() => undefined);
      });
      if (listenerEpoch !== shareEpoch) {
        await handle.remove();
        return;
      }
      nativeHandle = handle;
      const result = await ShareTarget.getSharedText();
      drainNativeQueue = false;
      drainScope = null;
      if (listenerEpoch === shareEpoch && result.text?.trim()) receiveSharedText(result.id, result.text, coldScope, coldSequence);
    } finally {
      coldReads -= 1;
      flushQueuedShare();
      // This also covers immediate close while registration was pending.
      if (handle && subscribers.size === 0 && nativeHandle === handle) {
        nativeHandle = null;
        await handle.remove();
      }
    }
  };

  nativeWork = nativeWork.catch(() => undefined).then(run);
  return nativeWork;
}

/** Discard native and JS-held text before an explicit login/account change. */
export function discardSharedText(): Promise<void> {
  shareEpoch += 1;
  const staleHandle = nativeHandle;
  nativeHandle = null;
  queuedShare = null;
  lastScope = null;
  drainNativeQueue = false;
  drainScope = null;
  sequence += 1;
  if (!nativeSharingAvailable()) return Promise.resolve();
  const run = async () => {
    if (staleHandle) await staleHandle.remove();
    // getSharedText is the native one-shot queue. Reading it here intentionally
    // discards its contents so a different account can never inherit them.
    await ShareTarget.getSharedText();
  };
  nativeWork = nativeWork.catch(() => undefined).then(run);
  return nativeWork;
}

/**
 * Subscribes to warm shares and the one-shot native cold queue. `scope` must
 * identify the current login generation, actor and order; scoped held text is
 * discarded rather than delivered after that identity changes.
 */
export function onSharedText(
  listener: (text: string) => void,
  scope: string,
): { ready: Promise<void>; remove: () => Promise<void> } {
  if (!nativeSharingAvailable()) {
    return { ready: Promise.resolve(), remove: async () => undefined };
  }

  const subscriber: Subscriber = { scope, listener };
  const wasEmpty = subscribers.size === 0;
  if (!nativeHandle && !drainNativeQueue) {
    drainNativeQueue = true;
    // Tag a native queue left by the previous identity before adopting the new
    // subscriber's scope. A fresh app has no previous scope and uses this one.
    drainScope = lastScope ?? scope;
  }
  subscribers.add(subscriber);
  if (wasEmpty) lastScope = scope;
  flushQueuedShare();
  const ready = syncNativeListener();
  let subscribed = true;

  return {
    ready,
    remove: async () => {
      if (!subscribed) {
        await ready.catch(() => undefined);
        return;
      }
      subscribed = false;
      subscribers.delete(subscriber);
      if (subscribers.size === 0) lastScope = subscriber.scope;
      else if (subscribers.size === 1) lastScope = subscribers.values().next().value!.scope;
      flushQueuedShare();
      // syncNativeListener is chained behind registration and always performs
      // the native remove when this was the last active subscriber.
      await syncNativeListener().catch(() => undefined);
    },
  };
}
