import { MutationConfigApi } from "../api/MutationConfigApi";

import { getPlatformFromUrl } from "@/shared/platforms";

import type { Platform } from "@/shared/platforms";
import type { MutationConfig } from "@/shared/mutation-config";

import type { MutationConfigRepository } from "../repositories/MutationConfigRepository";

export class MutationConfigService {
  private readonly mutationConfigApi: MutationConfigApi;
  private readonly mutationConfigRepository: MutationConfigRepository;

  constructor(
    mutationConfigApi: MutationConfigApi,
    mutationConfigRepository: MutationConfigRepository,
  ) {
    this.mutationConfigApi = mutationConfigApi;
    this.mutationConfigRepository = mutationConfigRepository;
  }

  async fetchRemoteConfigs(): Promise<void> {
    try {
      const configs = await this.mutationConfigApi.sync(
        this.mutationConfigRepository.getAllConfigs()
      );

      await this.mutationConfigRepository.setConfigs(
        configs,
      );
    } catch (error) {
      console.warn(
        "Failed to fetch remote mutation configs:",
        error,
      );
    }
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

    return this.mutationConfigRepository.getConfig(
      platform,
    );
  }
}
