import type {
  ActiveSession,
  TabState,
} from "@/shared/types";

import type {
  MutationConfig,
} from "@/shared/mutation-config";

import type {
  ContentStoreChanges,
  ContentStoreState,
  StateChanges,
  TabChanges,
} from "./types";

export class ContentStore {
  private state: ContentStoreState = {};

  initialize(
    state: ContentStoreState,
  ): ContentStoreChanges {
    return this.update(state);
  }

  update(
    patch: Partial<ContentStoreState>,
  ): ContentStoreChanges {
    const previous = this.state;

    this.state = {
      ...previous,
      ...patch,
    };

    const {
      tabs: previousTabs,
      ...previousState
    } = previous;

    const {
      tabs: currentTabs,
      ...currentState
    } = this.state;

    // 1. Detect top-level state changes.
    const changes: ContentStoreChanges =
      this.getStateChanges(
        previousState,
        currentState,
      );

    // 2. Detect field-level changes in individual tabs.
    if (previousTabs !== currentTabs) {
      const tabChanges = this.getTabChanges(
        previousTabs,
        currentTabs,
      );

      if (Object.keys(tabChanges).length > 0) {
        changes.tabs = tabChanges;
      }
    }

    return changes;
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

  private getStateChanges<T extends object>(
    previous: T,
    current: T,
  ): StateChanges<T> {
    const changes: StateChanges<T> = {};

    const keys = new Set([
      ...Object.keys(previous),
      ...Object.keys(current),
    ] as (keyof T)[]);

    for (const key of keys) {
      if (!Object.is(previous[key], current[key])) {
        changes[key] = {
          previous: previous[key],
          current: current[key],
        };
      }
    }

    return changes;
  }

  private getTabChanges(
    previousTabs: readonly TabState[] = [],
    currentTabs: readonly TabState[] = [],
  ): TabChanges {
    const changes: TabChanges = {};

    const previousTabMap = new Map(
      previousTabs.map(tab => [tab.tabId, tab]),
    );

    const currentTabMap = new Map(
      currentTabs.map(tab => [tab.tabId, tab]),
    );

    const tabIds = new Set([
      ...previousTabMap.keys(),
      ...currentTabMap.keys(),
    ]);

    for (const tabId of tabIds) {
      const previousTab = previousTabMap.get(tabId);
      const currentTab = currentTabMap.get(tabId);

      if (previousTab === currentTab) {
        continue;
      }

      const tabChanges =
        this.getStateChanges<Partial<TabState>>(
          previousTab ?? {},
          currentTab ?? {},
        );

      if (Object.keys(tabChanges).length > 0) {
        changes[tabId] = tabChanges;
      }
    }

    return changes;
  }
}
