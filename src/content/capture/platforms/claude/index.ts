import { sendUserTrace } from "../../../message/backgroundClient";

import { ListenerGroup } from "../../listener/ListenerGroup";
import { mountCommonListeners } from "../common";

import { observe } from "../../listener/observe";
import {
  createClaudeMutationListener,
} from "../../handlers/mutation/claude";

import type { MutationConfig } from "@/shared/mutation-config";
import type { Overlay } from "../../../overlay/Overlay";
import type { Dispose } from "../../types";

const claudeMutationConfig: MutationObserverInit = {
  childList: true, // Watch for addition or removal of child nodes
  attributes: true, // Watch for changes to attributes
  subtree: true,   // Watch for changes in descendant nodes
  characterData: true, // Text content changed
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

    // group.add(
    //   mountClaudeFetch(sendUserTrace),
    // );

    if (config) {
      group.add(
        observe(
          document.body,
          claudeMutationConfig,
          createClaudeMutationListener(
            config,
            async trace => {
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
