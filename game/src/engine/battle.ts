// The battle engine. Pure rules: every function mutates the BattleState it is given and returns
// an error string when an action is not allowed (or null when it succeeded). All randomness goes
// through the seeded RNG in the state.

import {
  ANIMALS, BEASTS, CONTROLS, DEFAULT_PATTERN, beastAbility, ELEMENT_NAME, GENERATES, LINES, RIVAL_TECHNIQUES, cardDef, rivalBeastCost,
  type EncounterDef,
} from "../content.ts";
import { Rng } from "../rng.ts";
import type {
  Ability, Animal, BattleState, CardInstance, Cost, Effect, Element, Intent, Status, Unit,
} from "../types.ts";

export const RULES = {
  wildQiPerTurn: 2,
  handSize: 5,
  maxUnits: 5,
  maxEnemies: 4,
  snareSlots: 2,
  /** Qi a beast must be fed to evolve: Kit → Adept, then Adept → Sovereign (with its Seal). */
  kitToAdept: 3,
  adeptToSovereign: 5,
  feedPerTurn: 2,
  /** Campaign mode keeps your hand: draw this many each turn, up to the hand limit. */
  keepHandDraw: 3,
  handLimit: 8,
  rivalStartHand: 4,
  rivalMaxQi: 5,
  counterFraction: 0.5,
  keeperTargetWeight: 2,
} as const;

// ------------------------------------------------------------------ setup

export interface BattleSetup {
  deck: CardInstance[];
  keeperHp: number;
  keeperMaxHp: number;
  encounter: EncounterDef;
  seals: Animal[];
  talismans: string[];
  seed: number;
  field?: Element;
  keepHand?: boolean;
}

export function createBattle(setup: BattleSetup): BattleState {
  const s: BattleState = {
    round: 0,
    turn: "player",
    phase: "main",
    keepHand: !!setup.keepHand,
    field: setup.field ?? "wood",
    keeperHp: setup.keeperHp,
    keeperMaxHp: setup.keeperMaxHp,
    keeperBlock: 0,
    wildQi: RULES.wildQiPerTurn,
    qi: { wild: 0, wood: 0, fire: 0, earth: 0, metal: 0, water: 0 },
    wells: [],
    wellPlayedThisTurn: false,
    offeredThisTurn: false,
    draw: [],
    hand: [],
    discard: [],
    exhausted: [],
    units: [],
    snares: [],
    snareSlots: RULES.snareSlots,
    maxUnits: RULES.maxUnits,
    nextUid: 1000,
    rng: setup.seed >>> 0,
    log: [],
    calmed: [],
    seals: [...setup.seals],
    talismans: [...setup.talismans],
    mirrorUsed: false,
    lanternUsed: false,
    skipEnemyAttacks: false,
    act: setup.encounter.act,
    inkDraw: 0,
    fx: [],
  };
  const rng = new Rng(s);
  if (!setup.field) s.field = rng.pick(["wood", "fire", "earth", "metal", "water"] as Element[]);
  s.draw = rng.shuffle(setup.deck.map((c) => ({ ...c })));
  const enc = setup.encounter;
  if (enc.rival) {
    const deck = rng.shuffle([...enc.rival.deck]);
    s.rival = {
      name: enc.rival.name, title: enc.rival.title, hp: enc.rival.hp, maxHp: enc.rival.hp,
      deck, hand: [], discard: [], qi: 0, maxQi: RULES.rivalMaxQi,
    };
    for (let i = 0; i < RULES.rivalStartHand && deck.length; i++) s.rival.hand.push(deck.pop()!);
  }
  for (const id of enc.enemies) addEnemy(s, id, enc);
  if (s.rival) log(s, `${s.rival.name}, ${s.rival.title}, challenges you! Field: ${ELEMENT_NAME[s.field]}.`, "info");
  else log(s, `Wild beasts appear. Field: ${ELEMENT_NAME[s.field]}.`, "info");
  startPlayerTurn(s);
  return s;
}

/** Enemy toughness by tier and act. Tuned with the bot simulator (npm run game:sim). */
export const ENEMY_SCALE = {
  common: { hp: 4.2, atk: 2 },
  elite: { hp: 5, atk: 3 },
  boss: { hp: 6, atk: 3 },
  act2: { hp: 1.3, atk: 2 },
  bossPhase2Hp: 5,
  /** Beasts fielded by rival Keepers: champions (on the field at the start) and the beasts they summon. */
  champion: { hp: 2.8, atk: 2 },
  rivalBeast: { hp: 1.8, atk: 1 },
  rivalAct2: { hp: 1.2, atk: 1 },
};

function scaleFor(enc: EncounterDef, summoned = false): { hp: number; atk: number } {
  if (enc.rival || enc.id === "rival") {
    const t = summoned ? ENEMY_SCALE.rivalBeast : ENEMY_SCALE.champion;
    const a2 = enc.act === 2;
    return { hp: t.hp * (a2 ? ENEMY_SCALE.rivalAct2.hp : 1), atk: t.atk + (a2 ? ENEMY_SCALE.rivalAct2.atk : 0) };
  }
  const t = ENEMY_SCALE[enc.tier];
  const a2 = enc.act === 2;
  return { hp: t.hp * (a2 ? ENEMY_SCALE.act2.hp : 1), atk: t.atk + (a2 ? ENEMY_SCALE.act2.atk : 0) };
}

export function addEnemy(s: BattleState, beastId: string, enc: EncounterDef, summoned = false): Unit | null {
  if (s.units.filter((u) => u.side === "enemy").length >= RULES.maxEnemies) return null;
  const b = BEASTS[beastId];
  if (!b) throw new Error(`unknown enemy ${beastId}`);
  const sc = scaleFor(enc, summoned);
  const hp = Math.round(b.hp * sc.hp);
  const u: Unit = {
    uid: s.nextUid++, side: "enemy", defId: beastId, name: b.name, element: b.element, stage: b.stage,
    atk: b.atk + sc.atk, maxHp: hp, hp, def: b.def, block: 0, keywords: [...b.keywords], mode: "attack",
    ascension: 0, fedThisTurn: 0, modeSet: false, infusion: null, summonedThisTurn: summoned, acted: false, extraAttack: false, tempAtk: 0,
    statuses: {}, decoyUsed: false, nineLivesUsed: false, firstHitDone: false,
    pattern: enc.pattern ?? DEFAULT_PATTERN, patternIndex: 0,
    isBoss: enc.tier === "boss" && !summoned, bossPhase: enc.boss && !summoned ? 1 : undefined, bossNext: summoned ? undefined : enc.boss?.next,
    phase2: summoned ? undefined : enc.boss?.phase2,
    recruitable: enc.tier === "common" && b.stage === 1 && !s.rival,
  };
  s.units.push(u);
  return u;
}

// ------------------------------------------------------------------ helpers

