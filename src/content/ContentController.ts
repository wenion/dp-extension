import {
  captureStarted,
  captureStopped,
  captureUrlChanged,
} from "./message/backgroundClient";

import type {
  ActiveSession,
  TabState,
} from "@/shared/types";

import type {
  ContentStore,
} from "./ContentStore";

import type {
  Site,
} from "./capture/Site";

import type {
  Overlay,
} from "./overlay/Overlay";

import type {
  ContentStoreChanges,
  ContentStoreState,
} from "./types";

export class ContentController {
  private readonly store: ContentStore;
  private readonly overlay: Overlay;
  private readonly site: Site;

  constructor(
    store: ContentStore,
    overlay: Overlay,
    site: Site,
  ) {
    this.store = store;
    this.overlay = overlay;
    this.site = site;
  }

  initialize(
    state: ContentStoreState,
  ): void {
    const changes =
      this.store.initialize(state);

    if (this.store.isMounted()) {
      this.overlay.show(
        this.store.getState(),
      );
    } else {
      this.overlay.hide();
    }

    this.handleStoreChanges(changes);
  }

  toggleOverlay(
    visible: boolean,
  ): void {
    this.store.update({
      mount: visible,
    });

    if (visible) {
      this.overlay.show(
        this.store.getState(),
      );
    }
    else {
      this.overlay.hide();
    }
  }

  setActiveSession(
    session?: ActiveSession,
  ): void {
    const changes = this.store.update({
      activeSession: session,
    });

    this.overlay.show({
      activeSession: session,
    });

    this.handleStoreChanges(changes);
  }

  setTabs(
    tabs: readonly TabState[],
  ): void {
    const changes = this.store.update({
      tabs,
    });

    this.overlay.show({
      tabs,
    });

    this.handleStoreChanges(changes);
  }

  showNotice(
    message?: string,
  ) {
    this.overlay.show({
      notice: message,
    });
  }

  showError(
    error: unknown,
  ): void {
    const message =
      error instanceof Error
        ? error.message
        : String(error);

    this.showNotice(message);
  }

  private handleStoreChanges(
    changes: ContentStoreChanges,
  ): void {
    try {
      const tabId =
        this.store.getTabId();

      const tab =
        this.store.getTab();

      const activeSession =
        this.store.getActiveSession();

      const config =
        this.store.getMutationConfig();

      const tabChanges =
        tabId !== undefined
          ? changes.tabs?.[tabId]
          : undefined;

      if (tab?.url !== location.href) {
        return;
      }

      // 1. Stop capture.
      if (
        !activeSession ||
        tab?.recordingScope !== "recording"
      ) {
        if (this.site.stop()) {
          void captureStopped().catch(
            error => this.showError(error),
          );
        }
      }

      // 2. Start capture.
      else if (
        tab.connected &&
        tab.url
      ) {
        if (this.site.start(tab.url, config, this.overlay)) {
          void captureStarted().catch(
            error => this.showError(error),
          );
        }
      }

      // 3. Notify URL changes.
      const urlChange =
        tabChanges?.url;

      const previousTabExists =
        tabChanges?.tabId
          ? tabChanges.tabId.previous !== undefined
          : tab !== undefined;

      if (
        activeSession &&
        tab?.recordingScope === "recording" &&
        tab?.connected &&
        previousTabExists &&
        urlChange &&
        urlChange.previous !== urlChange.current &&
        tab.updatedAt !== tab.createdAt
      ) {
        void captureUrlChanged().catch(
          error => this.showError(error),
        );
      }

    } catch (error) {
      this.showError(error);
    }
  }
}
