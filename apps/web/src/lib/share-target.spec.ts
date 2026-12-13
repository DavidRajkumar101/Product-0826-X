import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  addListener: vi.fn(),
  getSharedText: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: {
    isNativePlatform: () => true,
    getPlatform: () => "android",
  },
  registerPlugin: () => ({
    addListener: mocks.addListener,
    getSharedText: mocks.getSharedText,
  }),
}));

type SharedText = { id: number; text: string };
type SharedTextResult = { id: number; text: string | null };
type SharedTextCallback = (data: SharedText) => void;
let sharing: typeof import("./share-target");

describe("native share target lifecycle", () => {
  beforeEach(async () => {
    vi.resetModules();
    mocks.addListener.mockReset();
    mocks.getSharedText.mockReset().mockResolvedValue({ id: 0, text: null });
    mocks.remove.mockReset().mockResolvedValue(undefined);
    sharing = await import("./share-target");
  });

  it("removes a listener even when closed while registration is pending", async () => {
    let finishRegistration!: (handle: { remove: () => Promise<void> }) => void;
    mocks.addListener.mockImplementation(() => new Promise((resolve) => {
      finishRegistration = resolve;
    }));
    const received = vi.fn();
    const subscription = sharing.onSharedText(received, "login-a:user-a:order-a");
    await vi.waitFor(() => expect(mocks.addListener).toHaveBeenCalledTimes(1));
    const removed = subscription.remove();
    finishRegistration({ remove: mocks.remove });
    await removed;
    expect(mocks.remove).toHaveBeenCalledTimes(1);
    expect(received).not.toHaveBeenCalled();
  });

  it("delivers one cold share and subsequent warm shares once", async () => {
    let warm!: SharedTextCallback;
    mocks.addListener.mockImplementation(async (_event, callback) => {
      warm = callback;
      return { remove: mocks.remove };
    });
    mocks.getSharedText.mockResolvedValueOnce({ id: 1, text: "  cold link  " });
    const received = vi.fn();
    const subscription = sharing.onSharedText(received, "login-a:user-a:order-a");
    await subscription.ready;
    expect(received).toHaveBeenCalledTimes(1);
    expect(received).toHaveBeenCalledWith("cold link");
    mocks.getSharedText.mockResolvedValueOnce({ id: 2, text: " warm link " });
    warm({ id: 2, text: " warm link " });
    await vi.waitFor(() => expect(received).toHaveBeenCalledTimes(2));
    expect(received).toHaveBeenLastCalledWith("warm link");
    await subscription.remove();
  });

  it("keeps the newest warm share when an older cold read resolves later", async () => {
    let warm!: SharedTextCallback;
    let finishCold!: (result: SharedText) => void;
    mocks.addListener.mockImplementation(async (_event, callback) => {
      warm = callback;
      return { remove: mocks.remove };
    });
    mocks.getSharedText.mockImplementationOnce(() => new Promise((resolve) => {
      finishCold = resolve;
    }));
    const received = vi.fn();
    const subscription = sharing.onSharedText(received, "login-a:user-a:order-a");
    await vi.waitFor(() => expect(mocks.addListener).toHaveBeenCalledTimes(1));
    mocks.getSharedText.mockResolvedValueOnce({ id: 2, text: "newest" });
    warm({ id: 2, text: "newest" });
    expect(received).not.toHaveBeenCalled();
    finishCold({ id: 1, text: "older" });
    await subscription.ready;
    expect(received).toHaveBeenCalledTimes(1);
    expect(received).toHaveBeenCalledWith("newest");
    await subscription.remove();
  });

  it("deduplicates a warm share consumed by the same-scope cold read", async () => {
    let warm!: SharedTextCallback;
    let finishCold!: (result: SharedText) => void;
    let finishWarmAck!: (result: SharedTextResult) => void;
    mocks.addListener.mockImplementation(async (_event, callback) => {
      warm = callback;
      return { remove: mocks.remove };
    });
    mocks.getSharedText
      .mockImplementationOnce(() => new Promise((resolve) => { finishCold = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { finishWarmAck = resolve; }));
    const received = vi.fn();
    const subscription = sharing.onSharedText(received, "login-a:user-a:order-a");
    await vi.waitFor(() => expect(mocks.addListener).toHaveBeenCalledTimes(1));
    warm({ id: 42, text: "same warm share" });
    finishCold({ id: 42, text: "same warm share" });
    await subscription.ready;
    finishWarmAck({ id: 0, text: null });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(received).toHaveBeenCalledTimes(1);
    expect(received).toHaveBeenCalledWith("same warm share");
    await subscription.remove();
  });

  it("delivers a warm B share consumed by an in-flight cold A read", async () => {
    let warm!: SharedTextCallback;
    let finishCold!: (result: SharedText) => void;
    let finishWarmAck!: (result: SharedTextResult) => void;
    mocks.addListener.mockImplementation(async (_event, callback) => {
      warm = callback;
      return { remove: mocks.remove };
    });
    const accountA = sharing.onSharedText(vi.fn(), "login-a:user-a:order-a");
    await accountA.ready;
    await accountA.remove();

    mocks.getSharedText
      .mockImplementationOnce(() => new Promise((resolve) => { finishCold = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { finishWarmAck = resolve; }));
    const accountBListener = vi.fn();
    const accountB = sharing.onSharedText(accountBListener, "login-b:user-b:order-b");
    await vi.waitFor(() => expect(mocks.addListener).toHaveBeenCalledTimes(2));
    warm({ id: 42, text: "account B link" });
    // The cold A read takes B's native queue value first. Its A-tagged result
    // is discarded, so the B event must recover via its own data + share ID.
    finishCold({ id: 42, text: "account B link" });
    await accountB.ready;
    expect(accountBListener).not.toHaveBeenCalled();
    finishWarmAck({ id: 0, text: null });
    await vi.waitFor(() => expect(accountBListener).toHaveBeenCalledTimes(1));
    expect(accountBListener).toHaveBeenCalledWith("account B link");
    await accountB.remove();
  });

  it("discards a queued share rather than delivering it to another scope", async () => {
    let warm!: SharedTextCallback;
    mocks.addListener.mockImplementation(async (_event, callback) => {
      warm = callback;
      return { remove: mocks.remove };
    });
    const accountA = sharing.onSharedText(vi.fn(), "login-a:user-a:order-a");
    await accountA.ready;
    await accountA.remove();

    mocks.getSharedText.mockResolvedValueOnce({ id: 1, text: "account A private link" });
    const accountBListener = vi.fn();
    const accountB = sharing.onSharedText(accountBListener, "login-b:user-b:order-b");
    await accountB.ready;
    expect(accountBListener).not.toHaveBeenCalled();
    mocks.getSharedText.mockResolvedValueOnce({ id: 2, text: "account B link" });
    warm({ id: 2, text: "account B link" });
    await vi.waitFor(() => expect(accountBListener).toHaveBeenCalledWith("account B link"));
    await accountB.remove();
  });

  it("recovers a queued warm notification after a listener removal race", async () => {
    const first = sharing.onSharedText(vi.fn(), "login-a:user-a:order-a");
    await first.ready;
    await first.remove();
    // Native has already queued this value, but its non-retaining notification
    // found no listener. The next subscription must recover it through the
    // same one-shot getSharedText acknowledgement path.
    mocks.getSharedText.mockResolvedValueOnce({ id: 1, text: "recovered warm link" });
    const recovered = vi.fn();
    const second = sharing.onSharedText(recovered, "login-a:user-a:order-a");
    await second.ready;
    expect(recovered).toHaveBeenCalledWith("recovered warm link");
    await second.remove();
  });

  it("drops a pre-invalidation warm callback delivered after account B mounts", async () => {
    const warmCallbacks: SharedTextCallback[] = [];
    mocks.addListener.mockImplementation(async (_event, callback) => {
      warmCallbacks.push(callback);
      return { remove: mocks.remove };
    });
    const accountA = sharing.onSharedText(vi.fn(), "login-a:user-a:order-a");
    await accountA.ready;
    const accountBListener = vi.fn();
    // Deliberately do not await invalidation before starting B: the epoch, not
    // promise timing, must reject A's delayed native callback.
    const invalidating = sharing.discardSharedText();
    const removingA = accountA.remove();
    const accountB = sharing.onSharedText(accountBListener, "login-b:user-b:order-b");
    await Promise.all([invalidating, removingA, accountB.ready]);
    expect(warmCallbacks).toHaveLength(2);
    warmCallbacks[0]!({ id: 42, text: "account A private link" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(accountBListener).not.toHaveBeenCalled();
    mocks.getSharedText.mockResolvedValueOnce({ id: 43, text: "account B link" });
    warmCallbacks[1]!({ id: 43, text: "account B link" });
    await vi.waitFor(() => expect(accountBListener).toHaveBeenCalledWith("account B link"));
    await accountB.remove();
  });

  it("explicit account invalidation consumes native text without delivering it", async () => {
    mocks.getSharedText.mockResolvedValueOnce({ id: 1, text: "previous account private link" });
    await sharing.discardSharedText();
    const accountBListener = vi.fn();
    const accountB = sharing.onSharedText(accountBListener, "login-b:user-b:order-b");
    await accountB.ready;
    expect(accountBListener).not.toHaveBeenCalled();
    expect(mocks.getSharedText).toHaveBeenCalledTimes(2);
    await accountB.remove();
  });
});
