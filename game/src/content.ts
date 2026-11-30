// Hand-authored game content. Beast cards are generated from the Zodiac Ascendant data
// (generated/beasts.json); everything else is defined here.

import beastData from "./generated/beasts.json" with { type: "json" };
import type { Ability, AbilityEffect, Animal, BeastDef, CardDef, Element, IntentTemplate, Keyword } from "./types.ts";

export const BEASTS = beastData.beasts as unknown as Record<string, BeastDef>;
export const LINES = beastData.lines as Record<string, string[]>;
export const ANIMALS = beastData.animals as unknown as Record<Animal, { native: Element; lines: Record<Element, string> }>;

export const ELEMENT_NAME: Record<Element, string> = { wood: "Wood", fire: "Fire", earth: "Earth", metal: "Metal", water: "Water" };
export const ELEMENT_GLYPH: Record<Element, string> = { wood: "木", fire: "火", earth: "土", metal: "金", water: "水" };
export const ANIMAL_GLYPH: Record<Animal, string> = {
  rat: "鼠", buffalo: "牛", tiger: "虎", cat: "貓", dragon: "龍", snake: "蛇",
  horse: "馬", goat: "羊", monkey: "猴", rooster: "雞", dog: "狗", pig: "豬",
};

export const KEYWORD_TEXT: Record<Keyword, string> = {
  decoy: "Decoy: the first hit on it each round misses.",
  steadfast: "Steadfast: gains 2 block each round.",
  pounce: "Pounce: can attack twice the turn it evolves.",
  ninelives: "Nine Lives: survives one lethal hit at 1 HP.",
  breath: "Breath: its attacks hit every enemy.",
  venom: "Venom: its hits Poison for 2.",
  haste: "Haste: can attack the turn it is summoned.",
  hymn: "Hymn: heals your most hurt beast 2 each round.",
  mimic: "Mimic: on evolving, copies the highest enemy ATK.",
  dawn: "Dawn: strikes first; no counterattack if it calms its target.",
  ward: "Ward: +2 DEF in Guard mode.",
  hearty: "Hearty: enters with 3 block and regenerates 1 each round.",
};

/** Element flavour every beast of that element has. */
export const ELEMENT_TRAIT: Record<Element, string> = {
  wood: "Wood: regrows 1 HP each round.",
  fire: "Fire: its hits Burn for 1.",
  earth: "Earth: gains 1 block each round.",
  metal: "Metal: its first hit each fight deals double.",
  water: "Water: its hits Soak (−1 ATK next round).",
};

// The five-element wheel.
export const GENERATES: Record<Element, Element> = { wood: "fire", fire: "earth", earth: "metal", metal: "water", water: "wood" };
export const CONTROLS: Record<Element, Element> = { wood: "earth", earth: "water", water: "fire", fire: "metal", metal: "wood" };

export const STAGE_NAME = ["", "Kit", "Adept", "Sovereign"] as const;

// ------------------------------------------------------------------ cards
const C = (card: CardDef) => card;

