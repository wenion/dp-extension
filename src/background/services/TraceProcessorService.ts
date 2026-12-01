import { distance } from "fastest-levenshtein";

import {
  findFirstDifference,
  isSubsequence,
} from "@/content/capture/utils/string";

import {
  normalizeTextEditTrace,
} from "@/content/capture/utils/copilotTraceNormalizer";

import type { Trace } from "@/shared/types";

type GroupedTraces = {
  groups: Trace[][];
  otherTraces: Trace[];
};

type MutationTrace = Trace;

type StreamingSegment = {
  start: MutationTrace;
  end: MutationTrace;
  updateCount: number;
};

interface ConversationTurn {
  userAsk?: MutationTrace;
  aiReplies: MutationTrace[];

  // Present when a streaming segment has been detected.
  segments: StreamingSegment[];
};

type StreamingValidationResult = {
  confirmed: ConversationTurn[];
  pending: ConversationTurn[];
  rejected: ConversationTurn[];
};

type MatchDistance = {
  partialDistance: number;
  fullDistance: number;
};

type InputAskCandidate = MatchDistance & {
  ask: MutationTrace;
};

type InputAskCandidates = Map<
  Trace,
  InputAskCandidate[]
>;

type SplitTracesResult = {
  nonMutationTraces: Trace[];
  uniqueUserAsks: MutationTrace[];
  allAIReplies: MutationTrace[];
};

type TurnAskCandidate = {
  ask: MutationTrace;
  inputCount: number;
};

type TurnAskCandidates = Map<
  ConversationTurn,
  TurnAskCandidate[]
>;

type AskTurnCandidates = Map<
  MutationTrace,
  ConversationTurn[]
>;

type InputAskMatches = Map<
  Trace,
  InputAskCandidate | undefined
>;

export class TraceProcessorService {

  getDomains(
    traces: readonly Trace[],
  ): string[] {
    return [
      ...new Set(
        traces
          .map(t => t.url)
          .filter(Boolean)
          .map(url => new URL(url).hostname),
      ),
    ];
  }

  prepareTraces(
    traces: Trace[],
  ): Trace[] {
    const traced =
      this.assignSourceSequence(traces);

    const processed =
      this.process(traced);

    return this.assignSequence(processed);
  }

  private assignSourceSequence(
    traces: Trace[],
  ): Trace[] {
    return traces.map((trace, index) => ({
      ...trace,
      sourceSequence: index + 1,
    }));
  }

  private assignSequence(
    traces: Trace[],
  ): Trace[] {
    return traces.map((trace, index) => ({
      ...trace,
      sequence: index + 1,
    }));
  }

  private isMatchingKeydownInput(
    keydown: Trace,
    next?: Trace,
  ): boolean {
    return (
      keydown.key !== undefined &&
      this.getInputKey(next) === keydown.key
    );
  }

  private getInputKey(
    trace?: Trace,
  ): string | undefined {
    if (
      trace?.eventType !== "input" ||
      !trace?.inputType
    ) {
      return undefined;
    }

    switch (trace.inputType) {
      case "deleteContentForward":
      case "deleteWordForward":
        return "Delete";

      case "deleteContentBackward":
      case "deleteWordBackward":
        return "Backspace";

      case "insertText":
        return trace.eventValue;

      case "insertLineBreak":
      case "insertParagraph":
        return "Enter";

      case "historyUndo":
        return "Undo";

      case "historyRedo":
        return "Redo";

      default:
        return undefined;
    }
  }

  private mergeTraces(
    processedTraces: Trace[],
    otherTraces: Trace[],
  ): Trace[] {
    const results: Trace[] = [];

    let i = 0;
    let j = 0;

    while (
      i < processedTraces.length &&
      j < otherTraces.length
    ) {
      const processed = processedTraces[i];
      const other = otherTraces[j];

      if (other.timestamp <= processed.timestamp) {
        results.push(other);
        j++;
      }
      else {
        results.push(processed);
        i++;
      }
    }

    results.push(...processedTraces.slice(i));
    results.push(...otherTraces.slice(j));

    return results;
  }

  private process(
    traces: Trace[],
  ): Trace[] {
    const {
      groups: textEditTraceGroups,
      otherTraces,
    } = this.groupTextEditTraces(traces);

    const normalizedTextEditTraceGroups =
      textEditTraceGroups.map((group) =>
        group.map((trace) =>
          normalizeTextEditTrace(trace),
        ),
      );

    const processedTextEditTraceGroups =
      normalizedTextEditTraceGroups.map(group =>
        this.processTextEditTraces(
          this.processTraceSegments(group),
        ),
      );

    const mergedTextEditTraces =
      processedTextEditTraceGroups.reduce<Trace[]>(
        (results, group) =>
          this.mergeTraces(results, group),
        [],
      );

    const processedTraces = this.mergeTraces(
      mergedTextEditTraces,
      otherTraces,
    );

    const conversationGroups =
      this.groupTracesByTabId(processedTraces);

    const processedConversationGroups =
      conversationGroups.map(group =>
        this.processGroupedMutationTraces(group),
      );

    const processedConversationTraces =
      processedConversationGroups.reduce<Trace[]>(
        (results, group) =>
          this.mergeTraces(
            results,
            group,
          ),
        [],
      );

    const processedPointerDownTraces =
      this.processPointerDownEvents(
        processedConversationTraces,
      );

    const {
      groups: googleDocsTraceGroups,
      otherTraces: remainingTraces,
    } =
      this.groupGoogleDocsTraces(
        processedPointerDownTraces,
      );

    const processedGoogleDocsTraceGroups =
      googleDocsTraceGroups.map(group =>
        this.processGoogleDocsEvents(group),
      );

    const processedGoogleDocsTraces =
      processedGoogleDocsTraceGroups.reduce<Trace[]>(
        (results, group) =>
          this.mergeTraces(
            results,
            group,
          ),
        [],
      );

    const all = this.mergeTraces(
      processedGoogleDocsTraces,
      remainingTraces,
    );

    return all;
  }

  private groupTextEditTraces(
    traces: Trace[],
  ): GroupedTraces {
    // Groups traces by [tabId, url, xpath].
    // Each group represents a possible editing context.
    const groups = new Map<string, Trace[]>();

    // Maps each page [tabId, url] to all editing groups
    // discovered on that page.
    //
    // This allows ambiguous cut/paste events to be assigned
    // to every possible editing context on the same page.
    // page [tab, url] -> [[tab1, urlA, xpathA], [tab1, urlA, xpathB], ...]
    const pageGroups = new Map<string, string[]>();
    const otherTraces: Trace[] = [];

    const getPageKey = (trace: Trace) =>
      JSON.stringify([
        trace.tabId,
        trace.url,
      ]);

    const getGroupKey = (trace: Trace) =>
      JSON.stringify([
        trace.tabId,
        trace.url,
        trace.xpath ?? null,
      ]);

    // Only these event types participate in keyboard
    // trace processing.
    const targetTypes = new Set([
      "keydown",
      "input",
      "cut",
      "paste",
    ]);

    // Pass 1:
    // Discover editing contexts using keydown/input traces
    // with a reliable xpath.
    //
    // These traces act as anchors because their xpath can
    // identify a specific editing context on the page.
    for (const trace of traces) {
      if (
        (trace.eventType !== "keydown" &&
          trace.eventType !== "input") ||
        !trace.xpath
      ) {
        continue;
      }

      const groupKey = getGroupKey(trace);

      if (groups.has(groupKey)) {
        continue;
      }

      groups.set(groupKey, []);

      // Register this editing context under its page so
      // ambiguous events can later find all candidate groups.
      const pageKey = getPageKey(trace);
      const keys = pageGroups.get(pageKey);

      if (keys) {
        keys.push(groupKey);
      }
      else {
        pageGroups.set(pageKey, [groupKey]);
      }
    }

    // Pass 2:
    // Assign target traces to the editing contexts
    // preserve non-target traces, and discard
    // keydown/input traces without a reliable xpath.
    for (const trace of traces) {
      if (!targetTypes.has(trace.eventType ?? "")) {
        otherTraces.push(trace);
        continue;
      }

      const isKeyboardInput =
        trace.eventType === "keydown" ||
        trace.eventType === "input";

      // keydown/input traces with an xpath have a reliable
      // editing context, so assign them only to the exact group.
      //
      // keydown/input traces without an xpath are ignored
      // because their editing context cannot be determined.
      if (isKeyboardInput) {
        if (!trace.xpath) {
          continue;
        }

        groups
          .get(getGroupKey(trace))
          ?.push(trace);

        continue;
      }

      // Ambiguous cut/paste traces:
      // assign to all groups on the same page.
      const pageKey = getPageKey(trace);
      const groupKeys = pageGroups.get(pageKey);

      if (groupKeys?.length) {
        for (const groupKey of groupKeys) {
          groups.get(groupKey)?.push(trace);
        }

        continue;
      }

      // No anchor exists for this page.
      const fallbackKey = JSON.stringify([
        trace.tabId,
        trace.url,
        null,
      ]);

      if (!groups.has(fallbackKey)) {
        groups.set(fallbackKey, []);
        pageGroups.set(pageKey, [fallbackKey]);
      }

      groups.get(fallbackKey)!.push(trace);
    }

    return {
      groups: [...groups.values()],
      otherTraces,
    };
  }

