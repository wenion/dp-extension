import {
  createButton,
} from "../../components/button";

import {
  createCaptureIndicator,
} from "../../components/captureIndicator";

import {
  createEye,
} from "../../components/icons/eye";

import {
  createEyeClosed,
} from "../../components/icons/eyeClosed";

import {
  createEyeSlash,
} from "../../components/icons/eyeSlash";

import {
  expandPanel,
} from "../../message/backgroundClient";

import type {
  ActiveSession,
  TabState,
} from "@/shared/types";

import type {
  UpdatableComponentInstance,
} from "../types";

type Props = {
  onError: (message: string) => void;
};

type CollapsedState = {
  activeSession?: ActiveSession;
  captureActivity?: boolean;
  currentTab?: TabState;
  numberOfRecordingTabs: number;
};

export function createCollapsed({
  onError,
}: Props): UpdatableComponentInstance<CollapsedState> {
  const container =
    document.createElement("div");

  container.className =
    "flex items-center justify-center";

  /*
   * Event handlers
   */

  const handleExpandPanel =
    async () => {
      try {
        await expandPanel();
      } catch (error) {
        onError(
          `${error instanceof Error
            ? error.message
            : String(error)} Please reload the page.`,
        );
      }
    };

  /*
   * Components
   */

  const captureIndicator =
    createCaptureIndicator();

  const scope =
    document.createElement("span");

  const tabCount =
    document.createElement("span");

  const button =
    createButton({
      className:
        "gap-4 bg-white hover:bg-gray-50 active:bg-gray-100 shadow-md",

      onPress:
        handleExpandPanel,
    });

  button.append(
    captureIndicator.element,
    scope,
    tabCount,
  );

  container.appendChild(button);

  /*
   * Update
   */

  const update = ({
    activeSession,
    captureActivity,
    currentTab,
    numberOfRecordingTabs,
  }: CollapsedState): void => {
    const isRecording =
      activeSession?.captureState === "recording";

    const isCaptureEnabled =
      isRecording &&
      currentTab?.recordingScope === "recording" &&
      currentTab.connected === true;

    /*
     * Capture status
     */

    captureIndicator.update({
      isRecording,
      isCaptureEnabled,
      captureActivity,
    });

    /*
     * Recording scope
     */

    let scopeIcon: SVGSVGElement;

    switch (currentTab?.recordingScope) {
      case "recording":
        scopeIcon = createEye();
        break;

      case "excluded":
        scopeIcon = createEyeSlash();
        break;

      default:
        scopeIcon = createEyeClosed();
        break;
    }

    scope.replaceChildren(
      scopeIcon,
    );

    /*
     * Tab count
     */

    tabCount.textContent =
      String(numberOfRecordingTabs);
  };

  /*
   * Lifecycle
   */

  const mount = (
    parent: HTMLElement,
  ): void => {
    parent.appendChild(container);
  };

  const unmount = (): void => {
    captureIndicator.reset();

    container.remove();
  };

  return {
    mount,
    update,
    unmount,
  };
}