export const CARDS: Record<string, CardDef> = Object.fromEntries(
  [
    // Wells: play one per turn; each gives 1 Qi of its element every turn for the rest of the fight.
    ...(["wood", "fire", "earth", "metal", "water"] as Element[]).map((e) =>
      C({ id: `well-${e}`, name: `${ELEMENT_NAME[e]} Well`, kind: "well", rarity: "starter", cost: {}, element: e, text: `Play one Well per turn. Gain 1 ${ELEMENT_NAME[e]} Qi every turn this fight.` }),
    ),

    // Neutral techniques
    C({ id: "spark", name: "Spark", kind: "technique", rarity: "starter", cost: { generic: 1 }, target: "enemy", effect: [{ kind: "damage", amount: 3 }], text: "Deal 3 to an enemy beast." }),
    C({ id: "shield", name: "Shield", kind: "technique", rarity: "starter", cost: { generic: 1 }, target: "ally", effect: [{ kind: "block", amount: 5 }], text: "Give one of your beasts 5 block." }),
    C({ id: "infuse", name: "Infuse", kind: "technique", rarity: "starter", cost: { generic: 1 }, target: "ally", effect: [{ kind: "infuse", element: "choose" }, { kind: "ascend", amount: 1 }], text: "Infuse one of your beasts with any element and feed it 1 Qi toward evolving." }),
    C({ id: "rally-cry", name: "Rally Cry", kind: "technique", rarity: "common", cost: { generic: 1 }, target: "none", effect: [{ kind: "atk-all", amount: 2 }], text: "Your beasts get +2 ATK this turn." }),
    C({ id: "read-the-hour", name: "Read the Hour", kind: "technique", rarity: "common", cost: { generic: 1 }, target: "none", effect: [{ kind: "draw", amount: 2 }], text: "Draw 2 cards." }),
    C({ id: "incense", name: "Incense for the Hours", kind: "technique", rarity: "uncommon", cost: {}, target: "none", effect: [{ kind: "qi", amount: 2 }, { kind: "lose-hp", amount: 3 }], text: "Gain 2 wild Qi this turn. Your Keeper loses 3 HP.", art: "card:incense-for-the-hours" }),
    C({ id: "hold-the-line", name: "Hold the Line", kind: "technique", rarity: "uncommon", cost: { generic: 2 }, target: "none", effect: [{ kind: "block-all", amount: 4 }], text: "All your beasts gain 4 block.", art: "card:hold-the-line" }),
    C({ id: "harvest-moon", name: "Harvest Moon", kind: "technique", rarity: "rare", cost: { generic: 2 }, target: "none", effect: [{ kind: "heal-all", amount: 6 }, { kind: "ascend", amount: 1 }], text: "Heal all your beasts 6 and feed each of them 1 Qi toward evolving.", art: "card:harvest-moon-rising" }),

    // Element techniques: each damages an enemy or empowers and infuses an ally.
    C({ id: "thornlash", name: "Thornlash", kind: "technique", rarity: "common", element: "wood", cost: { pips: { wood: 1 } }, target: "enemy", effect: [{ kind: "damage", amount: 3, element: "wood" }, { kind: "status", status: "root", amount: 1 }], text: "Deal 3 Wood damage and Root it (can't attack next turn)." }),
    C({ id: "sap-mend", name: "Sap Mend", kind: "technique", rarity: "common", element: "wood", cost: { pips: { wood: 1 } }, target: "ally", effect: [{ kind: "heal", amount: 5 }, { kind: "infuse", element: "wood" }], text: "Heal an ally 5 and infuse it with Wood." }),
    C({ id: "ember-spit", name: "Ember Spit", kind: "technique", rarity: "common", element: "fire", cost: { pips: { fire: 1 } }, target: "enemy", effect: [{ kind: "damage", amount: 4, element: "fire" }, { kind: "status", status: "burn", amount: 2 }], text: "Deal 4 Fire damage and Burn 2." }),
    C({ id: "kindle", name: "Kindle", kind: "technique", rarity: "common", element: "fire", cost: { pips: { fire: 1 } }, target: "ally", effect: [{ kind: "atk", amount: 3 }, { kind: "infuse", element: "fire" }], text: "An ally gets +3 ATK this turn and is infused with Fire." }),
    C({ id: "stone-fist", name: "Stone Fist", kind: "technique", rarity: "common", element: "earth", cost: { pips: { earth: 1 } }, target: "enemy", effect: [{ kind: "damage", amount: 5, element: "earth" }], text: "Deal 5 Earth damage." }),
    C({ id: "clay-armour", name: "Clay Armour", kind: "technique", rarity: "common", element: "earth", cost: { pips: { earth: 1 } }, target: "ally", effect: [{ kind: "block", amount: 7 }, { kind: "infuse", element: "earth" }], text: "An ally gains 7 block and is infused with Earth." }),
    C({ id: "bell-strike", name: "Bell Strike", kind: "technique", rarity: "uncommon", element: "metal", cost: { pips: { metal: 1 }, generic: 1 }, target: "enemy", effect: [{ kind: "damage", amount: 4, element: "metal" }, { kind: "status", status: "stun", amount: 1 }], text: "Deal 4 Metal damage and Stun (skips its next action)." }),
    C({ id: "iron-edge", name: "Iron Edge", kind: "technique", rarity: "common", element: "metal", cost: { pips: { metal: 1 } }, target: "ally", effect: [{ kind: "atk", amount: 4 }, { kind: "infuse", element: "metal" }], text: "An ally gets +4 ATK this turn and is infused with Metal." }),
    C({ id: "tide-jet", name: "Tide Jet", kind: "technique", rarity: "common", element: "water", cost: { pips: { water: 1 } }, target: "enemy", effect: [{ kind: "damage", amount: 3, element: "water" }, { kind: "status", status: "soak", amount: 2 }], text: "Deal 3 Water damage and Soak 2 (−1 ATK per Soak)." }),
    C({ id: "mist-shroud", name: "Mist Shroud", kind: "technique", rarity: "common", element: "water", cost: { pips: { water: 1 } }, target: "ally", effect: [{ kind: "block", amount: 4 }, { kind: "heal", amount: 3 }, { kind: "infuse", element: "water" }], text: "An ally gains 4 block, heals 3 and is infused with Water." }),
    C({ id: "blade-rain", name: "Blade Rain", kind: "technique", rarity: "rare", element: "metal", cost: { pips: { metal: 1 }, generic: 2 }, target: "none", effect: [{ kind: "damage-all", amount: 5, element: "metal" }], text: "Deal 5 Metal damage to every enemy." }),
    C({ id: "pyre-chain", name: "Pyre Seal Chain", kind: "technique", rarity: "rare", element: "fire", cost: { pips: { fire: 2 }, generic: 1 }, target: "enemy", effect: [{ kind: "damage", amount: 11, element: "fire" }, { kind: "status", status: "burn", amount: 3 }], text: "Deal 11 Fire damage and Burn 3." }),

    // Snares: set face down; spring on the enemy turn.
    C({ id: "bamboo-spring-snare", name: "Bamboo Spring Snare", kind: "snare", rarity: "starter", cost: { generic: 1 }, trigger: "enemy-attack", effect: [{ kind: "cancel-attack" }, { kind: "status", status: "root", amount: 1 }], text: "When an enemy attacks: cancel it, and Root the attacker.", art: "card:bamboo-spring-snare" }),
    C({ id: "reed-pitfall", name: "Reed Pitfall", kind: "snare", rarity: "common", cost: { generic: 1 }, trigger: "enemy-attack", effect: [{ kind: "damage", amount: 5 }, { kind: "status", status: "stun", amount: 1 }], text: "When an enemy attacks: it takes 5 and is Stunned after this attack.", art: "card:reed-pitfall" }),
    C({ id: "mirror-pool", name: "Mirror Pool", kind: "snare", rarity: "uncommon", cost: { generic: 1 }, trigger: "enemy-attack", effect: [{ kind: "reflect" }], text: "When an enemy attacks: the attack hits the attacker instead.", art: "card:mirror-pool" }),
    C({ id: "ember-tripwire", name: "Ember Tripwire", kind: "snare", rarity: "common", cost: { generic: 1 }, trigger: "enemy-summon", effect: [{ kind: "damage", amount: 6, element: "fire" }, { kind: "status", status: "burn", amount: 2 }], text: "When an enemy beast is summoned: deal 6 Fire damage to it and Burn 2.", art: "card:ember-tripwire" }),
    C({ id: "undertow-net", name: "Undertow Net", kind: "snare", rarity: "common", cost: { generic: 1 }, trigger: "enemy-round-end", effect: [{ kind: "status", status: "soak", amount: 3 }, { kind: "status", status: "root", amount: 1 }], text: "At the end of the enemy turn: the strongest enemy is Soaked 3 and Rooted.", art: "card:undertow-net" }),
    C({ id: "ink-cloud", name: "Ink Cloud", kind: "snare", rarity: "uncommon", cost: { generic: 1 }, trigger: "enemy-attack", effect: [{ kind: "cancel-attack" }, { kind: "draw", amount: 1 }], text: "When an enemy attacks: cancel it. Draw a card next turn.", art: "card:ink-cloud" }),
  ].map((c) => [c.id, c]),
);