  /**
   * Filters traces using keydown events as anchors.
   *
   * Each keydown and its immediately following input, if any,
   * are preserved. Traces after the previous keydown
   * (+ optional input) and before the next keydown are filtered
   * against the next keydown's state. If no next keydown exists,
   * the remaining traces are preserved unchanged.
   */
  private processTraceSegments(
    traces: Trace[],
  ): Trace[] {
    const filtered: Trace[] = [];

    let index = 0;

    while (index < traces.length) {
      const anchorOffset =
        traces
          .slice(index)
          .findIndex(
            trace =>
              trace.eventType === "keydown",
          );

      if (anchorOffset === -1) {
        filtered.push(
          ...this.removeAmbiguousTraces(
            traces.slice(index),
          ),
        );
        break;
      }

      const keydownIndex =
        index + anchorOffset;

      const keydown =
        traces[keydownIndex];

      const candidateInput =
        traces[keydownIndex + 1];

      const matched =
        this.isMatchingKeydownInput(
          keydown,
          candidateInput,
        );

      if (keydownIndex > index) {
        filtered.push(
          ...this.removeAmbiguousTraces(
            traces.slice(
              index,
              keydownIndex,
            ),
            matched
              ? keydown.eventState
              : undefined,
          ),
        );
      }

      filtered.push(keydown);

      if (matched) {
        // keydown + input are treated as one pair.
        filtered.push(candidateInput);

        index = keydownIndex + 2;
      }
      else {
        // Only consume the keydown.
        // The following input, if any,
        // will be processed independently.
        index = keydownIndex + 1;
      }
    }

    return filtered;
  }

  /**
   * Tries to remove ambiguous traces based on their state relationships.
   *
   * When state evidence is available, it provides an additional
   * validation step.
   *
   * With or without state evidence, traces are filtered based on
   * their internal state relationships.
  */
  private removeAmbiguousTraces(
    traces: Trace[],
    stateEvidence?: string,
  ): Trace[] {
    if (traces.length === 0) {
      return [];
    }

    let anchorIndex = traces.length - 1;

    // If state evidence is available,
    // use it as an additional validation step.
    if (stateEvidence !== undefined) {
      anchorIndex = -1;

      // Find the latest trace that can be validated
      // against the state evidence.
      for (let i = traces.length - 1; i >= 0; i--) {
        const trace = traces[i];

        if (
          (
            trace.eventType === "cut" ||
            trace.eventType === "input"
          ) &&
          trace.eventState === stateEvidence
        ) {
          anchorIndex = i;
          break;
        }

        if (trace.eventType === "paste") {
          anchorIndex = i;
          break;
        }
      }

      // No valid anchor found.
      if (anchorIndex === -1) {
        return [];
      }
    }

    // Filter traces backward from the anchor
    // based on their state relationships.
    const chain: Trace[] = [];

    let current = traces[anchorIndex];

    chain.push(current);

    // Walk backward from anchorIndex - 1.
    for (let i = anchorIndex - 1; i >= 0; i--) {
      const prev = traces[i];

      if (current.eventType === "cut") {
        if (
          current.eventState !== undefined &&
          prev.eventState !== undefined &&
          isSubsequence(
            prev.eventState,
            current.eventState,
          )
        ) {
          chain.push(prev);
          current = prev;
        }
        else if (
          prev.eventType === "paste" &&
          prev.eventState === undefined
        ) {
          // Keep the paste when its state relationship
          // cannot be verified.
          chain.push(prev);
          current = prev;
        }

        continue;
      }

      if (
        current.eventType === "paste" ||
        current.eventType === "input"
      ) {
        chain.push(prev);
        current = prev;

        continue;
      }
    }

    chain.reverse();

    return chain;
  }

  private reconstructInsertTransition(
    current: Trace,
    preState: string,
    postState: string,
    insertValue: string,
    pos: number,
  ): Trace[] | undefined {
    const removedLength =
      preState.length +
      insertValue.length -
      postState.length;

    if (removedLength < 0) {
      return undefined;
    }

    const expectedState =
      preState.slice(0, pos) +
      insertValue +
      preState.slice(pos + removedLength);

    if (expectedState !== postState) {
      return undefined;
    }

    const traces: Trace[] = [];

    // Existing content was replaced.
    if (removedLength > 0) {
      const remove =
        preState.slice(
          pos,
          pos + removedLength,
        );

      const remain =
        preState.slice(0, pos) +
        preState.slice(pos + removedLength);

      const deleteTrace: Trace = {
        ...current,
        eventType: "keystroke",
        key: remove,
        code: remove,
        eventValue: remove,
        eventState: remain,
        startPosition: pos,
        endPosition: pos + removedLength,
        elementType: "delete",
      };

      traces.push(deleteTrace);
    }

    const insertTrace: Trace = {
      ...current,
      eventType: "keystroke",
      eventValue: insertValue,
      eventState: postState,
      startPosition: pos,
      endPosition: pos + insertValue.length,
      elementType: "insert",
    };

    traces.push(insertTrace);

    return traces;
  }

