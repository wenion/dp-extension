import {
  createCircleFill,
} from "./icons/circleFill";

import {
  createPauseFill,
} from "./icons/pauseFill";

type CaptureActivityState =
  | "idle"
  | "active"
  | "stopping";

type CaptureIndicatorState = {
  isRecording: boolean;
  isCaptureEnabled: boolean;
  captureActivity?: boolean;
};

export function createCaptureIndicator() {
  const element =
    document.createElement("span");

  element.className =
    "relative inline-flex items-center justify-center";

  const halo =
    document.createElement("span");

  halo.className =
    "absolute inset-0 rounded-full bg-red-500 opacity-0 pointer-events-none";

  const status =
    document.createElement("span");

  status.className =
    "relative inline-flex";

  element.append(
    halo,
    status,
  );

  let isRecording: boolean | undefined;

  let activityState: CaptureActivityState =
    "idle";

  let animation: Animation | undefined;

  /*
   * Animation
   */

  const reset = (): void => {
    animation?.cancel();

    animation = undefined;
    activityState = "idle";
  };

  const stopAnimation = (): void => {
    activityState = "stopping";

    const previousAnimation = animation;

    const current = halo.animate(
      [
        {
          opacity: 0.4,
          transform: "scale(1.55)",
        },
        {
          opacity: 0,
          transform: "scale(1.7)",
        },
      ],
      {
        duration: 350,
        easing: "ease-out",
        fill: "forwards",
      },
    );

    animation = current;

    previousAnimation?.cancel();

    current.onfinish = () => {
      if (animation !== current) {
        return;
      }

      reset();
    };
  };

  const pulse = (): void => {
    if (activityState === "active") {
      return;
    }

    activityState = "active";

    const previousAnimation = animation;

    const current = halo.animate(
      [
        {
          opacity: 0.15,
          transform: "scale(1)",
        },
        {
          opacity: 0.4,
          transform: "scale(1.55)",
        },
      ],
      {
        duration: 500,
        easing: "ease-out",
        fill: "forwards",
      },
    );

    animation = current;

    previousAnimation?.cancel();

    current.onfinish = () => {
      if (animation !== current) {
        return;
      }

      stopAnimation();
    };
  };

  /*
   * Update
   */

  const update = ({
    isRecording: nextIsRecording,
    isCaptureEnabled,
    captureActivity,
  }: CaptureIndicatorState): void => {
    if (isRecording !== nextIsRecording) {
      isRecording = nextIsRecording;

      const icon =
        isRecording
          ? createCircleFill()
          : createPauseFill();

      icon.classList.add(
        isRecording
          ? "text-red-700"
          : "text-amber-700",
      );

      status.replaceChildren(icon);
    }

    if (!isCaptureEnabled) {
      reset();
      return;
    }

    if (captureActivity) {
      pulse();
    }
  };

  return {
    element,
    update,
    reset,
  };
}