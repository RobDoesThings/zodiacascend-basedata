// The run: Trine choice, a two-act branching map, node types, rewards and saves. Like the battle
// engine it is pure and seeded; the UI calls these functions and re-renders.

import {
  ANIMALS, BEASTS, CARDS, ENCOUNTERS, LINES, SPIRITS, TALISMANS, TRINES, cardDef, kitOf, type EncounterDef,
} from "../content.ts";
import { Rng, seedFrom } from "../rng.ts";
import type { Animal, BattleState, CardInstance, Element } from "../types.ts";
import { applyEffects, checkOutcome, createBattle } from "./battle.ts";

export type NodeType = "fight" | "elite" | "shrine" | "market" | "event" | "chest" | "boss";

export interface MapNode {
  id: string;
  row: number;
  col: number;
  type: NodeType;
  next: string[];
}

export interface Reward {
  cash: number;
  cards: string[]; // card ids to choose one from
  recruit?: string; // a calmed beast offering to join (card id)
  talisman?: string;
  seals?: Animal[]; // choose one
  chest?: { kind: "seal" | "card" | "talisman"; id: string }[];
  taken: { card?: boolean; talisman?: boolean; seal?: boolean; chest?: boolean };
}

export interface EventState {
  id: string;
  resolved?: string;
}

export interface MarketState {
  cards: { id: string; price: number; sold?: boolean }[];
  talismans: { id: string; price: number; sold?: boolean }[];
  spirits: { id: string; price: number; sold?: boolean }[];
  removePrice: number;
  removed?: boolean;
}

export type Screen = "map" | "battle" | "reward" | "shrine" | "market" | "event" | "victory" | "defeat";

export type GameMode = "roguelike" | "campaign";

export interface RunState {
  version: 1;
  /** roguelike: a fresh deck each run, hands discard each turn. campaign: your saved deck, hands are kept. */
  mode?: GameMode;
  seed: number;
  rng: number;
  act: 1 | 2;
  trine: string;
  keeper: { name: string; hp: number; maxHp: number };
  deck: CardInstance[];
  nextCardUid: number;
  cash: number;
  talismans: string[];
  seals: Animal[];
  spirits: string[];
  map: MapNode[];
  position: string | null;
  visited: string[];
  screen: Screen;
  battle?: BattleState;
  encounter?: string;
  reward?: Reward;
  market?: MarketState;
  event?: EventState;
  seenEncounters: string[];
  stats: { fights: number; evolutions: number; calmed: number; floorsCleared: number };
  message?: string;
  /** Campaign runs: set once the run's deck has been folded back into the campaign. */
  closed?: boolean;
}

export const RUN_RULES = {
  rows: 8,
  maxSpirits: 3,
  keeperHp: 70,
  restHeal: 0.3,
  actHeal: 0.4,
  recruitChance: 0.35,
  jadeRecruitChance: 0.75,
} as const;

// ------------------------------------------------------------------ start

/** The starting deck for a Trine: its three Kits, their Wells, and a few basics. */
export function starterDeck(trineId: string): string[] {
  const trine = TRINES.find((t) => t.id === trineId);
  if (!trine) throw new Error(`unknown trine ${trineId}`);
  const ids: string[] = [];
  for (const a of trine.animals) {
    const native = ANIMALS[a].native;
    ids.push(`beast:${kitOf(a, native)}`, `well-${native}`);
  }
  return [...ids, "spark", "spark", "shield", "infuse", "bamboo-spring-snare"];
}