  private processTextEditTraces(
    traces: Trace[],
  ): Trace[] {
    const results = [] as Trace[];

    if (traces.length === 0) {
      return results;
    }

    let contentState: string | undefined;

    let index = 0;

    while (index < traces.length) {
      const current: Trace = traces[index];

      const eventType = current.eventType;

      if (eventType === "keydown") {
        const key = current.key;

        if (
          // current.eventState === undefined || possible
          !key ||
          current.reason
        ) {
          index += 1;
          continue;
        }

        const nextTrace: Trace | undefined =
          traces[index + 1];

        const matched =
          this.isMatchingKeydownInput(
            current,
            nextTrace,
          );

        if (key === "Enter") {
          if (
            !matched &&
            contentState !== undefined &&
            current.eventState !== undefined
          ) {
            const insertPosition =
              current.startPosition ??
              findFirstDifference(
                contentState,
                current.eventState,
              );

            const reconstructed =
              this.reconstructInsertTransition(
                current,
                contentState,
                current.eventState,
                "\n",
                insertPosition,
              );

            if (reconstructed) {
              results.push(...reconstructed);
            }
            else {
              results.push({
                ...current,
                eventType: "keystroke",
                eventValue: "\n",
                startPosition: insertPosition,
                endPosition: insertPosition + 1,
                elementType: "insert",
              });
            }

            contentState = current.eventState;
          }
          else if (
            matched &&
            contentState !== undefined &&
            nextTrace.eventState !== undefined
          ) {
            const insertPosition =
              current.startPosition ??
              findFirstDifference(
                contentState,
                nextTrace.eventState,
              );

            const fromContentState =
              this.reconstructInsertTransition(
                current,
                contentState,
                nextTrace.eventState,
                "\n",
                insertPosition,
              );

            if (fromContentState) {
              results.push(...fromContentState);
            }
            else if (current.eventState !== undefined) {
              const preStatePosition =
                current.startPosition ??
                findFirstDifference(
                  current.eventState,
                  nextTrace.eventState,
                );

              const fromPreState =
                this.reconstructInsertTransition(
                  current,
                  current.eventState,
                  nextTrace.eventState,
                  "\n",
                  preStatePosition,
                );

              if (fromPreState) {
                results.push(...fromPreState);
              }
              else {
                results.push({
                  ...current,
                  eventType: "keystroke",
                  eventValue: "\n",
                  startPosition: preStatePosition,
                  endPosition: preStatePosition + 1,
                  elementType: "insert",
                });
              }
            }
            else {
              results.push({
                ...current,
                eventType: "keystroke",
                eventValue: "\n",
                startPosition: insertPosition,
                endPosition: insertPosition + 1,
                elementType: "insert",
              });
            }

            contentState = nextTrace.eventState;
          }
          else if (
            matched &&
            current.eventState !== undefined &&
            nextTrace.eventState !== undefined
          ) {
            const insertPosition =
              current.startPosition ??
              findFirstDifference(
                current.eventState,
                nextTrace.eventState,
              );

            const reconstructed =
              this.reconstructInsertTransition(
                current,
                current.eventState,
                nextTrace.eventState,
                "\n",
                insertPosition,
              );

            if (reconstructed) {
              results.push(...reconstructed);
            }
            else {
              results.push({
                ...current,
                eventType: "keystroke",
                eventValue: "\n",
                startPosition: insertPosition,
                endPosition: insertPosition + 1,
                elementType: "insert",
              });
            }

            contentState = nextTrace.eventState;
          }
          else {
            results.push({
              ...current,
              eventType: "keystroke",
              eventValue: "\n",
              elementType: "insert",
            });

            contentState = matched
              ? nextTrace.eventState
              : current.eventState;
          }
        }
        else if (key === "Backspace") {
          const postState = matched
            ? nextTrace.eventState
            : current.eventState;

          if (
            contentState !== undefined &&
            postState !== undefined
          ) {
            const deleteLength =
              contentState.length - postState.length;

            const position =
              current.startPosition ??
              findFirstDifference(
                contentState,
                postState,
              );

            const startPosition =
              deleteLength === 1
                ? position - deleteLength
                : position;

            const endPosition =
              startPosition + deleteLength;

            const removedText =
              contentState.slice(
                startPosition,
                endPosition,
              );

            const reconstructedState =
              contentState.slice(0, startPosition) +
              contentState.slice(endPosition);

            if (
              deleteLength > 0 &&
              reconstructedState === postState
            ) {
              results.push({
                ...current,
                eventType: "keystroke",
                eventValue: removedText,
                eventState: postState,
                startPosition: position,
                endPosition: position + deleteLength,
                direction: "backward",
                elementType: "delete",
              });
            }
            else {
              results.push({
                ...current,
                eventType: "keystroke",
                eventValue: removedText,
                eventState: postState,
                direction: "backward",
                elementType: "delete",
              });
            }
          }
          else {
            results.push({
              ...current,
              eventType: "keystroke",
              eventState: postState,
              direction: "backward",
              elementType: "delete",
            });
          }

          contentState = postState;
        }
        else if (key === "Delete") {
          const postState = matched
            ? nextTrace.eventState
            : current.eventState;

          if (
            contentState !== undefined &&
            postState !== undefined
          ) {
            const position =
              current.startPosition ??
              findFirstDifference(
                contentState,
                postState,
              );

            const deleteLength =
              contentState.length - postState.length;

            const removedText =
              contentState.slice(
                position,
                position + deleteLength,
              );

            const reconstructedState =
              contentState.slice(0, position) +
              contentState.slice(
                position + deleteLength,
              );

            if (
              deleteLength > 0 &&
              reconstructedState === postState
            ) {
              results.push({
                ...current,
                eventType: "keystroke",
                // key: removedText,
                // code: removedText,
                eventValue: removedText,
                eventState: postState,
                startPosition: position,
                endPosition: position + deleteLength,
                direction: "forward",
                elementType: "delete",
              });
            }
            else {
              results.push({
                ...current,
                eventType: "keystroke",
                eventValue: removedText,
                eventState: postState,
                direction: "forward",
                elementType: "delete",
              });
            }
          }
          else {
            results.push({
              ...current,
              eventType: "keystroke",
              eventState: postState,
              direction: "forward",
              elementType: "delete",
            });
          }

          contentState = postState;
        }
        else if (key === "Undo" || key === "Redo") {
          const postState = current.eventState;

          const trace: Trace = {
            ...current,
            eventType: "keystroke",
            key,
            eventState: postState,
            elementType: key.toLowerCase(),
          };

          results.push(trace);

          contentState = postState;
        }
        else if (key.length === 1) {
          if (
            matched &&
            contentState !== undefined &&
            nextTrace.eventState !== undefined
          ) {
            const insertPosition =
              current.startPosition ??
              findFirstDifference(
                contentState,
                nextTrace.eventState,
              );

            const fromContentState =
              this.reconstructInsertTransition(
                current,
                contentState,
                nextTrace.eventState,
                key,
                insertPosition,
              );

            if (fromContentState) {
              results.push(...fromContentState);
            }
            else if (current.eventState !== undefined) {
              const preStatePosition =
                current.startPosition ??
                findFirstDifference(
                  current.eventState,
                  nextTrace.eventState,
                );

              const fromPreState =
                this.reconstructInsertTransition(
                  current,
                  current.eventState,
                  nextTrace.eventState,
                  key,
                  preStatePosition,
                );

              if (fromPreState) {
                results.push(...fromPreState);
              }
              else {
                results.push({
                  ...current,
                  eventType: "keystroke",
                  eventValue: key,
                  startPosition: preStatePosition,
                  endPosition: preStatePosition + 1,
                  elementType: "insert",
                });
              }
            }
            else {
              results.push({
                ...current,
                eventType: "keystroke",
                eventValue: key,
                startPosition: insertPosition,
                endPosition: insertPosition + 1,
                elementType: "insert",
              });
            }

            contentState = nextTrace.eventState;
          }
          else if (
            matched &&
            current.eventState !== undefined &&
            nextTrace.eventState !== undefined
          ) {
            const insertPosition =
              current.startPosition ??
              findFirstDifference(
                current.eventState,
                nextTrace.eventState,
              );

            const reconstructed =
              this.reconstructInsertTransition(
                current,
                current.eventState,
                nextTrace.eventState,
                key,
                insertPosition,
              );

            if (reconstructed) {
              results.push(...reconstructed);
            }
            else {
              results.push({
                ...current,
                eventType: "keystroke",
                eventValue: key,
                startPosition: insertPosition,
                endPosition: insertPosition + 1,
                elementType: "insert",
              });
            }

            contentState = nextTrace.eventState;
          }
          else if (
            !matched &&
            nextTrace?.eventType === "keydown" &&
            nextTrace.key?.length === 1 &&
            nextTrace.eventState !== undefined
          ) {
            const postState = nextTrace.eventState;

            if (contentState !== undefined) {
              const insertPosition =
                current.startPosition ??
                findFirstDifference(
                  contentState,
                  postState,
                );

              const fromContentState =
                this.reconstructInsertTransition(
                  current,
                  contentState,
                  postState,
                  key,
                  insertPosition,
                );

              if (fromContentState) {
                results.push(...fromContentState);
              }
              else if (current.eventState !== undefined) {
                const preStatePosition =
                  current.startPosition ??
                  findFirstDifference(
                    current.eventState,
                    postState,
                  );

                const fromPreState =
                  this.reconstructInsertTransition(
                    current,
                    current.eventState,
                    postState,
                    key,
                    preStatePosition,
                  );

                if (fromPreState) {
                  results.push(...fromPreState);
                }
                else {
                  results.push({
                    ...current,
                    eventType: "keystroke",
                    eventValue: key,
                    startPosition: preStatePosition,
                    endPosition: preStatePosition + 1,
                    elementType: "insert",
                  });
                }
              }
              else {
                results.push({
                  ...current,
                  eventType: "keystroke",
                  eventValue: key,
                  startPosition: insertPosition,
                  endPosition: insertPosition + 1,
                  elementType: "insert",
                });
              }
            }
            else if (current.eventState !== undefined) {
              const insertPosition =
                current.startPosition ??
                findFirstDifference(
                  current.eventState,
                  postState,
                );

              const reconstructed =
                this.reconstructInsertTransition(
                  current,
                  current.eventState,
                  postState,
                  key,
                  insertPosition,
                );

              if (reconstructed) {
                results.push(...reconstructed);
              }
              else {
                results.push({
                  ...current,
                  eventType: "keystroke",
                  eventValue: key,
                  startPosition: insertPosition,
                  endPosition: insertPosition + 1,
                  elementType: "insert",
                });
              }
            }
            else {
              results.push({
                ...current,
                eventType: "keystroke",
                eventValue: key,
                elementType: "insert",
              });
            }

            contentState = postState;
          }
          else {
            results.push({
              ...current,
              eventType: "keystroke",
              eventValue: key,
              elementType: "insert",
            });

            contentState = matched
              ? nextTrace?.eventState
              : current.eventState;
          }
        }
        else {
          // ArrowLeft or Shift
          if (current.eventState !== undefined) {
            contentState = current.eventState;
          }
        }

        if (matched) {
          index += 2;
          continue;
        }
      }
      else if (eventType === "input") {
        // miss pre keydown
        if (current.eventState !== undefined) {
          contentState = current.eventState;
        }
      }
      else if (eventType === "paste") {
        let postState = current.eventState;

        if (postState === undefined) {
          const nextTrace = traces[index + 1];

          if (nextTrace?.eventType === "keydown") {
            const matched =
              this.isMatchingKeydownInput(
                nextTrace,
                traces[index + 2],
              );

            if (matched) {
              postState = nextTrace.eventState;
            }
          }
          else if (
            nextTrace?.eventType === "paste" &&
            nextTrace?.originValue !== undefined
          ) {
            postState = nextTrace.originValue;
          }
        }

        if (postState !== undefined) {
          const originValue = current.originValue;
          const pasteValue = current.eventValue;

          if (
            originValue !== undefined &&
            pasteValue !== undefined
          ) {
            const startPosition =
              postState.indexOf(pasteValue);

            if (
              startPosition !== -1 &&
              startPosition ===
                postState.lastIndexOf(pasteValue)
            ) {
              const afterPastePosition =
                startPosition + pasteValue.length;

              const prefix =
                postState.slice(0, startPosition);

              const suffix =
                postState.slice(afterPastePosition);

              const endPosition =
                originValue.length - suffix.length;

              if (
                endPosition >= startPosition &&
                originValue.slice(0, startPosition) === prefix &&
                originValue.slice(endPosition) === suffix
              ) {
                current.startPosition = startPosition;
                current.endPosition = endPosition;
              }
            }
          }

          current.eventState = postState;
        }

        results.push(current);

        contentState = postState;
      }
      else if (eventType === "cut") {
        let postState = current.eventState;

        if (postState === undefined) {
          const nextTrace = traces[index + 1];

          if (nextTrace?.eventType === "keydown") {
            const matched =
              this.isMatchingKeydownInput(
                nextTrace,
                traces[index + 2],
              );

            if (matched) {
              postState = nextTrace.eventState;
            }
          }
          else if (
            nextTrace?.eventType === "paste" &&
            nextTrace.originValue !== undefined
          ) {
            postState = nextTrace.originValue;
          }
        }

        if (
          contentState !== undefined &&
          postState !== undefined
        ) {
          const position =
            current.startPosition ??
            findFirstDifference(
              contentState,
              postState,
            );

          const cutLength =
            contentState.length -
            postState.length;

          if (
            position >= 0 &&
            cutLength > 0
          ) {
            const removedText =
              contentState.slice(
                position,
                position + cutLength,
              );

            const reconstructedState =
              contentState.slice(0, position) +
              contentState.slice(
                position + cutLength,
              );

            if (
              removedText === current.eventValue &&
              reconstructedState === postState
            ) {
              current.startPosition = position;
              current.endPosition =
                position + cutLength;
            }
          }

          current.eventState = postState;
        }

        contentState = postState;

        results.push(current);
      }
      else {
        if (current.eventState) {
          contentState = current.eventState;
        }
      }

      index += 1;
    }

    return results;
  }

