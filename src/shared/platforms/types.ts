import {
  AI_PLATFORM_HOSTS,
  PLATFORM_HOSTS,
} from "./constants";

export type AIPlatform =
  keyof typeof AI_PLATFORM_HOSTS;

export type Platform =
  | keyof typeof PLATFORM_HOSTS
  | "default";
