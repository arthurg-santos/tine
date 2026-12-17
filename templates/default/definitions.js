// Resource catalog for this Visual Novel. Register each character,
// expression, background, music track, sound effect and CG here once,
// then refer to it by id in story.js — the TINE VN Runtime resolves the
// paths. This file is plain JavaScript; keep the same shape when adding
// entries. `tine build` warns about entries whose files are missing.
//
// Suggested layout:
//   assets/characters/<character>/<expression>.png
//   assets/backgrounds/, assets/music/, assets/sounds/, assets/cg/

window.novelDefinitions = {
  characters: {
    sayori: {
      name: "Sayori",
      defaultExpression: "normal",
      expressions: {
        normal: "assets/characters/sayori/normal.png",
        happy: "assets/characters/sayori/happy.png",
        sad: "assets/characters/sayori/sad.png",
      },
    },
    // Add a second character the same way (create the folder and files,
    // then uncomment):
    // monika: {
    //   name: "Monika",
    //   defaultExpression: "normal",
    //   expressions: {
    //     normal: "assets/characters/monika/normal.png",
    //     happy: "assets/characters/monika/happy.png",
    //     surprised: "assets/characters/monika/surprised.png",
    //   },
    // },
  },

  backgrounds: {
    classroom: "assets/backgrounds/classroom.png",
    // school: "assets/backgrounds/school.png",
    // bedroom: "assets/backgrounds/bedroom.png",
  },

  music: {
    // main_theme: "assets/music/main-theme.ogg",
    // sad_theme: "assets/music/sad-theme.ogg",
  },

  sounds: {
    // click: "assets/sounds/click.ogg",
    // door: "assets/sounds/door.ogg",
  },

  cg: {
    // sayori_event: "assets/cg/sayori-event.png",
  },
};