const rngOf = (s: BattleState) => new Rng(s);
const log = (s: BattleState, text: string, tone?: "good" | "bad" | "evolve" | "info") => {
  s.log.push({ text, tone });
  if (s.log.length > 60) s.log.shift();
};
export const unit = (s: BattleState, uid: number) => s.units.find((u) => u.uid === uid);
export const allies = (s: BattleState) => s.units.filter((u) => u.side === "player");
export const enemies = (s: BattleState) => s.units.filter((u) => u.side === "enemy");

export function elementMult(att: Element, def: Element): number {
  if (CONTROLS[att] === def) return 1.5;
  if (GENERATES[att] === def) return 0.5;
  return 1;
}

export function effectiveAtk(s: BattleState, u: Unit): number {
  const fieldBonus = u.element === s.field ? 1 : 0;
  return Math.max(0, u.atk + u.tempAtk + fieldBonus - (u.statuses.soak ?? 0));
}

// ------------------------------------------------------------------ Qi

export function canPay(s: BattleState, cost: Cost): boolean {
  return payPlan(s, cost) !== null;
}

function payPlan(s: BattleState, cost: Cost): BattleState["qi"] | null {
  const q = { ...s.qi };
  for (const [e, n] of Object.entries(cost.pips ?? {}) as [Element, number][]) {
    let need = n;
    const fromEl = Math.min(q[e], need);
    q[e] -= fromEl;
    need -= fromEl;
    if (need > q.wild) return null;
    q.wild -= need;
  }
  let g = cost.generic ?? 0;
  // Spend element Qi on generic costs first; wild Qi is the flexible kind.
  for (const e of ["wood", "fire", "earth", "metal", "water"] as Element[]) {
    const take = Math.min(q[e], g);
    q[e] -= take;
    g -= take;
  }
  if (g > q.wild) return null;
  q.wild -= g;
  return q;
}

function pay(s: BattleState, cost: Cost): boolean {
  const plan = payPlan(s, cost);
  if (!plan) return false;
  s.qi = plan;
  return true;
}

export function totalQi(s: BattleState): number {
  return Object.values(s.qi).reduce((a, b) => a + b, 0);
}

// ------------------------------------------------------------------ turn flow

function drawCards(s: BattleState, n: number) {
  const rng = rngOf(s);
  for (let i = 0; i < n; i++) {
    if (!s.draw.length) {
      if (!s.discard.length) return;
      s.draw = rng.shuffle(s.discard);
      s.discard = [];
    }
    s.hand.push(s.draw.pop()!);
  }
}

function startPlayerTurn(s: BattleState) {
  s.round += 1;
  s.turn = "player";
  s.phase = "main";
  s.wellPlayedThisTurn = false;
  s.offeredThisTurn = false;
  s.skipEnemyAttacks = false;
  // Block lasts through one enemy turn, then fades: it never piles up.
  s.keeperBlock = 0;
  s.qi = { wild: s.wildQi + (s.round === 1 && s.talismans.includes("gourd-of-plenty") ? 1 : 0), wood: 0, fire: 0, earth: 0, metal: 0, water: 0 };
  for (const w of s.wells) s.qi[w] += 1;
  for (const u of allies(s)) {
    u.acted = false;
    u.summonedThisTurn = false;
    u.tempAtk = 0;
    u.fedThisTurn = 0;
    u.modeSet = false;
    u.block = 0;
    if (u.element === "earth") u.block += 1;
    if (u.keywords.includes("steadfast")) u.block += 2;
  }
  for (const e of enemies(s)) e.summonedThisTurn = false;
  if (s.keepHand) {
    const n = (s.round === 1 ? RULES.handSize : RULES.keepHandDraw) + s.inkDraw;
    drawCards(s, Math.max(0, Math.min(n, RULES.handLimit - s.hand.length)));
  } else drawCards(s, RULES.handSize + s.inkDraw);
  s.inkDraw = 0;
  for (const u of allies(s)) if (unit(s, u.uid)) trigger(s, u, "turn");
  for (const e of enemies(s)) e.intent = s.rival ? rivalIntent(s, e) : makeIntent(s, e);
}

function makeIntent(s: BattleState, e: Unit): Intent {
  const pattern = e.pattern ?? DEFAULT_PATTERN;
  const t = pattern[(e.patternIndex ?? 0) % pattern.length];
  const charged = e.statuses.charged ? true : false;
  const base = effectiveAtk(s, e);
  switch (t.kind) {
    case "attack":
    case "attack-all": {
      const amount = Math.max(1, Math.round(base * (t.mult ?? 1) * (charged ? 2 : 1)));
      const intent: Intent = { kind: t.kind, amount, times: t.kind === "attack" ? (t.times ?? 1) : 1, charged };
      if (t.kind === "attack") intent.target = pickTarget(s);
      return intent;
    }
    case "guard":
    case "heal":
    case "buff":
      return { kind: t.kind, amount: t.amount, times: 1 };
    case "summon":
      return { kind: "summon", amount: 0, times: 1, beast: t.beast };
    case "charge":
      return { kind: "charge", amount: 0, times: 1 };
  }
}

/** Chooses who an enemy attack is aimed at: the Keeper (0) or one of your beasts. */
function pickTarget(s: BattleState): number {
  const rng = rngOf(s);
  const options = [...allies(s).map((u) => u.uid)];
  for (let i = 0; i < RULES.keeperTargetWeight; i++) options.push(0);
  return rng.pick(options);
}

// ------------------------------------------------------------------ player actions

export interface PlayTarget {
  uid?: number;
  element?: Element;
}

export function playCard(s: BattleState, cardUid: number, target: PlayTarget = {}): string | null {
  if (s.turn !== "player") return "It isn't your turn.";
  if (s.phase !== "main") return "Cards are played in your Main phase. End the turn to get a new one.";
  const idx = s.hand.findIndex((c) => c.uid === cardUid);
  if (idx < 0) return "That card isn't in your hand.";
  const card = s.hand[idx];
  const def = cardDef(card.id);

  if (def.kind === "well") {
    if (s.wellPlayedThisTurn) return "You can play only one Well per turn.";
    s.wellPlayedThisTurn = true;
    s.wells.push(def.element!);
    s.qi[def.element!] += 1;
    s.hand.splice(idx, 1);
    s.exhausted.push(card);
    log(s, `You raise a ${def.name}.`, "info");
    return null;
  }
  if (!canPay(s, def.cost)) return "Not enough Qi.";

  if (def.kind === "beast") {
    if (allies(s).length >= s.maxUnits) return "Your side of the field is full.";
    pay(s, def.cost);
    s.hand.splice(idx, 1);
    summon(s, def.beast!, card);
    return null;
  }
  if (def.kind === "snare") {
    if (s.snares.length >= s.snareSlots) return "Your snare slots are full.";
    pay(s, def.cost);
    s.hand.splice(idx, 1);
    s.snares.push({ card });
    log(s, "You set a snare.", "info");
    return null;
  }
  // technique
  if (def.target === "enemy") {
    const t = target.uid !== undefined ? unit(s, target.uid) : undefined;
    if (!t || t.side !== "enemy") return "Choose an enemy beast.";
  }
  if (def.target === "ally") {
    const t = target.uid !== undefined ? unit(s, target.uid) : undefined;
    if (!t || t.side !== "player") return "Choose one of your beasts.";
    if (def.effect?.some((e) => e.kind === "infuse" && e.element === "choose") && !target.element) return "Choose an element.";
  }
  pay(s, def.cost);
  s.hand.splice(idx, 1);
  s.discard.push(card);
  log(s, `You cast ${def.name}.`, "info");
  applyEffects(s, def.effect ?? [], target, def.element);
  checkOutcome(s);
  return null;
}

