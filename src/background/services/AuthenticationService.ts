import { env } from "@/config/env";

import type { AuthRepository } from "../repositories/AuthRepository";
import type { OAuthApi } from "../api/OAuthApi";

export class AuthenticationService {
  private readonly oauthApi: OAuthApi;
  private readonly authRepository: AuthRepository;

  private expirationPromise?: Promise<void>;

  constructor(
    oauthApi: OAuthApi,
    authRepository: AuthRepository,
  ) {
    this.oauthApi = oauthApi;
    this.authRepository = authRepository;
  }

  clearTokens(): Promise<void> {
    return this.authRepository.clear();
  }

  isAccessTokenMissing(): boolean {
    return this.authRepository.getAccessToken() === undefined;
  }

  async openLogin(): Promise<void> {
    const url = new URL("/login", env.apiUrl);

    url.searchParams.set("from", "extension");
    url.searchParams.set("ext", chrome.runtime.id);

    await chrome.tabs.create({
      url: url.href,
    });
  }

  async completeLogin(code: string): Promise<void> {
    const tokens = await this.oauthApi.exchange(code);

    await this.authRepository.setTokens(tokens);
  }

  /**
   * Invalidates the current authentication session
   * and prompts the user to sign in again.
   *
   * Concurrent callers share the same operation.
   */
  async handleAuthenticationExpired(): Promise<void> {
    if (!this.expirationPromise) {
      this.expirationPromise =
        this.doHandleAuthenticationExpired()
          .finally(() => {
            this.expirationPromise = undefined;
          });
    }

    return this.expirationPromise;
  }

  private async doHandleAuthenticationExpired(): Promise<void> {
    // Authentication has already been cleared.
    if (this.isAccessTokenMissing()) {
      return;
    }

    await this.authRepository.clear();

    await this.openLogin();
  }
}
