import type {
  MutationConfig,
  MutationConfigs,
} from "@/shared/mutation-config";

import type { Platform } from "@/shared/platforms";

const STORAGE_KEY = "mutationConfigs";

export class MutationConfigRepository {
  private configs: MutationConfigs = {};

  async initialize(): Promise<void> {
    const result = await chrome.storage.local.get<{
      mutationConfigs?: MutationConfigs;
    }>(STORAGE_KEY);

    this.configs = result.mutationConfigs ?? {};
  }

  /**
   * Replaces all configs with the latest remote configs.
   */
  async setConfigs(
    configs: MutationConfigs,
  ): Promise<void> {
    await chrome.storage.local.set({
      [STORAGE_KEY]: configs,
    });

    this.configs = configs;
  }

  async removeConfig(
    platform: Platform,
  ): Promise<void> {
    const configs = { ...this.configs };

    delete configs[platform];

    await this.setConfigs(configs);
  }

  getConfig(
    platform: Platform,
  ): MutationConfig | undefined {
    return this.configs[platform];
  }

  getAllConfigs(): MutationConfigs {
    return { ...this.configs };
  }

  async clearConfigs(): Promise<void> {
    await chrome.storage.local.remove(STORAGE_KEY);
    this.configs = {};
  }
}
