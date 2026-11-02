import type { ExtensionController } from "../controllers/ExtensionController";

export function startTabListener(
  extensionController: ExtensionController,
) {
  chrome.tabs.onActivated.addListener(
    async(activeInfo) => {
      await extensionController.handleTabActivated(activeInfo.tabId);
    },
  );

  chrome.tabs.onRemoved.addListener(
    async (tabId: number) => {
      await extensionController.handleTabRemoved(tabId);
    },
  );

  chrome.tabs.onUpdated.addListener(
    async (tabId, changeInfo, tab) => {
      if (!tab.url) {
        return;
      }

      if (changeInfo.status !== "complete") {
        return;
      }

      await extensionController.handleTabUpdated(
        tabId,
        tab.url,
        tab.windowId,
        tab.title,
      );
    },
  );
}