/** Main phase → Battle phase. After this, no more cards this turn; only attacks. */
export function toBattle(s: BattleState): string | null {
  if (s.turn !== "player") return "It isn't your turn.";
  if (s.phase === "battle") return null;
  s.phase = "battle";
  return null;
}

function summon(s: BattleState, beastId: string, card: CardInstance) {
  const b = BEASTS[beastId];
  const u: Unit = {
    uid: s.nextUid++, side: "player", defId: beastId, name: b.name, element: b.element, stage: b.stage,
    atk: b.atk, maxHp: b.hp, hp: b.hp, def: b.def, block: 0, keywords: [...b.keywords], mode: "attack",
    ascension: 0, fedThisTurn: 0, modeSet: false, infusion: null, summonedThisTurn: true, acted: false, extraAttack: false, tempAtk: 0,
    statuses: {}, decoyUsed: false, nineLivesUsed: false, firstHitDone: false, cardUid: card.uid, cardId: card.id,
  };
  if (u.keywords.includes("hearty")) u.block += 3;
  if (s.talismans.includes("keeper-warden")) u.block += 2; // the Warden's passive
  if (s.talismans.includes("red-thread")) for (const a of allies(s)) a.block += 1;
  s.units.push(u);
  log(s, `You summon ${u.name}.`, "good");
  trigger(s, u, "arrival");
}

/** A beast called by an ability: it has no card, so it simply leaves when calmed. */
function summonToken(s: BattleState, beastId: string, side: Unit["side"]) {
  if (side === "enemy") {
    const n = addEnemy(s, beastId, { id: "rival", act: s.act, tier: s.rival ? "elite" : "common", enemies: [] }, true);
    if (n) log(s, `${n.name} answers the call.`, "bad");
    return;
  }
  if (allies(s).length >= s.maxUnits) return;
  const b = BEASTS[beastId];
  s.units.push({
    uid: s.nextUid++, side: "player", defId: beastId, name: b.name, element: b.element, stage: b.stage,
    atk: b.atk, maxHp: b.hp, hp: b.hp, def: b.def, block: 0, keywords: [...b.keywords], mode: "attack",
    ascension: 0, fedThisTurn: 0, modeSet: false, infusion: null, summonedThisTurn: true, acted: false, extraAttack: false, tempAtk: 0,
    statuses: {}, decoyUsed: false, nineLivesUsed: false, firstHitDone: false,
  });
  log(s, `${b.name} answers the call.`, "good");
}

/** Fires a beast's ability if it has one with this trigger. `target` is the beast it struck or calmed. */
export function trigger(s: BattleState, u: Unit, when: Ability["when"], target?: Unit) {
  const ab = beastAbility(u.defId);
  if (ab?.when === when && !s.outcome) runAbility(s, u, ab, target);
}

/**
 * Runs a beast's ability for whichever side it is on. Damage uses the beast's element. Card effects
 * (draw, Qi, recall) work for you, and for a rival Keeper as their own draw and Qi.
 */
export function runAbility(s: BattleState, u: Unit, ab: Ability, target?: Unit) {
  const mine = u.side === "player";
  const side = () => s.units.filter((x) => x.side === u.side);
  const foes = () => s.units.filter((x) => x.side !== u.side);
  const strongest = () => [...foes()].sort((a, b) => b.atk - a.atk || b.hp - a.hp)[0];
  const weakest = () => [...foes()].sort((a, b) => a.hp - b.hp)[0];
  const rng = rngOf(s);
  log(s, `${u.name} — ${ab.text}`, mine ? "good" : "bad");
  for (const e of ab.effects) {
    if (s.turn === "over") return;
    switch (e.kind) {
      case "hit-weakest": { const t = weakest(); if (t) damage(s, t, e.amount, u.element, null); break; }
      case "hit-strongest": { const t = strongest(); if (t) damage(s, t, e.amount, u.element, null); break; }
      case "hit-all": for (const t of foes()) if (unit(s, t.uid)) damage(s, t, e.amount, u.element, null); break;
      case "splash": for (const t of foes()) if (t.uid !== target?.uid && unit(s, t.uid)) damage(s, t, e.amount, u.element, null); break;
      case "volley":
        for (let i = 0; i < e.amount; i++) {
          const list = foes();
          if (!list.length) break;
          damage(s, rng.pick(list), 1, null, null);
        }
        break;
      case "execute": {
        const t = weakest();
        if (t && t.hp <= e.amount && !t.isBoss) {
          log(s, `${u.name} finishes ${t.name}.`, mine ? "good" : "bad");
          t.hp = 0;
          remove(s, t);
        }
        break;
      }
      case "hit-keeper":
        if (mine) {
          if (s.rival) damageRival(s, e.amount);
          else { const t = strongest(); if (t) damage(s, t, e.amount, u.element, null); }
        } else damageKeeper(s, e.amount, null);
        break;
      case "draw":
        if (mine) {
          if (s.turn === "player") drawCards(s, e.amount);
          else s.inkDraw += e.amount; // a beast that falls on the enemy turn: you draw next turn
        } else if (s.rival) for (let i = 0; i < e.amount && s.rival.deck.length; i++) s.rival.hand.push(s.rival.deck.pop()!);
        break;
      case "draw-beast":
        if (mine) for (let i = 0; i < e.amount; i++) {
          const idx = s.draw.findIndex((c) => cardDef(c.id).kind === "beast");
          if (idx < 0) break;
          s.hand.push(...s.draw.splice(idx, 1));
        }
        break;
      case "qi":
      case "qi-element":
        if (mine) {
          if (e.kind === "qi") s.qi.wild += e.amount;
          else s.qi[u.element] += e.amount;
        } else if (s.rival) s.rival.qi += e.amount;
        break;
      case "block-allies": for (const a of side()) a.block += e.amount; break;
      case "heal-allies": for (const a of side()) heal(a, e.amount); break;
      case "shield-weakest": { const a = [...side()].sort((x, y) => x.hp / x.maxHp - y.hp / y.maxHp)[0]; if (a) a.block += e.amount; break; }
      case "fortify": u.block += e.amount; break;
      case "mend-self": heal(u, e.amount); break;
      case "grow": u.atk += e.amount; break;
      case "guard-self": u.mode = "guard"; break;
      case "cleanse": for (const a of side()) for (const k of ["burn", "poison", "soak", "stun", "root"] as const) delete a.statuses[k]; break;
      case "ready": for (const a of side()) a.summonedThisTurn = false; break;
      case "keeper-block":
        if (mine) s.keeperBlock += e.amount;
        else for (const a of side()) a.block += Math.ceil(e.amount / 2);
        break;
      case "heal-keeper":
        if (mine) s.keeperHp = Math.min(s.keeperMaxHp, s.keeperHp + e.amount);
        else if (s.rival) s.rival.hp = Math.min(s.rival.maxHp, s.rival.hp + e.amount);
        else for (const a of side()) heal(a, e.amount);
        break;
      case "status-strongest": { const t = strongest(); if (t) addStatus(t, e.status, e.amount); break; }
      case "status-all": for (const t of foes()) addStatus(t, e.status, e.amount); break;
      case "status-target": if (target && unit(s, target.uid)) addStatus(target, e.status, e.amount); break;
      case "weaken": { const t = strongest(); if (t) t.atk = Math.max(1, t.atk - e.amount); break; }
      case "weaken-all": for (const t of foes()) t.atk = Math.max(1, t.atk - e.amount); break;
      case "weaken-target": if (target && unit(s, target.uid)) target.atk = Math.max(1, target.atk - e.amount); break;
      case "rally": for (const a of side()) if (a.uid !== u.uid) a.atk += e.amount; break;
      case "recall":
        if (mine) for (let i = 0; i < e.amount; i++) {
          const idx = s.discard.findIndex((c) => cardDef(c.id).kind === "technique");
          if (idx < 0) break;
          s.hand.push(...s.discard.splice(idx, 1));
        }
        break;
      case "feed-ally": {
        const others = side().filter((a) => a.uid !== u.uid);
        if (mine) {
          const a = others.filter((x) => !growthBlocker(s, x)).sort((x, y) => y.stage - x.stage || y.ascension - x.ascension)[0];
          if (a) gainAscension(s, a, e.amount);
        } else for (const a of others) a.atk += 1;
        break;
      }
      case "call": for (let i = 0; i < e.amount; i++) summonToken(s, e.beast, u.side); break;
    }
  }
  checkOutcome(s);
}

