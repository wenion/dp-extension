import {
  captureStarted,
  captureStopped,
} from "./message/backgroundClient";

import type {
  ContentState,
  Session,
  TabState,
} from "@/shared/types";

import type { ContentStore } from "./ContentState";
import type { Site } from "./capture/Site";
import type { Overlay } from "./overlay/Overlay";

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

  async initialize(
    state: ContentState,
  ): Promise<void> {
    this.store.initialize(state);

    this.updateOverlay();
    await this.updateSite();
  }

  setMount(
    mounted: boolean,
  ): void {
    this.store.setMount(mounted);

    this.updateOverlay();
  }

  showError(error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : String(error);

    this.overlay.show({
      notice: message,
    });
  }

  async setActiveSession(
    session?: Session,
  ): Promise<void> {
    this.store.setActiveSession(session);

    await this.updateSite();
  }

  async setTabs(
    tabs: readonly TabState[],
  ): Promise<void> {
    this.store.setTabs(tabs);

    await this.updateSite();
  }

  private updateOverlay(): void {
    this.store.isMounted()
      ? this.overlay.show(this.store.getState())
      : this.overlay.hide();
  }

  private async updateSite(): Promise<void> {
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
        try {
          await captureStarted();
        } catch (error) {
          this.showError(error);
        }
      }

      return;
    }

    if (this.site.stop()) {
      try {
        await captureStopped();
      } catch (error) {
        this.showError(error);
      }
    }
  }
}