// ------------------------------------------------------------------ beast abilities (Arrival / Parting / Each turn)

type AbilitySpec = { when: Ability["when"]; make: (n: number) => AbilityEffect; amounts: number[] };
const spec = (when: Ability["when"], amounts: number[], make: (n: number) => AbilityEffect): AbilitySpec => ({ when, amounts, make });

/** Zodiac lines: one signature per animal, growing with each stage (Kit, Adept, Sovereign). */
const ANIMAL_ABILITY: Record<Animal, AbilitySpec | ((stage: number) => Ability["effect"])> = {
  rat: spec("arrival", [1, 1, 2], (n) => ({ kind: "draw", amount: n })),
  buffalo: spec("arrival", [2, 4, 6], (n) => ({ kind: "block-allies", amount: n })),
  tiger: spec("arrival", [2, 4, 7], (n) => ({ kind: "hit-weakest", amount: n })),
  cat: spec("parting", [1, 2, 3], (n) => ({ kind: "draw", amount: n })),
  dragon: spec("arrival", [1, 2, 4], (n) => ({ kind: "hit-all", amount: n })),
  snake: spec("arrival", [2, 3, 5], (n) => ({ kind: "status-strongest", status: "poison", amount: n })),
  horse: spec("arrival", [1, 1, 2], (n) => ({ kind: "qi", amount: n })),
  goat: spec("turn", [1, 2, 3], (n) => ({ kind: "heal-allies", amount: n })),
  monkey: spec("arrival", [1, 1, 2], (n) => ({ kind: "recall", amount: n })),
  rooster: (stage) => stage === 1 ? { kind: "status-strongest", status: "soak", amount: 2 } : stage === 2 ? { kind: "status-strongest", status: "stun", amount: 1 } : { kind: "status-all", status: "stun", amount: 1 },
  dog: spec("arrival", [4, 7, 10], (n) => ({ kind: "keeper-block", amount: n })),
  pig: spec("parting", [4, 6, 10], (n) => ({ kind: "heal-keeper", amount: n })),
};

