import type {
  ExtensionConfigResponse,
} from "@/shared/extension-config";

import type {
  AuthenticatedClient,
} from "../network/AuthenticatedClient";

export class ExtensionConfigApi {
  private readonly http: AuthenticatedClient;

  constructor(http: AuthenticatedClient) {
    this.http = http;
  }

  sync(
    clientId?: string,
    configVersion?: string,
  ): Promise<ExtensionConfigResponse> {
    return this.http.post<ExtensionConfigResponse>(
      "/api/v1/extension-config",
      {
        clientId,
        extensionVersion:
          chrome.runtime.getManifest().version,
        configVersion,
      },
    );
  }
}
