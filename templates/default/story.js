// The story: plain JavaScript objects. The TINE VN Runtime reads this file.
//
// Node fields you can use:
//   type: "dialogue" | "choice" | "if" | "set" | "jump" | "end"
//   character, text, next                (dialogue)
//   options: [{ text, next, set, if }]   (choice)
//   condition, then, else                (if)
//   set: { variable: value }             (any node)
//   if: "condition string"               (dialogue/set/jump are skipped when false)
//   background: "assets/backgrounds/x.png"
//   characters: [{ id, position: "left"|"center"|"right", sprite, expression }]
//   music: "assets/music/x.mp3" | { src, volume, loop } | null (stops)
//   sfx: "assets/sounds/x.mp3" | { src, volume }
//
// Condition syntax: identifiers, numbers, 'text', true/false, comparisons
// (== != >= <= > <), &&, ||, ! and parentheses. Example: "mood == 'happy'"

window.novelStory = {
  start: "intro",

  nodes: {
    intro: {
      type: "dialogue",
      character: "Sayori",
      text: "Oi! Como você está?",
      // background: "assets/backgrounds/classroom.png",
      // characters: [
      //   { id: "sayori", position: "center",
      //     sprite: "assets/characters/sayori-normal.png", expression: "normal" },
      // ],
      set: { met_sayori: true, mood: "neutral" },
      next: "choice",
    },

    choice: {
      type: "choice",
      options: [
        { text: "Estou bem!", next: "happy", set: { mood: "happy" } },
        { text: "Não muito...", next: "sad", set: { mood: "sad" } },
      ],
    },

    happy: {
      type: "dialogue",
      character: "Sayori",
      text: "Que bom!",
      next: "end",
    },

    sad: {
      type: "dialogue",
      character: "Sayori",
      text: "Aconteceu alguma coisa?",
      next: "end",
    },

    end: {
      type: "end",
      text: "Fim — obrigado por jogar. Edite story.js para continuar a história.",
    },
  },
};