/** Wanderers: one per family (Young, Elder). Mythical Wanderers get +1. */
const FAMILY_ABILITY: Record<string, AbilitySpec> = {
  piscine: spec("parting", [1, 2], (n) => ({ kind: "qi", amount: n })),
  insectoid: spec("arrival", [1, 2], (n) => ({ kind: "call", beast: "lantern-moth", amount: n })),
  avian: spec("arrival", [2, 4], (n) => ({ kind: "hit-strongest", amount: n })),
  chelonian: spec("turn", [1, 2], (n) => ({ kind: "block-allies", amount: n })),
  canine: spec("arrival", [1, 2], (n) => ({ kind: "rally", amount: n })),
  rodent: spec("arrival", [1, 2], (n) => ({ kind: "draw", amount: n })),
  feline: spec("arrival", [2, 4], (n) => ({ kind: "hit-weakest", amount: n })),
  reptilian: spec("arrival", [2, 4], (n) => ({ kind: "status-strongest", status: "poison", amount: n })),
  caprine: spec("turn", [1, 2], (n) => ({ kind: "heal-allies", amount: n })),
  primate: spec("arrival", [1, 1], (n) => ({ kind: "recall", amount: n })),
  bovine: spec("arrival", [2, 4], (n) => ({ kind: "block-allies", amount: n })),
  lagomorph: spec("parting", [3, 6], (n) => ({ kind: "heal-keeper", amount: n })),
  equine: spec("arrival", [1, 1], (n) => ({ kind: "qi", amount: n })),
  suine: spec("parting", [3, 6], (n) => ({ kind: "heal-keeper", amount: n })),
  mustelid: spec("arrival", [1, 2], (n) => ({ kind: "hit-all", amount: n })),
};