export function newRun(seedText: string, trineId: string, opts: { mode?: GameMode; deck?: string[] } = {}): RunState {
  const trine = TRINES.find((t) => t.id === trineId);
  if (!trine) throw new Error(`unknown trine ${trineId}`);
  const seed = seedFrom(seedText);
  const r: RunState = {
    version: 1, mode: opts.mode ?? "roguelike", seed, rng: seed, act: 1, trine: trine.id,
    keeper: { name: "Warden", hp: RUN_RULES.keeperHp, maxHp: RUN_RULES.keeperHp },
    deck: [], nextCardUid: 1, cash: 40, talismans: [], seals: [], spirits: ["gatecarp"],
    map: [], position: null, visited: [], screen: "map", seenEncounters: [],
    stats: { fights: 0, evolutions: 0, calmed: 0, floorsCleared: 0 },
  };
  for (const id of opts.deck ?? starterDeck(trine.id)) addCard(r, id);
  r.map = generateMap(r, 1);
  return r;
}

export function addCard(r: RunState, id: string) {
  cardDef(id); // throws on unknown ids
  r.deck.push({ uid: r.nextCardUid++, id });
}

const rngOf = (r: RunState) => new Rng(r);

// ------------------------------------------------------------------ map

function generateMap(r: RunState, act: 1 | 2): MapNode[] {
  const rng = rngOf(r);
  const rows: MapNode[][] = [];
  for (let row = 0; row < RUN_RULES.rows; row++) {
    const count = row === 0 ? 3 : 2 + rng.int(3); // 2–4 nodes
    const cols = rng.sample([0, 1, 2, 3], count).sort();
    rows.push(cols.map((col) => ({ id: `a${act}r${row}c${col}`, row, col, type: rowType(rng, row), next: [] })));
  }
  const boss: MapNode = { id: `a${act}boss`, row: RUN_RULES.rows, col: 1.5, type: "boss", next: [] };
  // Connect each node to 1–2 nodes in the next row with a nearby column; make sure every node is reachable.
  for (let row = 0; row < rows.length - 1; row++) {
    const here = rows[row];
    const there = rows[row + 1];
    for (const n of here) {
      const near = [...there].sort((a, b) => Math.abs(a.col - n.col) - Math.abs(b.col - n.col));
      n.next.push(near[0].id);
      if (near[1] && rng.chance(0.45) && Math.abs(near[1].col - n.col) <= 1) n.next.push(near[1].id);
    }
    for (const m of there) {
      if (!here.some((n) => n.next.includes(m.id))) {
        const from = [...here].sort((a, b) => Math.abs(a.col - m.col) - Math.abs(b.col - m.col))[0];
        from.next.push(m.id);
      }
    }
  }
  for (const n of rows[rows.length - 1]) n.next = [boss.id];
  return [...rows.flat(), boss];
}

function rowType(rng: Rng, row: number): NodeType {
  if (row === 0) return "fight";
  if (row === 4) return "chest";
  if (row === RUN_RULES.rows - 1) return "shrine";
  const table: [NodeType, number][] = [
    ["fight", 50], ["event", 18], ["elite", row >= 2 ? 14 : 0], ["market", 9], ["shrine", 9],
  ];
  const total = table.reduce((a, [, w]) => a + w, 0);
  let x = rng.float() * total;
  for (const [t, w] of table) if ((x -= w) < 0) return t;
  return "fight";
}

export const node = (r: RunState, id: string) => r.map.find((n) => n.id === id);

export function availableNodes(r: RunState): MapNode[] {
  if (r.screen !== "map") return [];
  if (!r.position) return r.map.filter((n) => n.row === 0);
  const here = node(r, r.position)!;
  return here.next.map((id) => node(r, id)!).filter(Boolean);
}

// ------------------------------------------------------------------ entering nodes

export function enterNode(r: RunState, id: string): string | null {
  const n = availableNodes(r).find((x) => x.id === id);
  if (!n) return "You can't reach that from here.";
  r.position = id;
  r.visited.push(id);
  r.message = undefined;
  const rng = rngOf(r);
  switch (n.type) {
    case "fight":
    case "elite":
    case "boss":
      startFight(r, n.type === "fight" ? "common" : n.type);
      break;
    case "shrine":
      r.screen = "shrine";
      break;
    case "market":
      r.market = makeMarket(r);
      r.screen = "market";
      break;
    case "event":
      r.event = { id: rng.pick(EVENTS.map((e) => e.id)) };
      r.screen = "event";
      break;
    case "chest":
      r.reward = { cash: 15 + rng.int(15), cards: [], chest: makeChest(r), taken: {} };
      r.screen = "reward";
      break;
  }
  return null;
}