/** Discard a card from your hand for 1 wild Qi, once per turn (Main phase). */
export function offerCard(s: BattleState, cardUid: number): string | null {
  if (s.turn !== "player") return "It isn't your turn.";
  if (s.phase !== "main") return "Offer cards in your Main phase.";
  if (s.offeredThisTurn) return "You can offer only one card a turn.";
  const idx = s.hand.findIndex((c) => c.uid === cardUid);
  if (idx < 0) return "That card isn't in your hand.";
  const [card] = s.hand.splice(idx, 1);
  s.discard.push(card);
  s.offeredThisTurn = true;
  s.qi.wild += 1;
  log(s, `You offer ${cardDef(card.id).name} to the incense (+1 Qi).`, "info");
  return null;
}

/** Applies effects from a technique, snare or spirit. `target.uid` is the chosen beast. */
export function applyEffects(s: BattleState, effects: Effect[], target: PlayTarget, sourceElement?: Element) {
  const t = target.uid !== undefined ? unit(s, target.uid) : undefined;
  for (const e of effects) {
    switch (e.kind) {
      case "damage":
        if (t) damage(s, t, e.amount, e.element ?? sourceElement ?? null, null);
        break;
      case "damage-all":
        for (const x of enemies(s)) damage(s, x, e.amount, e.element ?? sourceElement ?? null, null);
        break;
      case "block":
        if (t) t.block += e.amount;
        break;
      case "block-all":
        for (const x of allies(s)) x.block += e.amount;
        break;
      case "heal":
        if (t) heal(t, e.amount);
        break;
      case "heal-all":
        for (const x of allies(s)) heal(x, e.amount);
        break;
      case "atk":
        if (t) t.tempAtk += e.amount;
        break;
      case "atk-all":
        for (const x of allies(s)) x.tempAtk += e.amount;
        break;
      case "infuse": {
        const el = e.element === "choose" ? target.element : e.element;
        if (t && el && t.side === "player") {
          t.infusion = el;
          log(s, `${t.name} is infused with ${ELEMENT_NAME[el]}.`, "info");
        }
        break;
      }
      case "status":
        if (t) addStatus(t, e.status, e.amount);
        break;
      case "draw":
        drawCards(s, e.amount);
        break;
      case "qi":
        s.qi.wild += e.amount;
        break;
      case "lose-hp":
        s.keeperHp -= e.amount;
        break;
      case "ascend":
        if (e.amount && t && t.side === "player") gainAscension(s, t, e.amount);
        else if (e.amount && !t && target.uid === undefined) for (const x of allies(s)) gainAscension(s, x, e.amount);
        break;
      case "skip-enemy-attacks":
        s.skipEnemyAttacks = true;
        log(s, "A white dove circles: no attacks this round.", "good");
        break;
      case "cancel-attack":
      case "reflect":
        break; // handled by snares
    }
  }
}

function addStatus(u: Unit, st: Status, n: number) {
  u.statuses[st] = (u.statuses[st] ?? 0) + n;
}

function heal(u: Unit, n: number) {
  u.hp = Math.min(u.maxHp, u.hp + n);
}

/** Can this beast attack right now? Returns a reason if not. */
export function attackBlocker(s: BattleState, u: Unit): string | null {
  if (s.turn !== "player") return "It isn't your turn.";
  if (u.side !== "player") return "That's not your beast.";
  if (u.mode !== "attack") return "Beasts in Guard mode can't attack.";
  if (u.summonedThisTurn && !u.keywords.includes("haste")) return "It was just summoned (no Haste).";
  if (u.acted && !u.extraAttack) return "It has already attacked this turn.";
  if (u.statuses.stun) return "It is Stunned.";
  if (u.statuses.root) return "It is Rooted.";
  return null;
}

/** The uid used for the rival Keeper as an attack target. */
export const RIVAL_KEEPER = -1;

/** Can your beasts attack the rival Keeper directly? Not while any of their beasts is in Guard mode. */
export function directAttackBlocker(s: BattleState): string | null {
  if (!s.rival) return "Wild beasts have no Keeper to attack.";
  if (enemies(s).some((e) => e.mode === "guard")) return "A beast in Guard mode protects their Keeper.";
  return null;
}

