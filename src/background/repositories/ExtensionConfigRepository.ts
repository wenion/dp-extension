
import type {
  ExtensionConfig,
  SiteBlacklistRule,
} from "@/shared/extension-config";

import type {
  MutationConfig,
  MutationConfigs,
} from "@/shared/mutation-config";

import type { Platform } from "@/shared/platforms";

const CONFIG_STORAGE_KEY = "extensionConfig";
const CLIENT_ID_STORAGE_KEY = "clientId";

export class ExtensionConfigRepository {
  private config?: ExtensionConfig;
  private clientId?: string;

  async initialize(): Promise<void> {
    const {
      extensionConfig,
      clientId,
    } = await chrome.storage.local.get<{
      extensionConfig?: ExtensionConfig;
      clientId?: string;
    }>([
      CONFIG_STORAGE_KEY,
      CLIENT_ID_STORAGE_KEY,
    ]);

    this.config = extensionConfig;

    this.clientId = clientId;
  }

  getClientId(): string | undefined {
    return this.clientId;
  }

  async setClientId(
    clientId: string,
  ): Promise<void> {
    await chrome.storage.local.set({
      [CLIENT_ID_STORAGE_KEY]: clientId,
    });
  }

  async setConfig(
    config: ExtensionConfig,
  ): Promise<void> {
    await chrome.storage.local.set({
      [CONFIG_STORAGE_KEY]: config,
    });

    this.config = config;
  }

  getConfig(): ExtensionConfig | undefined {
    return this.config;
  }

  getConfigVersion(): string | undefined {
    return this.config?.configVersion;
  }

  getMutationConfig(
    platform: Platform,
  ): MutationConfig | undefined {
    return this.config?.mutationConfigs[platform];
  }

  getAllMutationConfigs(): MutationConfigs {
    return {
      ...(this.config?.mutationConfigs ?? {}),
    };
  }

  getSiteBlacklist(): SiteBlacklistRule[] {
    return [
      ...(this.config?.siteBlacklist ?? []),
    ];
  }
}
