import {
  createButton,
} from "../../components/button";

import {
  createCaptureIndicator,
} from "../../components/captureIndicator";

import {
  createCard,
  createCardBody,
  createCardFooter,
  createCardHeader,
} from "../../components/card";

import {
  createDivider,
} from "../../components/divider";

import {
  createChevronDown,
} from "../../components/icons/chevronDown";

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
  createLayoutHeader,
} from "../../components/icons/layoutHeader";

import {
  createPauseFill,
} from "../../components/icons/pauseFill";

import {
  createPlayFill,
} from "../../components/icons/playFill";

import {
  createSquareFill,
} from "../../components/icons/squareFill";

import {
  addToAllowlist,
  collapsePanel,
  excludeTab,
  includeTab,
  openOptionsPage,
  pauseSession,
  promptHostPermission,
  resumeSession,
  requestSessionEnd,
} from "../../message/backgroundClient";

import type {
  ActiveSession,
  TabState,
} from "@/shared/types";

import type {
  DialogState,
} from "../../types";

import type {
  UpdatableComponentInstance,
} from "../types";

type Props = {
  onError: (
    message: string,
  ) => void;

  onShowDialog: (
    dialog: DialogState,
  ) => void;

  onHideDialog: () => void;
};

type ExpandedState = {
  activeSession?: ActiveSession;
  captureActivity?: boolean;
  currentTab?: TabState;
  numberOfRecordingTabs: number;
};

export function createExpanded({
  onError,
  onShowDialog,
  onHideDialog,
}: Props): UpdatableComponentInstance<
  ExpandedState