/** Declaring an attack in the Main phase moves the turn into the Battle phase. */
export function beastAttack(s: BattleState, attackerUid: number, targetUid: number): string | null {
  const a = unit(s, attackerUid);
  if (!a) return "No such beast.";
  const why = attackBlocker(s, a);
  if (why) return why;
  if (targetUid === RIVAL_KEEPER && !a.keywords.includes("breath")) {
    const no = directAttackBlocker(s);
    if (no) return no;
    s.phase = "battle";
    if (a.acted) a.extraAttack = false;
    a.acted = true;
    const n = effectiveAtk(s, a);
    log(s, `${a.name} attacks ${s.rival!.name} directly for ${n}!`, "good");
    damageRival(s, n);
    checkOutcome(s);
    return null;
  }
  const targets = a.keywords.includes("breath") ? enemies(s) : [unit(s, targetUid)].filter((x): x is Unit => !!x && x.side === "enemy");
  if (!targets.length) return "Choose an enemy beast.";
  s.phase = "battle";
  if (a.acted) a.extraAttack = false;
  a.acted = true;
  for (const t of targets) {
    if (!unit(s, t.uid)) continue;
    log(s, `${a.name} attacks ${t.name}.`, "good");
    strike(s, a, t, true);
    if (!unit(s, a.uid)) break;
  }
  checkOutcome(s);
  return null;
}

/** Sets a beast's mode in your Main phase, once per turn. Changing mode doesn't use up its attack. */
export function setMode(s: BattleState, uid: number, mode: "attack" | "guard"): string | null {
  const u = unit(s, uid);
  if (!u || u.side !== "player") return "No such beast.";
  if (s.turn !== "player") return "It isn't your turn.";
  if (u.mode === mode) return null;
  if (s.phase !== "main") return "Modes are set in your Main phase.";
  if (u.modeSet) return "It has already changed mode this turn.";
  if (u.acted) return "It has already attacked this turn.";
  u.mode = mode;
  u.modeSet = true;
  log(s, `${u.name} switches to ${mode === "guard" ? "Guard" : "Attack"} mode.`, "info");
  return null;
}

/** Qi needed to evolve from this stage (an Element Shard of its infusion takes 1 off). */
export function ascensionNeeded(s: BattleState, u: Unit): number {
  const base = u.stage === 1 ? RULES.kitToAdept : RULES.adeptToSovereign;
  const shard = u.infusion && s.talismans.includes(`shard-${u.infusion}`) ? 1 : 0;
  return Math.max(1, base - shard);
}

/** Why this beast can't grow any further this fight, or null. Ignores Qi and phase. */
export function growthBlocker(s: BattleState, u: Unit): string | null {
  const b = BEASTS[u.defId];
  if (u.side !== "player") return "Not your beast.";
  if (u.stage === 3) return "It is already a Sovereign.";
  if (!LINES[b.line]?.[u.stage]) return "It can't evolve any further.";
  if (u.stage === 2 && b.kind === "zodiac" && !s.seals.includes(b.animal!)) return `Needs the Zodiac Seal of the ${b.animal![0].toUpperCase()}${b.animal!.slice(1)} to become a Sovereign.`;
  return null;
}

/** Why you can't feed this beast right now, or null. */
export function feedBlocker(s: BattleState, u: Unit, kind?: Element | "wild"): string | null {
  if (s.turn !== "player") return "It isn't your turn.";
  if (s.phase !== "main") return "Feed Qi in your Main phase.";
  const g = growthBlocker(s, u);
  if (g) return g;
  if (u.fedThisTurn >= RULES.feedPerTurn) return `A beast can take only ${RULES.feedPerTurn} Qi a turn.`;
  if (kind ? s.qi[kind] < 1 : totalQi(s) < 1) return "No Qi left to feed.";
  return null;
}

/**
 * Feeds one of your beasts 1 Qi toward evolving. Feeding element Qi also infuses it with that
 * element, so it evolves into that element's line; wild Qi keeps its current path.
 */
export function feed(s: BattleState, uid: number, kind: Element | "wild"): string | null {
  const u = unit(s, uid);
  if (!u || u.side !== "player") return "No such beast.";
  const why = feedBlocker(s, u, kind);
  if (why) return why;
  s.qi[kind] -= 1;
  u.fedThisTurn += 1;
  if (kind !== "wild" && BEASTS[u.defId].kind === "zodiac" && u.infusion !== kind) {
    u.infusion = kind;
    log(s, `${u.name} drinks ${ELEMENT_NAME[kind]} Qi; it will evolve along the ${ELEMENT_NAME[kind]} path.`, "info");
  } else log(s, `${u.name} is fed 1 Qi.`, "info");
  gainAscension(s, u, 1);
  return null;
}

/** Adds fed Qi; evolves the beast when it has enough (and its Seal, for a Sovereign). */
export function gainAscension(s: BattleState, u: Unit, n: number) {
  if (growthBlocker(s, u)) return;
  const need = ascensionNeeded(s, u);
  u.ascension = Math.min(need, u.ascension + n);
  if (u.ascension < need) return;
  if (u.stage === 2) log(s, `${u.name} passes the Trial of the Hour!`, "good");
  evolve(s, u);
}

/** Evolves a player beast one stage, into the line of its infused element. */
export function evolve(s: BattleState, u: Unit) {
  const b = BEASTS[u.defId];
  let lineId = b.line;
  if (b.kind === "zodiac" && u.infusion) lineId = ANIMALS[b.animal!].lines[u.infusion];
  const nextId = LINES[lineId]?.[u.stage];
  if (!nextId) return;
  const n = BEASTS[nextId];
  const from = u.name;
  u.defId = nextId;
  u.name = n.name;
  u.element = n.element;
  u.stage = n.stage;
  u.atk = n.atk;
  u.maxHp = n.hp;
  u.hp = n.hp;
  u.def = n.def;
  u.keywords = [...n.keywords];
  u.ascension = 0;
  u.infusion = null;
  if (u.keywords.includes("pounce")) u.extraAttack = true;
  if (u.keywords.includes("mimic")) {
    const best = Math.max(0, ...enemies(s).map((e) => e.atk));
    if (best > u.atk) u.atk = best;
  }
  const stageName = n.stage === 3 ? "Sovereign" : n.stage === 2 ? (n.kind === "zodiac" ? "Adept" : "Elder") : "Kit";
  log(s, `${from} evolves into ${n.name}${n.epithet ? `, ${n.epithet}` : ""}! (${stageName}, ${ELEMENT_NAME[n.element]})`, "evolve");
  s.fx.push({ kind: "evolve", uid: u.uid, text: n.name });
  trigger(s, u, "arrival");
}

// ------------------------------------------------------------------ combat core

