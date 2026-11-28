import { env } from "@/config/env";

import { MissingAccessTokenError } from "../network/errors/MissingAccessTokenError";
import { AuthenticationExpiredError } from "../network/errors/AuthenticationExpiredError";
import { NotificationDefinitions } from "../services/NotificationService/NotificationDefinitions";

import type { ActiveSessionService } from "../services/ActiveSessionService";
import type { AuthenticationService } from "../services/AuthenticationService";
import type { BadgeService } from "../services/BadgeService";
import type { ExtensionConfigService } from "../services/ExtensionConfigService";
import type { ExtensionService } from "../services/ExtensionService";
import type { NotificationService } from "../services/NotificationService";
import type { SessionsService } from "../services/SessionsService";
import type { TabsService } from "../services/TabsService";
import type { TraceService } from "../services/TraceService";
import type { TraceProcessorService } from "../services/TraceProcessorService";

import type {
  ActiveSession,
  ContentState,
  OptionsState,
} from "@/shared/types";

const SIGN_IN_MENU_ID =
  "sign-in";

const ACTIVATE_SESSION_MENU_ID =
  "activate-session";

const UPDATE_MUTATION_CONFIG_MENU_ID =
  "update-mutation-config";

export class ExtensionController {
  private activeSessionService: ActiveSessionService;
  private authService: AuthenticationService;
  private badgeService: BadgeService;
  private extensionConfigService: ExtensionConfigService;
  private extensionService: ExtensionService;
  private notificationService: NotificationService;
  private sessionsService: SessionsService;
  private tabsService: TabsService;
  private traceService: TraceService;
  private traceProcessorService: TraceProcessorService;

  private authenticationExpiredPromise?: Promise<void>;

  constructor(
    activeSessionService: ActiveSessionService,
    authService: AuthenticationService,
    badgeService: BadgeService,
    extensionConfigService: ExtensionConfigService,
    extensionService: ExtensionService,
    notificationService: NotificationService,
    sessionsService: SessionsService,
    tabsService: TabsService,
    traceService: TraceService,
    traceProcessorService: TraceProcessorService,
  ) {
    this.activeSessionService = activeSessionService;
    this.authService = authService;
    this.badgeService = badgeService;
    this.extensionConfigService = extensionConfigService;
    this.extensionService = extensionService;
    this.notificationService = notificationService;
    this.sessionsService = sessionsService;
    this.tabsService = tabsService;
    this.traceService = traceService;
    this.traceProcessorService = traceProcessorService;
  }

  /**
   * Restores extension state when the background service worker starts.
   *
   * Removes stale tabs, restores content-script connections,
   * synchronizes remote sessions, and updates the extension badge.
   */
  async onBackgroundStartup() {
    // Restore tabs from storage.
    await this.matchTabsWithChrome();

    // Sync remote sessions.
    try {
      await this.sessionsService.fetchSessions();

    } catch (error) {
      if (await this.handleAuthenticationError(error)) {
        return;
      }

      throw error;
    }

    // Restore badge state.
    await this.updateCurrentBadge();
  }

  getContentState(
    tabId: number,
    url: string,
  ): ContentState {
    return {
      mount: this.extensionService.isMountEnabled(),
      activeSession: this.activeSessionService.getActiveSession(),
      tabs: this.tabsService.getTabs(),
      tabId,
      config: this.extensionConfigService.getMutationConfigFromUrl(url),
    }
  }

  getOptionsState(): OptionsState {
    return {
      mount: this.extensionService.isMountEnabled(),
      activeSession: this.activeSessionService.getActiveSession(),
      tabs: this.tabsService.getTabs(),
      sessions: this.sessionsService.getSessions(),
      currentNotification: this.notificationService.getCurrentNotification(),
      notifications: this.notificationService.getNotifications(),

      page: this.extensionService.getOptionsPage(),
      allowlist: this.tabsService.getAllowlist(),
    }
  }

  private async mount() {
    await this.extensionService.mount();

    await this.updateCurrentBadge();
  }

