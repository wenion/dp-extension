type InputSize =
  | "sm"
  | "md";

type InputOptions = {
  type?: HTMLInputElement["type"];

  id?: string;
  name?: string;

  value?: string;
  placeholder?: string;

  maxLength?: number;

  size?: InputSize;

  disabled?: boolean;
  required?: boolean;

  className?: string;

  onInput?: (
    event: Event,
  ) => void | Promise<void>;

  onChange?: (
    event: Event,
  ) => void | Promise<void>;

  onKeyDown?: (
    event: KeyboardEvent,
  ) => void | Promise<void>;
};

export function createInput({
  type = "text",
  id,
  name,
  value,
  placeholder,
  maxLength,
  size = "md",
  disabled = false,
  required = false,
  className = "",
  onInput,
  onChange,
  onKeyDown,
}: InputOptions = {}): HTMLInputElement {
  const input =
    document.createElement("input");

  input.type = type;

  if (id !== undefined) {
    input.id = id;
  }

  if (name !== undefined) {
    input.name = name;
  }

  if (value !== undefined) {
    input.value = value;
  }

  if (placeholder !== undefined) {
    input.placeholder = placeholder;
  }

  if (maxLength !== undefined) {
    input.maxLength = maxLength;
  }

  input.disabled = disabled;
  input.required = required;

  const sizeClass =
    size === "sm"
      ? "h-8 px-2 text-sm"
      : "h-10 px-3 text-sm";

  input.className = `
    w-full
    rounded-xl
    border
    border-solid
    border-gray-300
    bg-transparent
    outline-none
    transition-colors
    placeholder:text-gray-400
    hover:border-gray-400
    focus:border-gray-500
    focus:ring-1
    focus:ring-gray-300
    disabled:cursor-not-allowed
    disabled:opacity-50
    ${sizeClass}
    ${className}
  `;

  if (onInput) {
    input.addEventListener(
      "input",
      onInput,
    );
  }

  if (onChange) {
    input.addEventListener(
      "change",
      onChange,
    );
  }

  if (onKeyDown) {
    input.addEventListener(
      "keydown",
      onKeyDown,
    );
  }

  return input;
}