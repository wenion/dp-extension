import type {
  DialogState,
} from "../types";

import type {
  UpdatableComponentInstance,
} from "./types";

export function createPopup(): UpdatableComponentInstance<
  DialogState | undefined
> {
  let state: DialogState | undefined;

  const container =
    document.createElement("div");

  container.className = `
    fixed left-6 bottom-6
    z-[2147483647]
    w-80
    rounded-[10px]
    border border-gray-300
    bg-white
    p-4
    text-gray-900
    shadow-xl
    pointer-events-auto
    hidden
  `;

  /*
   * Message
   */

  const message =
    document.createElement("div");

  message.className =
    "mb-4 text-base leading-relaxed";

  /*
   * Actions
   */

  const actions =
    document.createElement("div");

  actions.className =
    "flex justify-end gap-2";

  const cancelButton =
    document.createElement("button");

  cancelButton.type = "button";

  cancelButton.className = `
    rounded-md
    cursor-pointer
    px-[18px] py-1.5
    text-sm text-gray-700
    hover:bg-gray-100
  `;

  const confirmButton =
    document.createElement("button");

  confirmButton.type = "button";

  confirmButton.className = `
    rounded-md
    bg-blue-600
    cursor-pointer
    px-[18px] py-1.5
    text-sm text-white
    hover:bg-blue-700
  `;

  /*
   * Event handlers
   */

  const handleCancel = () => {
    state?.onCancel?.();
  };

  const handleConfirm = () => {
    state?.onConfirm();
  };

  cancelButton.addEventListener(
    "click",
    handleCancel,
  );

  confirmButton.addEventListener(
    "click",
    handleConfirm,
  );

  /*
   * Assemble
   */

  actions.append(
    cancelButton,
    confirmButton,
  );

  container.append(
    message,
    actions,
  );

  /*
   * Update
   */

  const update = (
    nextState: DialogState | undefined,
  ): void => {
    state = nextState;

    container.classList.toggle(
      "hidden",
      !state,
    );

    if (!state) {
      return;
    }

    message.textContent =
      state.message;

    confirmButton.textContent =
      state.confirmText ?? "OK";

    cancelButton.textContent =
      state.cancelText ?? "Not now";

    cancelButton.classList.toggle(
      "hidden",
      !state.onCancel,
    );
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
    update(undefined);

    container.remove();
  };

  return {
    mount,
    update,
    unmount,
  };
}