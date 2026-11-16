import {
  createButton,
} from "../../components/button";

import {
  createCard,
  createCardBody,
  createCardFooter,
  createCardHeader,
} from "../../components/card";

import {
  createInput,
} from "../../components/input";

import {
  createArrowUpFromLine,
} from "../../components/icons/arrowUpFromLine";

import {
  cancelSessionEndRequest,
  endSession,
} from "../../message/backgroundClient";

import type {
  ActiveSession,
} from "@/shared/types";

import type {
  UpdatableComponentInstance,
} from "../types";

type Props = {
  onError: (message: string) => void;
};

type EndConfirmationState = {
  activeSession?: ActiveSession;
  numberOfRecordingTabs: number;
};

export function createEndConfirmation({
  onError,
}: Props): UpdatableComponentInstance<
  EndConfirmationState
> {
  let sessionName = "";

  const getDuration = (
    activeSession?: ActiveSession,
  ): string => {
    if (!activeSession?.startedAt) {
      return "00:00";
    }

    const totalSeconds = Math.max(
      0,
      Math.floor(
        (Date.now() - activeSession.startedAt) / 1000,
      ),
    );

    const hours = Math.floor(
      totalSeconds / 3600,
    );

    const minutes = Math.floor(
      (totalSeconds % 3600) / 60,
    );

    const seconds =
      totalSeconds % 60;

    if (hours > 0) {
      return [
        hours,
        String(minutes).padStart(2, "0"),
        String(seconds).padStart(2, "0"),
      ].join(":");
    }

    return [
      String(minutes).padStart(2, "0"),
      String(seconds).padStart(2, "0"),
    ].join(":");
  };

  const handleCancelSessionEndRequest =
    async () => {
      try {
        await cancelSessionEndRequest();
      } catch (error) {
        if (!(error instanceof Error)) {
          throw error;
        }

        onError(
          `${error.message} Please reload the page.`,
        );
      }
    };

  const handleEndSession =
    async () => {
      try {
        await endSession(
          sessionName.trim() || undefined,
        );
      } catch (error) {
        if (!(error instanceof Error)) {
          throw error;
        }

        onError(
          `${error.message} Please reload the page.`,
        );
      }
    };

  const container =
    document.createElement("div");

  container.className =
    "flex gap-4 items-center";

  const card =
    createCard({
      className: "w-80",
    });

  /*
   * Header
   */

  const cardHeader =
    createCardHeader({
      className:
        "flex py-2 justify-between items-center",
    });

  const title =
    document.createElement("span");

  title.className =
    "text-lg font-bold";

  title.textContent =
    "End session?";

  const status =
    document.createElement("div");

  status.className =
    "flex items-center gap-2 text-sm text-gray-500";

  const duration =
    document.createElement("span");

  const separator =
    document.createElement("span");

  separator.textContent = "·";

  const tabs =
    document.createElement("span");

  status.append(
    duration,
    separator,
    tabs,
  );

  cardHeader.append(
    title,
    status,
  );

  /*
   * Body
   */

  const cardBody =
    createCardBody({
      className: "px-4 py-0",
    });

  const description =
    document.createElement("p");

  description.className =
    "text-sm";

  description.textContent =
    "Recording stops and the session uploads to the database.";

  cardBody.appendChild(
    description,
  );

  /*
   * Session name
   */

  const inputContainer =
    document.createElement("div");

  inputContainer.className =
    "mt-2";

  const label =
    document.createElement("label");

  label.htmlFor =
    "session-name";

  label.className =
    "block mb-1 text-sm font-bold";

  label.textContent =
    "Session name";

  const input = createInput({
    id: "session-name",
    placeholder: "Enter session name",
    maxLength: 100,

    onInput: () => {
      sessionName = input.value;
    },

    onKeyDown: event => {
      event.stopPropagation();

      if (event.key === "Enter") {
        event.preventDefault();

        void handleEndSession();
      }
    },
  });

  inputContainer.append(
    label,
    input,
  );

  cardBody.appendChild(
    inputContainer,
  );

  /*
   * Footer
   */

  const cardFooter =
    createCardFooter({
      className:
        "flex gap-4 justify-between items-center",
    });

  const cancelButton =
    createButton({
      text: "Keep recording",
      className:
        "w-full h-11 px-5 border font-medium",
      onPress:
        handleCancelSessionEndRequest,
    });

  const endButton =
    createButton({
      text: "End & upload",
      startContent:
        createArrowUpFromLine(),
      className:
        "w-full px-0 h-11 border bg-red-700 text-white text-xs font-medium hover:bg-red-500",
      onPress:
        handleEndSession,
    });

  cardFooter.append(
    cancelButton,
    endButton,
  );

  card.append(
    cardHeader,
    cardBody,
    cardFooter,
  );

  container.appendChild(card);

  /*
   * Update
   */

  const update = ({
    activeSession,
    numberOfRecordingTabs,
  }: EndConfirmationState): void => {
    duration.textContent =
      getDuration(activeSession);

    tabs.textContent =
      numberOfRecordingTabs > 0
        ? `${numberOfRecordingTabs} ${
            numberOfRecordingTabs === 1
              ? "tab"
              : "tabs"
          }`
        : String(numberOfRecordingTabs);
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
    container.remove();
  };

  return {
    mount,
    update,
    unmount,
  };
}