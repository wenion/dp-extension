import { sendUserTrace } from "../../message/backgroundClient";

import { ListenerGroup } from "../listener/ListenerGroup";
import { mountCommonListeners } from "./common";
import { observe } from "../listener/observe";
import {
  createGeminiMutationListener,
} from "../handlers/mutation/gemini";

import type {
  MutationConfig,
} from "@/shared/mutation-config";

import type { Overlay } from "../../overlay/Overlay";
import type { Dispose } from "../types";

const geminiMutationConfig: MutationObserverInit = {
  childList: true,
  attributes: true,
  attributeFilter: ["id"],
  subtree: true,
  characterData: true,
};

export const geminiPlatform = {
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
          geminiMutationConfig,
          createGeminiMutationListener(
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
