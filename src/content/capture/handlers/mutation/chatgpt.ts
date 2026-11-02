import type {
  MutationConfig,
} from "@/shared/mutation-config";

import type {
  Trace,
} from "@/shared/types";

function getAttributeBySelectors(
  node: HTMLElement,
  selectors: readonly string[],
  firstOnly = false,
): string | undefined {
  for (const selector of selectors) {
    const element = node.matches(selector)
      ? node
      : node.querySelector<HTMLElement>(selector);

    if (!element) continue;

    const attribute = selector.slice(1, -1);
    const value = element.getAttribute(attribute)?.trim();

    if (value) {
      return firstOnly
        ? value.split(/\s+/)[0]
        : value;
    }
  }

  return undefined;
}

export function createChatGPTMutationListener(
  config: MutationConfig,
  emit: (trace: Trace) => void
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
      messageSelectors.message,
    );

    if (!messageNode) return;

    const message = messageNode.innerText;

    if (!message?.trim()) return;

    const author = messageNode.matches(
      messageSelectors.human,
    )
      ? "human"
      : messageNode.matches(messageSelectors.ai)
        ? "AI"
        : "unknown";

    const data = {
      eventType: "mutation",
      tag: messageNode.tagName,
      message,
      timestamp,
      author,
      messageId: getAttributeBySelectors(
        messageNode,
        selectors.messageId,
        true,
      ),
      eventId: getAttributeBySelectors(
        messageNode,
        selectors.eventId,
      ),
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
        messageSelectors.message,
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