const WHEN_LABEL: Record<Ability["when"], string> = { arrival: "Arrival", parting: "Parting", turn: "Each turn" };

export function abilityText(e: AbilityEffect): string {
  switch (e.kind) {
    case "hit-weakest": return `deal ${e.amount} to the weakest enemy`;
    case "hit-strongest": return `deal ${e.amount} to the strongest enemy`;
    case "hit-all": return `deal ${e.amount} to every enemy`;
    case "draw": return `draw ${e.amount} card${e.amount > 1 ? "s" : ""}`;
    case "qi": return `gain ${e.amount} wild Qi`;
    case "block-allies": return `your beasts gain ${e.amount} block`;
    case "heal-allies": return `heal your beasts ${e.amount}`;
    case "keeper-block": return `your Keeper gains ${e.amount} block`;
    case "heal-keeper": return `heal your Keeper ${e.amount}`;
    case "status-strongest": return e.status === "stun" ? "Stun the strongest enemy" : `${cap(e.status)} ${e.amount} on the strongest enemy`;
    case "status-all": return e.status === "stun" ? "Stun every enemy" : `${cap(e.status)} ${e.amount} on every enemy`;
    case "rally": return `your other beasts gain +${e.amount} ATK this fight`;
    case "recall": return `return ${e.amount === 1 ? "a technique" : `${e.amount} techniques`} from your discard pile to your hand`;
    case "call": return `call ${e.amount === 1 ? "a" : e.amount} ${BEASTS[e.beast]?.name ?? e.beast}${e.amount > 1 ? "s" : ""} to your side`;
  }
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** The ability printed on a beast. Every beast has one; Arrival also triggers when it evolves. */
export function beastAbility(beastId: string): Ability | null {
  const b = BEASTS[beastId];
  if (!b) return null;
  let when: Ability["when"];
  let effect: AbilityEffect;
  if (b.kind === "zodiac") {
    const a = ANIMAL_ABILITY[b.animal!];
    if (typeof a === "function") {
      when = "arrival";
      effect = a(b.stage);
    } else {
      when = a.when;
      effect = a.make(a.amounts[b.stage - 1]);
    }
  } else {
    const f = FAMILY_ABILITY[b.family];
    if (!f) return null;
    when = f.when;
    effect = f.make(f.amounts[Math.min(b.stage, f.amounts.length) - 1] + (b.mythical && f.amounts[0] > 1 ? 1 : 0));
  }
  return { when, effect, text: `${WHEN_LABEL[when]}: ${abilityText(effect)}.` };
}

/** Beast cards are generated: id "beast:<beastId>". Kits cost 1 pip of their element. */
export function beastCard(beastId: string): CardDef {
  const b = BEASTS[beastId];
  if (!b) throw new Error(`unknown beast ${beastId}`);
  const cost = b.stage === 1 ? { pips: { [b.element]: 1 } } : { pips: { [b.element]: 1 }, generic: b.stage };
  return {
    id: `beast:${beastId}`, name: b.name, kind: "beast", rarity: b.mythical ? "rare" : b.stage === 1 ? "common" : "uncommon",
    cost, element: b.element, beast: beastId, target: "none",
    text: [beastAbility(beastId)?.text ?? "", ...b.keywords.map((k) => KEYWORD_TEXT[k]), ELEMENT_TRAIT[b.element]].filter(Boolean).join(" "), art: b.art,
  };
}

export function cardDef(id: string): CardDef {
  if (id.startsWith("beast:")) return beastCard(id.slice(6));
  const c = CARDS[id];
  if (!c) throw new Error(`unknown card ${id}`);
  return c;
}

// ------------------------------------------------------------------ vessel spirits (potions)
export interface SpiritDef {
  id: string;
  name: string;
  text: string;
  target: "none" | "ally";
  effect: import("./types.ts").Effect[];
}
export const SPIRITS: Record<string, SpiritDef> = Object.fromEntries(
  [
    { id: "gatecarp", name: "Gatecarp", target: "ally", effect: [{ kind: "ascend", amount: 2 }], text: "Release: feed one of your beasts 2 Qi toward evolving." },
    { id: "rain-snail", name: "Rain Snail", target: "none", effect: [{ kind: "heal-all", amount: 5 }], text: "Release: heal all your beasts 5." },
    { id: "shrine-dove", name: "Shrine Dove", target: "none", effect: [{ kind: "skip-enemy-attacks" }], text: "Release: enemies can't attack this round." },
    { id: "needlefin-shoal", name: "Needlefin Shoal", target: "none", effect: [{ kind: "damage-all", amount: 6, element: "metal" }], text: "Release: deal 6 Metal damage to every enemy." },
    { id: "beckoning-cat", name: "Beckoning Cat", target: "none", effect: [{ kind: "draw", amount: 2 }, { kind: "qi", amount: 1 }], text: "Release: draw 2 and gain 1 wild Qi." },
    { id: "mossback-tortoise", name: "Mossback Tortoise", target: "ally", effect: [{ kind: "block", amount: 12 }], text: "Release: one of your beasts gains 12 block." },
  ].map((s) => [s.id, s as SpiritDef]),
);

// ------------------------------------------------------------------ talismans (relics)
export interface TalismanDef {
  id: string;
  name: string;
  text: string;
  rarity: "common" | "rare" | "seal";
  animal?: Animal;
  element?: Element;
}
export const TALISMANS: Record<string, TalismanDef> = Object.fromEntries(
  [
    { id: "gourd-of-plenty", name: "Gourd of Plenty", rarity: "common", text: "Your first turn each fight: +1 wild Qi." },
    { id: "jade-talisman", name: "Jade Talisman", rarity: "common", text: "Calmed beasts are much more likely to offer to join you." },
    { id: "peach-wood-charm", name: "Peach Wood Charm", rarity: "common", text: "Your Keeper takes 1 less damage from each attack." },
    { id: "bronze-mirror", name: "Bronze Mirror", rarity: "rare", text: "The first enemy attack on your Keeper each fight is reflected." },
    { id: "red-thread", name: "Red Thread", rarity: "common", text: "When you summon a beast, all your beasts gain 1 block." },
    { id: "lantern-of-return", name: "Lantern of Return", rarity: "rare", text: "Once per fight, the first of your beasts to be calmed returns to your hand." },
    ...(["wood", "fire", "earth", "metal", "water"] as Element[]).map((e) => ({
      id: `shard-${e}`, name: `${ELEMENT_NAME[e]} Shard`, rarity: "common" as const, element: e,
      text: `Beasts infused with ${ELEMENT_NAME[e]} need 1 less Qi fed to evolve.`,
    })),
    ...(Object.keys(ANIMAL_GLYPH) as Animal[]).map((a) => ({
      id: `seal-${a}`, name: `Zodiac Seal of the ${a[0].toUpperCase()}${a.slice(1)}`, rarity: "seal" as const, animal: a,
      text: `Lets your ${a} Adepts be fed past the Trial of the Hour and become Sovereigns.`,
    })),
  ].map((t) => [t.id, t as TalismanDef]),
);

// ------------------------------------------------------------------ enemies and encounters
export interface RivalDef {
  name: string;
  title: string;
  hp: number;
  /** Their deck: "beast:<id>" cards and rival techniques ("rt-…"). */
  deck: string[];
}

export interface EncounterDef {
  id: string;
  act: 1 | 2;
  tier: "common" | "elite" | "boss";
  enemies: string[]; // beast ids on the field when the fight starts
  pattern?: IntentTemplate[]; // wild packs: overrides the default for every enemy
  boss?: { next: string; phase2: IntentTemplate[] };
  /** Elite and boss fights are against a rival Keeper. */
  rival?: RivalDef;
}

const STANDARD: IntentTemplate[] = [{ kind: "attack" }, { kind: "attack" }, { kind: "guard", amount: 5 }];
export const DEFAULT_PATTERN = STANDARD;

/** Techniques rival Keepers play. Costs are in the rival's (colourless) Qi. */
export interface RivalTechnique {
  id: string;
  name: string;
  cost: number;
  text: string;
  effect: "rally" | "mend" | "brace" | "spear";
  amount: number;
}
export const RIVAL_TECHNIQUES: Record<string, RivalTechnique> = Object.fromEntries(
  [
    { id: "rt-drum", name: "War Drum", cost: 2, effect: "rally", amount: 1, text: "Their beasts gain +1 ATK for the rest of the fight." },
    { id: "rt-poultice", name: "Herb Poultice", cost: 1, effect: "mend", amount: 4, text: "Heal each of their beasts 4." },
    { id: "rt-ward", name: "Stone Ward", cost: 1, effect: "brace", amount: 4, text: "Each of their beasts gains 4 block." },
    { id: "rt-spear", name: "Thrown Spear", cost: 2, effect: "spear", amount: 4, text: "Deal 4 to your weakest beast (or 4 to you if you have none)." },
  ].map((t) => [t.id, t as RivalTechnique]),
);

/** Qi a rival pays to summon a beast. */
export const rivalBeastCost = (beastId: string) => [0, 1, 3, 5][BEASTS[beastId].stage];

const B = (...ids: string[]) => ids.map((id) => `beast:${id}`);

export const ENCOUNTERS: EncounterDef[] = [
  // Act 1 — wild Kits and young Wanderers
  { id: "mice", act: 1, tier: "common", enemies: ["granary-mouse", "granary-mouse"] },
  { id: "gecko-pika", act: 1, tier: "common", enemies: ["callgecko", "pebblepika"] },
  { id: "carp", act: 1, tier: "common", enemies: ["inkcarp", "lantern-moth"] },
  { id: "whistlers", act: 1, tier: "common", enemies: ["whistlepup", "whistlepup"], pattern: [{ kind: "attack" }, { kind: "summon", beast: "whistlepup" }, { kind: "attack" }] },
  { id: "mistkit", act: 1, tier: "common", enemies: ["mistkit", "tusklet"] },
  { id: "wild-kits", act: 1, tier: "common", enemies: ["burrowlet", "leafcalf"] },
  { id: "foxfire", act: 1, tier: "common", enemies: ["fox-ember", "lantern-moth"] },
  { id: "sickle", act: 1, tier: "elite", enemies: ["threefold-sickle"],
    rival: { name: "Ren", title: "Sickle-Wind Drifter", hp: 26, deck: [...B("stormkit", "pebblepika", "stormkit", "callgecko"), "rt-ward", "rt-spear", "rt-poultice", "rt-drum"] } },
  { id: "thunderhide", act: 1, tier: "elite", enemies: ["thunderhide"],
    rival: { name: "Old Ba", title: "Storm Herder", hp: 26, deck: [...B("stormkit", "stormkit", "leafcalf", "tusklet"), "rt-drum", "rt-ward", "rt-poultice", "rt-spear"] } },
  { id: "moonbiter", act: 1, tier: "elite", enemies: ["moonbiter"],
    rival: { name: "Sela", title: "Eclipse Hunter", hp: 26, deck: [...B("whistlepup", "whistlepup", "fox-ember", "lantern-moth"), "rt-drum", "rt-spear", "rt-spear", "rt-poultice"] } },
  { id: "boss-gyuurok", act: 1, tier: "boss", enemies: ["plowhorn"],
    boss: { next: "gyuurok", phase2: [] },
    rival: { name: "Master Tho", title: "Keeper of the Buffalo Hour", hp: 40, deck: [...B("calfstone", "calfstone", "burrowlet", "leafcalf", "tusklet"), "rt-ward", "rt-ward", "rt-poultice", "rt-drum", "rt-spear"] } },

  // Act 2 — grown Wanderers and wild Adepts
  { id: "redwhistles", act: 2, tier: "common", enemies: ["redwhistle", "redwhistle"], pattern: [{ kind: "attack" }, { kind: "buff", amount: 2 }, { kind: "attack" }] },
  { id: "eaves", act: 2, tier: "common", enemies: ["eavesgecko", "haymaker", "ricewarden"] },
  { id: "kiang", act: 2, tier: "common", enemies: ["skyplain-kiang"], pattern: [{ kind: "attack", times: 2 }, { kind: "guard", amount: 6 }] },
  { id: "antlertusk", act: 2, tier: "common", enemies: ["antlertusk", "tusklet"] },
  { id: "wild-adepts", act: 2, tier: "common", enemies: ["thornstripe", "moonveil"] },
  { id: "cloudpelt", act: 2, tier: "common", enemies: ["cloudpelt", "moonloris"] },
  { id: "tuskmane", act: 2, tier: "elite", enemies: ["tuskmane"],
    rival: { name: "Kanya", title: "Lion of the Long Grass", hp: 36, deck: [...B("haymaker", "ricewarden", "antlertusk", "tusklet"), "rt-drum", "rt-ward", "rt-ward", "rt-spear", "rt-poultice"] } },
  { id: "hollowcry", act: 2, tier: "elite", enemies: ["hollowcry", "duskmask"],
    rival: { name: "The Masked One", title: "Hollow Night Keeper", hp: 34, deck: [...B("duskmask", "moonloris", "moonveil", "eavesgecko"), "rt-poultice", "rt-poultice", "rt-spear", "rt-drum"] } },
  { id: "balete", act: 2, tier: "elite", enemies: ["balete-strider"],
    rival: { name: "Dalisay", title: "Strider of the Balete", hp: 36, deck: [...B("reedstrider", "reedstrider", "thornstripe", "cloudpelt"), "rt-drum", "rt-ward", "rt-spear", "rt-poultice"] } },
  { id: "boss-umaren", act: 2, tier: "boss", enemies: ["galeflank"],
    boss: { next: "umaren", phase2: [] },
    rival: { name: "Lady Ngo", title: "Keeper of the Horse Hour", hp: 46, deck: [...B("foalspark", "foalspark", "redwhistle", "skyplain-kiang", "thornstripe"), "rt-drum", "rt-drum", "rt-spear", "rt-spear", "rt-ward", "rt-poultice"] } },
];

// ------------------------------------------------------------------ Trines (starting choice)
export const TRINES: { id: string; name: string; animals: Animal[]; feel: string }[] = [
  { id: "fire", name: "Trine of Fire", animals: ["tiger", "horse", "dog"], feel: "Aggressive, fast and protective." },
  { id: "water", name: "Trine of Water", animals: ["rat", "dragon", "monkey"], feel: "Tricks now, a Dragon later." },
  { id: "metal", name: "Trine of Metal", animals: ["buffalo", "snake", "rooster"], feel: "Wall, poison and first strikes." },
  { id: "wood", name: "Trine of Wood", animals: ["cat", "goat", "pig"], feel: "Sustain and healing." },
];

export function kitOf(animal: Animal, element: Element): string {
  return LINES[ANIMALS[animal].lines[element]][0];
}
