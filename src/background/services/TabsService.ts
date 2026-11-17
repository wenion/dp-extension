import {
  extractGoogleDocsId,
  isSupportedProtocol,
} from "@/shared/utils";

import type {
  RecordingScope,
  TabState,
} from "@/shared/types";

import type { ContentScriptClient } from "../clients/ContentScriptClient";
import type { AllowlistRepository } from "../repositories/AllowlistRepository";
import type { TabsRepository } from "../repositories/TabsRepository";

export class TabsService {
  private readonly allowlistRepository: AllowlistRepository;
  private readonly tabsRepository: TabsRepository;
  private readonly contentScriptClient: ContentScriptClient;

  constructor(
    allowlistRepository: AllowlistRepository,
    tabsRepository: TabsRepository,
    contentScriptClient: ContentScriptClient,
  ) {
    this.allowlistRepository = allowlistRepository;
    this.tabsRepository = tabsRepository;
    this.contentScriptClient = contentScriptClient;
  }

  /**
   * Returns whether the content script is responsive.
   */
  async isInjected(
    tabId: number,
  ): Promise<boolean> {
    try {
      await this.contentScriptClient.send(
        tabId,
        {
          type: "PING",
        },
      );

      return true;
    } catch {
      return false;
    }
  }

  async upsertTab(
    tabId: number,
    url: string,
    windowId?: number,
    title?: string,
  ): Promise<TabState> {
    const existing = this.getTab(tabId);

    const { protocol, origin } = new URL(url);

    const isSupported =
      isSupportedProtocol(protocol);

    const isAllowlisted =
      this.isAllowlisted(origin);

    const recordingScope = !isSupported
      ? "unsupported"
      : isAllowlisted
        ? "recording"
        : "not_in_scope";

    const googleDocId = extractGoogleDocsId(url);

    const connected = await this.isInjected(tabId);

    const now = Date.now();

    const tab: TabState = {
      ...existing,
      tabId,
      url,
      windowId: windowId ?? existing?.windowId,
      title: title ?? existing?.title,
      origin,
      googleDocId,
      recordingScope,
      connected,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    return this.createTabState(tab);
  }

  async removeTab(
    tabId: number,
  ): Promise<boolean> {
    return this.removeTabState(tabId);
  }

  async removeTabs(
    tabIds: readonly number[],
  ): Promise<void> {
    if (tabIds.length === 0) {
      return;
    }

    const tabIdSet = new Set(tabIds);

    return this.removeMatchingTabStates(
      tab => tabIdSet.has(tab.tabId),
    );
  }

  async addToAllowlist(
    origin: string,
  ): Promise<void> {
    await this.addAllowlistOrigin(origin);

    await this.setRecordingScopeByOrigins(
      [origin],
      "recording",
    );
  }

  async removeFromAllowlist(
    origin: string,
  ): Promise<TabState[]> {
    await this.removeAllowlistOrigin(origin);

    return this.setRecordingScopeByOrigins(
      [origin],
      "not_in_scope",
    );
  }

  async setRecording(
    tabId: number,
  ): Promise<TabState | undefined> {
    return this.updateTabState(tabId, {
      recordingScope: "recording",
    });
  }

  async setOutOfScope(
    tabId: number,
  ): Promise<TabState | undefined> {
    return this.updateTabState(tabId, {
      recordingScope: "not_in_scope",
    });
  }

  async setExcluded(
    tabId: number,
  ): Promise<TabState | undefined> {
    return this.updateTabState(tabId, {
      recordingScope: "excluded",
    });
  }

  async setConnected(
    tabId: number,
    connected: boolean,
  ): Promise<TabState | undefined> {
    return this.updateTabState(tabId, {
      connected,
    });
  }

  async resetRecordingScopesFromAllowlist(): Promise<
    TabState[]
  > {
    return this.updateMatchingTabStates(
      () => true,
      tab => ({
        ...tab,
        recordingScope: this.isAllowlisted(tab.origin)
          ? "recording"
          : "not_in_scope",
      }),
    );
  }

  async setRecordingScopeByOrigins(
    origins: readonly string[],
    recordingScope: RecordingScope,
  ): Promise<TabState[]> {
    const originSet = new Set(origins);

    return this.updateMatchingTabStates(
      tab => originSet.has(tab.origin),
      tab => ({
        ...tab,
        recordingScope,
      }),
    );
  }

  getTabIds(): number[] {
    return this.tabsRepository
      .getTabs()
      .map(tab => tab.tabId);
  }

  getTab(tabId: number): TabState | undefined {
    return this.tabsRepository.getTab(tabId);
  }

  getTabs(): readonly TabState[] {
    return this.tabsRepository.getTabs();
  }

  getTabsByOrigin(origin: string): TabState[] {
    return this.tabsRepository
      .getTabs()
      .filter(tab => tab.origin === origin);
  }

  getAllowlist(): readonly string[] {
    return this.allowlistRepository.getOrigins();
  }

  isAllowlisted(
    origin: string,
  ): boolean {
    return this.allowlistRepository.hasOrigin(origin);
  }

  private async createTabState(
    tab: TabState,
  ): Promise<TabState> {
    await this.tabsRepository.setTab(tab);

    this.notifyTabsUpdated();

    return tab;
  }

  private async updateTabState(
    tabId: number,
    patch: Partial<TabState>,
  ): Promise<TabState | undefined> {
    const updated =
      await this.tabsRepository.updateTab(
        tabId,
        tab => ({
          ...tab,
          ...patch,
          updatedAt: Date.now(),
        })
      );

    if (updated) {
      this.notifyTabsUpdated();
    }

    return updated;
  }

  private async removeTabState(
    tabId: number,
  ): Promise<boolean> {
    const removed =
      await this.tabsRepository.removeTab(
        tabId,
      );

    if (removed) {
      this.notifyTabsUpdated();
    }

    return removed;
  }

  private async updateMatchingTabStates(
    predicate: (tab: TabState) => boolean,
    updater: (tab: TabState) => TabState,
  ): Promise<TabState[]> {
    const updatedTabs =
      await this.tabsRepository.updateTabs(
        predicate,
        tab => ({
          ...updater(tab),
          tabId: tab.tabId,
          updatedAt: Date.now(),
        }),
      );

    if (updatedTabs.length > 0) {
      this.notifyTabsUpdated();
    }

    return updatedTabs;
  }

  private async removeMatchingTabStates(
    predicate: (tab: TabState) => boolean,
  ): Promise<void> {
    const tabs = this.tabsRepository
      .getTabs()
      .filter(tab => !predicate(tab));

    await this.tabsRepository.setTabs(tabs);

    this.notifyTabsUpdated();
  }

  private async addAllowlistOrigin(
    origin: string,
  ): Promise<void> {
    await this.allowlistRepository.addOrigin(origin);

    this.notifyAllowlistUpdated();
  }

  private async removeAllowlistOrigin(
    origin: string,
  ): Promise<void> {
    await this.allowlistRepository.removeOrigin(origin);

    this.notifyAllowlistUpdated();
  }

  private notifyTabsUpdated(): void {
    this.contentScriptClient.broadcast({
      type: "TABS/UPDATED",
      payload: this.getTabs(),
    });
  }

  private notifyAllowlistUpdated(): void {
    this.contentScriptClient.broadcast({
      type: "ALLOWLIST/UPDATED",
      payload: {
        allowlist: this.getAllowlist(),
      },
    });
  }
}
