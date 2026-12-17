"use strict";

// Exemplo: inicia o runtime com a historia e liga os botoes de
// salvar/carregar/reiniciar a API publica do TINE.

TINE.start(window.novelStory, {
  definitions: window.novelDefinitions,
  textSpeed: 25,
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

var statusEl = document.getElementById("save-status");
function setStatus(message) {
  if (statusEl) statusEl.textContent = message;
}

document.getElementById("save-btn").addEventListener("click", function () {
  TINE.save(1);
  setStatus("Salvo no slot 1.");
});

document.getElementById("load-btn").addEventListener("click", function () {
  setStatus(TINE.load(1) ? "Carregado do slot 1." : "Nenhum salvamento no slot 1.");
});

document.getElementById("restart-btn").addEventListener("click", function () {
  TINE.restart();
  setStatus("Historia reiniciada.");
});
