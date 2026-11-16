import {
  createPuck,
} from "./puck";

import {
  createPopup,
} from "./popup";

import {
  createDraggableContainer,
} from "./draggable";

import type {
  DialogState,
  OverlayContentState,
} from "../types";

import type {
  UpdatableComponentInstance,
} from "./types";

export function createOverlayContent(
  state: Partial<OverlayContentState>,
): UpdatableComponentInstance<
  Partial<OverlayContentState>
> {
  let isMounted = false;

  /*
   * Event handlers
   */

  const onError = (
    message: string,
  ): void => {
    update({
      notice: message,
      dialog: undefined,
    });
  };

  const onShowDialog = (
    dialog: DialogState,
  ): void => {
    update({
      dialog,
    });
  };

  const onHideDialog = (): void => {
    update({
      dialog: undefined,
    });
  };

  /*
   * Components
   */

  const draggable =
    createDraggableContainer(
      createPuck({
        onError,
        onShowDialog,
        onHideDialog,
      }),
    );

  const popup =
    createPopup();

  /*
   * Update
   */

  const update = (
    nextState: Partial<OverlayContentState>,
  ): void => {
    state = {
      ...state,
      ...nextState,
    };

    if (!isMounted) {
      return;
    }

    draggable.update(state);

    popup.update(state.dialog);
  };

  /*
   * Lifecycle
   */

  const mount = (
    parent: HTMLElement,
  ): void => {
    if (isMounted) {
      return;
    }

    draggable.mount(parent);
    popup.mount(parent);

    isMounted = true;

    draggable.update(state);
    popup.update(state.dialog);
  };

  const unmount = (): void => {
    if (!isMounted) {
      return;
    }

    isMounted = false;

    popup.unmount();
    draggable.unmount();
  };

  return {
    mount,
    update,
    unmount,
  };
}