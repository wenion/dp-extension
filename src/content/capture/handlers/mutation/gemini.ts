import type {
  MutationConfig,
} from "@/shared/mutation-config";

import type {
  Trace,
} from "@/shared/types";

function getAttributeBySelectors(
  node: HTMLElement,
  selectors: readonly string[],
): string | undefined {
  for (const selector of selectors) {
    const element = node.matches(selector)
      ? node
      : node.querySelector<HTMLElement>(selector);

    const value = element?.getAttribute("id")?.trim();

    if (value) {
      return value;
    }
  }

  return undefined;
}

export function createGeminiMutationListener(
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
    const message = messageNode.innerText;

    if (!message?.trim()) return;

    const author = messageNode.matches(
      messageSelectors.human,
    )
      ? "human"
      : messageNode.matches(messageSelectors.ai)
        ? "AI"
        : "unknown";

    const parent = messageNode.closest<HTMLElement>(
      'div[class*="conversation-container"]',
    );

    const data = {
      eventType: "mutation",
      url: window.location.href,
      tag: messageNode.tagName,
      message,
      timestamp,
      author,
      sessionId:
        parent?.getAttribute("id") ??
        timestamp.toString(),
      messageId: getAttributeBySelectors(
        messageNode,
        selectors.messageId,
      ),
      eventId: getAttributeBySelectors(
        messageNode,
        selectors.eventId,
      ),
      elementType: type,
      name:
        author === "human"
          ? "gemini-user"
          : author === "AI"
            ? "gemini-assistant"
            : "gemini-unknown",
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

      // Find the closest message container.
      const messageNode = el.closest<HTMLElement>(
        messageSelectors.message,
      );

      if (messageNode) {
        elements.set(messageNode, type);
      }

      // Find message containers inside the node.
      if (node instanceof HTMLElement) {
        node
          .querySelectorAll<HTMLElement>(
            messageSelectors.message,
          )
          .forEach(message => {
            elements.set(message, type);
          });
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
  };
}
