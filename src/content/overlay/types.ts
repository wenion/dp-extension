export type ComponentInstance = {
  mount: (parent: HTMLElement) => void;
  unmount: () => void;
};

export type UpdatableComponentInstance<T> =
  ComponentInstance & {
    update: (state: T) => void;
  };