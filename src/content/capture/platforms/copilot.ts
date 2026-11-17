import { sendUserTrace } from "../../message/backgroundClient";

import {
  createCopilotMutationListener,
} from "../handlers/mutation/copilot";

import { ListenerGroup } from "../listener/ListenerGroup";
import { observe } from "../listener/observe";
import { mountCommonListeners } from "./common";

import type {
  MutationConfig,
} from "@/shared/mutation-config";

import type { Overlay } from "../../overlay/Overlay";
import type { Dispose } from "../types";

const copilotMutationConfig: MutationObserverInit = {
  childList: true,
  subtree: true,
  characterData: true,
};

export const copilotPlatform = {
  mount(
    config?: MutationConfig,
    overlay?: Overlay,
  ): Dispose {
    const group = new ListenerGroup();

    group.add(
      mountCommonListeners(
        overlay,
        {
          keydown: { capture: true },
          input: { capture: true },
        },
      ),
    );

    if (config) {
      group.add(
        observe(
          document.body,
          copilotMutationConfig,
          createCopilotMutationListener(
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
