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

export function createShadowHostContent(
  initialState: Partial<OverlayContentState>,
): UpdatableComponentInstance<
  Partial<OverlayContentState>
> {
  const {
    captureActivity: _,
    ...rest
  } = initialState;

  let state = rest;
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

  const puck =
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
    const {
      captureActivity,
      ...rest
    } = nextState;

    state = {
      ...state,
      ...rest,
    };

    if (!isMounted) {
      return;
    }

    puck.update({
      ...state,
      captureActivity,
    });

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

    puck.mount(parent);
    popup.mount(parent);

    isMounted = true;

    puck.update(state);
    popup.update(state.dialog);
  };

  const unmount = (): void => {
    if (!isMounted) {
      return;
    }

    isMounted = false;

    popup.unmount();
    puck.unmount();
  };

  return {
    mount,
    update,
    unmount,
  };
}