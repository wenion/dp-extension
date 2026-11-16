import {
  captureStarted,
  captureStopped,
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
    this.store.initialize(state);

    const mounted =
      this.store.isMounted();

    if (mounted) {
      this.overlay.show(
        this.store.getState(),
      );
    } else {
      this.overlay.hide();
    }

    this.updateCapture();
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
    this.store.update({
      activeSession: session,
    });

    this.overlay.show({
      activeSession: session,
    });

    this.updateCapture();
  }

  setTabs(
    tabs: readonly TabState[],
  ): void {
    this.store.update({
      tabs,
    });

    this.overlay.show({
      tabs,
    });

    this.updateCapture();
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

  private updateCapture(): void {
    try {
      const session =
        this.store.getActiveSession();

      const tab =
        this.store.getTab();

      const config =
        this.store.getMutationConfig();

      if (
        session &&
        tab?.recordingScope === "recording"
      ) {
        if (
          this.site.start(
            tab.url,
            config,
          )
        ) {
          void captureStarted().catch(
            error => this.showError(error),
          );
        }

        return;
      }

      if (this.site.stop()) {
        void captureStopped().catch(
          error => this.showError(error),
        );
      }
    } catch (error) {
      this.showError(error);
    }
  }
}
