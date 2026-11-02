// platforms/defaultPlatform.ts

import { mountCommonListeners } from "./common";

import type { MutationConfig } from "@/shared/mutation-config";

import type { Overlay } from "../../overlay/Overlay";
import type { Dispose } from "../types";

export const defaultPlatform = {
  mount(
    config?: MutationConfig,
    overlay?: Overlay,
  ): Dispose {
    return mountCommonListeners(overlay);
  },
};