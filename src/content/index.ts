import { connect } from "./message/backgroundClient";
import { startBackgroundListener } from "./message/backgroundListener";

import { ContentController } from "./ContentController";
import { ContentStore } from "./ContentStore";
import { Overlay } from "./overlay/Overlay";
import { Site } from "./capture/Site";

import "@/styles/content.css";

const store = new ContentStore();
const overlay = new Overlay();
const site = new Site();

const controller = new ContentController(
  store,
  overlay,
  site,
);

startBackgroundListener(controller);

async function init() {
  try {
    const state = await connect();

    await controller.initialize(state);
  } catch (error) {
    console.error(
      "Failed to initialize content script:",
      error,
    );
  }
}

init();