function startFight(r: RunState, tier: EncounterDef["tier"]) {
  const rng = rngOf(r);
  let pool = ENCOUNTERS.filter((e) => e.act === r.act && e.tier === tier);
  const fresh = pool.filter((e) => !r.seenEncounters.includes(e.id));
  if (fresh.length) pool = fresh;
  const enc = rng.pick(pool);
  r.seenEncounters.push(enc.id);
  r.encounter = enc.id;
  r.battle = createBattle({
    deck: r.deck, keeperHp: r.keeper.hp, keeperMaxHp: r.keeper.maxHp, encounter: enc,
    seals: r.seals, talismans: [...r.talismans, "keeper-warden"], seed: rng.int(2 ** 31), keepHand: r.mode === "campaign",
  });
  r.stats.fights += 1;
  r.screen = "battle";
}

/** Uses a vessel spirit during a fight. */
export function useSpirit(r: RunState, index: number, targetUid?: number): string | null {
  const b = r.battle;
  if (!b || r.screen !== "battle" || b.turn !== "player") return "Spirits can only be released on your turn in a fight.";
  const id = r.spirits[index];
  const sp = id ? SPIRITS[id] : undefined;
  if (!sp) return "No such spirit.";
  if (sp.target === "ally") {
    const u = b.units.find((x) => x.uid === targetUid && x.side === "player");
    if (!u) return "Choose one of your beasts.";
  }
  r.spirits.splice(index, 1);
  b.log.push({ text: `You release ${sp.name}.`, tone: "good" });
  applyEffects(b, sp.effect, { uid: targetUid });
  checkOutcome(b);
  return null;
}

/** Call after any battle action: moves on to rewards or defeat when the fight is over. */
export function afterBattleAction(r: RunState) {
  const b = r.battle;
  if (!b || b.turn !== "over") return;
  r.keeper.hp = Math.max(0, b.keeperHp);
  r.stats.evolutions += b.log.filter((l) => l.tone === "evolve").length;
  r.stats.calmed += b.calmed.length;
  if (b.outcome === "lost") {
    r.screen = "defeat";
    r.battle = undefined;
    return;
  }
  const enc = ENCOUNTERS.find((e) => e.id === r.encounter)!;
  r.reward = makeReward(r, enc, b);
  r.battle = undefined;
  r.screen = "reward";
  r.stats.floorsCleared += 1;
}

// ------------------------------------------------------------------ rewards

const rewardableCards = () => Object.values(CARDS).filter((c) => c.rarity !== "starter" && c.kind !== "well");
const rewardableKits = () => Object.values(LINES).filter((ids) => BEASTS[ids[0]].kind === "zodiac").map((ids) => `beast:${ids[0]}`);

function rollCard(rng: Rng, weights: { common: number; uncommon: number; rare: number }): string {
  const total = weights.common + weights.uncommon + weights.rare;
  let x = rng.float() * total;
  const rarity = (x -= weights.common) < 0 ? "common" : (x -= weights.uncommon) < 0 ? "uncommon" : "rare";
  // Kits make up about a third of common rewards.
  if (rarity === "common" && rng.chance(0.35)) return rng.pick(rewardableKits());
  const pool = rewardableCards().filter((c) => c.rarity === rarity);
  return rng.pick(pool).id;
}

function cardChoices(rng: Rng, n: number, weights: { common: number; uncommon: number; rare: number }): string[] {
  const out = new Set<string>();
  let guard = 0;
  while (out.size < n && guard++ < 50) out.add(rollCard(rng, weights));
  return [...out];
}