  private async unmount() {
    const activeSession =
      this.activeSessionService.getActiveSession();

    if (activeSession) {
      await this.exitRequested();
      return;
    }

    await this.extensionService.unmount();

    await this.updateCurrentBadge();
  }

  async startRecording(): Promise<void> {
    if (!this.extensionService.isMountEnabled()) {
      return;
    }

    await this.tabsService.resetRecordingScopesFromAllowlist();

    await this.activeSessionService.start();

    await this.updateCurrentBadge();
  }

  async endRecording(): Promise<void> {
    if (!this.extensionService.isMountEnabled()) {
      return;
    }

    const activeSession =
      await this.activeSessionService.end();

    if (!activeSession) {
      return;
    }

    await this.updateCurrentBadge();

    // upload Recording
    void this.uploadRecording(activeSession)
      .catch(async error => {
        console.error(
          "Failed to upload recording",
          error,
        );

        await this.handleAuthenticationError(error);
      })
      .catch(error => {
        console.error(
          "Failed to handle authentication error",
          error,
        );
      });
  }

  async exitRecording(): Promise<void> {
    if (!this.extensionService.isMountEnabled()) {
      return;
    }

    const activeSession =
      await this.activeSessionService.end();

    if (!activeSession) {
      return;
    }

    try {
      await this.uploadRecording(activeSession);

      await this.finalizeRecording();

      await this.updateCurrentBadge();
    }
    catch (error) {
      console.error(
        "Failed to upload recording",
        error,
      );

      await this.handleAuthenticationError(error);
    }
    finally {
      await this.unmount();
    }
  }

  async pauseRecording(): Promise<void> {
    await this.activeSessionService.pause();

    await this.updateCurrentBadge();
  }

  async resumeRecording(): Promise<void> {
    await this.activeSessionService.resume();

    await this.updateCurrentBadge();
  }

  async finalizeRecording(): Promise<void> {
    await this.activeSessionService.finalize();

    await this.traceService.clearTraces();

    await this.updateCurrentBadge();
  }

  async finalizeRecordingFailed(): Promise<void> {
    await this.activeSessionService.finalize();

    await this.updateCurrentBadge();
  }

  async collapse() {
    await this.activeSessionService.updatePage("collapsed");
  }

  async expand() {
    await this.activeSessionService.updatePage("expanded");
  }

  async exitRequested() {
    await this.activeSessionService.updatePage("exit");
    await this.pauseRecording();
  }

  async endRequested() {
    await this.activeSessionService.updatePage("end");
    await this.pauseRecording();
  }

  async cancelRequested() {
    await this.activeSessionService.updatePage("expanded");
    await this.resumeRecording();
  }
  
  async setTabRecording(tabId: number) {
    await this.tabsService.setRecording(tabId);

    await this.updateCurrentBadge();
  }

  async setTabExcluded(tabId: number) {
    await this.tabsService.setExcluded(tabId);

    await this.updateCurrentBadge();
  }

  async setActiveSessionName(
    name: string,
  ): Promise<ActiveSession | undefined> {
    return this.activeSessionService.setName(name);
  }

  async dismissNotification(
    id: string,
  ): Promise<void> {
    await this.notificationService.dismiss();
  }

  async reuploadRecording(
    sessionId: string,
  ): Promise<ActiveSession | undefined> {
    const session =
      this.sessionsService.getSession(sessionId);

    if (!session) {
      return;
    }

    const traces =
      await this.traceService.getTracesById(
        session.clientId,
      );

    const filtered =
      this.traceProcessorService.prepareTraces(
        traces,
      );

    const uploadSession: ActiveSession = {
      ...session,
      urls:
        this.traceProcessorService.getDomains(
          filtered,
        ),
      eventCount: filtered.length,
      uploadStatus: "uploaded",
    }

    try {
      const created =
        await this.sessionsService.createSession(
          uploadSession,
        );

      await this.traceService.uploadTraces(filtered);

      // delete it from local storage
      await this.sessionsService.replaceSession(
        created,
      );

      await this.traceService.clearTracesById(
        sessionId,
      );

      return created;
    }
    catch (error) {
      await this.handleAuthenticationError(error);

      return undefined;
    }
  }

