// npm run game:data
// Turns the Zodiac Ascendant drafts into game/src/generated/beasts.json: one BeastDef per zodiac
// and Wanderer species, with stats from stage, animal and family, plus line and animal indexes.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Animal, BeastDef, Element, Keyword } from "../src/types.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const J = (name: string) => JSON.parse(readFileSync(join(ROOT, "drafts", "json", name), "utf8"));
const zodiac = J("zodiac-bestiary.json").species;
const wanderers = J("wanderers.json").species;

// ATK / HP / DEF by stage.
const BASE: Record<number, [number, number, number]> = { 1: [3, 4, 1], 2: [6, 8, 2], 3: [10, 14, 3] };
// How strongly animal and family modifiers apply at each stage.
const SCALE: Record<number, number> = { 1: 1, 2: 1.5, 3: 2 };

const ANIMAL: Record<Animal, { mod: [number, number, number]; keyword: Keyword }> = {
  rat: { mod: [0, -1, 0], keyword: "decoy" },
  buffalo: { mod: [-1, 2, 1], keyword: "steadfast" },
  tiger: { mod: [1, 0, 0], keyword: "pounce" },
  cat: { mod: [0, 0, 0], keyword: "ninelives" },
  dragon: { mod: [0, 1, 0], keyword: "breath" },
  snake: { mod: [0, 0, 0], keyword: "venom" },
  horse: { mod: [0, -1, 0], keyword: "haste" },
  goat: { mod: [-1, 1, 0], keyword: "hymn" },
  monkey: { mod: [0, 0, 0], keyword: "mimic" },
  rooster: { mod: [0, -1, 0], keyword: "dawn" },
  dog: { mod: [0, 1, 1], keyword: "ward" },
  pig: { mod: [-1, 2, 0], keyword: "hearty" },
};

// Wanderers lean on their family.
const FAMILY: Record<string, [number, number, number]> = {
  rodent: [0, -1, 0], bovine: [-1, 2, 1], feline: [1, 0, 0], lagomorph: [0, -1, 0], reptilian: [0, 0, 0],
  equine: [1, -1, 0], caprine: [-1, 1, 1], primate: [0, 0, 0], avian: [1, -1, 0], canine: [1, 0, 0],
  suine: [-1, 2, 0], piscine: [0, 0, 0], insectoid: [1, -2, 0], chelonian: [-1, 2, 2], mustelid: [1, -1, 0],
};

function stats(stage: number, mod: [number, number, number]): [number, number, number] {
  const [a, h, d] = BASE[stage];
  const k = SCALE[stage];
  return [Math.max(1, Math.round(a + mod[0] * k)), Math.max(2, Math.round(h + mod[1] * k)), Math.max(0, Math.round(d + mod[2] * k))];
}

/** Lore, habitat and the folklore it draws on, for card details. */
function history(s: { lore?: string; habitat?: string; folklore_sources?: { region: string; tradition: string }[] }) {
  const f = s.folklore_sources?.[0];
  return {
    ...(s.lore ? { lore: s.lore } : {}),
    ...(s.habitat ? { habitat: s.habitat } : {}),
    ...(f ? { folklore: { region: f.region, tradition: f.tradition } } : {}),
  };
}

const beasts: Record<string, BeastDef> = {};
const lines: Record<string, string[]> = {};
const animals: Partial<Record<Animal, { native: Element; lines: Partial<Record<Element, string>> }>> = {};

for (const s of zodiac) {
  const a = s.animal as Animal;
  const [atk, hp, def] = stats(s.stage, ANIMAL[a].mod);
  // Breath only matters for Sovereign dragons; every other keyword is active from the Kit.
  const keywords: Keyword[] = a === "dragon" && s.stage < 3 ? [] : [ANIMAL[a].keyword];
  beasts[s.id] = {
    id: s.id, name: s.name, ...(s.epithet ? { epithet: s.epithet } : {}), kind: "zodiac", animal: a, family: s.family,
    element: s.element, stage: s.stage, line: s.line, atk, hp, def, keywords, art: s.id, ...history(s),
  };
  (lines[s.line] ??= [])[s.stage - 1] = s.id;
  const entry = (animals[a] ??= { native: s.element, lines: {} });
  if (s.native) entry.native = s.element;
  (entry.lines as Record<Element, string>)[s.element as Element] = s.line;
}

for (const s of wanderers) {
  const mod = FAMILY[s.family] ?? [0, 0, 0];
  const [atk, hp, def] = stats(s.stage, mod);
  beasts[s.id] = {
    id: s.id, name: s.name, kind: "wanderer", family: s.family, element: s.elements[0], stage: s.stage, line: s.line,
    atk: atk + (s.mythical ? 1 : 0), hp: hp + (s.mythical ? 2 : 0), def, keywords: [], ...(s.mythical ? { mythical: true } : {}), art: s.id, ...history(s),
  };
  (lines[s.line] ??= [])[s.stage - 1] = s.id;
}

mkdirSync(join(import.meta.dirname, "..", "src", "generated"), { recursive: true });
const out = join(import.meta.dirname, "..", "src", "generated", "beasts.json");
writeFileSync(out, JSON.stringify({ beasts, lines, animals }, null, 0) + "\n");
console.log(`game data: ${Object.keys(beasts).length} beasts, ${Object.keys(lines).length} lines → game/src/generated/beasts.json`);
