import type { Trace } from "@/shared/types";

export const CHATGPT_SELECTORS = {
  human: [
    '[data-chatgpt-search-unit-key$=":user"]',
    '[data-message-role="user"]',
  ].join(", "),

  ai: [
    '[data-chatgpt-search-unit-key$=":assistant"]',
    '[data-message-role="assistant"]',
  ].join(", "),

  message: [
    '[data-chatgpt-search-unit-key$=":user"]',
    '[data-chatgpt-search-unit-key$=":assistant"]',
    '[data-message-role="user"]',
    '[data-message-role="assistant"]',
  ].join(", "),
} as const;

function getChatGPTMessageId(
  node: HTMLElement,
): string | undefined {
  const selectionMessageId =
    node.getAttribute(
      "data-chatgpt-selection-message-id",
    ) ??
    node.querySelector<HTMLElement>(
      "[data-chatgpt-selection-message-id]",
    )?.getAttribute(
      "data-chatgpt-selection-message-id",
    );

  const searchMessageIds =
    node.getAttribute(
      "data-chatgpt-search-message-ids",
    );

  return (
    selectionMessageId ||
    searchMessageIds?.trim().split(/\s+/)[0] ||
    undefined
  );
}

export function createChatGPTMutationListener(
  emit: (trace: Trace) => void
): MutationCallback {
  const process = (
    node: Node,
    timestamp: number,
    type: string,
  ) => {
    const el =
      node instanceof HTMLElement
        ? node
        : node.parentElement;

    if (!el) return;

    const messageNode = el.closest<HTMLElement>(
      CHATGPT_SELECTORS.message,
    );

    if (!messageNode) return;

    const message = messageNode.innerText;

    if (!message?.trim()) return;

    const searchUnitKey =
      messageNode.getAttribute(
        "data-chatgpt-search-unit-key",
      );

    const author = messageNode.matches(
      CHATGPT_SELECTORS.human,
    )
      ? "human"
      : messageNode.matches(CHATGPT_SELECTORS.ai)
        ? "AI"
        : "unknown";

    const data = {
      eventType: "mutation",
      tag: messageNode.tagName,
      message,
      timestamp,
      author,
      messageId: getChatGPTMessageId(messageNode),
      eventId: searchUnitKey ?? undefined,
      elementType: type,
      name:
        author === "human"
          ? "chatgpt-user"
          : author === "AI"
            ? "chatgpt-assistant"
            : "chatgpt-unknown",
    } as Trace;

    emit(data);
  };

  return (
    mutationList: MutationRecord[],
    _observer: MutationObserver
  ) => {
    const timestamp = Date.now();
    const elements = new Map<HTMLElement, string>();

    const collect = (
      node: Node,
      type: string,
    ) => {
      const el =
        node instanceof HTMLElement
          ? node
          : node.parentElement;

      if (!el) return;

      const messageNode = el.closest<HTMLElement>(
        CHATGPT_SELECTORS.message,
      );

      if (messageNode) {
        elements.set(messageNode, type);
      }
    };

    for (const mutation of mutationList) {
      collect(mutation.target, mutation.type);

      if (mutation.type === "childList") {
        mutation.addedNodes.forEach(node => {
          collect(node, "addedNode");
        });
      }
    }

    for (const [messageNode, type] of elements) {
      process(messageNode, timestamp, type);
    }
  }
};