function makeReward(r: RunState, enc: EncounterDef, b: BattleState): Reward {
  const rng = rngOf(r);
  const tier = enc.tier;
  const w = tier === "common" ? { common: 70, uncommon: 25, rare: 5 } : { common: 35, uncommon: 45, rare: 20 };
  const reward: Reward = {
    cash: tier === "boss" ? 70 : tier === "elite" ? 30 + rng.int(10) : 12 + rng.int(8),
    cards: cardChoices(rng, 3, w),
    taken: {},
  };
  // A calmed wild beast may offer to join.
  const chance = r.talismans.includes("jade-talisman") ? RUN_RULES.jadeRecruitChance : RUN_RULES.recruitChance;
  const offers = b.calmed.filter((c) => c.recruitable);
  if (offers.length && rng.chance(chance)) {
    const c = rng.pick(offers);
    const def = BEASTS[c.defId];
    reward.recruit = `beast:${LINES[def.line][0]}`;
  }
  if (tier === "elite") {
    const owned = new Set(r.talismans);
    const pool = Object.values(TALISMANS).filter((t) => t.rarity === "common" && !owned.has(t.id));
    if (pool.length) reward.talisman = rng.pick(pool).id;
    if (rng.chance(0.35)) reward.seals = sealChoices(r, rng, 2);
  }
  if (tier === "boss") reward.seals = sealChoices(r, rng, 3);
  return reward;
}

/** Seals for animals in your deck that you don't have yet (falls back to any animal). */
function sealChoices(r: RunState, rng: Rng, n: number): Animal[] {
  const inDeck = new Set<Animal>();
  for (const c of r.deck) {
    const d = cardDef(c.id);
    if (d.beast && BEASTS[d.beast].animal) inDeck.add(BEASTS[d.beast].animal!);
  }
  let pool = [...inDeck].filter((a) => !r.seals.includes(a));
  if (!pool.length) pool = (Object.keys(ANIMALS) as Animal[]).filter((a) => !r.seals.includes(a));
  return rng.sample(pool, n);
}

function makeChest(r: RunState): NonNullable<Reward["chest"]> {
  const rng = rngOf(r);
  const seal = sealChoices(r, rng, 1)[0];
  const rare = rng.pick(rewardableCards().filter((c) => c.rarity === "rare")).id;
  const owned = new Set(r.talismans);
  const tal = rng.pick(Object.values(TALISMANS).filter((t) => t.rarity === "rare" && !owned.has(t.id)) .concat(Object.values(TALISMANS).filter((t) => t.rarity === "common" && !owned.has(t.id)))).id;
  return [
    ...(seal ? [{ kind: "seal" as const, id: seal }] : []),
    { kind: "card" as const, id: rare },
    { kind: "talisman" as const, id: tal },
  ];
}