  private async uploadRecording(
    session: ActiveSession,
  ): Promise<void> {
    const traces =
      await this.traceService.getTracesById(
        session.clientId,
      );

    const filtered =
        this.traceProcessorService.prepareTraces(traces);

    const uploadSession: ActiveSession = {
      ...session,
      urls: this.traceProcessorService.getDomains(filtered),
      eventCount: filtered.length,
      uploadStatus: "uploaded",
    };

    try {
      const created =
        await this.sessionsService.createSession(
          uploadSession,
        );

      await this.traceService.uploadTraces(filtered);

      await this.activeSessionService.markUploaded();
    }
    catch (error) {

      // upload failed
      await this.sessionsService.setSession(
        {
          ...uploadSession,
          uploadStatus: "failed",
        },
        true,
      );

      await this.activeSessionService.markUploadFailed();

      throw error;
    }
  }

  async handleInstalled(
    details: chrome.runtime.InstalledDetails,
  ): Promise<void> {
    if (details.reason === "install") {
      await chrome.tabs.create({
        url: env.apiUrl
      });
    }

    await chrome.contextMenus.removeAll();

    await this.createContextMenus();

    await this.extensionService.initializeDefaults();
  }

  private async createContextMenus(): Promise<void> {
    await chrome.contextMenus.removeAll();

    chrome.contextMenus.create({
      id: SIGN_IN_MENU_ID,
      title: "Sign in",
      contexts: ["action"],
    });

    chrome.contextMenus.create({
      id: ACTIVATE_SESSION_MENU_ID,
      title: "Active sessions",
      contexts: ["action"],
    });

    chrome.contextMenus.create({
      id: UPDATE_MUTATION_CONFIG_MENU_ID,
      title: "Check for config updates",
      contexts: ["action"],
    });
  }

  async handleLoginMessage(
    msg: any,
    sender: chrome.runtime.MessageSender,
    sendResponse: (res?: any) => void,
  ): Promise<void> {
    if (!sender.origin?.startsWith(env.apiUrl)) {
      sendResponse({
        ok: false,
        error: "Unauthorized sender",
      });
      return;
    }

    try {
      switch (msg?.type) {
        case "AUTH_CODE": {
          await this.authService.completeLogin(msg.code);

          await this.updateCurrentBadge();

          sendResponse({ ok: true });
          return;
        }

        case "OPEN_OPTIONS": {
          await chrome.runtime.openOptionsPage();
          sendResponse({ ok: true });
          return;
        }

        default: {
          sendResponse({
            ok: false,
            error: "Invalid message type",
          });
          return;
        }
      }
    } catch (err) {
      sendResponse({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Unknown error",
      });
    }
  }

  async toggleMount(): Promise<void> {
    const currentMountState =
      this.extensionService.isMountEnabled();

    if (currentMountState) {
      await this.unmount();
    } else {
      await this.mount();
    }
  }

  /**
   * Handles clicks on the extension action button.
   */
  async handleActionClick(
    tabId: number
  ): Promise<void> {
    await this.toggleMount();
  }

  async promptHostPermission(
    tabId: number,
  ): Promise<void> {
    await this.notificationService.notify(
      NotificationDefinitions.HostPermissionRequired,
      {
        tabId,
      },
    );

    await this.extensionService.setOptionsPage();
    await chrome.runtime.openOptionsPage();
  }

  async handleTabRemoved(tabId: number) {
    await this.tabsService.removeTab(tabId);

    await this.updateCurrentBadge();
  }

  async handleTabUpdated(
    tabId: number,
    url: string,
    windowId?: number,
    title?: string,
  ) {
    await this.tabsService.upsertTab(
      tabId,
      url,
      windowId,
      title,
    );

    await this.updateCurrentBadge();
  }

