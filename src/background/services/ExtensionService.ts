import type { AllowlistRepository } from "../repositories/AllowlistRepository";
import type { ExtensionConfigRepository } from "../repositories/ExtensionConfigRepository";
import type { ExtensionSettingsRepository } from "../repositories/ExtensionSettingsRepository";
import type { ContentScriptClient } from "../clients/ContentScriptClient";

import type {
  OptionsPage,
  OptionsState,
} from "@/shared/types";

import { PLATFORM_HOSTS } from "@/shared/platforms";

import {
  DEFAULT_MUTATION_CONFIGS,
} from "@/shared/mutation-config";

export class ExtensionService {
  private readonly allowlistRepository: AllowlistRepository;
  private readonly extensionConfigRepository: ExtensionConfigRepository;
  private readonly extensionRepository: ExtensionSettingsRepository;
  private readonly contentScriptClient: ContentScriptClient;

  constructor(
    allowlistRepository: AllowlistRepository,
    extensionConfigRepository: ExtensionConfigRepository,
    extensionRepository: ExtensionSettingsRepository,
    contentScriptClient: ContentScriptClient,
  ) {
    this.allowlistRepository = allowlistRepository;
    this.extensionConfigRepository = extensionConfigRepository;
    this.extensionRepository = extensionRepository;
    this.contentScriptClient = contentScriptClient;
  }

  async initializeDefaults(): Promise<void> {
    // Initialize default origins
    const origins = Object.values(PLATFORM_HOSTS)
      .flat()
      .map(host => `https://${host}`);

    await this.allowlistRepository.addOrigins(origins);

    // Initialize client ID
    if (!this.extensionConfigRepository.getClientId()) {
      const clientId = crypto.randomUUID();
      await this.extensionConfigRepository.setClientId(clientId);
    }

    // Initialize default extension config
    if (!this.extensionConfigRepository.getConfig()) {
      await this.extensionConfigRepository.setConfig({
        configVersion: chrome.runtime.getManifest().version,
        mutationConfigs: DEFAULT_MUTATION_CONFIGS,
        siteBlacklist: [],
      });
    }
  }

  isMountEnabled(): boolean {
    return this.extensionRepository.isMountEnabled();
  }

  getOptionsPage(): OptionsPage | undefined {
    return this.extensionRepository.getOptionsPage();
  }

  async mount(): Promise<void> {
    if (this.isMountEnabled()) {
      return;
    }
  
    await this.extensionRepository.setMountEnabled(true);

    this.notifyMountUpdated();
  }

  async unmount(): Promise<void> {
    if (!this.isMountEnabled()) {
      return;
    }

    await this.extensionRepository.setMountEnabled(false);

    this.notifyMountUpdated();
  }

  async setOptionsPage(
    page?: OptionsPage,
  ): Promise<void> {
    await this.extensionRepository.setOptionsPage(page);

    this.notifyOptionsPageUpdated();
  }

  notifyOptions(
    optionsState: OptionsState,
  ) {
    this.contentScriptClient.broadcast({
      type: "OPTIONS/INITIALIZED",
      payload: optionsState,
    });
  }

  private notifyMountUpdated() {
    this.contentScriptClient.broadcast({
      type: "MOUNT/UPDATED",
      payload: {
        mounted: this.isMountEnabled(),
      },
    });
  }

  private notifyOptionsPageUpdated(): void {
    this.contentScriptClient.broadcast({
      type: "OPTIONS_PAGE/UPDATED",
      payload: {
        page: this.getOptionsPage(),
      },
    });
  }
}
