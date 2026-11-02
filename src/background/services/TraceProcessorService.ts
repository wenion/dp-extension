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

type MutationTrace = Trace & {
  batch: boolean;
};

interface ConversationTurn {
  userAsk: MutationTrace;
  aiReplies: MutationTrace[];
};

type StreamingSegment = {
  start: MutationTrace;
  end: MutationTrace;
};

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
      this.groupConversationTraces(processedTraces);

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

  private isStreamingUpdate(
    previous: Trace,
    current: Trace,
  ): boolean {
    const a = previous.message;
    const b = current.message;

    if (
      a === undefined ||
      b === undefined ||
      a === b ||
      b.length < a.length
    ) {
      return false;
    }

    const compareLength = Math.min(
      a.length,
      Math.max(10, Math.ceil(b.length / 3)),
    );

    return (
      a.slice(0, compareLength) ===
      b.slice(0, compareLength)
    );
  }

  private groupConversationTraces(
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
   * Filters timestamp-grouped mutations to remove likely batch-rendered messages.
   *
   * Rules:
   * 1. Keep groups containing only one trace.
   * 2. Discard groups where all traces have the same author.
   * 3. For mixed-author groups, find the last human trace:
   *    - No following traces: keep the human trace.
   *    - Exactly one following AI trace: keep both.
   *    - Multiple following traces: discard the entire group.
   *
   * Preserves the original order of retained traces.
   */
  private filterTimestampMutationGroups(
    groups: Map<number, MutationTrace[]>,
  ): MutationTrace[] {
    const filtered: MutationTrace[] = [];

    for (const group of groups.values()) {
      if (group.length === 1) {
        filtered.push(group[0]);
        continue;
      }

      const allSameAuthor = group.every(
        trace => trace.author === group[0].author,
      );

      if (allSameAuthor) {
        continue;
      }

      const lastHumanIndex = group.findLastIndex(
        trace => trace.author === "human",
      );

      if (lastHumanIndex === -1) {
        continue;
      }

      const followingTraces = group.slice(
        lastHumanIndex + 1,
      );

      if (followingTraces.length > 1) {
        continue;
      }

      filtered.push(group[lastHumanIndex]);

      if (
        followingTraces.length === 1 &&
        followingTraces[0].author === "AI"
      ) {
        filtered.push(followingTraces[0]);
      }
    }

    return filtered;
  }

  /**
   * Builds conversation turns from timestamp-filtered mutations.
   *
   * Rules:
   * 1. Each human trace starts a new conversation turn.
   * 2. Subsequent AI traces are added to the current turn
   *    until another human trace appears.
   * 3. AI traces appearing before the first human are discarded.
   * 4. Every turn must have a userAsk, while aiReplies
   *    may contain zero, one, or multiple traces.
   *
   * Preserves the original trace order.
   */
  private buildConversationTurns(
    traces: MutationTrace[],
  ): ConversationTurn[] {
    const turns: ConversationTurn[] = [];

    let currentTurn: ConversationTurn | undefined;

    for (const trace of traces) {
      if (trace.author === "human") {
        currentTurn = {
          userAsk: trace,
          aiReplies: [],
        };

        turns.push(currentTurn);
        continue;
      }

      if (trace.author === "AI" && currentTurn) {
        currentTurn.aiReplies.push(trace);
      }
    }

    return turns;
  }

  private findStreamingSegments(
    replies: MutationTrace[],
  ): StreamingSegment[] {
    const removeConsecutiveDuplicates = (
      replies: MutationTrace[],
    ): void => {
      for (let i = replies.length - 1; i > 0; i--) {
        if (replies[i].message === replies[i - 1].message) {
          replies.splice(i, 1);
        }
      }
    }

    const detectStreamingSegments = (
      replies: MutationTrace[],
    ): StreamingSegment[] => {
      const segments: StreamingSegment[] = [];

      let i = 0;

      while (i < replies.length - 1) {
        const start = i;
        let end = i;

        while (
          end + 1 < replies.length &&
          this.isStreamingUpdate(
            replies[end],
            replies[end + 1],
          )
        ) {
          end++;
        }

        if (end > start) {
          segments.push({
            start: replies[start],
            end: replies[end],
          });

          i = end + 1;
        } else {
          i++;
        }
      }

      return segments;
    }

    // 1. Not enough replies to detect streaming.
    if (replies.length <= 1) {
      return [];
    }

    // 2. Create a copy and remove consecutive duplicates.
    const deduplicated = [...replies];
    removeConsecutiveDuplicates(deduplicated);

    // 3. Find streaming segments.
    return detectStreamingSegments(deduplicated);
  }

  private processGroupedMutationTraces(
    traces: Trace[],
  ): Trace[] {
    const timestampMutationGroups =
      new Map<number, MutationTrace[]>();

    const nonMutationTraces: Trace[] = [];

    // 1. Group mutation traces by timestamp.
    for (const trace of traces) {
      if (trace.eventType !== "mutation") {
        nonMutationTraces.push(trace);
        continue;
      }

      const group = timestampMutationGroups.get(
        trace.timestamp,
      );

      const mutationTrace: MutationTrace = {
        ...trace,
        batch: false,
      };

      if (group) {
        group.push(mutationTrace);
      } else {
        timestampMutationGroups.set(
          trace.timestamp,
          [mutationTrace],
        );
      }
    }

    // 2. Mark traces belonging to timestamp batches.
    for (const group of timestampMutationGroups.values()) {
      const isBatch = group.length > 1;

      for (const trace of group) {
        trace.batch = isBatch;
      }
    }

    // 3. Filter timestamp groups.
    const timestampFilteredMutations =
      this.filterTimestampMutationGroups(
        timestampMutationGroups,
      );

    // 4. Build conversation turns.
    const conversationTurns =
      this.buildConversationTurns(
        timestampFilteredMutations,
      );

    // 5. Collect all AI mutations.
    const allAIMutations = timestampFilteredMutations.filter(
      trace => trace.author === "AI",
    );

    const isHistoricalDuplicate = (
      start: MutationTrace,
      end: MutationTrace,
    ): boolean => {
      const startIndex =
        allAIMutations.indexOf(start);

      if (startIndex === -1) {
        return false;
      }

      for (let i = startIndex - 1; i >= 0; i--) {
        if (
          allAIMutations[i].message === end.message
        ) {
          return true;
        }
      }

      return false;
    };

    for (const turn of conversationTurns) {
      const streamingSegments =
        this.findStreamingSegments(turn.aiReplies);

      // Case 1: Exactly one streaming segment.
      if (streamingSegments.length === 1) {
        turn.aiReplies = [streamingSegments[0].end];
        continue;
      }

      // Case 2: Multiple streaming segments.
      if (streamingSegments.length > 1) {
        turn.aiReplies = streamingSegments
          .filter(
            segment =>
              !isHistoricalDuplicate(
                segment.start,
                segment.end,
              ),
          )
          .map(segment => segment.end);
        continue;
      }

      // Case 3: No streaming segments.
      turn.aiReplies = turn.aiReplies.filter(
        reply =>
          !reply.batch &&
          !isHistoricalDuplicate(reply, reply),
      );
    }

    // 6. Deduplicate conversation turns by userAsk IDs.
    const seenUserAsks = new Set<string>();

    const uniqueConversationTurns =
      conversationTurns.filter(turn => {
        // Remove turns without AI replies.
        if (turn.aiReplies.length === 0) {
          return false;
        }

        const { messageId, eventId } = turn.userAsk;

        // Keep turns without both IDs.
        if (!messageId || !eventId) {
          return true;
        }

        const key = JSON.stringify([messageId, eventId]);

        if (seenUserAsks.has(key)) {
          return false;
        }

        seenUserAsks.add(key);
        return true;
      });

    // 7. Flatten conversation turns into traces.
    const validatedMutationTraces: Trace[] =
      uniqueConversationTurns.flatMap(turn =>
        turn.aiReplies.length === 0
          ? []
          : [turn.userAsk, ...turn.aiReplies]
      );

    // 8. Merge with non-mutation traces.
    const mergedTraces: Trace[] = [
      ...nonMutationTraces,
      ...validatedMutationTraces,
    ];

    // 9. Sort by sourceSequence in ascending order.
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
