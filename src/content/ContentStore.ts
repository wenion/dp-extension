import type {
  ActiveSession,
  TabState,
} from "@/shared/types";

import type {
  MutationConfig,
} from "@/shared/mutation-config";

import type {
  ContentStoreState,
} from "./types";

export class ContentStore {
  private state: ContentStoreState = {};

  initialize(
    state: ContentStoreState,
  ): void {
    this.state = { ...state };
  }

  update(
    state: Partial<ContentStoreState>,
  ): Readonly<ContentStoreState> {
    this.state = {
      ...this.state,
      ...state,
    };

    return this.state;
  }

  getState(): Readonly<ContentStoreState> {
    return this.state;
  }

  getActiveSession(): ActiveSession | undefined {
    return this.state.activeSession;
  }

  getTabs(): readonly TabState[] {
    return this.state.tabs ?? [];
  }

  getTabId(): number | undefined {
    return this.state.tabId;
  }

  getTab(): TabState | undefined {
    const tabId =
      this.state.tabId;

    if (tabId === undefined) {
      return undefined;
    }

    return this.state.tabs?.find(
      tab => tab.tabId === tabId,
    );
  }

  getMutationConfig(): MutationConfig | undefined {
    return this.state.config;
  }

  isMounted(): boolean {
    return this.state.mount === true;
  }

  reset(): void {
    this.state = {};
  }
}