export function takeReward(r: RunState, what: "card" | "recruit" | "talisman" | "seal" | "chest" | "remove", id?: string): string | null {
  const rw = r.reward;
  if (!rw || r.screen !== "reward") return "There's no reward to take.";
  switch (what) {
    case "remove": {
      // Instead of adding a card, let one go: a thinner deck draws its best cards more often.
      if (rw.taken.card) return "You've already taken a card.";
      if (!rw.cards.length && !rw.recruit) return "There's no card reward here.";
      if (r.deck.length <= 5) return "Your deck is too small.";
      const i = r.deck.findIndex((c) => String(c.uid) === id);
      if (i < 0) return "No such card.";
      const [c] = r.deck.splice(i, 1);
      rw.taken.card = true;
      r.message = `${cardDef(c.id).name} leaves your deck.`;
      return null;
    }
    case "card":
    case "recruit":
      if (rw.taken.card) return "You've already taken a card.";
      if (!id || (what === "card" ? !rw.cards.includes(id) : rw.recruit !== id)) return "That card isn't on offer.";
      addCard(r, id);
      rw.taken.card = true;
      return null;
    case "talisman":
      if (rw.taken.talisman || !rw.talisman) return "No talisman to take.";
      r.talismans.push(rw.talisman);
      rw.taken.talisman = true;
      return null;
    case "seal":
      if (rw.taken.seal || !rw.seals || !id || !rw.seals.includes(id as Animal)) return "That seal isn't on offer.";
      r.seals.push(id as Animal);
      rw.taken.seal = true;
      return null;
    case "chest": {
      if (rw.taken.chest || !rw.chest) return "The chest is empty.";
      const item = rw.chest.find((x) => x.id === id);
      if (!item) return "That isn't in the chest.";
      if (item.kind === "seal") r.seals.push(item.id as Animal);
      if (item.kind === "card") addCard(r, item.id);
      if (item.kind === "talisman") r.talismans.push(item.id);
      rw.taken.chest = true;
      return null;
    }
  }
}

/** Leaves the reward screen; moves to the next act or ends the run after a boss. */
export function finishReward(r: RunState) {
  if (r.screen !== "reward" || !r.reward) return;
  r.cash += r.reward.cash;
  r.reward = undefined;
  const here = r.position ? node(r, r.position) : undefined;
  if (here?.type === "boss") {
    if (r.act === 2) {
      r.screen = "victory";
      return;
    }
    r.act = 2;
    r.keeper.hp = Math.min(r.keeper.maxHp, r.keeper.hp + Math.round(r.keeper.maxHp * RUN_RULES.actHeal));
    r.map = generateMap(r, 2);
    r.position = null;
    r.visited = [];
    r.message = "Dawn becomes noon. The Hour of the Horse begins (Act 2).";
  }
  r.screen = "map";
}

// ------------------------------------------------------------------ shrine

export function shrineRest(r: RunState): string | null {
  if (r.screen !== "shrine") return "You're not at a shrine.";
  const heal = Math.round(r.keeper.maxHp * RUN_RULES.restHeal);
  r.keeper.hp = Math.min(r.keeper.maxHp, r.keeper.hp + heal);
  r.message = `You rest and recover ${heal} HP.`;
  r.screen = "map";
  return null;
}

export function shrineRemove(r: RunState, cardUid: number): string | null {
  if (r.screen !== "shrine" && !(r.screen === "market" && r.market && !r.market.removed)) return "You can't remove a card here.";
  if (r.deck.length <= 5) return "Your deck is too small.";
  const i = r.deck.findIndex((c) => c.uid === cardUid);
  if (i < 0) return "No such card.";
  if (r.screen === "market") {
    if (r.cash < r.market!.removePrice) return "Not enough cash.";
    r.cash -= r.market!.removePrice;
    r.market!.removed = true;
  } else r.screen = "map";
  const [c] = r.deck.splice(i, 1);
  r.message = `${cardDef(c.id).name} leaves your deck.`;
  return null;
}

/** Attune: a Kit card permanently switches to the same animal's line of another element. */
export function shrineAttune(r: RunState, cardUid: number, element: Element): string | null {
  if (r.screen !== "shrine") return "You're not at a shrine.";
  const c = r.deck.find((x) => x.uid === cardUid);
  const def = c && cardDef(c.id);
  const b = def?.beast ? BEASTS[def.beast] : undefined;
  if (!c || !b || b.kind !== "zodiac") return "Choose a zodiac beast card.";
  const kit = kitOf(b.animal!, element);
  c.id = `beast:${kit}`;
  r.message = `Your ${b.name} card is attuned to ${element}: it is now ${BEASTS[kit].name}.`;
  r.screen = "map";
  return null;
}

// ------------------------------------------------------------------ market

