// Every evolution line has its own ability, growing with each stage. Zodiac lines share an animal's
// temperament but each element plays differently; Wanderer lines follow their folklore.
// Arrival also fires when a beast evolves into that form, so feeding Qi pays off twice.

import type { Ability, AbilityEffect, Status } from "./types.ts";

type When = Ability["when"];
type Spec = { when: When; fx: (v: (...n: number[]) => number, stage: number) => (AbilityEffect | false)[] };
const S = (when: When, fx: Spec["fx"]): Spec => ({ when, fx });
const st = (kind: "status-strongest" | "status-all" | "status-target", status: Status, amount: number): AbilityEffect => ({ kind, status, amount });

export const LINE_ABILITY: Record<string, Spec> = {
  // Rat: cards and cunning
  "rat-water": S("arrival", (v, s) => [{ kind: "draw", amount: v(1, 1, 2) }, s === 3 && { kind: "qi", amount: 1 }]),
  "rat-wood": S("arrival", (v) => [{ kind: "draw-beast", amount: v(1, 1, 2) }]),
  "rat-fire": S("strike", (v, s) => [st("status-target", "burn", v(1, 2, 3)), s === 3 && { kind: "draw", amount: 1 }]),
  "rat-earth": S("parting", (v, s) => [{ kind: "draw", amount: v(1, 2, 2) }, s > 1 && { kind: "qi", amount: 1 }]),
  "rat-metal": S("turn", (v, s) => [{ kind: "qi-element", amount: 1 }, s === 3 && { kind: "draw", amount: 1 }]),
  // Buffalo: the wall
  "buffalo-earth": S("arrival", (v, s) => [{ kind: "block-allies", amount: v(2, 4, 6) }, s === 3 && { kind: "keeper-block", amount: 6 }]),
  "buffalo-wood": S("turn", (v) => [{ kind: "heal-allies", amount: v(1, 2, 2) }]),
  "buffalo-fire": S("strike", (v) => [{ kind: "splash", amount: v(1, 2, 3) }]),
  "buffalo-metal": S("arrival", (v) => [{ kind: "weaken-all", amount: v(1, 1, 2) }]),
  "buffalo-water": S("parting", (v, s) => [{ kind: "keeper-block", amount: v(5, 8, 12) }, s === 3 && { kind: "heal-keeper", amount: 6 }]),
  // Tiger: the hunter
  "tiger-wood": S("arrival", (v) => [{ kind: "hit-weakest", amount: v(2, 4, 7) }]),
  "tiger-fire": S("strike", (v) => [st("status-target", "burn", v(2, 3, 4))]),
  "tiger-earth": S("arrival", (v) => [{ kind: "execute", amount: v(3, 6, 10) }]),
  "tiger-metal": S("strike", (v) => [{ kind: "grow", amount: v(1, 1, 2) }]),
  "tiger-water": S("arrival", (v) => [st("status-strongest", "root", 1), { kind: "hit-strongest", amount: v(1, 2, 4) }]),
  // Cat: luck and second chances
  "cat-wood": S("parting", (v) => [{ kind: "draw", amount: v(1, 2, 3) }]),
  "cat-fire": S("turn", (v) => [{ kind: "heal-keeper", amount: v(1, 2, 3) }]),
  "cat-earth": S("calm", (v, s) => [{ kind: "draw", amount: v(1, 1, 2) }, s > 1 && { kind: "qi", amount: 1 }]),
  "cat-metal": S("arrival", (v) => [{ kind: "cleanse" }, { kind: "shield-weakest", amount: v(3, 5, 8) }]),
  "cat-water": S("parting", (v, s) => [{ kind: "call", beast: "dewkitten", amount: s === 3 ? 2 : 1 }]),
  // Dragon: the sky's reach
  "dragon-earth": S("arrival", (v) => [{ kind: "hit-all", amount: v(1, 2, 4) }]),
  "dragon-wood": S("arrival", (v) => [{ kind: "feed-ally", amount: v(1, 1, 2) }]),
  "dragon-fire": S("turn", (v) => [st("status-all", "burn", v(1, 1, 2))]),
  "dragon-metal": S("strike", (v) => [{ kind: "volley", amount: v(1, 2, 3) }]),
  "dragon-water": S("arrival", (v, s) => [st("status-all", "soak", v(1, 2, 3)), s === 3 && { kind: "qi", amount: 2 }]),
  // Snake: venom and riddles
  "snake-fire": S("arrival", (v) => [st("status-strongest", "poison", v(2, 3, 5))]),
  "snake-wood": S("arrival", (v) => [{ kind: "weaken", amount: v(1, 2, 3) }]),
  "snake-earth": S("strike", (v, s) => [st("status-target", "root", 1), s > 1 && st("status-target", "poison", v(0, 1, 2))]),
  "snake-metal": S("parting", (v) => [{ kind: "hit-all", amount: v(2, 3, 5) }]),
  "snake-water": S("strike", (v, s) => [st("status-target", "soak", v(1, 2, 3)), s === 3 && st("status-target", "stun", 1)]),
  // Horse: speed
  "horse-fire": S("arrival", (v) => [{ kind: "qi", amount: v(1, 1, 2) }]),
  "horse-wood": S("arrival", (v, s) => [{ kind: "ready" }, s > 1 && { kind: "rally", amount: v(0, 1, 2) }]),
  "horse-earth": S("strike", (v) => [{ kind: "hit-keeper", amount: v(1, 2, 3) }]),
  "horse-metal": S("arrival", (v, s) => [{ kind: "draw", amount: 1 }, s > 1 && { kind: "qi", amount: 1 }]),
  "horse-water": S("turn", (v) => [{ kind: "grow", amount: v(1, 1, 2) }]),
  // Goat: care
  "goat-earth": S("turn", (v) => [{ kind: "heal-allies", amount: v(1, 2, 3) }]),
  "goat-wood": S("arrival", (v) => [{ kind: "cleanse" }, { kind: "heal-allies", amount: v(2, 3, 5) }]),
  "goat-fire": S("arrival", (v) => [{ kind: "rally", amount: v(1, 1, 2) }]),
  "goat-metal": S("parting", (v) => [{ kind: "feed-ally", amount: v(1, 2, 2) }]),
  "goat-water": S("turn", (v) => [{ kind: "shield-weakest", amount: v(2, 3, 5) }]),
  // Monkey: tricks
  "monkey-metal": S("arrival", (v) => [{ kind: "recall", amount: v(1, 1, 2) }]),
  "monkey-wood": S("parting", (v) => [{ kind: "recall", amount: v(1, 2, 2) }]),
  "monkey-fire": S("arrival", (v) => [{ kind: "volley", amount: v(2, 3, 5) }]),
  "monkey-earth": S("strike", (v) => [{ kind: "weaken-target", amount: v(1, 1, 2) }]),
  "monkey-water": S("arrival", (v) => [{ kind: "hit-keeper", amount: v(2, 3, 5) }]),
  // Rooster: the call that wakes or stops
  "rooster-metal": S("arrival", (v, s) => [s === 1 ? st("status-strongest", "soak", 2) : s === 2 ? st("status-strongest", "stun", 1) : st("status-all", "stun", 1)]),
  "rooster-wood": S("arrival", (v, s) => [s === 3 ? st("status-all", "root", 1) : st("status-strongest", "root", 1)]),
  "rooster-fire": S("turn", (v) => [{ kind: "hit-strongest", amount: v(1, 2, 3) }]),
  "rooster-earth": S("arrival", (v) => [{ kind: "qi-element", amount: v(1, 2, 2) }]),
  "rooster-water": S("turn", (v) => [st("status-strongest", "soak", v(1, 2, 2))]),
  // Dog: the guardian
  "dog-earth": S("arrival", (v) => [{ kind: "keeper-block", amount: v(4, 7, 10) }]),
  "dog-wood": S("parting", (v) => [{ kind: "block-allies", amount: v(3, 5, 8) }]),
  "dog-fire": S("turn", (v) => [{ kind: "keeper-block", amount: v(2, 3, 4) }]),
  "dog-metal": S("strike", (v) => [{ kind: "fortify", amount: v(2, 3, 5) }]),
  "dog-water": S("arrival", (v) => [{ kind: "cleanse" }, { kind: "heal-keeper", amount: v(3, 5, 8) }]),
  // Pig: plenty
  "pig-water": S("parting", (v) => [{ kind: "heal-keeper", amount: v(4, 6, 10) }]),
  "pig-wood": S("arrival", (v) => [{ kind: "heal-allies", amount: v(2, 3, 5) }]),
  "pig-fire": S("strike", (v) => [{ kind: "mend-self", amount: v(2, 3, 5) }]),
  "pig-earth": S("arrival", (v) => [{ kind: "guard-self" }, { kind: "fortify", amount: v(3, 5, 8) }]),
  "pig-metal": S("calm", (v) => [{ kind: "qi", amount: v(1, 1, 2) }]),

  // Wanderers (Young, Elder)
  inkcarp: S("parting", (v) => [{ kind: "qi", amount: v(1, 2) }]),
  "lantern-moth": S("arrival", (v) => [st("status-strongest", "burn", v(1, 2))]),
  "paddy-heron": S("arrival", (v) => [{ kind: "hit-strongest", amount: v(2, 4) }]),
  "teacup-tortoise": S("turn", (v) => [{ kind: "block-allies", amount: v(1, 2) }]),
  "fox-ember": S("strike", (v) => [st("status-target", "burn", v(1, 2))]),
  "granary-mouse": S("arrival", () => [{ kind: "draw", amount: 1 }]),
  mistprowler: S("arrival", (v) => [{ kind: "hit-weakest", amount: v(2, 3) }]),
  callgecko: S("arrival", () => [{ kind: "call", beast: "callgecko", amount: 1 }]),
  cliffserow: S("turn", (v) => [{ kind: "fortify", amount: v(2, 3) }]),
  duskloris: S("arrival", (v) => [st("status-strongest", "poison", v(2, 3))]),
  "whistle-dhole": S("arrival", () => [{ kind: "rally", amount: 1 }]),
  bellcricket: S("turn", () => [{ kind: "hit-weakest", amount: 1 }]),
  saola: S("arrival", (v) => [{ kind: "cleanse" }, { kind: "heal-allies", amount: v(2, 4) }]),
  pika: S("parting", (v) => [{ kind: "heal-keeper", amount: v(3, 5) }]),
  kiang: S("arrival", () => [{ kind: "ready" }]),
  babirusa: S("strike", () => [{ kind: "grow", amount: 1 }]),
  sicklewind: S("strike", (v) => [{ kind: "volley", amount: v(2, 3) }, { kind: "mend-self", amount: v(1, 2) }]),
  thunderhide: S("arrival", (v, s) => [s === 1 ? st("status-strongest", "soak", 2) : st("status-strongest", "stun", 1)]),
  "mallet-snake": S("arrival", (v) => [{ kind: "weaken", amount: v(1, 2) }]),
  pyrecrane: S("turn", () => [st("status-all", "burn", 1)]),
  thunderdrum: S("arrival", (v) => [{ kind: "hit-all", amount: v(1, 2) }]),
  sunchaser: S("strike", (v) => [{ kind: "hit-keeper", amount: v(1, 2) }]),
  tallstrider: S("arrival", (v) => [{ kind: "shield-weakest", amount: v(3, 5) }]),
  trunklion: S("arrival", (v) => [{ kind: "execute", amount: v(3, 5) }]),
  nightchimera: S("arrival", (v) => [{ kind: "weaken-all", amount: v(1, 1) }]),
  "festival-lion": S("arrival", (v) => [{ kind: "rally", amount: v(1, 2) }, { kind: "heal-keeper", amount: v(2, 3) }]),
  "moon-rabbit": S("turn", (v, s) => [{ kind: "heal-allies", amount: v(1, 2) }, s > 1 && { kind: "heal-keeper", amount: 1 }]),
};