  private hasMatchingIds(
    a: Trace,
    b: Trace,
  ): boolean {
    return (
      (
        !!a.messageId &&
        a.messageId === b.messageId
      ) ||
      (
        !!a.eventId &&
        a.eventId === b.eventId
      )
    );
  }

  private isSameUserAsk(
    a: MutationTrace,
    b: MutationTrace,
  ): boolean {
    return (
      a.message === b.message &&
      this.hasMatchingIds(a, b)
    );
  }

  private groupTracesByTabId(
    traces: Trace[],
  ): Trace[][] {
    const traceGroups =
      new Map<number, Trace[]>();

    for (const trace of traces) {
      if (trace.tabId === undefined) {
        continue;
      }

      const group =
        traceGroups.get(trace.tabId);

      if (group) {
        group.push(trace);
      } else {
        traceGroups.set(
          trace.tabId,
          [trace],
        );
      }
    }

    return [...traceGroups.values()];
  }

  /**
   * Separates traces into non-mutation traces,
   * user asks, and AI replies.
   *
   * Preserves all recognized traces, including duplicate
   * mutations and intermediate streaming updates.
   *
   * Preserves the original order within each collection.
   * Does not modify the input array or its traces.
   */
  private splitTraces(
    traces: Trace[],
  ): SplitTracesResult {
    const nonMutationTraces: Trace[] = [];
    const uniqueUserAsks: MutationTrace[] = [];
    const allAIReplies: MutationTrace[] = [];

    for (const trace of traces) {
      if (trace.eventType !== "mutation") {
        nonMutationTraces.push(trace);
        continue;
      }

      const mutationTrace: MutationTrace = {
        ...trace,
      };

      if (trace.author === "human") {
        // Retain only the first occurrence of each user ask.
        const exists = uniqueUserAsks.some(
          ask => this.isSameUserAsk(ask, mutationTrace),
        );

        if (!exists) {
          uniqueUserAsks.push(mutationTrace);
        }
      } else {
        allAIReplies.push(mutationTrace);
      }
    }

    return {
      nonMutationTraces,
      uniqueUserAsks,
      allAIReplies,
    };
  }

  /**
   * Groups AI mutations belonging to the same AI reply.
   *
   * Uses the first trace of each group as a fixed
   * matching reference to prevent indirect ID matching.
   *
   * Preserves all mutation traces and their original order
   * within each group, including intermediate streaming updates.
   */
  private groupAIRepliesById(
    traces: MutationTrace[],
  ): MutationTrace[][] {
    const groups: MutationTrace[][] = [];

     for (const trace of traces) {
      const group = groups.find(
        group => this.hasMatchingIds(group[0], trace),
      );

      if (group) {
        group.push(trace);
      } else {
        groups.push([trace]);
      }
    }

    return groups;
  }

  /**
   * Removes globally duplicated AI reply messages.
   *
   * Preserves the first occurrence of each unique message
   * and maintains the original trace order.
   *
   * Does not modify the input traces.
   */
  private removeDuplicateReplies(
    aiReplies: MutationTrace[],
  ): MutationTrace[] {
    const seenMessages = new Set<string>();
    const uniqueReplies: MutationTrace[] = [];

    for (const reply of aiReplies) {
      const message = reply.message;

      if (!message || seenMessages.has(message)) {
        continue;
      }

      seenMessages.add(message);
      uniqueReplies.push(reply);
    }

    return uniqueReplies;
  }

  private groupAIRepliesByPrefix(
    aiReplies: MutationTrace[],
  ): MutationTrace[][] {
    const groups: MutationTrace[][] = [];

    let group: MutationTrace[] = [];
    let prefix: string | undefined;

    for (const current of aiReplies) {
      const message = current.message?.trimEnd();

      if (!message) {
        continue;
      }

      // Start a new group when the fixed prefix no longer matches.
      if (
        prefix !== undefined &&
        !message.startsWith(prefix)
      ) {
        groups.push(group);
        group = [];
        prefix = undefined;
      }

      // Use the first message as the fixed group prefix.
      if (prefix === undefined) {
        prefix = message;
      }

      group.push(current);
    }

    if (group.length > 0) {
      groups.push(group);
    }

    return groups;
  }

  /**
   * Calculates the lengths of the common prefix
   * and non-overlapping common suffix.
   */
  private getCommonAffixLengths(
    a: string,
    b: string,
  ): {
    commonPrefixLength: number;
    commonSuffixLength: number;
  } {
    const differenceIndex =
      findFirstDifference(a, b);

    const commonPrefixLength =
      differenceIndex === -1
        ? a.length
        : differenceIndex;

    const maxSuffixLength =
      Math.min(a.length, b.length) -
      commonPrefixLength;

    let commonSuffixLength = 0;

    while (
      commonSuffixLength < maxSuffixLength &&
      a[a.length - 1 - commonSuffixLength] ===
        b[b.length - 1 - commonSuffixLength]
    ) {
      commonSuffixLength++;
    }

    return {
      commonPrefixLength,
      commonSuffixLength,
    };
  }

  /**
   * Detects a continuous streaming segment within
   * a prefix-consistent group of AI replies.
   *
   * Counts incremental growth, rejects potential
   * historical rendering based on shared suffixes,
   * and stops at truncation or the longest message.
   */
  private detectStreamingSegment(
    aiReplies: MutationTrace[],
  ): StreamingSegment | undefined {
    // 1. Require at least two traces.
    if (aiReplies.length < 2) {
      return undefined;
    }

    // 2. Find the first occurrence of the longest message.
    let longestIndex = 0;

    for (let i = 1; i < aiReplies.length; i++) {
      const currentLength =
        aiReplies[i].message?.length ?? 0;

      const longestLength =
        aiReplies[longestIndex].message?.length ?? 0;

      if (currentLength > longestLength) {
        longestIndex = i;
      }
    }

    const longestTrace = aiReplies[longestIndex];
    const longestMessage = longestTrace.message;

    // 3. Reject groups without initial growth potential.
    if (!longestMessage || longestIndex === 0) {
      return undefined;
    }

    // 4. Validate consecutive message transitions.
    let updateCount = 0;

    for (let i = 1; i < aiReplies.length; i++) {
      const previous = aiReplies[i - 1];
      const current = aiReplies[i];

      const previousMessage = previous.message;
      const currentMessage = current.message;

      if (!previousMessage || !currentMessage) {
        break;
      }

      const previousLength = previousMessage.length;
      const currentLength = currentMessage.length;

      // 4.1. Reject strict truncation.
      if (
        currentLength < previousLength &&
        previousMessage.startsWith(currentMessage)
      ) {
        return undefined;
      }

      // 4.2. Ignore non-growth states and transitions
      //      after the longest message.
      if (
        i > longestIndex ||
        currentLength <= previousLength
      ) {
        continue;
      }

      // 4.3. Check suffix continuity between
      //      consecutive messages.
      const {
        commonSuffixLength: previousCurrentSuffixLength,
      } = this.getCommonAffixLengths(
        previousMessage,
        currentMessage,
      );

      // 4.4. Reject potential historical rendering.
      if (previousCurrentSuffixLength > 0) {
        if (i === longestIndex) {
          return undefined;
        }

        const {
          commonSuffixLength: currentLongestSuffixLength,
        } = this.getCommonAffixLengths(
          currentMessage,
          longestMessage,
        );

        if (currentLongestSuffixLength > 0) {
          return undefined;
        }
      }

      // 4.5. Count valid incremental growth.
      updateCount++;
    }

    // 5. Require at least one valid growth update.
    if (updateCount === 0) {
      return undefined;
    }

    return {
      start: aiReplies[0],
      end: longestTrace,
      updateCount,
    };
  }

