export const AI_PLATFORM_HOSTS = {
  chatgpt: ["chatgpt.com"],
  claude: ["claude.ai"],
  copilot: ["copilot.microsoft.com"],
  gemini: ["gemini.google.com"],
} as const;

export const PLATFORM_HOSTS = {
  ...AI_PLATFORM_HOSTS,
  googleDocs: ["docs.google.com"],
  overleaf: ["www.overleaf.com"],
} as const;

export type AIPlatform =
  | keyof typeof AI_PLATFORM_HOSTS
  | "default";

export type Platform =
  | keyof typeof PLATFORM_HOSTS
  | AIPlatform
  | "default";
