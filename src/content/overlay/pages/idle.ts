import {
  createButton,
} from "../../components/button";

import {
  createTriangleRightFill,
} from "../../components/icons/triangleRightFill";

import {
  startSession,
} from "../../message/backgroundClient";

import type {
  ComponentInstance,
} from "../types";

type Props = {
  onError: (
    message: string,
  ) => void;
};

export function createIdle({
  onError,
}: Props): ComponentInstance {
  const container =
    document.createElement("div");

  container.className =
    "flex gap-4 items-center";

  const handleStartSession =
    async () => {
      try {
        await startSession();
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : String(error);

        onError(
          `${message} Please reload the page.`,
        );
      }
    };

  const button =
    createButton({
      text: "Start session",

      startContent:
        createTriangleRightFill(),

      className:
        "bg-white hover:bg-gray-50 active:bg-gray-100 shadow-md",

      onPress:
        handleStartSession,
    });

  container.appendChild(
    button,
  );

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
    unmount,
  };
}