> {
  let state: ExpandedState = {
    numberOfRecordingTabs: 0,
  };

  /*
   * Event handlers
   */

  const handleError = (
    error: unknown,
  ): void => {
    const message =
      error instanceof Error
        ? error.message
        : String(error);

    onError(
      `${message} Please reload the page.`,
    );
  };

  const handleAddToAllowlist =
    async () => {
      try {
        await addToAllowlist();
      } catch (error) {
        handleError(error);
      }
    };

  const handleCollapsePanel =
    async () => {
      try {
        await collapsePanel();
      } catch (error) {
        handleError(error);
      }
    };

  const handleExcludeTab =
    async () => {
      try {
        await excludeTab();
      } catch (error) {
        handleError(error);
      }
    };

  const handleIncludeTab =
    async () => {
      try {
        await includeTab();
      } catch (error) {
        handleError(error);
      }
    };

  const handleOpenOptionsPage =
    async () => {
      try {
        await openOptionsPage();
      } catch (error) {
        handleError(error);
      }
    };

  const handlePauseResumeSession =
    async () => {
      try {
        if (
          state.activeSession?.captureState ===
          "recording"
        ) {
          await pauseSession();
        } else {
          await resumeSession();
        }
      } catch (error) {
        handleError(error);
      }
    };

  const handlePromptHostPermission =
    async () => {
      try {
        await promptHostPermission();
      } catch (error) {
        handleError(error);
      }
    };

  const handleRequestEndSession =
    async () => {
      try {
        await requestSessionEnd();
      } catch (error) {
        handleError(error);
      }
    };

  const promptTemporaryPermission =
    async () => {
      const url =
        state.currentTab?.url;

      if (!url) {
        return;
      }

      try {
        const domain =
          new URL(url).hostname;

        await includeTab();

        onShowDialog({
          message:
            `Capturing ${domain} this session. ` +
            "Save to your defaults for next time?",

          confirmText: "Save",
          cancelText: "Not now",

          onConfirm: async () => {
            await handleAddToAllowlist();
            onHideDialog();
          },

          onCancel:
            onHideDialog,
        });
      } catch (error) {
        handleError(error);
      }
    };

  const handleScopePress =
    async () => {
      switch (
        state.currentTab?.recordingScope
      ) {
        case "recording":
          await handleExcludeTab();
          break;

        case "excluded":
          await handleIncludeTab();
          break;

        case "not_in_scope":
          await promptTemporaryPermission();
          break;

        case "no_permission":
          await handlePromptHostPermission();
          break;
      }
    };

  /*
   * Container
   */

  const container =
    document.createElement("div");

  container.className =
    "flex items-center";

  const card =
    createCard({
      className: "w-80",
    });

  /*
   * Header
   */

  const header =
    createCardHeader({
      className:
        "py-2 px-4 justify-between items-center",
    });

  const status =
    document.createElement("div");

  status.className =
    "flex gap-x-2 items-center";

  const captureIndicator =
    createCaptureIndicator();

  const statusText =
    document.createElement("p");

  status.append(
    captureIndicator.element,
    statusText,
  );

  const headerActions =
    document.createElement("div");

  headerActions.className =
    "flex gap-x-2 items-center";

  const tabCount =
    document.createElement("span");

  const tabsButton =
    createButton({
      startContent:
        createLayoutHeader(),

      size: "sm",

      onPress:
        handleOpenOptionsPage,
    });

  tabsButton.appendChild(
    tabCount,
  );

  const collapseButton =
    createButton({
      startContent:
        createChevronDown(),

      size: "sm",
      isIconOnly: true,

      onPress:
        handleCollapsePanel,
    });

  headerActions.append(
    tabsButton,
    collapseButton,
  );

  header.append(
    status,
    headerActions,
  );

  /*
   * Body
   */

  const body =
    createCardBody({
      className:
        "pb-4 px-4",
    });

  const sessionActions =
    document.createElement("div");

  sessionActions.className =
    "flex gap-x-4";

  const pauseResumeIcon =
    document.createElement("span");

  const pauseResumeText =
    document.createElement("span");

  const pauseResumeButton =
    createButton({
      className:
        "w-full border border-amber-400 text-amber-700 font-medium",

      onPress:
        handlePauseResumeSession,
    });

  pauseResumeButton.append(
    pauseResumeIcon,
    pauseResumeText,
  );

  const stopButton =
    createButton({
      text: "Stop",

      startContent:
        createSquareFill(),

      className:
        "w-full border border-red-600 text-red-700 font-medium",

      onPress:
        handleRequestEndSession,
    });

  sessionActions.append(
    pauseResumeButton,
    stopButton,
  );

  const warning =
    document.createElement("p");

  warning.className =
    "pt-2 text-sm text-amber-700";

  warning.textContent =
    "Capture suspended — no events recorded while paused.";

  body.append(
    sessionActions,
    warning,
  );

  /*
   * Divider
   */

  const divider =
    createDivider();

  /*
   * Footer
   */

  const footer =
    createCardFooter({
      className:
        "py-2 px-4",
    });

  const tabAction =
    document.createElement("div");

  tabAction.className =
    "flex gap-x-4 items-center";

  const scopeIcon =
    document.createElement("span");

  const scopeButton =
    createButton({
      isIconOnly: true,
      size: "sm",

      onPress:
        handleScopePress,
    });

  scopeButton.appendChild(
    scopeIcon,
  );

  const scopeText =
    document.createElement("span");

  const actionStatus =
    document.createElement("span");

  actionStatus.className =
    "font-medium";

  scopeText.append(
    "This tab · ",
    actionStatus,
  );

  tabAction.append(
    scopeButton,
    scopeText,
  );

  footer.appendChild(
    tabAction,
  );

  /*
   * Assemble
   */

  card.append(
    header,
    body,
    divider,
    footer,
  );

  container.appendChild(
    card,
  );

  /*
   * Update
   */

  const update = (
    nextState: ExpandedState,
  ): void => {
    const {
      captureActivity,
      ...rest
    } = nextState;

    state = rest;

    const {
      activeSession,
      currentTab,
      numberOfRecordingTabs,
    } = state;

    const isRecording =
      activeSession?.captureState ===
      "recording";

    const isCaptureEnabled =
      isRecording &&
      currentTab?.recordingScope === "recording" &&
      currentTab.connected === true;

    /*
     * Recording status
     */

    captureIndicator.update({
      isRecording,
      isCaptureEnabled,
      captureActivity,
    });

    status.className =
      isRecording
        ? "flex gap-x-2 items-center text-red-700"
        : "flex gap-x-2 items-center text-amber-700";

    statusText.textContent =
      isRecording
        ? "Recording"
        : "Paused";

    /*
     * Tab count
     */

    tabCount.textContent =
      String(numberOfRecordingTabs);

    /*
     * Pause / Resume
     */

    pauseResumeIcon.replaceChildren(
      isRecording
        ? createPauseFill()
        : createPlayFill(),
    );

    pauseResumeText.textContent =
      isRecording
        ? "Pause"
        : "Resume";

    warning.hidden =
      !!activeSession &&
      activeSession.captureState !== "paused";

    /*
     * Tab scope
     */

    let actionText =
      "this URL is not supported";

    let actionClassName =
      "text-gray-500";

    let icon: SVGSVGElement;

    let canPressScope = true;

    switch (
      currentTab?.recordingScope
    ) {
      case "recording":
        icon =
          createEye();

        actionText =
          isRecording
            ? "recording"
            : "paused";

        actionClassName =
          isRecording
            ? "text-red-700"
            : "text-amber-700";
        break;

      case "excluded":
        icon =
          createEyeSlash();

        actionText =
          "excluded";
        break;

      case "not_in_scope":
        icon =
          createEyeClosed();

        actionText =
          "not in scope";
        break;

      case "no_permission":
        icon =
          createEyeClosed();

        actionText =
          "no permission";
        break;

      default:
        icon =
          createEyeClosed();

        canPressScope = false;
        break;
    }

    scopeIcon.replaceChildren(
      icon,
    );

    scopeButton.classList.remove(
      "text-gray-500",
      "text-red-700",
      "text-amber-700",
    );

    scopeButton.classList.add(
      actionClassName,
    );

    scopeButton.disabled =
      !canPressScope;

    actionStatus.className =
      `${actionClassName} font-medium`;

    actionStatus.textContent =
      actionText;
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