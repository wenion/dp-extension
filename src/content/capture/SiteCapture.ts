import type { MutationConfig } from "@/shared/mutation-config";

import { getPlatformFromUrl } from "@/shared/platforms";
import type { Platform } from "@/shared/platforms";

import { initializeSite } from "./registry";

import type { Overlay } from "../overlay/Overlay";
import type { Dispose } from "./types";

export class SiteCapture {
  private platform?: Platform;
  private dispose?: Dispose;

  getPlatform(): Platform | undefined {
    return this.platform;
  }

  start(
    url: string,
    config?: MutationConfig,
    overlay?: Overlay,
  ): boolean {
    if (this.dispose) {
      return false;
    }

    const platform = getPlatformFromUrl(url);

    this.dispose = initializeSite(
      platform,
      config,
      overlay,
    );

    this.platform = platform;

    return true;
  }

  stop(): boolean {
    if (!this.dispose) {
      return false;
    }

    this.dispose();

    this.dispose = undefined;
    this.platform = undefined;

    return true;
  }
}