  private detectStreamingSegmentsById(
    aiReplies: MutationTrace[],
  ): StreamingSegment[] {
    const segments: StreamingSegment[] = [];

    // 1. Group replies by prefix continuity.
    const groups =
      this.groupAIRepliesByPrefix(aiReplies);

    // 2. Detect streaming segments within each prefix group.
    for (const group of groups) {
      const segment = this.detectStreamingSegment(group);

      if (segment) {
        segments.push(segment);
      }
    }

    return segments;
  }

  /**
   * Builds conversation turns from identified AI reply groups.
   *
   * Detects streaming segments independently within each group.
   * Consolidates multiple segments into a single conversation turn.
   *
   * Does not merge traces across groups.
   * Does not modify the input groups.
   */
  private buildConversationTurnsById(
    groups: MutationTrace[][],
  ): ConversationTurn[] {
    const turns: ConversationTurn[] = [];

    for (const group of groups) {
      // 1. Remove globally duplicated AI replies.
      const aiReplies =
        this.removeDuplicateReplies(group);

      if (aiReplies.length === 0) {
        continue;
      }

      // 2. Detect streaming segments.
      const segments =
        this.detectStreamingSegmentsById(aiReplies);

      // 3. Restrict replies to the detected streaming range.
      let retainedReplies = aiReplies;

      if (segments.length > 0) {
        const firstSegment = segments[0];
        const lastSegment = segments[segments.length - 1];

        const startIndex =
          aiReplies.indexOf(firstSegment.start);

        const endIndex =
          aiReplies.indexOf(lastSegment.end);

        retainedReplies = aiReplies.slice(
          startIndex,
          endIndex + 1,
        );
      }

      // 4. Build one turn per AI reply group.
      turns.push({
        aiReplies: retainedReplies,
        segments: segments,
      });
    }

    return turns;
  }

  /**
   * Calculates temporal synchronization for each conversation turn.
   *
   * Measures the proportion of unique mutation timestamps
   * that also occur in at least one other conversation turn.
   *
   * Returns a score between 0 and 1 for each turn.
   *
   * Does not modify the input turns or their traces.
   */
  private calculateTemporalSynchronization(
    turns: ConversationTurn[],
  ): Map<ConversationTurn, number> {
    const turnTimestamps =
      new Map<ConversationTurn, Set<number>>();

    const timestampFrequency =
      new Map<number, number>();

    const results =
      new Map<ConversationTurn, number>();

    // 1. Collect unique timestamps within each turn.
    for (const turn of turns) {
      const timestamps = new Set(
        turn.aiReplies.map(reply => reply.timestamp),
      );

      turnTimestamps.set(turn, timestamps);

      // Count how many turns contain each timestamp.
      for (const timestamp of timestamps) {
        timestampFrequency.set(
          timestamp,
          (timestampFrequency.get(timestamp) ?? 0) + 1,
        );
      }
    }

    // 2. Calculate temporal synchronization for each turn.
    for (const [turn, timestamps] of turnTimestamps) {
      let synchronizedCount = 0;

      for (const timestamp of timestamps) {
        if ((timestampFrequency.get(timestamp) ?? 0) > 1) {
          synchronizedCount++;
        }
      }

      const synchronization =
        timestamps.size === 0
          ? 0
          : synchronizedCount / timestamps.size;

      results.set(turn, synchronization);
    }

    return results;
  }

  /**
   * Classifies conversation turns using streaming
   * evidence and temporal synchronization.
   *
   * Confirms turns with multiple streaming segments
   * or multiple updates within a single segment.
   *
   * Classifies remaining turns as pending when their
   * mutation timestamps are independent of other turns,
   * and rejects synchronized turns.
   *
   * Preserves the original turn order.
   * Does not modify the input turns.
   */
  private validateStreamingTurns(
    turns: ConversationTurn[],
  ): StreamingValidationResult  {
    const confirmed: ConversationTurn[] = [];
    const pending: ConversationTurn[] = [];
    const rejected: ConversationTurn[] = [];

    // 1. Calculate synchronization across all turns.
    const synchronizationScores =
      this.calculateTemporalSynchronization(turns);

    // 2. Classify candidate conversation turns.
    for (const turn of turns) {
      const segmentCount = turn.segments.length;

      const synchronization =
        synchronizationScores.get(turn)!;

      // 2.1 Confirm turns with multiple streaming segments.
      if (segmentCount >= 2) {
        confirmed.push(turn);
        continue;
      }

      // 2.2 Confirm turns with multiple streaming updates.
      if (
        segmentCount === 1 &&
        turn.segments[0].updateCount >= 2
      ) {
        confirmed.push(turn);
        continue;
      }

      // 2.3 Classify turns with insufficient streaming evidence.
      if (synchronization === 0) {
        pending.push(turn);
      } else {
        rejected.push(turn);
      }
    }

    return {
      confirmed,
      pending,
      rejected,
    };
  }

  /**
   * Collects candidate input traces occurring at or
   * before the first retained AI reply of each turn.
   *
   * Ranks candidates from newest to oldest, preserving
   * reverse source order within each timestamp group.
   *
   * Allows an input trace to support multiple turns.
   *
   * Does not modify the input arrays or their traces.
   */
  private matchStreamingTurnWithInputTraces(
    turns: ConversationTurn[],
    inputEntries: [number, Trace[]][],
  ): Map<ConversationTurn, Trace[]> {
    const streamingTurnInputCandidates = new Map<
      ConversationTurn,
      Trace[]
    >();

    for (const turn of turns) {
      const upperBound =
        turn.aiReplies[0]?.timestamp;

      if (upperBound === undefined) {
        continue;
      }

      const candidates: Trace[] = [];

      // Search input groups from newest to oldest.
      for (let i = inputEntries.length - 1; i >= 0; i--) {
        const [timestamp, traces] = inputEntries[i];

        if (timestamp > upperBound) {
          continue;
        }

        // Collect traces in reverse order within the same timestamp.
        for (let j = traces.length - 1; j >= 0; j--) {
          candidates.push(traces[j]);
        }
      }

      streamingTurnInputCandidates.set(turn, candidates);
    }

    return streamingTurnInputCandidates;
  }

  /**
   * Calculates the minimum Levenshtein distance between
   * the input and any contiguous substring of the target.
   *
   * Ignores extra leading and trailing target content.
   */
  private partialLevenshteinDistance(
    input: string,
    target: string,
  ): number {
    if (!input.length) {
      return 0;
    }

    if (!target.length) {
      return input.length;
    }

    // Fast path for exact substring matches.
    if (target.includes(input)) {
      return 0;
    }

    let previous = new Array<number>(
      target.length + 1,
    ).fill(0);

    let current = new Array<number>(
      target.length + 1,
    ).fill(0);

    for (let i = 1; i <= input.length; i++) {
      current[0] = i;

      for (let j = 1; j <= target.length; j++) {
        const cost =
          input[i - 1] === target[j - 1]
            ? 0
            : 1;

        current[j] = Math.min(
          previous[j] + 1,
          current[j - 1] + 1,
          previous[j - 1] + cost,
        );
      }

      [previous, current] = [current, previous];
    }

    return previous.reduce(
      (min, value) => Math.min(min, value),
      input.length,
    );
  }

  private compareMatchDistances(
    a: MatchDistance,
    b: MatchDistance,
  ): number {
    return (
      a.partialDistance - b.partialDistance ||
      a.fullDistance - b.fullDistance
    );
  }

  private calculateMatchDistance(
    input: string,
    message: string,
  ): MatchDistance {
    return {
      partialDistance:
        this.partialLevenshteinDistance(input, message),
      fullDistance:
        distance(input, message),
    };
  }

