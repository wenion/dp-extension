import type { MutationConfigs } from "@/shared/mutation-config";

import type { AuthenticatedClient } from "../network/AuthenticatedClient";

export class MutationConfigApi {
  private readonly http: AuthenticatedClient;

  constructor(http: AuthenticatedClient) {
    this.http = http;
  }

  sync(
    localConfigs: MutationConfigs,
  ): Promise<MutationConfigs> {
    return this.http.post<MutationConfigs>(
      "/api/v1/mutation-configs",
      { localConfigs },
    );
  }
}
