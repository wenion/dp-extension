import {
  PLATFORM_HOSTS,
} from "./constants";

import type {
  Platform,
} from "./types";

export function getPlatformFromUrl(
  url: string,
): Platform {
  const { hostname, pathname } = new URL(url);

  for (const [platform, hosts] of Object.entries(
    PLATFORM_HOSTS,
  )) {
    if (!(hosts as readonly string[]).includes(
      hostname.toLowerCase(),
    )) {
      continue;
    }

    if (
      platform === "googleDocs" &&
      !pathname.includes("/document/")
    ) {
      continue;
    }

    return platform as Platform;
  }

  return "default";
}
