import type { ContentController } from "../ContentController";

import type {
  BackgroundEvent,
} from "@/shared/messaging/backgroundProtocol";

export function startBackgroundListener(
  contentController: ContentController,
): void {
  chrome.runtime.onMessage.addListener(
    (msg: BackgroundEvent) => {
      switch (msg.type) {
        case "MOUNT/UPDATED":
          contentController.toggleOverlay(msg.payload.mounted);
          return;

        case "SESSION/UPDATED":
          contentController.setActiveSession(msg.payload);
          return;

        case "TABS/UPDATED":
          contentController.setTabs(msg.payload);
          return;

        case "NOTICE/SHOW":
          contentController.showNotice(msg.payload);
          return;

        case "PING":
          return;
      }
    },
  );
}
