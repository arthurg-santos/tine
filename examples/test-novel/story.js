// Exemplo jogavel do TINE VN Runtime com definitions.js.
// A historia usa apenas ids (personagens, cenarios, musicas, sons, CG);
// todos os caminhos de arquivo estao registrados em definitions.js.

window.novelStory = {
  start: "morning_scene",

  nodes: {
    morning_scene: {
      type: "scene",
      background: "classroom",
      transition: { type: "fade", duration: 400 },
      next: "morning",
    },

    morning: {
      type: "dialogue",
      character: "mika",
      text: "Bom dia! Você chegou cedo hoje.",
      characters: [
        { id: "mika", position: "center", expression: "happy" },
      ],
      music: "calm",
      set: { affection: 0, helped_books: false },
      next: "daichi_show",
    },

    daichi_show: {
      type: "character",
      action: "show",
      character: "daichi",
      expression: "surprised",
      position: "far-right",
      transition: { type: "slide-right", duration: 500 },
      next: "daichi_arrives",
    },

    daichi_arrives: {
      type: "dialogue",
      character: "daichi",
      text: "Ué... vocês já estão aqui?",
      next: "first_choice",
    },

    first_choice: {
      type: "choice",
      options: [
        { text: "Ajudar Mika com os livros", next: "helped_sfx", set: { affection: 2, helped_books: true } },
        { text: "Conversar com Daichi", next: "greeted", set: { affection: 1 } },
        { text: "Sair sem dizer nada", next: "mika_sad_show", set: { affection: 0 } },
      ],
    },

    helped_sfx: {
      type: "audio",
      action: "sound",
      resource: "click",
      next: "helped",
    },

    helped: {
      type: "dialogue",
      character: "mika",
      text: "Obrigada! Você salvou meus livros.",
      characters: [
        { id: "mika", position: "center", expression: "happy" },
      ],
      next: "park",
    },

    greeted: {
      type: "dialogue",
      character: "daichi",
      text: "A gente se fala. Bom dia pra vocês também.",
      characters: [
        { id: "mika", position: "center-left", expression: "normal" },
        { id: "daichi", position: "far-right", expression: "normal" },
      ],
      next: "park",
    },

    mika_sad_show: {
      type: "character",
      action: "show",
      character: "mika",
      expression: "sad",
      position: "center",
      transition: { type: "fade", duration: 400 },
      next: "left_alone",
    },

    left_alone: {
      type: "dialogue",
      character: "mika",
      text: "Ei, espera... está tudo bem?",
      next: "park",
    },

    park: {
      type: "dialogue",
      character: "mika",
      text: "Mais tarde, no parque... que tarde bonita, não?",
      background: "park",
      transition: { type: "dissolve", duration: 600 },
      characters: [
        { id: "mika", position: "far-left", expression: "normal" },
        { id: "daichi", position: "far-right", expression: "normal" },
      ],
      music: "bright",
      next: "second_choice",
    },

    second_choice: {
      type: "choice",
      options: [
        // So aparece se a conversa da manha gerou afinidade suficiente.
        { text: "Contar o que você sente", next: "confession", if: "affection >= 2" },
        { text: "Só agradecer pelo dia", next: "thanks" },
      ],
    },

    confession: {
      type: "dialogue",
      character: "mika",
      text: "Eu... também gosto de você.",
      characters: [
        { id: "mika", position: "center-left", expression: "happy" },
        { id: "daichi", position: "center-right", expression: "normal" },
      ],
      next: "show_cg",
    },

    show_cg: {
      type: "cg",
      action: "show",
      resource: "first_day",
      next: "after_cg",
    },

    after_cg: {
      type: "dialogue",
      character: "daichi",
      text: "Então... amanhã a gente continua essa conversa.",
      next: "hide_cg",
    },

    hide_cg: {
      type: "cg",
      action: "hide",
      next: "ending_branch",
    },

    thanks: {
      type: "dialogue",
      character: "daichi",
      text: "Foi um bom dia. Amanhã a gente se vê.",
      characters: [
        { id: "mika", position: "far-left", expression: "normal" },
        { id: "daichi", position: "far-right", expression: "normal" },
      ],
      next: "ending_branch",
    },

    ending_branch: {
      type: "if",
      condition: "affection >= 2",
      then: "good_ending",
      else: "bittersweet_ending",
    },

    good_ending: {
      type: "end",
      text: "Final bom — a tarde no parque virou o começo de alguma coisa.",
      music: null,
    },

    bittersweet_ending: {
      type: "end",
      text: "Final agridoce — algumas palavras ficaram para amanhã.",
      music: null,
    },
  },
};
