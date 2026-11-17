import { sendUserTrace } from "../../message/backgroundClient";

import { ListenerGroup } from "../listener/ListenerGroup";
import { mountCommonListeners } from "./common";

import { observe } from "../listener/observe";
import {
  createClaudeMutationListener,
} from "../handlers/mutation/claude";

import type { MutationConfig } from "@/shared/mutation-config";
import type { Overlay } from "../../overlay/Overlay";
import type { Dispose } from "../types";

const claudeMutationConfig: MutationObserverInit = {
  childList: true,
  attributes: true,
  subtree: true,
  characterData: true,
};

export const claudePlatform = {
  mount(
    config?: MutationConfig,
    overlay?: Overlay,
  ): Dispose {
    const group = new ListenerGroup();

    group.add(
      mountCommonListeners(overlay),
    );

    if (config) {
      group.add(
        observe(
          document.body,
          claudeMutationConfig,
          createClaudeMutationListener(
            config,
            async trace => {
              // Notify capture activity.
              overlay?.show({
                captureActivity: true,
              });

              try {
                await sendUserTrace(trace);
              } catch (error) {
                  if (!(error instanceof Error)) {
                    throw error;
                  }
                  overlay?.show({
                  notice: `${error.message} Please reload the page.`,
                });
              }
            },
          ),
        ),
      );
    }

    return () => group.dispose();
  },
};