/** An attack from one beast to another, with the counterattack. */
function strike(s: BattleState, a: Unit, t: Unit, isPlayerAttack: boolean) {
  let dmg = effectiveAtk(s, a) * elementMult(a.element, t.element);
  if (a.element === "metal" && !a.firstHitDone) dmg *= 2;
  a.firstHitDone = true;
  dmg = Math.round(dmg);
  const firstStrike = a.keywords.includes("dawn");
  const guarding = t.mode === "guard";
  const soak = t.hp + t.block + (guarding ? Math.min(t.def + (t.keywords.includes("ward") ? 2 : 0), Math.floor(dmg / 2)) : 0);
  damage(s, t, dmg, a.element, a);
  const targetAlive = !!unit(s, t.uid);
  if (targetAlive) onHit(s, a, t);
  // Breaking a guard: the damage left over after calming a guarding beast hits its Keeper.
  if (!targetAlive && guarding && isPlayerAttack && s.rival && dmg > soak) {
    log(s, `${a.name} breaks the guard: ${dmg - soak} carries through to ${s.rival.name}!`, "good");
    damageRival(s, dmg - soak);
  }
  if (unit(s, a.uid)) trigger(s, a, targetAlive ? "strike" : "calm", t);
  if (!targetAlive && unit(s, a.uid) && beastAbility(a.defId)?.when === "strike") trigger(s, a, "strike", t);
  // Counterattack: the defender strikes back for half its ATK if it is in Attack mode and able.
  // Dawn (first strike) only matters when the target survives: then it still counters.
  void firstStrike;
  const canCounter = targetAlive && t.mode === "attack" && !t.statuses.stun;
  if (canCounter && unit(s, a.uid)) {
    const back = Math.round(Math.ceil(effectiveAtk(s, t) * RULES.counterFraction) * elementMult(t.element, a.element));
    if (back > 0) damage(s, a, back, t.element, t);
  }
  void isPlayerAttack;
}

function onHit(s: BattleState, a: Unit, t: Unit) {
  if (a.keywords.includes("venom")) addStatus(t, "poison", 2);
  if (a.element === "fire") addStatus(t, "burn", 1);
  if (a.element === "water") addStatus(t, "soak", 1);
}

/** Deals damage to a unit, through block, Guard DEF, Decoy and Nine Lives. */
export function damage(s: BattleState, t: Unit, raw: number, element: Element | null, source: Unit | null) {
  let n = Math.max(0, Math.round(raw * (element && !source ? elementMult(element, t.element) : 1)));
  if (t.keywords.includes("decoy") && !t.decoyUsed && source) {
    t.decoyUsed = true;
    log(s, `${t.name}'s decoy takes the hit.`, "info");
    return;
  }
  // Guard mode: DEF soaks up damage, but never more than half of a hit.
  if (t.mode === "guard") n -= Math.min(t.def + (t.keywords.includes("ward") ? 2 : 0), Math.floor(n / 2));
  const absorbed = Math.min(t.block, n);
  t.block -= absorbed;
  n -= absorbed;
  if (n <= 0) return;
  t.hp -= n;
  s.fx.push({ kind: "hit", uid: t.uid, text: `-${n}` });
  if (t.hp <= 0 && t.keywords.includes("ninelives") && !t.nineLivesUsed) {
    t.nineLivesUsed = true;
    t.hp = 1;
    log(s, `${t.name} lands on its feet (Nine Lives).`, "good");
    return;
  }
  if (t.isBoss && t.bossPhase === 1 && t.hp <= t.maxHp / 2 && t.bossNext) {
    bossEvolve(s, t);
    return;
  }
  if (t.hp <= 0) remove(s, t);
}

function bossEvolve(s: BattleState, t: Unit) {
  const n = BEASTS[t.bossNext!];
  const from = t.name;
  const sc = s.rival
    ? { hp: ENEMY_SCALE.champion.hp * (s.act === 2 ? ENEMY_SCALE.rivalAct2.hp : 1), atk: ENEMY_SCALE.champion.atk + (s.act === 2 ? ENEMY_SCALE.rivalAct2.atk : 0) }
    : { hp: ENEMY_SCALE.bossPhase2Hp * (s.act === 2 ? ENEMY_SCALE.act2.hp : 1), atk: ENEMY_SCALE.boss.atk + (s.act === 2 ? ENEMY_SCALE.act2.atk : 0) };
  const hp = Math.round(n.hp * sc.hp);
  Object.assign(t, {
    defId: n.id, name: n.name, element: n.element, stage: n.stage, atk: n.atk + sc.atk, maxHp: hp, hp, def: n.def,
    keywords: [...n.keywords], bossPhase: 2, patternIndex: 0, statuses: {},
  });
  if (t.phase2?.length) t.pattern = t.phase2;
  log(s, `${from} ascends into ${n.name}${n.epithet ? `, ${n.epithet}` : ""}!`, "evolve");
  s.fx.push({ kind: "evolve", uid: t.uid, text: n.name });
  trigger(s, t, "arrival");
}

function damageRival(s: BattleState, n: number) {
  if (!s.rival || n <= 0) return;
  s.rival.hp -= n;
  s.fx.push({ kind: "hit", uid: RIVAL_KEEPER, text: `-${n}` });
}

function remove(s: BattleState, t: Unit) {
  s.units = s.units.filter((u) => u.uid !== t.uid);
  if (t.side === "enemy") {
    s.calmed.push({ defId: t.defId, recruitable: !!t.recruitable });
    log(s, `${t.name} is calmed.`, "good");
    s.fx.push({ kind: "calm", uid: t.uid });
    trigger(s, t, "parting");
  } else {
    log(s, `${t.name} is exhausted and leaves the field.`, "bad");
    trigger(s, t, "parting");
    // Evolution resets after it leaves: the card goes back as it was printed.
    if (t.cardUid !== undefined && t.cardId) {
      const card = { uid: t.cardUid, id: t.cardId };
      if (s.talismans.includes("lantern-of-return") && !s.lanternUsed) {
        s.lanternUsed = true;
        s.hand.push(card);
        log(s, "The Lantern of Return brings it back to your hand.", "good");
      } else s.discard.push(card);
    }
  }
}

function damageKeeper(s: BattleState, raw: number, source: Unit | null) {
  let n = raw;
  if (s.talismans.includes("peach-wood-charm")) n = Math.max(0, n - 1);
  if (source && s.talismans.includes("bronze-mirror") && !s.mirrorUsed) {
    s.mirrorUsed = true;
    log(s, "The Bronze Mirror reflects the attack!", "good");
    damage(s, source, n, null, null);
    return;
  }
  const absorbed = Math.min(s.keeperBlock, n);
  s.keeperBlock -= absorbed;
  n -= absorbed;
  s.keeperHp -= n;
  if (n > 0) s.fx.push({ kind: "hit", uid: 0, text: `-${n}` });
}

/** A function call hides the narrowing TypeScript would otherwise keep across mutations. */
const isOver = (s: BattleState) => s.turn === "over";

export function checkOutcome(s: BattleState) {
  if (s.turn === "over") return;
  if (s.keeperHp <= 0) {
    s.keeperHp = 0;
    s.turn = "over";
    s.outcome = "lost";
    log(s, "Your Keeper falls.", "bad");
  } else if (s.rival) {
    if (s.rival.hp <= 0) {
      s.rival.hp = 0;
      s.turn = "over";
      s.outcome = "won";
      log(s, `${s.rival.name} yields. The duel is yours.`, "good");
    }
  } else if (!enemies(s).length) {
    s.turn = "over";
    s.outcome = "won";
    log(s, "Every wild beast is calmed.", "good");
  }
}

// ------------------------------------------------------------------ end of turn, enemy turn

