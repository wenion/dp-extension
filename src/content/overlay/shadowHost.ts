import type {
  UpdatableComponentInstance,
} from "./types";

const HOST_ID = "trace-capture-overlay";
const STYLE_ID = "trace-capture-style";
const ROOT_ID = "trace-capture-root";

export function createShadowHost<T>(
  content: UpdatableComponentInstance<T>,
): UpdatableComponentInstance<T> {
  let isMounted = false;

  /*
   * Host
   */

  const host =
    document.createElement("div");

  host.id = HOST_ID;

  host.style.position = "fixed";
  host.style.inset = "0";
  host.style.zIndex = "2147483647";
  host.style.pointerEvents = "none";

  // Isolate inherited page styles.
  host.style.colorScheme = "light";
  host.style.color = "#111827";
  host.style.fontFamily =
    "Arial, sans-serif";

  /*
   * Shadow root
   */

  const shadowRoot =
    host.attachShadow({
      mode: "open",
    });

  /*
   * Stylesheet
   */

  const link =
    document.createElement("link");

  link.id = STYLE_ID;
  link.rel = "stylesheet";

  link.href = chrome.runtime.getURL(
    "content-script.css",
  );

  /*
   * Root container
   */

  const container =
    document.createElement("div");

  container.id = ROOT_ID;

  shadowRoot.append(
    link,
    container,
  );

  /*
   * Lifecycle
   */

  const mount = (
    parent: HTMLElement,
  ): void => {
    if (isMounted) {
      return;
    }

    parent.appendChild(host);

    try {
      content.mount(container);

      isMounted = true;
    } catch (error) {
      host.remove();

      throw error;
    }
  };

  const update = (
    state: T,
  ): void => {
    content.update(state);
  };

  const unmount = (): void => {
    if (!isMounted) {
      return;
    }

    isMounted = false;

    try {
      content.unmount();
    } finally {
      host.remove();
    }
  };

  return {
    mount,
    update,
    unmount,
  };
}