function makeMarket(r: RunState): MarketState {
  const rng = rngOf(r);
  const price = (id: string) => ({ common: 45, uncommon: 70, rare: 115, starter: 40 })[cardDef(id).rarity] + rng.int(10);
  const cards = cardChoices(rng, 5, { common: 50, uncommon: 35, rare: 15 }).map((id) => ({ id, price: price(id) }));
  const owned = new Set(r.talismans);
  const talismans = rng.sample(Object.values(TALISMANS).filter((t) => t.rarity !== "seal" && !owned.has(t.id)), 2).map((t) => ({ id: t.id, price: t.rarity === "rare" ? 150 : 110 }));
  const spirits = rng.sample(Object.keys(SPIRITS), 2).map((id) => ({ id, price: 45 + rng.int(10) }));
  // Element wells for splashing other colours.
  cards.push({ id: `well-${rng.pick(["wood", "fire", "earth", "metal", "water"])}`, price: 30 });
  return { cards, talismans, spirits, removePrice: 70 };
}

export function marketBuy(r: RunState, kind: "card" | "talisman" | "spirit", index: number): string | null {
  const m = r.market;
  if (!m || r.screen !== "market") return "You're not at a market.";
  const list = kind === "card" ? m.cards : kind === "talisman" ? m.talismans : m.spirits;
  const item = list[index];
  if (!item || item.sold) return "That's sold out.";
  if (r.cash < item.price) return "Not enough cash.";
  if (kind === "spirit" && r.spirits.length >= RUN_RULES.maxSpirits) return "You can carry only 3 spirits.";
  r.cash -= item.price;
  item.sold = true;
  if (kind === "card") addCard(r, item.id);
  if (kind === "talisman") r.talismans.push(item.id);
  if (kind === "spirit") r.spirits.push(item.id);
  return null;
}

export function leaveNode(r: RunState) {
  if (r.screen === "market" || r.screen === "shrine" || r.screen === "event") {
    r.market = undefined;
    r.event = undefined;
    r.screen = "map";
  }
}

// ------------------------------------------------------------------ folklore events

export interface EventDef {
  id: string;
  title: string;
  text: string;
  art?: string;
  options: { label: string; detail: string; run: (r: RunState, rng: Rng) => string }[];
}

const heal = (r: RunState, n: number) => (r.keeper.hp = Math.min(r.keeper.maxHp, r.keeper.hp + n));
const hurt = (r: RunState, n: number) => (r.keeper.hp = Math.max(1, r.keeper.hp - n));

