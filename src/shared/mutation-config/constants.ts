import type {
  MutationConfig,
  MutationConfigs,
} from "./types";

export const CHATGPT_MUTATION_CONFIG = {
  selectors: {
    human: [
      '[data-chatgpt-search-unit-key$=":user"]',
      '[data-message-role="user"]',
    ],

    ai: [
      '[data-chatgpt-search-unit-key$=":assistant"]',
      '[data-message-role="assistant"]',
    ],

    messageId: [
      "[data-chatgpt-selection-message-id]",
      "[data-chatgpt-search-message-ids]",
      "[data-new-message-id]",
    ],

    eventId: [
      "[data-chatgpt-search-unit-key]",
    ],
  },
} as const satisfies MutationConfig;

export const DEFAULT_MUTATION_CONFIGS = {
  chatgpt: CHATGPT_MUTATION_CONFIG,
} satisfies MutationConfigs;