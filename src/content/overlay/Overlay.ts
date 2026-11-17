import {
  createShadowHostContent,
} from "./shadowHostContent";

import {
  createShadowHost,
} from "./shadowHost";

import type {
  OverlayContentState,
} from "../types";

import type {
  UpdatableComponentInstance,
} from "./types";

export class Overlay {
  private host?: UpdatableComponentInstance<
    Partial<OverlayContentState>
  >;

  show(
    state: Partial<OverlayContentState> = {},
  ): void {
    if (!this.host && state.mount) {
      const content =
        createShadowHostContent(state);

      const host =
        createShadowHost(content);

      host.mount(document.body);

      this.host = host;

      return;
    }

    this.host?.update(state);
  }

  hide(): void {
    const host = this.host;

    this.host = undefined;

    host?.unmount();
  }
}