export const EVENTS: EventDef[] = [
  {
    id: "gatecarp", title: "The Gatecarp's Leap", art: "gatecarp",
    text: "Below a roaring waterfall, a carp hurls itself at the current again and again. It will never make it alone.",
    options: [
      { label: "Wade in and lift it", detail: "Lose 6 HP. Gain the Gatecarp spirit.", run: (r) => { hurt(r, 6); if (r.spirits.length < 3) r.spirits.push("gatecarp"); return "The carp clears the falls in your arms. It leaves you a scale that hums with promise."; } },
      { label: "Watch and learn", detail: "Gain a random uncommon technique.", run: (r, rng) => { const c = rng.pick(Object.values(CARDS).filter((x) => x.rarity === "uncommon")); addCard(r, c.id); return `Watching its patience, you learn ${c.name}.`; } },
      { label: "Leave it be", detail: "Nothing happens.", run: () => "Some leaps must be made alone." },
    ],
  },
  {
    id: "snail-maiden", title: "The Snail Maiden", art: "rain-snail",
    text: "You wake to find your camp swept, your bowl full of warm rice and a small snail sitting in your water jar.",
    options: [
      { label: "Thank her quietly", detail: "Heal 18 HP.", run: (r) => { heal(r, 18); return "You eat, rest, and say nothing. The snail seems pleased."; } },
      { label: "Ask her to stay", detail: "Gain the Rain Snail spirit.", run: (r) => { if (r.spirits.length < 3) r.spirits.push("rain-snail"); return "She agrees, for now. Spirits never stay forever."; } },
    ],
  },
  {
    id: "ularien-riddle", title: "Ularien's Riddle", art: "ularien",
    text: "A voice like rustling leaves: \"I walk with you all day, I vanish at noon, I am never lost and have no body. What am I?\"",
    options: [
      { label: "\"A shadow.\"", detail: "Answer.", run: (r, rng) => { const t = rng.pick(Object.values(TALISMANS).filter((x) => x.rarity === "rare" && !r.talismans.includes(x.id))); if (t) r.talismans.push(t.id); return `The canopy parts. A gift is lowered to you: ${t?.name ?? "nothing"}.`; } },
      { label: "\"The wind.\"", detail: "Answer.", run: (r) => { hurt(r, 8); return "The coils tighten for a moment. Lose 8 HP."; } },
      { label: "\"An echo.\"", detail: "Answer.", run: (r) => { hurt(r, 8); return "\"Close,\" says the voice, unkindly. Lose 8 HP."; } },
    ],
  },
  {
    id: "kiang-race", title: "Race the Kiang", art: "skyplain-kiang",
    text: "A wild ass gallops alongside you across the plateau, daring you to race. Herders shout bets from the ridge.",
    options: [
      { label: "Bet 20 cash and race", detail: "Win 60 cash on a good run.", run: (r, rng) => { if (r.cash < 20) return "You can't afford the bet. The kiang snorts and leaves."; r.cash -= 20; if (rng.chance(0.5)) { r.cash += 60; return "You win by a nose! +60 cash."; } return "The kiang wins easily, and seems to enjoy it."; } },
      { label: "Race for fun", detail: "Heal 6 HP.", run: (r) => { heal(r, 6); return "You lose, laughing. You feel better for it."; } },
    ],
  },
  {
    id: "moon-mortar", title: "The Moon Rabbit's Mortar", art: "jade-moonhare",
    text: "Under a bright moon, a white hare pounds medicine in a jade mortar and offers you the pestle.",
    options: [
      { label: "Pound the medicine", detail: "Max HP +5.", run: (r) => { r.keeper.maxHp += 5; heal(r, 5); return "Your hands remember a rhythm older than you. Max HP +5."; } },
      { label: "Ask it to share its luck", detail: "Gain the Jade Talisman (or 40 cash).", run: (r) => { if (!r.talismans.includes("jade-talisman")) { r.talismans.push("jade-talisman"); return "It presses a cool jade disc into your palm."; } r.cash += 40; return "It gives you a handful of moon-silver coins (+40 cash)."; } },
    ],
  },
];

export function chooseEvent(r: RunState, optionIndex: number): string | null {
  if (r.screen !== "event" || !r.event || r.event.resolved) return "There's nothing to choose.";
  const ev = EVENTS.find((e) => e.id === r.event!.id)!;
  const opt = ev.options[optionIndex];
  if (!opt) return "No such option.";
  r.event.resolved = opt.run(r, rngOf(r));
  return null;
}

// ------------------------------------------------------------------ saves

export const SAVE_KEY = "hour-of-ascension-run";

export function serialize(r: RunState): string {
  return JSON.stringify(r);
}

