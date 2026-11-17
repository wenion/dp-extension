import { transferToUserEvent } from "./GoogleDocsTraceMapper";

import type { GoogleDocsApiClient } from "./GoogleDocsApiClient";
import type { GoogleDocumentStore } from "./GoogleDocumentStore";
import type { GoogleDocumentEngine } from "./GoogleDocumentEngine";
import type { ContentScriptClient } from "../../clients/ContentScriptClient";

import type {
  GoogleDocsMeta,
  UserEvent,
} from "@/shared/types";

type InitializationTask = {
  docId: string;
  token: symbol;
  task: Promise<void>;
};

export class GoogleDocsService {
  private readonly api: GoogleDocsApiClient;
  private readonly store: GoogleDocumentStore;
  private readonly engine: GoogleDocumentEngine;
  private readonly contentScriptClient: ContentScriptClient;

  private readonly initializing = new Map<
    number,
    InitializationTask
  >();

  constructor(
    api: GoogleDocsApiClient,
    store: GoogleDocumentStore,
    engine: GoogleDocumentEngine,
    contentScriptClient: ContentScriptClient,
  ) {
    this.api = api;
    this.store = store;
    this.engine = engine;
    this.contentScriptClient = contentScriptClient;
  }

  async init(
    tabId: number,
    docId: string,
  ): Promise<void> {
    const pending = this.initializing.get(tabId);

    // Reuse an ongoing initialization for the same document.
    if (pending?.docId === docId) {
      return pending.task;
    }

    // Create a unique identifier for this initialization.
    const token = Symbol();

    const task = Promise.resolve()
      .then(async () => {
        if (!this.isCurrentInitialization(tabId, token)) {
          return;
        }

        await this.showNotice(
          tabId,
          "Google Docs is preparing for recording...",
        );

        await this.initializeDocument(
          tabId,
          docId,
          token,
        );
      })
      .finally(async () => {
        if (!this.isCurrentInitialization(tabId, token)) {
          return;
        }

        await this.showNotice(tabId);

        // Recheck ownership after the asynchronous operation.
        if (this.isCurrentInitialization(tabId, token)) {
          this.initializing.delete(tabId);
        }
      });

    this.initializing.set(tabId, {
      docId,
      token,
      task,
    });

    return task;
  }

  async update(
    tabId: number,
    meta: GoogleDocsMeta,
  ): Promise<UserEvent[]> {
    // Wait for any pending document initialization.
    const pending = this.initializing.get(tabId);

    if (pending) {
      await pending.task;

      // Ignore events if the initialization was superseded.
      if (this.initializing.has(tabId)) {
        return [];
      }
    }

    const current = this.store.get(tabId);

    if (!current) {
      throw new Error(
        `Google document for tab ${tabId} is not initialized.`,
      );
    }

    const updated = this.engine.apply(
      current,
      meta,
    );

    if (!updated) {
      return [];
    }

    this.store.set(
      tabId,
      updated,
    );

    const event = transferToUserEvent(
      "google-docs-edit",
      updated,
    );

    return event ? [event] : [];
  }

  remove(
    tabId: number,
  ): boolean {
    // Invalidate any pending initialization.
    this.initializing.delete(tabId);

    return this.store.remove(tabId);
  }

  private isCurrentInitialization(
    tabId: number,
    token: symbol,
  ): boolean {
    return this.initializing.get(tabId)?.token === token;
  }

  private async initializeDocument(
    tabId: number,
    docId: string,
    token: symbol,
  ): Promise<void> {
    // Skip superseded initialization.
    if (!this.isCurrentInitialization(tabId, token)) {
      return;
    }

    const content =
      await this.api.fetchDocumentText(docId);

    // Ignore outdated initialization results.
    if (!this.isCurrentInitialization(tabId, token)) {
      return;
    }

    const state =
      this.engine.createInitialState(
        docId,
        content,
      );

    this.store.set(tabId, state);
  }

  private async showNotice(
    tabId: number,
    message?: string,
  ): Promise<void> {
    try {
      await this.contentScriptClient.send(
        tabId,
        {
          type: "NOTICE/SHOW",
          payload: message,
        },
      );
    } catch (error) {
      console.error(error);
    }
  }
}
