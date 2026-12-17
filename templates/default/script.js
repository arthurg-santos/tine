"use strict";

// __PROJECT_NAME__ — entry point. The story lives in story.js (window.novelStory)
// and is played by the TINE VN Runtime (tine/tine-vn.js).
// Edit the selectors/options here to match your HTML, and style.css for the look.

TINE.start(window.novelStory, {
  definitions: window.novelDefinitions,
  textSpeed: 30,
  selectors: {
    stage: "#tine-stage",
    background: "#tine-background",
    characters: "#tine-characters",
    dialogueBox: "#tine-dialogue",
    speaker: "#tine-speaker",
    text: "#tine-text",
    choices: "#tine-choices",
    ending: "#tine-ending",
    cg: "#tine-cg",
  },
});