  /**
   * Restores an activated tab if it is not
   * currently tracked locally.
   */
  async handleTabActivated(
    tabId: number,
  ): Promise<void> {
    const tab =
      this.tabsService.getTab(tabId);

    if (tab) {
      // Already tracked locally.
      return;
    }

    const chromeTab =
      await chrome.tabs.get(tabId);

    if (!chromeTab.url) {
      return;
    }

    const url = chromeTab.url;
    const windowId = chromeTab.windowId;
    const title = chromeTab.title;

    await this.tabsService.upsertTab(
      tabId,
      url,
      windowId,
      title,
    );

    await this.updateCurrentBadge();
  }

  async handleStartup(): Promise<void> {
    try {
      await this.extensionConfigService.fetchRemoteConfig();
    } catch (error) {
      console.error(
        "Failed to fetch mutation configs on startup:",
        error,
      );

      await this.handleAuthenticationError(error);
    }

    await this.matchTabsWithChrome();
  }

  async handleContextMenuClicked(
    info: chrome.contextMenus.OnClickData,
    tab?: chrome.tabs.Tab,
  ): Promise<void> {
    switch (info.menuItemId) {
      case SIGN_IN_MENU_ID: {
        await this.authService.openLogin();
        break;
      }

      case ACTIVATE_SESSION_MENU_ID: {
        await chrome.runtime.openOptionsPage();
        break;
      }

      case UPDATE_MUTATION_CONFIG_MENU_ID: {
        try {
          await this.extensionConfigService.fetchRemoteConfig();
        }
        catch (error) {
          if (!(await this.handleAuthenticationError(error))) {
            throw error;
          }
        }

        break;
      }
    }
  }

  async addToAllowlist(
    tabId: number,
  ): Promise<void> {
    const tab = this.tabsService.getTab(tabId);

    if (!tab) {
      return;
    }

    await this.tabsService.addToAllowlist(
      tab.origin,
    );
  }

  private async matchTabsWithChrome(): Promise<void> {
    const chromeTabs = new Map(
      (await chrome.tabs.query({}))
        .filter(tab => tab.id !== undefined)
        .map(tab => [tab.id, tab] as const),
    );

    const orphanedTabIds: number[] = [];

    for (const tab of this.tabsService.getTabs()) {
      const chromeTab = chromeTabs.get(tab.tabId);

      if (!chromeTab) {
        orphanedTabIds.push(tab.tabId);
        continue;
      }

      if (chromeTab.url && chromeTab.url !== tab.url) {
        await this.tabsService.upsertTab(
          tab.tabId,
          chromeTab.url,
          chromeTab.windowId,
          chromeTab.title,
        );
      } else if (chromeTab.url) {
        const connected =
          await this.tabsService.isInjected(
            tab.tabId,
          );

        await this.tabsService.setConnected(
          tab.tabId,
          connected,
        );
      }
    }

    await this.tabsService.removeTabs(
      orphanedTabIds,
    );
  }

  private async handleAuthenticationExpired(): Promise<void> {
    if (!this.authenticationExpiredPromise) {
      this.authenticationExpiredPromise =
        (async () => {
          if (this.authService.isAccessTokenMissing()) {
            return;
          }

          await this.authService.clearTokens();

          await this.badgeService.setUnauthenticatedWithTabs(
            this.tabsService.getTabs(),
          );

          await this.authService.openLogin();
        })().finally(() => {
          this.authenticationExpiredPromise = undefined;
        });
    }

    return this.authenticationExpiredPromise;
  }

  private async handleAuthenticationError(
    error: unknown,
  ): Promise<boolean> {
    if (error instanceof AuthenticationExpiredError) {
      await this.handleAuthenticationExpired();

      return true;
    }

    if (error instanceof MissingAccessTokenError) {
      await this.badgeService.setUnauthenticatedWithTabs(
        this.tabsService.getTabs(),
      );

      return true;
    }

    return false;
  }

  private async updateCurrentBadge(): Promise<void> {
    if (this.authService.isAccessTokenMissing()) {
      return;
    }
    await this.badgeService.updateBadge(
      this.tabsService.getTabs(),
      this.extensionService.isMountEnabled(),
      this.activeSessionService.getActiveSession(),
    );
  }
}
