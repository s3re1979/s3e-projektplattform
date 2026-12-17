import { randomInt } from "node:crypto";

/** Leicht abtippbares Einmal-Passwort, z. B. für die Erstanmeldung am Handy. */
export function temporaryPassword() {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  let s = "";
  for (let i = 0; i < 10; i++) s += alphabet[randomInt(alphabet.length)];
  return `${s.slice(0, 5)}-${s.slice(5)}`;
}
