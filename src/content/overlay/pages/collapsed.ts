import {
  createButton,
} from "../../components/button";

import {
  createCircleFill,
} from "../../components/icons/circleFill";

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
  createPauseFill,
} from "../../components/icons/pauseFill";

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

  const captureStatus =
    document.createElement("span");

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
    captureStatus,
    scope,
    tabCount,
  );

  container.appendChild(button);

  const update = ({
    activeSession,
    currentTab,
    numberOfRecordingTabs,
  }: CollapsedState): void => {
    const isRecording =
      activeSession?.captureState === "recording";

    const statusIcon =
      isRecording
        ? createCircleFill()
        : createPauseFill();

    statusIcon.classList.add(
      isRecording
        ? "text-red-700"
        : "text-amber-700",
    );

    captureStatus.replaceChildren(
      statusIcon,
    );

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

    tabCount.textContent =
      String(numberOfRecordingTabs);
  };

  const mount = (
    parent: HTMLElement,
  ): void => {
    parent.appendChild(container);
  };

  const unmount = (): void => {
    container.remove();
  };

  return {
    mount,
    update,
    unmount,
  };
}
