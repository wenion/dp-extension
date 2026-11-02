import type { AllowlistRepository } from "../repositories/AllowlistRepository";
import type { ExtensionSettingsRepository } from "../repositories/ExtensionSettingsRepository";
import type { MutationConfigRepository } from "../repositories/MutationConfigRepository";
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
  private readonly extensionRepository: ExtensionSettingsRepository;
  private readonly mutationConfigRepository: MutationConfigRepository;
  private readonly contentScriptClient: ContentScriptClient;

  constructor(
    allowlistRepository: AllowlistRepository,
    extensionRepository: ExtensionSettingsRepository,
    mutationConfigRepository: MutationConfigRepository,
    contentScriptClient: ContentScriptClient,
  ) {
    this.allowlistRepository = allowlistRepository;
    this.extensionRepository = extensionRepository;
    this.mutationConfigRepository = mutationConfigRepository;
    this.contentScriptClient = contentScriptClient;
  }

  async initializeDefaults() {
    // Initialize default origins
    const origins = Object.values(PLATFORM_HOSTS)
      .flat()
      .map(host => `https://${host}`);

    await this.allowlistRepository.addOrigins(origins);

    // Initialize default mutation configs
    await this.mutationConfigRepository.setConfigs(
      DEFAULT_MUTATION_CONFIGS,
    );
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
