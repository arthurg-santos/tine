// The story: plain JavaScript objects, played by the TINE VN Runtime.
//
// Characters, backgrounds, music, sounds and CGs are referenced by the ids
// registered in definitions.js. Node types:
//   dialogue  { character (id), text, next, expression? }
//   choice    { options: [{ text, next, set, if }] }
//   if        { condition, then, else }
//   set/jump  { set, next }
//   scene     { background (id), next }
//   character { action: "show"|"hide"|"expression", character, expression, position, next }
//   audio     { action: "music"|"sound"|"stop", resource (id), volume, loop, next }
//   cg        { action: "show"|"hide", resource (id), next }
//   end       { text? }
// Any node may also carry background, characters, music, sfx, cg and set.
// Explicit asset paths (containing "/") still work for compatibility.

window.novelStory = {
  start: "intro",

  nodes: {
    intro: {
      type: "scene",
      background: "classroom",
      transition: { type: "fade", duration: 500 },
      next: "sayori_appears",
    },

    sayori_appears: {
      type: "character",
      action: "show",
      character: "sayori",
      expression: "happy",
      position: "left",
      next: "dialogue_1",
    },

    dialogue_1: {
      type: "dialogue",
      character: "sayori",
      text: "Oi! Que bom que você chegou!",
      set: { met_sayori: true, mood: "happy" },
      next: "choice",
    },

    choice: {
      type: "choice",
      options: [
        { text: "Estou bem!", next: "happy", set: { mood: "happy" } },
        { text: "Não muito...", next: "sad", if: "met_sayori", set: { mood: "sad" } },
      ],
    },

    happy: {
      type: "dialogue",
      character: "sayori",
      text: "Que bom!",
      next: "sayori_sad",
    },

    sad: {
      type: "dialogue",
      character: "sayori",
      text: "Aconteceu alguma coisa?",
      next: "sayori_sad",
    },

    sayori_sad: {
      type: "character",
      action: "expression",
      character: "sayori",
      expression: "sad",
      next: "dialogue_2",
    },

    dialogue_2: {
      type: "dialogue",
      character: "sayori",
      text: "Na verdade, preciso conversar com você...",
      next: "end",
    },

    end: {
      type: "end",
      text: "Fim — edite story.js e definitions.js para continuar a história.",
    },
  },
};
