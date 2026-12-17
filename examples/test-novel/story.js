// Exemplo jogavel do TINE VN Runtime.
// Dois personagens (Mika e Daichi), dois cenarios (sala de aula e parque),
// escolhas, variaveis, condicoes e dois finais. Os botoes Salvar/Carregar
// da interface usam TINE.save/TINE.load.

window.novelStory = {
  start: "morning",

  nodes: {
    morning: {
      type: "dialogue",
      character: "Mika",
      text: "Bom dia! Você chegou cedo hoje.",
      background: "assets/backgrounds/classroom.png",
      characters: [
        { id: "mika", position: "center", sprite: "assets/characters/mika-happy.png", expression: "happy" },
      ],
      music: { src: "assets/music/calm.wav", volume: 0.45, loop: true },
      sfx: "assets/sounds/click.wav",
      set: { affection: 0, helped_books: false },
      next: "daichi_arrives",
    },

    daichi_arrives: {
      type: "dialogue",
      character: "Daichi",
      text: "Ué... vocês já estão aqui?",
      characters: [
        { id: "mika", position: "left", sprite: "assets/characters/mika-happy.png", expression: "happy" },
        { id: "daichi", position: "right", sprite: "assets/characters/daichi-surprised.png", expression: "surprised" },
      ],
      next: "first_choice",
    },

    first_choice: {
      type: "choice",
      options: [
        { text: "Ajudar Mika com os livros", next: "helped", set: { affection: 2, helped_books: true } },
        { text: "Conversar com Daichi", next: "greeted", set: { affection: 1 } },
        { text: "Sair sem dizer nada", next: "left_alone", set: { affection: 0 } },
      ],
    },

    helped: {
      type: "dialogue",
      character: "Mika",
      text: "Obrigada! Você salvou meus livros.",
      characters: [
        { id: "mika", position: "center", sprite: "assets/characters/mika-happy.png", expression: "happy" },
      ],
      sfx: "assets/sounds/click.wav",
      next: "park",
    },

    greeted: {
      type: "dialogue",
      character: "Daichi",
      text: "A gente se fala. Bom dia pra vocês também.",
      characters: [
        { id: "mika", position: "left", sprite: "assets/characters/mika-normal.png", expression: "normal" },
        { id: "daichi", position: "right", sprite: "assets/characters/daichi-normal.png", expression: "normal" },
      ],
      next: "park",
    },

    left_alone: {
      type: "dialogue",
      character: "Mika",
      text: "Ei, espera... está tudo bem?",
      characters: [
        { id: "mika", position: "center", sprite: "assets/characters/mika-sad.png", expression: "sad" },
      ],
      next: "park",
    },

    park: {
      type: "dialogue",
      character: "Mika",
      text: "Mais tarde, no parque... que tarde bonita, não?",
      background: "assets/backgrounds/park.png",
      characters: [
        { id: "mika", position: "left", sprite: "assets/characters/mika-normal.png", expression: "normal" },
        { id: "daichi", position: "right", sprite: "assets/characters/daichi-normal.png", expression: "normal" },
      ],
      music: { src: "assets/music/bright.wav", volume: 0.5, loop: true },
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
      character: "Mika",
      text: "Eu... também gosto de você.",
      characters: [
        { id: "mika", position: "left", sprite: "assets/characters/mika-happy.png", expression: "happy" },
        { id: "daichi", position: "right", sprite: "assets/characters/daichi-normal.png", expression: "normal" },
      ],
      next: "ending_branch",
    },

    thanks: {
      type: "dialogue",
      character: "Daichi",
      text: "Foi um bom dia. Amanhã a gente se vê.",
      characters: [
        { id: "mika", position: "left", sprite: "assets/characters/mika-normal.png", expression: "normal" },
        { id: "daichi", position: "right", sprite: "assets/characters/daichi-normal.png", expression: "normal" },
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
