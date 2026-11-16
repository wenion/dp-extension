import {
  createCard,
  createCardBody,
  createCardHeader,
} from "../../components/card";

import {
  createSpinner,
} from "../../components/spinner";

import type {
  UpdatableComponentInstance,
} from "../types";

type NoticeState = {
  message?: string;
  loading?: boolean;
};

export function createNotice(): UpdatableComponentInstance<
  NoticeState
> {
  const card =
    createCard({
      className:
        "w-80 min-h-[169px]",
    });

  const header =
    createCardHeader({
      className:
        "justify-center py-2",
    });

  const spinner =
    createSpinner();

  header.appendChild(
    spinner,
  );

  const body =
    createCardBody({
      className:
        "flex items-center justify-center px-4 py-4",
    });

  const text =
    document.createElement("p");

  text.className =
    "text-center text-lg font-medium";

  body.appendChild(
    text,
  );

  card.append(
    header,
    body,
  );

  header.classList.add("hidden");

  /*
   * Update
   */

  const update = ({
    message,
    loading = false,
  }: NoticeState): void => {
    text.textContent =
      message ?? "";

    header.classList.toggle(
      "hidden",
      !loading,
    );
  };

  /*
   * Lifecycle
   */

  const mount = (
    parent: HTMLElement,
  ): void => {
    parent.appendChild(card);
  };

  const unmount = (): void => {
    card.remove();
  };

  return {
    mount,
    update,
    unmount,
  };
}