  /**
   * Matches each input trace against unique user asks.
   *
   * Rules:
   * 1. Only consider asks occurring at or after the input.
   * 2. Select the best distance pair across eventState
   *    and originValue.
   * 3. Prioritize partial distance over full distance.
   * 4. Break distance ties using temporal proximity.
   * 5. Retain only mutual first-choice matches.
   * 6. Within each timestamp batch, retain only the
   *    latest matched ask in the original ask order.
   *
   * Does not modify the input arrays or their traces.
   */
  private matchInputTracesWithUserAsks(
    inputTraces: Trace[],
    uniqueUserAsks: MutationTrace[],
  ): InputAskMatches {
    const candidates: InputAskCandidates = new Map();

    const results: InputAskMatches = new Map();

    // 1. Build and rank candidates for each input.
    for (const input of inputTraces) {
      results.set(input, undefined);

      const contents = [
        ...new Set(
          [
            input.eventState?.trim(),
            input.originValue?.trim(),
          ].filter(
            (content): content is string => !!content,
          ),
        ),
      ];

      if (contents.length === 0) {
        continue;
      }

      const askCandidates: InputAskCandidate[] = [];

      for (const ask of uniqueUserAsks) {
        const message = ask.message?.trim();

        if (!message || ask.timestamp < input.timestamp) {
          continue;
        }

        // Select the best distance pair across input contents.
        const distances = contents.map(content =>
          this.calculateMatchDistance(content, message),
        );

        const bestDistance = distances.reduce(
          (best, current) =>
            this.compareMatchDistances(current, best) < 0
              ? current
              : best,
        );

        askCandidates.push({
          ask,
          ...bestDistance,
        });
      }

      // Rank Input -> Ask candidates.
      askCandidates.sort(
        (a, b) =>
          this.compareMatchDistances(a, b) ||
          a.ask.timestamp - b.ask.timestamp,
      );

      candidates.set(input, askCandidates);
    }

    // 2. Find the best input candidate for each user ask.
    const bestAskInputs = new Map<
      MutationTrace,
      MatchDistance & {
        input: Trace;
      }
    >();

    for (const [input, askCandidates] of candidates) {
      for (const candidate of askCandidates) {
        const previous = bestAskInputs.get(candidate.ask);

        if (!previous) {
          bestAskInputs.set(candidate.ask, {
            input,
            partialDistance: candidate.partialDistance,
            fullDistance: candidate.fullDistance,
          });

          continue;
        }

        const comparison =
          this.compareMatchDistances(candidate, previous) ||
          previous.input.timestamp - input.timestamp;

        if (comparison < 0) {
          bestAskInputs.set(candidate.ask, {
            input,
            partialDistance: candidate.partialDistance,
            fullDistance: candidate.fullDistance,
          });
        }
      }
    }

    // 3. Retain only mutual first-choice matches.
    for (const [input, askCandidates] of candidates) {
      const best = askCandidates[0];

      if (!best) {
        continue;
      }

      const bestInput = bestAskInputs.get(best.ask);

      if (bestInput?.input === input) {
        results.set(input, best);
      }
    }

    // 4. Remove matches preceding the latest matched ask
    //    within the same timestamp batch.
    const askOrder = new Map(
      uniqueUserAsks.map((ask, index) => [ask, index]),
    );

    const batchBoundaries = new Map<number, number>();

    // 4.1. Identify the latest matched ask in each batch.
    for (const match of results.values()) {
      if (!match) {
        continue;
      }

      const ask = match.ask;
      const askIndex = askOrder.get(ask)!;

      batchBoundaries.set(
        ask.timestamp,
        Math.max(
          batchBoundaries.get(ask.timestamp) ?? -1,
          askIndex,
        ),
      );
    }

    // 4.2. Invalidate matches preceding their batch boundary.
    for (const [input, match] of results) {
      if (!match) {
        continue;
      }

      const ask = match.ask;
      const askIndex = askOrder.get(ask)!;
      const boundary = batchBoundaries.get(ask.timestamp)!;

      if (askIndex < boundary) {
        results.set(input, undefined);
      }
    }

    return results;
  }

  /**
   * Builds Turn -> Ask candidates from matched input traces.
   *
   * Preserves the input ranking established by
   * matchStreamingTurnWithInputTraces.
   *
   * Deduplicates asks and counts their supporting input traces.
   *
   * Does not assign user asks.
   */
  private matchStreamingTurnsWithUserAsks(
    streamingTurnInputCandidates: Map<
      ConversationTurn,
      Trace[]
    >,
    inputAskMatches: InputAskMatches,
  ): TurnAskCandidates {
    const results: TurnAskCandidates = new Map();

    for (const [turn, inputs] of streamingTurnInputCandidates) {
      const askCounts = new Map<MutationTrace, number>();

      for (const input of inputs) {
        const ask = inputAskMatches.get(input)?.ask;

        if (!ask) {
          continue;
        }

        askCounts.set(
          ask,
          (askCounts.get(ask) ?? 0) + 1,
        );
      }

      const candidates: TurnAskCandidate[] =
        [...askCounts].map(([ask, inputCount]) => ({
          ask,
          inputCount,
        }));

      results.set(turn, candidates);
    }

    return results;
  }

  /**
   * Removes excess low-quality input-to-ask matches when
   * their count exceeds the available conversation turns.
   *
   * Prioritizes larger full and partial distances.
   * Preserves exact matches and the original input order.
   *
   * Does not modify the input matches.
   */
  private removeExcessAskMatches(
    inputAskMatches: InputAskMatches,
    confirmedCount: number,
    pendingCount: number,
  ): InputAskMatches {
    const results = new Map(inputAskMatches);

    // 1. Collect successful input-to-ask matches.
    const matchedEntries = [...results].filter(
      (entry): entry is [Trace, InputAskCandidate] =>
        entry[1] !== undefined,
    );

    const askCount = matchedEntries.length;
    const totalTurnCount = confirmedCount + pendingCount;

    // 2. Determine the number of excess ask matches.
    const excessCount = Math.max(
      0,
      askCount - totalTurnCount,
    );

    // 3. Skip validation when there are no excess asks.
    if (excessCount === 0) {
      return results;
    }

    // 4. Rank non-exact matches from worst to best.
    const rankedMatches = matchedEntries
      .filter(
        ([, match]) =>
          match.partialDistance !== 0 ||
          match.fullDistance !== 0,
      )
      .sort(
        ([, a], [, b]) =>
          b.fullDistance - a.fullDistance ||
          b.partialDistance - a.partialDistance,
      );

    // 5. Remove excess low-quality matches.
    const removedMatches =
      rankedMatches.slice(0, excessCount);

    for (const [input] of removedMatches) {
      results.set(input, undefined);
    }

    return results;
  }

  /**
   * Assigns each streaming turn to its best eligible user ask.
   *
   * Ranks competing turns independently within each ask.
   *
   * Each turn belongs to at most one ask candidate group.
   * Does not modify the input candidates or turns.
   */
  private buildAskTurnCandidates(
    turnAskCandidates: TurnAskCandidates,
  ): AskTurnCandidates {
    const results: AskTurnCandidates = new Map();

    // 1. Assign each turn to its best eligible ask.
    for (const [turn, candidates] of turnAskCandidates) {
      const start = turn.aiReplies[0]?.timestamp;

      if (start === undefined) {
        continue;
      }

      const bestAsk = candidates.find(
        ({ ask }) => ask.timestamp <= start,
      )?.ask;

      if (!bestAsk) {
        continue;
      }

      const turns = results.get(bestAsk) ?? [];

      turns.push(turn);
      results.set(bestAsk, turns);
    }

    // 2. Rank competing turns within each ask.
    for (const turns of results.values()) {
      turns.sort(
        (a, b) =>
          a.aiReplies[0].timestamp -
          b.aiReplies[0].timestamp ||
          (a.aiReplies[0].sourceSequence ?? Infinity) -
          (b.aiReplies[0].sourceSequence ?? Infinity),
      );
    }

    return results;
  }

  /**
   * Selects the highest-ranked conversation turn
   * for each user ask.
   *
   * Restores chronological order using the first
   * AI reply timestamp and source sequence.
   *
   * Does not modify the input candidates or turns.
   */
  private resolveBestConversationTurns(
    askTurnCandidates: AskTurnCandidates,
  ): ConversationTurn[] {
    const results: ConversationTurn[] = [];

    // 1. Select the highest-ranked turn for each ask.
    for (const [ask, turns] of askTurnCandidates) {
      const bestTurn = turns[0];

      if (!bestTurn) {
        continue;
      }

      results.push({
        ...bestTurn,
        userAsk: ask,
      });
    }

    // 2. Restore chronological conversation order.
    return results.sort(
      (a, b) =>
        a.aiReplies[0].timestamp -
        b.aiReplies[0].timestamp ||
        (a.aiReplies[0].sourceSequence ?? Infinity) -
        (b.aiReplies[0].sourceSequence ?? Infinity),
    );
  }

