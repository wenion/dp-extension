import type { MutationConfig } from "@/shared/mutation-config";
import type { Platform } from "@/shared/platforms";

import { chatgptPlatform } from "./platforms/chatGPT";
import { copilotPlatform } from "./platforms/copilot";
import { claudePlatform } from "./platforms/claude";
import { defaultPlatform } from "./platforms/default";
import { geminiPlatform } from "./platforms/gemini";
import { googleDocsPlatform } from "./platforms/googleDocs";
import { overleafPlatform } from "./platforms/overleaf";

import type { Dispose } from "./types";
import type { Overlay } from "../overlay/Overlay";

export interface SitePlatform {
  mount(
    config?: MutationConfig,
    overlay?: Overlay,
  ): Dispose;
}

export const registry: Record<Platform, SitePlatform> = {
  chatgpt: chatgptPlatform,
  copilot: copilotPlatform,
  gemini: geminiPlatform,
  claude: claudePlatform,
  overleaf: overleafPlatform,
  googleDocs: googleDocsPlatform,
  default: defaultPlatform,
};

export function initializeSite(
  platform: Platform,
  config?: MutationConfig,
  overlay?: Overlay,
): Dispose {
  return registry[platform].mount(
    config,
    overlay,
  );
}
