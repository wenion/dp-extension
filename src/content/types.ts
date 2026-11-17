import type {
  ActiveSession,
  TabState,
} from "@/shared/types";

import type {
  MutationConfig,
} from "@/shared/mutation-config";

export type DialogState = {
  message: string;

  confirmText?: string;
  cancelText?: string;

  onConfirm: () => void | Promise<void>;
  onCancel?: () => void;
};

export interface OverlayState {
  activeSession?: ActiveSession;
  tabs?: readonly TabState[];
  tabId?: number;
  mount?: boolean;
}

export interface ContentStoreState
  extends OverlayState {
  config?: MutationConfig;
}

export interface OverlayContentState
  extends OverlayState {
  captureActivity?: boolean;
  dialog?: DialogState;
  notice?: string;
}

export type StateChange<T> = {
  previous: T;
  current: T;
};

export type StateChanges<T> = {
  [K in keyof T]?: StateChange<T[K]>;
};

export type TabChanges = Partial<
  Record<number, StateChanges<Partial<TabState>>>
>;

export type ContentStoreChanges =
  StateChanges<Omit<ContentStoreState, "tabs">> & {
    tabs?: TabChanges;
  };