  /**
   * Consolidates each conversation turn into
   * a single retained AI reply.
   *
   * Prefers the end of the last streaming segment.
   * Falls back to the last observed reply when
   * no streaming segment is available.
   *
   * Does not modify the input turns.
   */
  private consolidateConversationTurns(
    turns: ConversationTurn[],
  ): ConversationTurn[] {
    const results: ConversationTurn[] = [];

    for (const turn of turns) {
      const lastSegment =
        turn.segments[turn.segments.length - 1];

      const reply =
        lastSegment?.end ??
        turn.aiReplies[turn.aiReplies.length - 1];

      if (!reply) {
        continue;
      }

      results.push({
        ...turn,
        aiReplies: [reply],
      });
    }

    return results;
  }

  /**
   * Collects valid input traces and groups them by timestamp.
   *
   * Rules:
   * 1. Keep keystrokes with non-empty input states.
   * 2. Remove the previous keystroke if its state is
   *    extended by the current keystroke.
   * 3. Keep cut, copy, and paste events with valid
   *    eventState or originValue.
   *
   * Preserves the original order of traces within each group.
   */
  private groupInputTracesByTimestamp(
    traces: Trace[],
  ): Map<number, Trace[]> {
    const inputGroups = new Map<number, Trace[]>();

    let lastKeystrokeTrace: Trace | undefined;

    // 1. Collect valid input traces grouped by timestamp.
    for (const trace of traces) {
      if (trace.eventType === "keystroke") {
        const state = trace.eventState?.trim();

        if (!state) {
          lastKeystrokeTrace = undefined;
          continue;
        }

        const previousState =
          lastKeystrokeTrace?.eventState?.trim();

        // Remove the previous keystroke if the new state extends it.
        if (
          lastKeystrokeTrace &&
          previousState &&
          state.startsWith(previousState)
        ) {
          const timestamp = lastKeystrokeTrace.timestamp;
          const group = inputGroups.get(timestamp);

          if (group) {
            const index = group.indexOf(lastKeystrokeTrace);

            if (index !== -1) {
              group.splice(index, 1);
            }

            if (group.length === 0) {
              inputGroups.delete(timestamp);
            }
          }
        }

        lastKeystrokeTrace = trace;
      } else if (
        trace.eventType === "cut" ||
        trace.eventType === "copy" ||
        trace.eventType === "paste"
      ) {
        const eventState = trace.eventState?.trim();
        const originValue = trace.originValue?.trim();

        if (!eventState && !originValue) {
          continue;
        }
      } else {
        continue;
      }

      // Group valid input traces by timestamp.
      const existing = inputGroups.get(trace.timestamp);

      if (existing) {
        existing.push(trace);
      } else {
        inputGroups.set(trace.timestamp, [trace]);
      }
    }

    return inputGroups;
  }

  /**
   * Processes mutation traces by detecting AI streaming
   * replies and recovering their corresponding user asks.
   *
   * Processing stages:
   * 1. Separate traces by event type and author.
   * 2. Group and filter AI replies by identity.
   * 3. Detect streaming segments and build conversation turns.
   * 4. Classify turns using streaming evidence and synchronization.
   * 5. Group input traces by timestamp.
   * 6. Match streaming turns with input traces.
   * 7. Match input traces with user asks globally.
   * 7.1. Remove excess low-quality ask matches.
   * 7.2. Determine eligible conversation turns.
   * 8. Build bidirectional Turn-Ask candidate mappings.
   * 9. Select the highest-ranked turn for each user ask.
   * 9.1. Consolidate each turn into a single AI reply.
   * 10. Correct recovered user ask ordering.
   * 11. Flatten validated conversation turns.
   * 12. Merge mutation and non-mutation traces.
   * 13. Restore chronological trace order.
   *
   * Returns traces ordered by timestamp and source sequence.
   */
  private processGroupedMutationTraces(
    traces: Trace[],
  ): Trace[] {
    // 1. Separate non-mutation traces, unique user asks,
    //    and AI replies.
    const {
      nonMutationTraces,
      uniqueUserAsks,
      allAIReplies,
    } = this.splitTraces(traces);

    // 2. Group AI replies by identity and retain groups
    //    with a valid identity and multiple traces.
    const aiReplyGroups =
      this.groupAIRepliesById(allAIReplies);

    const identifiedAIReplyGroups =
      aiReplyGroups.filter(
        group =>
          !!group[0].messageId || !!group[0].eventId,
      );

    // 3. Detect streaming segments and build conversation turns.
    const turns =
      this.buildConversationTurnsById(
        identifiedAIReplyGroups,
      );

    // 4. Classify turns using streaming evidence
    //    and temporal synchronization.
    const {
      confirmed: confirmedTurns,
      pending: pendingTurns,
      rejected: rejectedTurns,
    } = this.validateStreamingTurns(turns);

    // 5. Group non-mutation input traces by timestamp
    //    for subsequent user ask matching.
    const inputGroups: Map<number, Trace[]> =
      this.groupInputTracesByTimestamp(nonMutationTraces);

    const inputEntries = [...inputGroups];

    const candidateTurns = turns.filter(
      turn =>
        confirmedTurns.includes(turn) ||
        pendingTurns.includes(turn),
    );

    // 6. Match streaming turns with input traces.
    const streamingTurnInputCandidates =
      this.matchStreamingTurnWithInputTraces(
        candidateTurns,
        inputEntries,
      );

    // 7. Match input traces with user asks globally.
    const uniqueInputs = [
      ...new Set(
        [...streamingTurnInputCandidates.values()].flat(),
      ),
    ];

    const inputAskMatches =
      this.matchInputTracesWithUserAsks(
        uniqueInputs,
        uniqueUserAsks,
      );

    // 7.1. Remove excess low-quality ask matches.
    const validatedInputAskMatches =
      this.removeExcessAskMatches(
        inputAskMatches,
        confirmedTurns.length,
        pendingTurns.length,
      );

    const askCount = [
      ...validatedInputAskMatches.values(),
    ].filter(Boolean).length;

    const confirmedCount = confirmedTurns.length;
    const pendingCount = pendingTurns.length;

    // 7.2. Determine eligible turns based on validated ask count.
    const eligibleTurnSet = new Set(
      askCount === confirmedCount
        ? confirmedTurns
        : candidateTurns,
    );

    const eligibleTurnInputCandidates = new Map(
      [...streamingTurnInputCandidates].filter(
        ([turn]) => eligibleTurnSet.has(turn),
      ),
    );

    // 8. Assign streaming turns to user asks
    //    and rank competing turns within each ask.

    // 8.1. Build ranked Turn -> Ask candidates.
    const turnAskCandidates =
      this.matchStreamingTurnsWithUserAsks(
        eligibleTurnInputCandidates,
        validatedInputAskMatches,
      );

    // 8.2. Assign each turn to its best eligible ask
    //      and rank competing turns within each ask.
    const askTurnCandidates =
      this.buildAskTurnCandidates(
        turnAskCandidates,
      );

    // 9. Select the highest-ranked streaming turn
    //    for each user ask.
    const resolvedConversationTurns  =
      this.resolveBestConversationTurns(
        askTurnCandidates,
      );

    // 9.1. Consolidate each conversation turn
    //      into a single final AI reply.
    const finalConversationTurns =
      this.consolidateConversationTurns(
        resolvedConversationTurns,
      );

    // 10. Ensure each recovered user ask precedes
    //     its first retained AI reply.
    for (const turn of finalConversationTurns) {
      const userAsk = turn.userAsk;
      const reply = turn.aiReplies[0];

      if (!userAsk || !reply) {
        continue;
      }

      // Correct the user ask timestamp when necessary.
      if (userAsk.timestamp >= reply.timestamp) {
        userAsk.timestamp = reply.timestamp - 1;
      }

      // Correct the source sequence when necessary.
      if (
        reply.sourceSequence !== undefined &&
        (
          userAsk.sourceSequence === undefined ||
          userAsk.sourceSequence >= reply.sourceSequence
        )
      ) {
        userAsk.sourceSequence = reply.sourceSequence - 1;
      }
    }

    // 11. Flatten streaming turns into mutation traces.
    //     Preserve recovered user asks and final AI replies.
    const validatedMutationTraces: MutationTrace[] =
      finalConversationTurns.flatMap(turn =>
        turn.userAsk
          ? [turn.userAsk, ...turn.aiReplies]
          : turn.aiReplies,
      );

    // 12. Merge processed mutations with all non-mutation traces
    //     and restore chronological order.
    const mergedTraces: Trace[] = [
      ...nonMutationTraces,
      ...validatedMutationTraces,
    ];

    // 13. Sort traces by timestamp, followed by sourceSequence.
    mergedTraces.sort(
      (a, b) =>
        a.timestamp - b.timestamp ||
        (a.sourceSequence ?? Infinity) -
          (b.sourceSequence ?? Infinity),
    );

    return mergedTraces;
  }

