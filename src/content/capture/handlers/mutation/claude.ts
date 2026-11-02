import type {
  MutationConfig,
} from "@/shared/mutation-config";

import type { Trace } from "@/shared/types";

function getAncestorAttribute(
  node: HTMLElement,
  selectors: readonly string[],
): string | undefined {
  for (const selector of selectors) {
    const element = node.closest<HTMLElement>(selector);

    if (!element) continue;

    const attribute = selector.slice(1, -1);
    const value = element.getAttribute(attribute)?.trim();

    if (value) return value;
  }

  return undefined;
}

export function createClaudeMutationListener(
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

    const data = {
      eventType: "mutation",
      tag: messageNode.tagName,
      message,
      timestamp,
      author,
      messageId: getAncestorAttribute(
        messageNode,
        selectors.messageId,
      ),
      eventId: getAncestorAttribute(
        messageNode,
        selectors.eventId,
      ),
      elementType: type,
      name:
        author === "human"
          ? "claude-user"
          : author === "AI"
            ? "claude-assistant"
            : "claude-unknown",
    } as Trace;

    emit(data);
  };

  return (
    mutationList: MutationRecord[],
    _observer: MutationObserver,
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

      // 1. Find the closest message.
      const messageNode = el.closest<HTMLElement>(
        messageSelectors.message,
      );

      if (messageNode) {
        elements.set(messageNode, type);
        return;
      }

      // 2. Find messages inside newly added subtrees.
      if (type === "addedNode") {
        const messageNodes =
          el.querySelectorAll<HTMLElement>(
            messageSelectors.message,
          );

        for (const messageNode of messageNodes) {
          elements.set(messageNode, type);
        }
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
