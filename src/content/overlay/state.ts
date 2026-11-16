import type {
  PanelPage,
  TabState,
} from "@/shared/types";

import type {
  OverlayContentState,
} from "../types";

export function getCurrentTab(
  state: OverlayContentState,
): TabState | undefined {
  return state.tabs?.find(
    tab => tab.tabId === state.tabId,
  );
}

export function getNumberOfRecordingTabs(
  state: OverlayContentState,
): number {
  return state.tabs?.filter(
    tab =>
      tab.recordingScope === "recording",
  ).length ?? 0;
}

export function getPage(
  state: OverlayContentState,
): PanelPage {
  if (state.notice) {
    return "notice";
  }

  if (state.activeSession?.endedAt) {
    return state.activeSession.uploadStatus;
  }

  if (state.activeSession?.page) {
    return state.activeSession.page;
  }

  return "idle";
}