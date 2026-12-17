// Catalogo central de recursos do exemplo. A historia (story.js) usa
// apenas estes ids; caminhos de arquivo moram aqui, uma unica vez.

window.novelDefinitions = {
  characters: {
    mika: {
      name: "Mika",
      defaultExpression: "normal",
      expressions: {
        normal: "assets/characters/mika-normal.png",
        happy: "assets/characters/mika-happy.png",
        sad: "assets/characters/mika-sad.png",
      },
    },
    daichi: {
      name: "Daichi",
      defaultExpression: "normal",
      expressions: {
        normal: "assets/characters/daichi-normal.png",
        surprised: "assets/characters/daichi-surprised.png",
      },
    },
  },

  backgrounds: {
    classroom: "assets/backgrounds/classroom.png",
    park: "assets/backgrounds/park.png",
  },

  music: {
    calm: "assets/music/calm.wav",
    bright: "assets/music/bright.wav",
  },

  sounds: {
    click: "assets/sounds/click.wav",
  },

  cg: {
    first_day: "assets/cg/first-day.png",
  },
};
