import type {
  MutationConfig,
} from "@/shared/mutation-config";

import type {
  Trace,
} from "@/shared/types";

function getAttributeBySelectors(
  node: HTMLElement,
  selectors: readonly string[],
  attribute: string,
): string | undefined {
  for (const selector of selectors) {
    const element = node.matches(selector)
      ? node
      : node.closest<HTMLElement>(selector) ??
        node.querySelector<HTMLElement>(selector);

    const value = element
      ?.getAttribute(attribute)
      ?.trim();

    if (value) {
      return value;
    }
  }

  return undefined;
}

export function createCopilotMutationListener(
  config: MutationConfig,
  emit: (trace: Trace) => void,
): MutationCallback {
  const { selectors } = config;

  const messageSelectors = {
    human: selectors.human.join(", "),
    ai: selectors.ai.join(", "),
    message: [
      ...selectors.human,
      ...selectors.ai,
    ].join(", "),
  };

  const process = (
    messageNode: HTMLElement,
    timestamp: number,
    type: string,
  ) => {
    if (!messageNode.isConnected) return;

    const message = messageNode.innerText;

    if (!message?.trim()) return;

    const author = messageNode.matches(
      messageSelectors.human,
    )
      ? "human"
      : messageNode.matches(messageSelectors.ai)
        ? "AI"
        : "unknown";

    const messageId = author === "AI"
      ? getAttributeBySelectors(
          messageNode,
          selectors.messageId,
          "data-message-id",
        )
      : getAttributeBySelectors(
          messageNode,
          selectors.messageId,
          "id",
        );

    const eventId = getAttributeBySelectors(
      messageNode,
      selectors.eventId,
      "data-virtualizer-key",
    );

    const data = {
      eventType: "mutation",
      tag: messageNode.tagName,
      message,
      timestamp,
      author,
      messageId,
      eventId,
      elementType: type,
      name:
        author === "human"
          ? "copilot-user"
          : author === "AI"
            ? "copilot-ai"
            : "copilot-unknown",
    } as Trace;

    emit(data);
  };

  return (
    mutationList: MutationRecord[],
    _observer: MutationObserver,
  ) => {
    const timestamp = Date.now();

    const elements = new Map<
      HTMLElement,
      string
    >();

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
        messageSelectors.message,
      );

      if (messageNode) {
        elements.set(messageNode, type);
      }
    };

    for (const mutation of mutationList) {
      // Capture changes within existing messages.
      collect(mutation.target, mutation.type);

      if (mutation.type === "childList") {
        mutation.addedNodes.forEach(node => {
          // Capture messages added directly.
          collect(node, "addedNode");

          // Capture messages inside added containers.
          if (node instanceof HTMLElement) {
            node
              .querySelectorAll<HTMLElement>(
                messageSelectors.message,
              )
              .forEach(message => {
                elements.set(message, "addedNode");
              });
          }
        });
      }
    }

    for (const [messageNode, type] of elements) {
      process(messageNode, timestamp, type);
    }
  };
}
