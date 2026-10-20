import type { Trace } from "@/shared/types";

export const GEMINI_SELECTORS = {
  human: "user-query",
  ai: "model-response",
  message: "user-query, model-response",
} as const;

function getGeminiMessageId(
  node: HTMLElement,
): string | undefined {
  const child = node.matches(
    GEMINI_SELECTORS.human,
  )
    ? node.querySelector<HTMLElement>(
        '[class*="query-content"]',
      )
    : node.querySelector<HTMLElement>(
        "message-content",
      );

  return child?.getAttribute("id") || undefined;
}

export function geminiMutationHandler(
  node: HTMLElement,
): Trace {
  const data = {} as Trace;

  data.eventType = "mutation";
  data.url = window.location.href;
  data.tag = node.tagName;
  data.message = node.innerText;
  data.timestamp = Date.now();

  data.author = node.matches(
    GEMINI_SELECTORS.human,
  )
    ? "human"
    : node.matches(GEMINI_SELECTORS.ai)
      ? "AI"
      : "unknown";

  const parent = node.closest<HTMLElement>(
    'div[class*="conversation-container"]',
  );

  data.sessionId =
    parent?.getAttribute("id") ||
    data.timestamp.toString();

  data.name = getGeminiMessageId(node) ?? "";

  return data;
}

export function createGeminiMutationListener(
  emit: (node: HTMLElement) => void,
): MutationCallback {
  const messageCache =
    new WeakMap<HTMLElement, string>();

  const findMessages = (
    node: Node,
  ): HTMLElement[] => {
    const el =
      node instanceof HTMLElement
        ? node
        : node.parentElement;

    if (!el) return [];

    const messages = new Set<HTMLElement>();

    const closest = el.closest<HTMLElement>(
      GEMINI_SELECTORS.message,
    );

    if (closest) {
      messages.add(closest);
    }

    if (el.matches(GEMINI_SELECTORS.message)) {
      messages.add(el);
    }

    el.querySelectorAll<HTMLElement>(
      GEMINI_SELECTORS.message,
    ).forEach(message => {
      messages.add(message);
    });

    return Array.from(messages);
  };

  const process = (node: Node) => {
    const messages = findMessages(node);

    for (const message of messages) {
      const currentText = message.innerText;

      const currentState = JSON.stringify([
        currentText,
        getGeminiMessageId(message),
      ]);

      if (
        messageCache.get(message) ===
        currentState
      ) {
        continue;
      }

      messageCache.set(
        message,
        currentState,
      );

      emit(message);
    }
  };

  return (
    mutationList: MutationRecord[],
    _observer: MutationObserver,
  ) => {
    for (const mutation of mutationList) {
      if (
        mutation.type === "characterData" ||
        mutation.type === "attributes"
      ) {
        process(mutation.target);
      }

      if (mutation.type === "childList") {
        process(mutation.target);

        mutation.addedNodes.forEach(
          process,
        );
      }
    }
  };
}
