import type {
  MutationConfigs,
} from "./mutation-config";

export type SiteBlacklistRule = {
  domain: string;
  match_type: "domain" | "hostname" | "path_prefix";
  path: string | null;
  reason: string | null;
};

export type ExtensionConfig = {
  configVersion: string;
  mutationConfigs: MutationConfigs;
  siteBlacklist: SiteBlacklistRule[];
};

export type ExtensionConfigResponse = ExtensionConfig & {
  configFound: boolean;
  clientId: string;
};