export function endTurn(s: BattleState): string | null {
  if (s.turn !== "player") return "It isn't your turn.";
  if (!s.keepHand) {
    s.discard.push(...s.hand);
    s.hand = [];
  }
  for (const u of allies(s)) u.extraAttack = false;
  s.turn = "enemy";
  enemyTurn(s);
  if (isOver(s)) return null;
  endRound(s);
  if (isOver(s)) return null;
  startPlayerTurn(s);
  return null;
}

function enemyTurn(s: BattleState) {
  // Block enemies gained on their last turn protected them through yours; it fades now.
  for (const e of enemies(s)) e.block = 0;
  for (const e of [...enemies(s)]) if (unit(s, e.uid)) trigger(s, e, "turn");
  if (isOver(s)) return;
  for (const e of [...enemies(s)]) {
    if (!unit(s, e.uid) || isOver(s)) continue;
    const intent = e.intent;
    e.patternIndex = (e.patternIndex ?? 0) + 1;
    if (!intent) continue;
    if (e.statuses.stun) {
      e.statuses.stun -= 1;
      log(s, `${e.name} is Stunned and loses its turn.`, "good");
      continue;
    }
    const attacking = intent.kind === "attack" || intent.kind === "attack-all";
    if (attacking && (e.statuses.root || s.skipEnemyAttacks)) {
      if (e.statuses.root) e.statuses.root -= 1; // Root is used up when it stops an attack
      log(s, `${e.name} can't attack this turn.`, "good");
      if (intent.charged) delete e.statuses.charged;
      continue;
    }
    switch (intent.kind) {
      case "attack":
        for (let i = 0; i < intent.times && unit(s, e.uid) && !isOver(s); i++) enemyAttack(s, e, intent.amount, intent.target ?? 0);
        if (intent.charged) delete e.statuses.charged;
        break;
      case "attack-all": {
        const targets = allies(s);
        if (!targets.length) damageKeeper(s, intent.amount, e);
        else for (const t of targets) if (unit(s, e.uid)) strikeFlat(s, e, t, intent.amount);
        if (intent.charged) delete e.statuses.charged;
        log(s, `${e.name} attacks everything!`, "bad");
        break;
      }
      case "guard":
        if (s.rival) break; // a rival's beast in Guard mode: nothing to do on its turn
        e.block += intent.amount;
        log(s, `${e.name} braces (+${intent.amount} block).`, "info");
        break;
      case "buff":
        for (const x of enemies(s)) x.atk += intent.amount;
        log(s, `${e.name} rallies the pack (+${intent.amount} ATK).`, "bad");
        break;
      case "heal":
        for (const x of enemies(s)) heal(x, intent.amount);
        log(s, `${e.name} heals its side.`, "bad");
        break;
      case "charge":
        e.statuses.charged = 1;
        log(s, `${e.name} gathers its strength…`, "bad");
        break;
      case "summon": {
        const enc = { id: "summon", act: s.act, tier: "common" as const, enemies: [] };
        const n = addEnemy(s, intent.beast!, enc);
        if (n) {
          n.intent = undefined;
          log(s, `${e.name} calls ${n.name}.`, "bad");
          springSnares(s, "enemy-summon", n);
          if (unit(s, n.uid)) trigger(s, n, "arrival");
        }
        break;
      }
    }
    checkOutcome(s);
  }
  if (isOver(s)) return;
  if (s.rival) rivalMain(s);
  if (isOver(s)) return;
  for (const sn of [...s.snares]) {
    const def = cardDef(sn.card.id);
    if (def.trigger !== "enemy-round-end" || !enemies(s).length) continue;
    const strongest = [...enemies(s)].sort((x, y) => y.atk - x.atk)[0];
    triggerSnare(s, sn, strongest);
  }
}

// ------------------------------------------------------------------ rival Keepers

/** What a rival's beast will do on their next turn, decided at the start of yours (shown as an arrow). */
function rivalIntent(s: BattleState, e: Unit): Intent {
  if (e.mode === "guard") return { kind: "guard", amount: 0, times: 1 };
  const amount = Math.max(1, effectiveAtk(s, e));
  const mine = allies(s);
  const guards = mine.filter((u) => u.mode === "guard");
  // Calm a beast it can finish off, the most dangerous first; otherwise go for the Keeper.
  const killable = mine
    .filter((u) => Math.round(amount * elementMult(e.element, u.element)) - (u.mode === "guard" ? u.def : 0) >= u.hp + u.block)
    .sort((x, y) => y.atk - x.atk)[0];
  let target = killable ? killable.uid : 0;
  if (!killable && guards.length) target = [...guards].sort((x, y) => x.hp - y.hp)[0].uid;
  return { kind: "attack", amount, times: 1, target };
}

/** The rival's Main phase, after its attacks: draw, refill Qi, summon, play techniques, set modes. */
function rivalMain(s: BattleState) {
  const r = s.rival!;
  if (r.deck.length) r.hand.push(r.deck.pop()!);
  r.qi = Math.min(r.maxQi, s.round + 1);
  const enc: EncounterDef = { id: "rival", act: s.act, tier: "elite", enemies: [] };
  // Summon the strongest beasts it can afford.
  const beasts = () => r.hand.filter((c) => c.startsWith("beast:")).sort((a, b) => rivalBeastCost(b.slice(6)) - rivalBeastCost(a.slice(6)));
  for (const c of beasts()) {
    const id = c.slice(6);
    if (rivalBeastCost(id) > r.qi || enemies(s).length >= RULES.maxEnemies) continue;
    r.qi -= rivalBeastCost(id);
    r.hand.splice(r.hand.indexOf(c), 1);
    const u = addEnemy(s, id, enc, true);
    if (u) {
      log(s, `${r.name} summons ${u.name}.`, "bad");
      springSnares(s, "enemy-summon", u);
      if (unit(s, u.uid)) trigger(s, u, "arrival");
      if (isOver(s)) return;
    }
  }
  // Techniques, when they would help.
  for (const c of [...r.hand]) {
    const t = RIVAL_TECHNIQUES[c];
    if (!t || t.cost > r.qi) continue;
    const foes = enemies(s);
    const hurt = foes.reduce((n, u) => n + (u.maxHp - u.hp), 0);
    const useful =
      t.effect === "rally" ? foes.length >= 2 :
      t.effect === "mend" ? hurt >= 6 :
      t.effect === "brace" ? foes.length >= 1 && allies(s).some((u) => u.mode === "attack") :
      true;
    if (!useful) continue;
    r.qi -= t.cost;
    r.hand.splice(r.hand.indexOf(c), 1);
    r.discard.push(c);
    log(s, `${r.name} plays ${t.name}.`, "bad");
    if (t.effect === "rally") for (const u of foes) u.atk += t.amount;
    if (t.effect === "mend") for (const u of foes) heal(u, t.amount);
    if (t.effect === "brace") for (const u of foes) u.block += t.amount;
    if (t.effect === "spear") {
      const victim = [...allies(s)].sort((x, y) => x.hp - y.hp)[0];
      if (victim) damage(s, victim, t.amount, null, null);
      else damageKeeper(s, t.amount, null);
      checkOutcome(s);
      if (isOver(s)) return;
    }
  }
  // Modes: guard the Keeper when your beasts threaten it; hurt beasts hide behind their DEF.
  const threat = allies(s).filter((u) => u.mode === "attack" && !u.statuses.stun).reduce((n, u) => n + effectiveAtk(s, u), 0);
  const foes = [...enemies(s)].sort((x, y) => y.hp + y.def * 2 - (x.hp + x.def * 2));
  const guardsWanted = threat === 0 ? 0 : threat * 2 >= r.hp ? 2 : threat * 4 >= r.hp ? 1 : 0;
  foes.forEach((u, i) => {
    const mode = i < guardsWanted && foes.length > i ? "guard" : u.hp <= u.maxHp * 0.3 && !u.isBoss ? "guard" : "attack";
    if (u.mode !== mode) {
      u.mode = mode;
      log(s, `${r.name} sets ${u.name} to ${mode === "guard" ? "Guard" : "Attack"} mode.`, "info");
    }
  });
}

