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
  dialog?: DialogState;
  notice?: string;
}
