import type { Trace } from "@/shared/types";

export const CLAUDE_SELECTORS = {
  human: [
    '[data-testid="user-message"]',
  ].join(", "),

  ai: [
    ".font-claude-response",
    '[data-testid="assistant-message"]',
  ].join(", "),

  messageContainer: [
    '[data-testid="transcript-row"]',
  ].join(", "),

  article: [
    '[role="article"][aria-posinset]',
  ].join(", "),

  message: [
    '[data-testid="user-message"]',
    ".font-claude-response",
    '[data-testid="assistant-message"]',
  ].join(", "),
} as const;

export function createClaudeMutationListener(
  emit: (trace: Trace) => void,
): MutationCallback {
  const process = (
    messageNode: HTMLElement,
    timestamp: number,
    type: string,
  ) => {
    const message = messageNode.innerText;

    if (!message?.trim()) return;

    const author = messageNode.matches(
      CLAUDE_SELECTORS.human,
    )
      ? "human"
      : messageNode.matches(CLAUDE_SELECTORS.ai)
        ? "AI"
        : "unknown";

    const container = messageNode.closest<HTMLElement>(
      CLAUDE_SELECTORS.messageContainer,
    );

    const article = messageNode.closest<HTMLElement>(
      CLAUDE_SELECTORS.article,
    );

    const data = {
      eventType: "mutation",
      tag: messageNode.tagName,
      message,
      timestamp,
      author,
      messageId:
        container?.getAttribute("data-index") ??
        article?.getAttribute("aria-posinset") ??
        undefined,
      eventId:
        article?.getAttribute("aria-label") ??
        undefined,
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
        CLAUDE_SELECTORS.message,
      );

      if (messageNode) {
        elements.set(messageNode, type);
        return;
      }

      // 2. Find messages inside newly added subtrees.
      if (type === "addedNode") {
        const messageNodes =
          el.querySelectorAll<HTMLElement>(
            CLAUDE_SELECTORS.message,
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
