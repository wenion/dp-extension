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

export const CLAUDE_MUTATION_CONFIG = {
  selectors: {
    human: [
      '[data-cds="UserMessage"]',
      '[data-testid="user-message"]',
    ],

    ai: [
      '[data-cds="AssistantMessage"]',
      '[data-testid="assistant-message"]',
      ".font-claude-response",
    ],

    messageId: [
      "[data-turn-key]",
      "[data-index]",
      "[aria-posinset]",
    ],

    eventId: [
      "[data-turn-key]",
      "[aria-label]",
    ],
  },
} as const satisfies MutationConfig;

export const GEMINI_MUTATION_CONFIG = {
  selectors: {
    human: [
      "user-query",
    ],

    ai: [
      "model-response",
    ],

    messageId: [
      ".query-content[id]",
      "message-content[id]",
    ],

    eventId: [
      ".query-content[id]",
      "message-content[id]",
    ],
  },
} as const satisfies MutationConfig;

export const COPILOT_MUTATION_CONFIG = {
  selectors: {
    human: [
      '[data-testid="chatOutput"]',
    ],

    ai: [
      '[data-testid="markdown-reply"]',
    ],

    messageId: [
      "[data-message-id]",
      '[id^="user-message-"]',
    ],

    eventId: [
      "[data-virtualizer-key]",
    ],
  },
} as const satisfies MutationConfig;

export const DEFAULT_MUTATION_CONFIGS = {
  chatgpt: CHATGPT_MUTATION_CONFIG,
  claude: CLAUDE_MUTATION_CONFIG,
  gemini: GEMINI_MUTATION_CONFIG,
  copilot: COPILOT_MUTATION_CONFIG,
} satisfies MutationConfigs;