/**
 * Who actually takes a single-target enemy attack aimed at `targetUid` (0 = your Keeper): while any
 * of your beasts is in Guard mode, nothing gets past it, so the sturdiest guard steps in.
 */
export function interceptor(s: BattleState, targetUid: number): number {
  const guards = allies(s).filter((u) => u.mode === "guard");
  const target = targetUid ? unit(s, targetUid) : undefined;
  if (!guards.length || (target && target.mode === "guard")) return target ? target.uid : 0;
  return [...guards].sort((x, y) => y.def + y.hp - (x.def + x.hp))[0].uid;
}

/** Single-target enemy attack. Guard-mode beasts intercept it (taunt); snares may spring. */
function enemyAttack(s: BattleState, e: Unit, amount: number, targetUid: number) {
  const hitUid = interceptor(s, targetUid);
  let target: Unit | null = hitUid ? unit(s, hitUid) ?? null : null;
  if (target && hitUid !== targetUid) log(s, `${target.name} steps in to guard.`, "info");
  // Snares
  const snare = s.snares.find((sn) => cardDef(sn.card.id).trigger === "enemy-attack");
  if (snare) {
    const effects = cardDef(snare.card.id).effect ?? [];
    triggerSnare(s, snare, e);
    if (effects.some((x) => x.kind === "cancel-attack")) return;
    if (effects.some((x) => x.kind === "reflect")) {
      damage(s, e, amount, e.element, null);
      return;
    }
    if (!unit(s, e.uid)) return;
  }
  if (!target) {
    damageKeeper(s, amount, e);
    log(s, `${e.name} attacks you for ${amount}.`, "bad");
    checkOutcome(s);
    if (unit(s, e.uid)) trigger(s, e, "strike");
  } else {
    strikeFlat(s, e, target, amount);
  }
}

/** An enemy hit of a set amount on a player beast, with element and counter. */
function strikeFlat(s: BattleState, e: Unit, t: Unit, amount: number) {
  const dmg = Math.round(amount * elementMult(e.element, t.element));
  log(s, `${e.name} attacks ${t.name}.`, "bad");
  damage(s, t, dmg, e.element, e);
  const alive = !!unit(s, t.uid);
  if (alive) onHit(s, e, t);
  if (alive && t.mode === "attack" && !t.statuses.stun && unit(s, e.uid)) {
    const back = Math.round(Math.ceil(effectiveAtk(s, t) * RULES.counterFraction) * elementMult(t.element, e.element));
    if (back > 0) damage(s, e, back, t.element, t);
  }
  if (unit(s, e.uid)) trigger(s, e, alive ? "strike" : "calm", t);
  if (!alive && unit(s, e.uid) && beastAbility(e.defId)?.when === "strike") trigger(s, e, "strike", t);
}

function springSnares(s: BattleState, trigger: "enemy-summon", subject: Unit) {
  const sn = s.snares.find((x) => cardDef(x.card.id).trigger === trigger);
  if (sn) triggerSnare(s, sn, subject);
}

function triggerSnare(s: BattleState, sn: BattleState["snares"][number], subject: Unit) {
  const def = cardDef(sn.card.id);
  s.snares = s.snares.filter((x) => x !== sn);
  s.discard.push(sn.card);
  log(s, `Snare! ${def.name} springs.`, "good");
  s.fx.push({ kind: "snare", text: def.name });
  const effects = (def.effect ?? []).filter((x) => x.kind !== "cancel-attack" && x.kind !== "reflect");
  for (const ef of effects) {
    if (ef.kind === "draw") s.inkDraw = (s.inkDraw ?? 0) + ef.amount;
    else applyEffects(s, [ef], { uid: subject.uid });
  }
}

function endRound(s: BattleState) {
  // Status damage and per-round traits, both sides.
  for (const u of [...s.units]) {
    if (!unit(s, u.uid)) continue;
    const burn = u.statuses.burn ?? 0;
    const poison = u.statuses.poison ?? 0;
    if (burn) {
      damage(s, u, burn, null, null);
      u.statuses.burn = burn - 1;
    }
    if (unit(s, u.uid) && poison) {
      damage(s, u, poison, null, null);
      u.statuses.poison = poison - 1;
    }
    if (!unit(s, u.uid)) continue;
    if (u.statuses.soak) u.statuses.soak -= 1;
    if (u.side === "player" && u.statuses.root) u.statuses.root -= 1;
    if (u.side === "player" && u.statuses.stun) u.statuses.stun -= 1;
    u.decoyUsed = false;
    if (u.element === "wood") heal(u, 1);
    if (u.side === "enemy" && u.element === "earth") u.block += 1;
    if (u.side === "enemy" && u.keywords.includes("steadfast")) u.block += 2;
    if (u.keywords.includes("hearty")) heal(u, 1);
  }
  for (const g of allies(s).filter((u) => u.keywords.includes("hymn"))) {
    const hurt = allies(s).filter((u) => u.hp < u.maxHp).sort((x, y) => x.hp / x.maxHp - y.hp / y.maxHp)[0];
    if (hurt) heal(hurt, 2);
    void g;
  }
  checkOutcome(s);
}

// ------------------------------------------------------------------ queries for the UI and bots

/** Targets your beast could attack now (enemy uids, plus RIVAL_KEEPER when a direct attack is allowed). */
export function attackTargets(s: BattleState): number[] {
  const out = enemies(s).map((u) => u.uid);
  if (!directAttackBlocker(s)) out.push(RIVAL_KEEPER);
  return out;
}

export function legalTargets(s: BattleState, cardUid: number): number[] {
  const c = s.hand.find((x) => x.uid === cardUid);
  if (!c) return [];
  const def = cardDef(c.id);
  if (def.target === "enemy") return enemies(s).map((u) => u.uid);
  if (def.target === "ally") return allies(s).map((u) => u.uid);
  return [];
}