const WHEN_LABEL: Record<When, string> = { arrival: "Arrival", parting: "Parting", turn: "Each turn", strike: "Strike", calm: "On calming a foe" };
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function effectText(e: AbilityEffect, name: (id: string) => string): string {
  switch (e.kind) {
    case "hit-weakest": return `deal ${e.amount} to the weakest foe`;
    case "hit-strongest": return `deal ${e.amount} to the strongest foe`;
    case "hit-all": return `deal ${e.amount} to every foe`;
    case "volley": return `${e.amount} hit${e.amount > 1 ? "s" : ""} of 1 on random foes`;
    case "execute": return `calm the weakest foe if it has ${e.amount} HP or less`;
    case "hit-keeper": return `deal ${e.amount} to the opposing Keeper`;
    case "splash": return `deal ${e.amount} to every other foe`;
    case "draw": return `draw ${e.amount} card${e.amount > 1 ? "s" : ""}`;
    case "draw-beast": return `draw ${e.amount === 1 ? "a beast card" : `${e.amount} beast cards`}`;
    case "qi": return `gain ${e.amount} wild Qi`;
    case "qi-element": return `gain ${e.amount} Qi of its element`;
    case "block-allies": return `its side's beasts gain ${e.amount} block`;
    case "heal-allies": return `heal its side's beasts ${e.amount}`;
    case "shield-weakest": return `the most hurt beast on its side gains ${e.amount} block`;
    case "fortify": return `it gains ${e.amount} block`;
    case "mend-self": return `it heals ${e.amount}`;
    case "grow": return `it gains +${e.amount} ATK this fight`;
    case "guard-self": return "it enters in Guard mode";
    case "cleanse": return "clear Burn, Poison, Soak, Stun and Root from its side";
    case "ready": return "beasts summoned this turn on its side can attack";
    case "keeper-block": return `its Keeper gains ${e.amount} block`;
    case "heal-keeper": return `heal its Keeper ${e.amount}`;
    case "status-strongest": return e.status === "stun" ? "Stun the strongest foe" : e.status === "root" ? "Root the strongest foe" : `${cap(e.status)} ${e.amount} on the strongest foe`;
    case "status-all": return e.status === "stun" ? "Stun every foe" : e.status === "root" ? "Root every foe" : `${cap(e.status)} ${e.amount} on every foe`;
    case "status-target": return e.status === "stun" ? "Stun its target" : e.status === "root" ? "Root its target" : `${cap(e.status)} ${e.amount} on its target`;
    case "weaken": return `the strongest foe loses ${e.amount} ATK`;
    case "weaken-all": return `every foe loses ${e.amount} ATK`;
    case "weaken-target": return `its target loses ${e.amount} ATK`;
    case "rally": return `its other beasts gain +${e.amount} ATK this fight`;
    case "recall": return `return ${e.amount === 1 ? "a technique" : `${e.amount} techniques`} from the discard pile to hand`;
    case "feed-ally": return `feed another beast ${e.amount} Qi toward evolving`;
    case "call": return `call ${e.amount === 1 ? "a" : e.amount} ${name(e.beast)}${e.amount > 1 ? "s" : ""}`;
  }
}

export function lineAbility(line: string, stage: number, name: (id: string) => string): Ability | null {
  const spec = LINE_ABILITY[line];
  if (!spec) return null;
  const v = (...n: number[]) => n[Math.min(stage, n.length) - 1];
  const effects = spec.fx(v, stage).filter((e): e is AbilityEffect => !!e && !("amount" in e && e.amount === 0));
  if (!effects.length) return null;
  const parts = effects.map((e) => effectText(e, name));
  const joined = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
  return { when: spec.when, effects, text: `${WHEN_LABEL[spec.when]}: ${cap(joined)}.` };
}
