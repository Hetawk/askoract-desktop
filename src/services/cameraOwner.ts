import type { CaptureSurface } from "./captureSurface";

export const CAMERA_OWNER_CHANNEL = "askoract.desktop.camera-owner";

export type CameraOwnerMessage =
  | {
      type: "hello";
      ownerId: string;
      surface: CaptureSurface;
      holding: boolean;
    }
  | {
      type: "claim";
      ownerId: string;
      surface: CaptureSurface;
    }
  | {
      type: "release";
      ownerId: string;
    }
  | {
      type: "yield-request";
      ownerId: string;
      surface: CaptureSurface;
    };

export type CameraOwnerCoordinator = {
  ownerId: string;
  announce: (holding: boolean) => void;
  claim: () => void;
  release: () => void;
  requestYieldFromPeers: () => void;
  dispose: () => void;
};

function canUseBroadcastChannel(): boolean {
  return typeof BroadcastChannel !== "undefined";
}

/** Prefer native Tauri when a browser-shared peer also wants the camera. */
export function shouldYieldCameraToPeer(opts: {
  localSurface: CaptureSurface;
  remoteSurface: CaptureSurface;
  remoteOwnerId: string;
  localOwnerId: string;
}): boolean {
  if (opts.remoteOwnerId === opts.localOwnerId) {
    return false;
  }
  if (opts.remoteSurface === "tauri" && opts.localSurface !== "tauri") {
    return true;
  }
  return false;
}

/**
 * Coordinate camera ownership across AskOrAct pages that share a Vite origin
 * (native WebView + Cursor/browser tabs on :1420).
 */
export function createCameraOwnerCoordinator(opts: {
  surface: CaptureSurface;
  ownerId?: string;
  onYieldRequest: () => void;
  onPeerHoldingChange?: (holdingPeer: boolean) => void;
}): CameraOwnerCoordinator {
  const ownerId =
    opts.ownerId ??
    `cam-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  let channel: BroadcastChannel | null = null;
  let peerHolding = false;

  const setPeerHolding = (next: boolean) => {
    if (peerHolding === next) {
      return;
    }
    peerHolding = next;
    opts.onPeerHoldingChange?.(next);
  };

  const post = (message: CameraOwnerMessage) => {
    try {
      channel?.postMessage(message);
    } catch {
      // Channel may already be closed.
    }
  };

  if (canUseBroadcastChannel()) {
    channel = new BroadcastChannel(CAMERA_OWNER_CHANNEL);
    channel.onmessage = (event: MessageEvent<CameraOwnerMessage>) => {
      const data = event.data;
      if (!data || typeof data !== "object" || !("type" in data)) {
        return;
      }
      if (data.type === "hello") {
        if (data.holding && data.ownerId !== ownerId) {
          setPeerHolding(true);
        }
        return;
      }
      if (data.type === "claim") {
        if (data.ownerId === ownerId) {
          return;
        }
        setPeerHolding(true);
        if (
          shouldYieldCameraToPeer({
            localSurface: opts.surface,
            remoteSurface: data.surface,
            remoteOwnerId: data.ownerId,
            localOwnerId: ownerId,
          })
        ) {
          opts.onYieldRequest();
          post({ type: "release", ownerId });
        }
        return;
      }
      if (data.type === "yield-request") {
        if (data.ownerId === ownerId) {
          return;
        }
        if (
          shouldYieldCameraToPeer({
            localSurface: opts.surface,
            remoteSurface: data.surface,
            remoteOwnerId: data.ownerId,
            localOwnerId: ownerId,
          })
        ) {
          opts.onYieldRequest();
          post({ type: "release", ownerId });
        }
        return;
      }
      if (data.type === "release" && data.ownerId !== ownerId) {
        setPeerHolding(false);
      }
    };
    post({
      type: "hello",
      ownerId,
      surface: opts.surface,
      holding: false,
    });
  }

  return {
    ownerId,
    announce(holding: boolean) {
      post({
        type: "hello",
        ownerId,
        surface: opts.surface,
        holding,
      });
    },
    claim() {
      post({ type: "claim", ownerId, surface: opts.surface });
      setPeerHolding(false);
    },
    release() {
      post({ type: "release", ownerId });
    },
    requestYieldFromPeers() {
      post({ type: "yield-request", ownerId, surface: opts.surface });
    },
    dispose() {
      post({ type: "release", ownerId });
      try {
        channel?.close();
      } catch {
        // ignore
      }
      channel = null;
    },
  };
}
