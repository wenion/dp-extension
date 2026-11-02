import type { MutationConfig } from "@/shared/mutation-config";

import type {
  ContentState,
  Session,
  TabState,
} from "@/shared/types";

import type { ContentStoreState } from "./types";

export class ContentStore {
  private mount?: boolean;
  private activeSession?: Session;
  private tabs?: readonly TabState[];
  private tabId?: number;
  private config?: MutationConfig;

  initialize(state: ContentState): void {
    this.mount = state.mount;
    this.activeSession = state.activeSession;
    this.tabs = state.tabs;
    this.tabId = state.tabId;
    this.config = state.config;
  }

  getState(): ContentStoreState {
    return {
      mount: this.mount,
      activeSession: this.activeSession,
      tabs: this.tabs,
      tabId: this.tabId,
    };
  }

  isMounted(): boolean | undefined {
    return this.mount;
  }

  getActiveSession(): Session | undefined {
    return this.activeSession;
  }

  getMutationConfig(): MutationConfig | undefined {
    return this.config;
  }

  getTabs(): readonly TabState[] | undefined {
    return this.tabs;
  }

  getTab(): TabState | undefined {
    return this.tabs?.find(
      tab => tab.tabId === this.tabId,
    );
  }

  getTabId(): number | undefined {
    return this.tabId;
  }

  setMount(mount: boolean): void {
    this.mount = mount;
  }

  setActiveSession(
    session?: Session,
  ): void {
    this.activeSession = session;
  }

  setMutationConfig(
    config?: MutationConfig,
  ): void {
    this.config = config;
  }

  setTabs(
    tabs: readonly TabState[],
  ): void {
    this.tabs = tabs;
  }
}
