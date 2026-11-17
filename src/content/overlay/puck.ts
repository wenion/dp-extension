import {
  getCurrentTab,
  getNumberOfRecordingTabs,
  getPage,
} from "./state";

import {
  createIdle,
} from "./pages/idle";

import {
  createCollapsed,
} from "./pages/collapsed";

import {
  createExpanded,
} from "./pages/expanded";

import {
  createNotice,
} from "./pages/notice";

import {
  createEndConfirmation,
} from "./pages/endConfirmation";

import {
  createExitConfirmation,
} from "./pages/exitConfirmation";

import {
  createUploading,
} from "./pages/uploading";

import {
  createUploadCompleted,
} from "./pages/uploadCompleted";

import {
  createUploadFailed,
} from "./pages/uploadFailed";

import type {
  DialogState,
  OverlayContentState,
} from "../types";

import type {
  ComponentInstance,
  UpdatableComponentInstance,
} from "./types";

type Props = {
  onError: (
    message: string,
  ) => void;

  onShowDialog: (
    dialog: DialogState,
  ) => void;

  onHideDialog: () => void;
};

type Page = ReturnType<typeof getPage>;

type PageInstance = ComponentInstance & {
  update?: (state: OverlayContentState) => void;
};

export function createPuck({
  onError,
  onShowDialog,
  onHideDialog,
}: Props): UpdatableComponentInstance<
  OverlayContentState
> {
  const container =
    document.createElement("div");

  let current: {
    page: Page;
    instance: PageInstance;
  } | undefined;

  /*
   * Lifecycle
   */

  const createPage = (
    page: Page,
  ): PageInstance => {
    switch (page) {
      case "notice": {
        const component =
          createNotice();

        return {
          ...component,

          update: state =>
            component.update({
              message: state.notice,
            }),
        };
      }

      case "collapsed": {
        const component =
          createCollapsed({
            onError,
          });

        return {
          ...component,

          update: state =>
            component.update({
              activeSession:
                state.activeSession,

              captureActivity:
                state.captureActivity,

              currentTab:
                getCurrentTab(state),

              numberOfRecordingTabs:
                getNumberOfRecordingTabs(state),
            }),
        };
      }

      case "expanded": {
        const component =
          createExpanded({
            onError,
            onShowDialog,
            onHideDialog,
          });

        return {
          ...component,

          update: state =>
            component.update({
              activeSession:
                state.activeSession,

              captureActivity:
                state.captureActivity,

              currentTab:
                getCurrentTab(state),

              numberOfRecordingTabs:
                getNumberOfRecordingTabs(state),
            }),
        };
      }

      case "end": {
        const component =
          createEndConfirmation({
            onError,
          });

        return {
          ...component,

          update: state =>
            component.update({
              activeSession:
                state.activeSession,

              numberOfRecordingTabs:
                getNumberOfRecordingTabs(state),
            }),
        };
      }

      case "exit": {
        const component =
          createExitConfirmation({
            onError,
          });

        return {
          ...component,

          update: state =>
            component.update({
              activeSession:
                state.activeSession,

              numberOfRecordingTabs:
                getNumberOfRecordingTabs(state),
            }),
        };
      }

      case "uploading":
        return createUploading();

      case "uploaded":
        return createUploadCompleted({
          onError,
        });

      case "failed":
        return createUploadFailed({
          onError,
        });

      case "idle":
      default:
        return createIdle({
          onError,
        });
    }
  };

  /*
   * Update
   */

  const update = (
    state: OverlayContentState,
  ): void => {
    const page =
      getPage(state);

    if (current?.page === page) {
      current.instance.update?.(state);
      return;
    }

    current?.instance.unmount();

    current = undefined;

    const instance =
      createPage(page);

    instance.update?.(state);

    instance.mount(container);

    current = {
      page,
      instance,
    };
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
    current?.instance.unmount();

    current = undefined;

    container.remove();
  };

  return {
    mount,
    update,
    unmount,
  };
}