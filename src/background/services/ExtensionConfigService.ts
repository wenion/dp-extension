
import { ExtensionConfigApi } from "../api/ExtensionConfigApi";

import { getPlatformFromUrl } from "@/shared/platforms";

import type { Platform } from "@/shared/platforms";
import type { MutationConfig } from "@/shared/mutation-config";

import type {
  ExtensionConfig,
  SiteBlacklistRule,
} from "@/shared/extension-config";

import type { ExtensionConfigRepository } from "../repositories/ExtensionConfigRepository";

export class ExtensionConfigService {
  private readonly extensionConfigApi: ExtensionConfigApi;
  private readonly extensionConfigRepository: ExtensionConfigRepository;

  constructor(
    extensionConfigApi: ExtensionConfigApi,
    extensionConfigRepository: ExtensionConfigRepository,
  ) {
    this.extensionConfigApi = extensionConfigApi;
    this.extensionConfigRepository = extensionConfigRepository;
  }

  async fetchRemoteConfig(): Promise<void> {
    try {
      const clientId =
        this.extensionConfigRepository.getClientId();

      const configVersion =
        this.extensionConfigRepository.getConfigVersion();

      const response = await this.extensionConfigApi.sync(
        clientId,
        configVersion,
      );

      if (
        response.configFound &&
        response.configVersion
      ) {
        await this.extensionConfigRepository.setConfig({
          configVersion: response.configVersion,
          mutationConfigs: response.mutationConfigs,
          siteBlacklist: response.siteBlacklist,
        });
      }

      if (clientId !== response.clientId) {
        await this.extensionConfigRepository.setClientId(
          response.clientId
        );
      }
    } catch (error) {
      console.warn(
        "Failed to fetch remote extension config:",
        error,
      );
    }
  }

  getConfigVersion(): string | undefined {
    return this.extensionConfigRepository
      .getConfigVersion();
  }

  getMutationConfigFromUrl(
    url: string,
  ): MutationConfig | undefined {
    const platform = getPlatformFromUrl(url);

    return this.getMutationConfig(platform);
  }

  getMutationConfig(
    platform?: Platform,
  ): MutationConfig | undefined {
    if (!platform) {
      return undefined;
    }

    return this.extensionConfigRepository.getMutationConfig(
      platform,
    );
  }

  getSiteBlacklist(): SiteBlacklistRule[] {
    return this.extensionConfigRepository
      .getSiteBlacklist();
  }
}