export function deserialize(text: string): RunState | null {
  try {
    const r = JSON.parse(text) as RunState;
    return r && r.version === 1 ? r : null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ campaign deck

/**
 * Campaign mode: a collection of every card you've earned, and a deck you build from it. The deck
 * carries into each run; cards won in a run join the collection (and the deck). Between runs you
 * take a legacy card and edit the deck freely.
 */
export interface CampaignState {
  version: 1;
  trine: string;
  deck: string[];
  collection: string[];
  runs: number;
  wins: number;
  bestAct: number;
  upkeep?: { result: "victory" | "defeat"; bonus: string[]; bonusTaken: boolean; added: number };
}

export const CAMPAIGN_KEY = "hour-of-ascension-campaign";
export const CAMPAIGN_RULES = { minDeck: 10, maxDeck: 30 } as const;

export function newCampaign(trineId: string): CampaignState {
  const deck = starterDeck(trineId);
  return { version: 1, trine: trineId, deck, collection: [...deck], runs: 0, wins: 0, bestAct: 0 };
}

export function campaignRun(c: CampaignState, seedText: string): RunState {
  return newRun(seedText, c.trine, { mode: "campaign", deck: c.deck });
}

const countOf = (list: string[], id: string) => list.reduce((n, x) => n + (x === id ? 1 : 0), 0);

/** Call when a campaign run ends: new cards join the collection, the run's deck becomes the deck. */
export function closeCampaignRun(c: CampaignState, r: RunState) {
  if (r.mode !== "campaign" || r.closed || (r.screen !== "victory" && r.screen !== "defeat")) return;
  r.closed = true;
  const won = r.screen === "victory";
  const runDeck = r.deck.map((x) => x.id);
  let added = 0;
  for (const id of new Set(runDeck)) {
    const extra = countOf(runDeck, id) - countOf(c.collection, id);
    for (let i = 0; i < extra; i++) c.collection.push(id);
    if (extra > 0) added += extra;
  }
  c.deck = runDeck.length >= CAMPAIGN_RULES.minDeck ? runDeck.slice(0, CAMPAIGN_RULES.maxDeck) : c.deck;
  c.runs += 1;
  if (won) c.wins += 1;
  c.bestAct = Math.max(c.bestAct, won ? 3 : r.act);
  const rng = new Rng({ rng: (r.seed ^ 0x2c1b3c6d) >>> 0 } as { rng: number });
  c.upkeep = {
    result: won ? "victory" : "defeat",
    bonus: cardChoices(rng, 3, won ? { common: 20, uncommon: 45, rare: 35 } : { common: 55, uncommon: 35, rare: 10 }),
    bonusTaken: false,
    added,
  };
}

export function campaignTakeBonus(c: CampaignState, id: string): string | null {
  const u = c.upkeep;
  if (!u || u.bonusTaken || !u.bonus.includes(id)) return "That card isn't on offer.";
  c.collection.push(id);
  if (c.deck.length < CAMPAIGN_RULES.maxDeck) c.deck.push(id);
  u.bonusTaken = true;
  return null;
}

/** Adds a card from your collection to the deck (you can't use more copies than you own). */
export function campaignAddToDeck(c: CampaignState, id: string): string | null {
  if (c.deck.length >= CAMPAIGN_RULES.maxDeck) return `A deck holds at most ${CAMPAIGN_RULES.maxDeck} cards.`;
  if (countOf(c.deck, id) >= countOf(c.collection, id)) return "You don't own another copy of that card.";
  c.deck.push(id);
  return null;
}

/** Takes a card out of the deck; it stays in your collection. */
export function campaignRemoveFromDeck(c: CampaignState, id: string): string | null {
  if (c.deck.length <= CAMPAIGN_RULES.minDeck) return `A deck needs at least ${CAMPAIGN_RULES.minDeck} cards.`;
  const i = c.deck.indexOf(id);
  if (i < 0) return "That card isn't in your deck.";
  c.deck.splice(i, 1);
  return null;
}

export function campaignFinishUpkeep(c: CampaignState) {
  c.upkeep = undefined;
}

export function deserializeCampaign(text: string): CampaignState | null {
  try {
    const c = JSON.parse(text) as CampaignState;
    if (!c || c.version !== 1 || !Array.isArray(c.deck)) return null;
    if (!Array.isArray(c.collection)) c.collection = [...c.deck]; // saves from before the collection existed
    if (c.upkeep && !("added" in c.upkeep)) c.upkeep = undefined;
    return c;
  } catch {
    return null;
  }
}
