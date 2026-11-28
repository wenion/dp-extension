import { HttpClient } from "../network/HttpClient";

import { AuthenticationExpiredError } from "./errors/AuthenticationExpiredError";
import { HttpError } from "./errors/HttpError";
import { MissingAccessTokenError } from "./errors/MissingAccessTokenError";
import { MissingRefreshTokenError } from "./errors/MissingRefreshTokenError";

import { OAuthTokenManager } from "./OAuthTokenManager";

import type { RequestOptions } from "@/shared/api";

/**
 * HTTP client for authenticated requests.
 *
 * Automatically attaches the current access token to every request.
 * If a request fails with HTTP 401, it attempts to refresh the access
 * token once and retries the original request.
 *
 * Authentication failures (for example, missing or expired credentials)
 * are propagated to the caller so the application can decide whether
 * to prompt the user to sign in again.
 *
 * Other HTTP errors (such as 404 or 500) are not handled here and are
 * passed through unchanged.
 */
export class AuthenticatedClient extends HttpClient {
  private readonly tokenManager: OAuthTokenManager;

  constructor(
    oauthTokenManager: OAuthTokenManager,
  ) {
    super();

    this.tokenManager = oauthTokenManager;
  }

  protected override appendHeaders(
    headers: Headers,
  ): void {
    const token =
      this.tokenManager.getAccessToken();

    if (!token) {
      throw new MissingAccessTokenError();
    }

    headers.set(
      "Authorization",
      `Bearer ${token}`,
    );
  }

  protected override async request<T>(
    options: RequestOptions
  ): Promise<T> {
    const accessToken =
      this.tokenManager.getAccessToken();

    try {
      return await super.request<T>(options);
    }
    catch (error) {
      if (
        !(error instanceof HttpError) ||
        error.status !== 401
      ) {
        throw error;
      }

      try {
        // Avoid refreshing again if another request
        // has already refreshed the access token.
        if (
          accessToken ===
          this.tokenManager.getAccessToken()
        ) {
          await this.tokenManager.refresh();
        }
      }
      catch (refreshError) {
        if (
          refreshError instanceof MissingRefreshTokenError ||
          (
            refreshError instanceof HttpError &&
            refreshError.status === 401
          )
        ) {
          throw new AuthenticationExpiredError(
            refreshError,
          );
        }

        // Preserve credentials on temporary failures.
        throw refreshError;
      }

      return super.request<T>(options);
    }
  }
}
