// ==UserScript==
// @name         Haxball Shift-Dash
// @namespace    haxliga
// @version      1.1
// @description  Drückt man Shift, wird unsichtbar "!d" an den Raum geschickt -> kleiner Dash (nur in Räumen mit dem Liga-Bot).
// @match        https://www.haxball.com/*
// @match        https://html5.haxball.com/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
  "use strict";
  let last = 0;

  function pressEnter(el) {
    for (const type of ["keydown", "keypress", "keyup"]) {
      const ev = new KeyboardEvent(type, { key: "Enter", code: "Enter", bubbles: true, cancelable: true });
      Object.defineProperty(ev, "keyCode", { get: () => 13 });
      Object.defineProperty(ev, "which", { get: () => 13 });
      el.dispatchEvent(ev);
    }
  }

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Shift" || e.repeat) return;
    const input = document.querySelector('input[data-hook="input"]');
    if (!input) return;                         // nicht im Spiel
    if (document.activeElement === input) return; // gerade am Chatten
    if (input.maxLength > 0 && input.maxLength <= 30) return; // Nickname-Feld, noch nicht im Raum
    const now = Date.now();
    if (now - last < 400) return;
    last = now;

    const before = document.activeElement;
    const oldValue = input.value;
    input.value = "!d";
    pressEnter(input);
    input.value = oldValue;
    input.blur();
    if (before && before !== input && before.focus) before.focus();
  }, true);
})();