  private processPointerDownEvents(
    traces: Trace[],
  ): Trace[] {
    const result: Trace[] = [];

    let pending: Trace | undefined;

    for (const trace of traces) {
      if (trace.eventType === "pointerdown") {
        if (
          pending?.textContent === trace.textContent &&
          pending?.tabId === trace.tabId &&
          pending?.xpath === trace.xpath
        ) {
          pending = trace;
        }
        else {
          if (pending) {
            result.push(pending);
          }
          pending = trace;
        }
      }
      else {
        if (pending) {
          result.push(pending);
          pending = undefined;
        }

        result.push(trace);
      }
    }

    if (pending) {
      result.push(pending)
    }

    return result;
  }

  private groupGoogleDocsTraces(
    traces: Trace[],
  ): GroupedTraces {
    const groups = new Map<number, Trace[]>();
    const otherTraces: Trace[] = [];

    for (const trace of traces) {
      if (
        trace.tabId === undefined ||
        !trace.url?.startsWith(
          "https://docs.google.com/document/"
        )
      ) {
        otherTraces.push(trace);
        continue;
      }

      const group =
        groups.get(trace.tabId);

      if (group) {
        group.push(trace);
      } else {
        groups.set(
          trace.tabId,
          [trace],
        );
      }
    }

    return {
      groups: [...groups.values()],
      otherTraces,
    };
  }

  private getKeyAndCode(value: string): {
    key: string;
    code: string;
  } {
    if (value === "\n") {
      return {
        key: "Enter",
        code: "Enter",
      };
    }

    if (value === " ") {
      return {
        key: " ",
        code: "Space",
      };
    }

    if (/^[a-zA-Z]$/.test(value)) {
      return {
        key: value,
        code: `Key${value.toUpperCase()}`,
      };
    }

    if (/^[0-9]$/.test(value)) {
      return {
        key: value,
        code: `Digit${value}`,
      };
    }

    if (value.length === 1) {
      return {
        key: value,
        code: value,
      };
    }

    return {
      key: value,
      code: "Character",
    };
  }

  private splitAndPushGoogleDocsInsert(
    data: Trace,
    traces: Trace[],
  ): void {
    if (!data.eventValue) {
      return;
    }

    const letters = Array.from(
      data.eventValue,
    );

    let offset = 0;

    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i];

      const startPosition =
        data.startPosition! + offset;

      const endPosition =
        startPosition + letter.length;

      const { key, code } =
        this.getKeyAndCode(letter);

      const trace: Trace = {
        ...data,
        eventType: "keystroke",
        elementType: "insert",
        textContent: data.textContent,

        key,
        code,

        timestamp: data.timestamp + i,
        // author: "human",

        startPosition,
        endPosition,

        eventValue: letter,

        eventState:
          data.eventState?.slice(
            0,
            startPosition,
          ) +
          letter +
          data.eventState?.slice(
            data.endPosition,
          ),

        eventId:
          data.eventId +
          "_" +
          offset,
      };

      traces.push(trace);

      // Important for emoji / surrogate pairs
      offset += letter.length;
    }
  }

  private normalizeForGoogleDocsComparison(
    value: string,
  ): string {
    return value
      .normalize("NFC")
      .replace(/(?:\r\n|\r|\n)+/g, "\n")
      .trim();
  }

  private getGoogleDocsRequestId(
    trace: Trace,
  ): string | undefined {
    if (
      trace.eventType !== "google-docs-edit" ||
      !trace.eventId
    ) {
      return undefined;
    }

    return trace.eventId.split("_")[0];
  }

  private findPasteInsertEndIndex(
    traces: Trace[],
    pasteIndex: number,
  ): number | undefined {
    const pasteValue =
      traces[pasteIndex].eventValue;

    if (!pasteValue) {
      return undefined;
    }

    let requestId: string | undefined;
    let combinedInsertValue = "";
    let endIndex: number | undefined;

    for (
      let index = pasteIndex + 1;
      index < traces.length;
      index++
    ) {
      const trace = traces[index];

      if (
        trace.eventType !== "google-docs-edit"
      ) {
        break;
      }

      const currentRequestId =
        this.getGoogleDocsRequestId(trace);

      if (!currentRequestId) {
        break;
      }

      if (requestId === undefined) {
        requestId = currentRequestId;
      }

      if (currentRequestId !== requestId) {
        break;
      }

      if (trace.elementType === "insert") {
        combinedInsertValue +=
          trace.eventValue ?? "";
      }

      endIndex = index;
    }

    if (endIndex === undefined) {
      return undefined;
    }

    return endIndex;
  }

  private findCutDeleteEndIndex(
    traces: Trace[],
    cutIndex: number,
  ): number | undefined {
    const cutValue =
      traces[cutIndex].eventValue;

    if (!cutValue) {
      return undefined;
    }

    let combinedDeleteValue = "";

    for (
      let index = cutIndex + 1;
      index < traces.length;
      index++
    ) {
      const trace = traces[index];

      if (
        trace.eventType !== "google-docs-edit" ||
        trace.elementType !== "delete" ||
        !trace.eventValue
      ) {
        break;
      }

      combinedDeleteValue += trace.eventValue;

      if (
        this.normalizeForGoogleDocsComparison(
          combinedDeleteValue,
        ) ===
        this.normalizeForGoogleDocsComparison(
          cutValue,
        )
      ) {
        return index;
      }
    }

    return undefined;
  }

  private processGoogleDocsEvents(
    traces: Trace[],
  ): Trace[] {
    const processedTraces: Trace[] = [];

    let index = 0;

    while (index < traces.length) {
      const current = traces[index];

      // -------------------------
      // Paste
      // -------------------------

      if (
        current.eventType === "paste" &&
        current.eventValue
      ) {
        const pasteEndIndex =
          this.findPasteInsertEndIndex(
            traces,
            index,
          );

        if (pasteEndIndex !== undefined) {
          // Do NOT push the original paste trace.
          // Process the following Google Docs traces instead.

          for (
            let next = index + 1;
            next <= pasteEndIndex;
            next++
          ) {
            const trace = traces[next];

            if (
              trace.eventType ===
                "google-docs-edit" &&
              trace.elementType === "insert"
            ) {
              processedTraces.push({
                ...trace,
                eventType: "paste",
                elementType: undefined,
              });
            } else {
              // e.g. selection delete
              if (
                trace.eventType ===
                  "google-docs-edit" &&
                trace.elementType === "delete"
              ) {
                processedTraces.push({
                  ...trace,
                  eventType: "keystroke",
                });
              }
              else {
                processedTraces.push(trace);
              }
            }
          }

          index = pasteEndIndex + 1;
          continue;
        }

        // No corresponding Google Docs edit found.
        // Keep original paste to avoid data loss.
        processedTraces.push(current);
        index++;
        continue;
      }

      // -------------------------
      // Cut
      // -------------------------

      if (
        current.eventType === "cut" &&
        current.eventValue
      ) {
        const cutEndIndex =
          this.findCutDeleteEndIndex(
            traces,
            index,
          );

        if (cutEndIndex !== undefined) {
          // Do NOT push original cut.

          for (
            let next = index + 1;
            next <= cutEndIndex;
            next++
          ) {
            processedTraces.push({
              ...traces[next],
              eventType: "cut",
              elementType: undefined,
            });
          }

          index = cutEndIndex + 1;
          continue;
        }

        // Failed to find corresponding Docs delete.
        processedTraces.push(current);
        index++;
        continue;
      }

      // -------------------------
      // Normal Google Docs insert
      // -------------------------

      if (
        current.eventType === "google-docs-edit" &&
        current.elementType === "insert"
      ) {
        this.splitAndPushGoogleDocsInsert(
          current,
          processedTraces,
        );

        index++;
        continue;
      }

      if (
        current.eventType === "google-docs-edit" &&
        current.elementType === "delete"
      ) {
        processedTraces.push({
          ...current,
          eventType: "keystroke",
        });

        index++;
        continue;
      }

      if (
        current.eventType === "google-docs-edit" &&
        current.elementType === "spellcheck"
      ) {
        processedTraces.push({
          ...current,
          eventType: "auto-correction",
        });

        index++;
        continue;
      }

      // -------------------------
      // Everything else
      // -------------------------

      processedTraces.push(current);
      index++;
    }

    return processedTraces;
  }
}
