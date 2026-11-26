// The battle engine. Pure rules: every function mutates the BattleState it is given and returns
// an error string when an action is not allowed (or null when it succeeded). All randomness goes
// through the seeded RNG in the state.

import {
  ANIMALS, BEASTS, CONTROLS, DEFAULT_PATTERN, ELEMENT_NAME, GENERATES, LINES, cardDef, type EncounterDef,
} from "../content.ts";
import { Rng } from "../rng.ts";
import type {
  Animal, BattleState, CardInstance, Cost, Effect, Element, Intent, Status, Unit,
} from "../types.ts";

export const RULES = {
  wildQiPerTurn: 2,
  handSize: 5,
  maxUnits: 4,
  snareSlots: 2,
  kitToAdept: 2,
  adeptToSovereign: 3,
  trialCost: 2,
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
}

export function createBattle(setup: BattleSetup): BattleState {
  const s: BattleState = {
    round: 0,
    turn: "player",
    field: setup.field ?? "wood",
    keeperHp: setup.keeperHp,
    keeperMaxHp: setup.keeperMaxHp,
    keeperBlock: 0,
    wildQi: RULES.wildQiPerTurn,
    qi: { wild: 0, wood: 0, fire: 0, earth: 0, metal: 0, water: 0 },
    wells: [],
    wellPlayedThisTurn: false,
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
  for (const id of enc.enemies) addEnemy(s, id, enc);
  log(s, `${enc.tier === "boss" ? "A Sovereign blocks the path!" : enc.tier === "elite" ? "A legendary beast appears." : "Wild beasts appear."} Field: ${ELEMENT_NAME[s.field]}.`, "info");
  startPlayerTurn(s);
  return s;
}

/** Enemy toughness by tier and act. Tuned with the bot simulator (npm run game:sim). */
export const ENEMY_SCALE = {
  common: { hp: 3.6, atk: 2 },
  elite: { hp: 5, atk: 3 },
  boss: { hp: 6, atk: 3 },
  act2: { hp: 1.35, atk: 2 },
  bossPhase2Hp: 5,
};

function scaleFor(enc: EncounterDef): { hp: number; atk: number } {
  const t = ENEMY_SCALE[enc.tier];
  const a2 = enc.act === 2;
  return { hp: t.hp * (a2 ? ENEMY_SCALE.act2.hp : 1), atk: t.atk + (a2 ? ENEMY_SCALE.act2.atk : 0) };
}

export function addEnemy(s: BattleState, beastId: string, enc: EncounterDef): Unit | null {
  if (s.units.filter((u) => u.side === "enemy").length >= s.maxUnits) return null;
  const b = BEASTS[beastId];
  if (!b) throw new Error(`unknown enemy ${beastId}`);
  const sc = scaleFor(enc);
  const hp = Math.round(b.hp * sc.hp);
  const u: Unit = {
    uid: s.nextUid++, side: "enemy", defId: beastId, name: b.name, element: b.element, stage: b.stage,
    atk: b.atk + sc.atk, maxHp: hp, hp, def: b.def, block: 0, keywords: [...b.keywords], mode: "attack",
    ascension: 0, infusion: null, summonedThisTurn: false, acted: false, extraAttack: false, tempAtk: 0,
    statuses: {}, decoyUsed: false, nineLivesUsed: false, firstHitDone: false,
    pattern: enc.pattern ?? DEFAULT_PATTERN, patternIndex: 0,
    isBoss: enc.tier === "boss", bossPhase: enc.boss ? 1 : undefined, bossNext: enc.boss?.next, phase2: enc.boss?.phase2,
    recruitable: enc.tier === "common" && b.stage === 1,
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
  s.wellPlayedThisTurn = false;
  s.skipEnemyAttacks = false;
  s.qi = { wild: s.wildQi + (s.round === 1 && s.talismans.includes("gourd-of-plenty") ? 1 : 0), wood: 0, fire: 0, earth: 0, metal: 0, water: 0 };
  for (const w of s.wells) s.qi[w] += 1;
  for (const u of allies(s)) {
    u.acted = false;
    u.summonedThisTurn = false;
    u.tempAtk = 0;
  }
  drawCards(s, RULES.handSize + s.inkDraw);
  s.inkDraw = 0;
  for (const e of enemies(s)) e.intent = makeIntent(s, e);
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

function summon(s: BattleState, beastId: string, card: CardInstance) {
  const b = BEASTS[beastId];
  const u: Unit = {
    uid: s.nextUid++, side: "player", defId: beastId, name: b.name, element: b.element, stage: b.stage,
    atk: b.atk, maxHp: b.hp, hp: b.hp, def: b.def, block: 0, keywords: [...b.keywords], mode: "attack",
    ascension: 0, infusion: null, summonedThisTurn: true, acted: false, extraAttack: false, tempAtk: 0,
    statuses: {}, decoyUsed: false, nineLivesUsed: false, firstHitDone: false, cardUid: card.uid, cardId: card.id,
  };
  if (u.keywords.includes("hearty")) u.block += 3;
  if (s.talismans.includes("keeper-warden")) u.block += 2; // the Warden's passive
  if (s.talismans.includes("red-thread")) for (const a of allies(s)) a.block += 1;
  s.units.push(u);
  log(s, `You summon ${u.name}.`, "good");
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
        if (t && t.side === "player") t.ascension += e.amount;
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
  if (u.acted && !u.extraAttack) return "It has already acted this turn.";
  if (u.statuses.stun) return "It is Stunned.";
  if (u.statuses.root) return "It is Rooted.";
  return null;
}

export function beastAttack(s: BattleState, attackerUid: number, targetUid: number): string | null {
  const a = unit(s, attackerUid);
  if (!a) return "No such beast.";
  const why = attackBlocker(s, a);
  if (why) return why;
  const targets = a.keywords.includes("breath") ? enemies(s) : [unit(s, targetUid)].filter((x): x is Unit => !!x && x.side === "enemy");
  if (!targets.length) return "Choose an enemy beast.";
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

export function setMode(s: BattleState, uid: number, mode: "attack" | "guard"): string | null {
  const u = unit(s, uid);
  if (!u || u.side !== "player") return "No such beast.";
  if (s.turn !== "player") return "It isn't your turn.";
  if (u.mode === mode) return null;
  if (u.acted) return "It has already acted this turn.";
  u.mode = mode;
  u.acted = true;
  log(s, `${u.name} switches to ${mode === "guard" ? "Guard" : "Attack"} mode.`, "info");
  return null;
}

/** Ready for the Trial of the Hour: an Adept with enough Ascension and its animal's Seal. */
export function trialReady(s: BattleState, u: Unit): "ready" | "need-ascension" | "need-seal" | "not-adept" {
  const b = BEASTS[u.defId];
  if (u.side !== "player" || u.stage !== 2 || b.kind !== "zodiac") return "not-adept";
  if (!s.seals.includes(b.animal!)) return "need-seal";
  if (u.ascension < ascensionNeeded(s, u)) return "need-ascension";
  return "ready";
}

export function trial(s: BattleState, uid: number): string | null {
  const u = unit(s, uid);
  if (!u) return "No such beast.";
  if (s.turn !== "player") return "It isn't your turn.";
  const r = trialReady(s, u);
  if (r === "need-seal") return `You need the Zodiac Seal of the ${BEASTS[u.defId].animal}.`;
  if (r === "need-ascension") return `It needs ${ascensionNeeded(s, u)} Ascension.`;
  if (r !== "ready") return "Only zodiac Adepts can take the Trial.";
  if (!pay(s, { generic: RULES.trialCost })) return `The Trial costs ${RULES.trialCost} Qi.`;
  evolve(s, u);
  return null;
}

export function ascensionNeeded(s: BattleState, u: Unit): number {
  const base = u.stage === 1 ? RULES.kitToAdept : RULES.adeptToSovereign;
  const shard = u.infusion && s.talismans.includes(`shard-${u.infusion}`) ? 1 : 0;
  return Math.max(1, base - shard);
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
}

// ------------------------------------------------------------------ combat core

/** An attack from one beast to another, with the counterattack. */
function strike(s: BattleState, a: Unit, t: Unit, isPlayerAttack: boolean) {
  let dmg = effectiveAtk(s, a) * elementMult(a.element, t.element);
  if (a.element === "metal" && !a.firstHitDone) dmg *= 2;
  a.firstHitDone = true;
  dmg = Math.round(dmg);
  const firstStrike = a.keywords.includes("dawn");
  damage(s, t, dmg, a.element, a);
  const targetAlive = !!unit(s, t.uid);
  if (targetAlive) onHit(s, a, t);
  // Counterattack: the defender strikes back for half its ATK if it is in Attack mode and able.
  // Dawn (first strike) only matters when the target survives: then it still counters.
  void firstStrike;
  const canCounter = targetAlive && t.mode === "attack" && !t.statuses.stun;
  if (canCounter && unit(s, a.uid)) {
    const back = Math.round(Math.ceil(effectiveAtk(s, t) * RULES.counterFraction) * elementMult(t.element, a.element));
    if (back > 0) damage(s, a, back, t.element, t);
  }
  if (!targetAlive && isPlayerAttack && unit(s, a.uid) && a.side === "player") {
    a.ascension += 1;
  }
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
  if (t.mode === "guard") n = Math.max(0, n - (t.def + (t.keywords.includes("ward") ? 2 : 0)));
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
  const hp = Math.round(n.hp * ENEMY_SCALE.bossPhase2Hp * (s.act === 2 ? ENEMY_SCALE.act2.hp : 1));
  Object.assign(t, {
    defId: n.id, name: n.name, element: n.element, stage: n.stage, atk: n.atk + ENEMY_SCALE.boss.atk + (s.act === 2 ? ENEMY_SCALE.act2.atk : 0), maxHp: hp, hp, def: n.def,
    keywords: [...n.keywords], bossPhase: 2, patternIndex: 0, statuses: {},
  });
  if (t.phase2) t.pattern = t.phase2;
  log(s, `${from} ascends into ${n.name}${n.epithet ? `, ${n.epithet}` : ""}!`, "evolve");
  s.fx.push({ kind: "evolve", uid: t.uid, text: n.name });
}

function remove(s: BattleState, t: Unit) {
  s.units = s.units.filter((u) => u.uid !== t.uid);
  if (t.side === "enemy") {
    s.calmed.push({ defId: t.defId, recruitable: !!t.recruitable });
    log(s, `${t.name} is calmed.`, "good");
    s.fx.push({ kind: "calm", uid: t.uid });
  } else {
    log(s, `${t.name} is exhausted and leaves the field.`, "bad");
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

function checkOutcome(s: BattleState) {
  if (s.keeperHp <= 0) {
    s.keeperHp = 0;
    s.turn = "over";
    s.outcome = "lost";
    log(s, "Your Keeper falls.", "bad");
  } else if (!enemies(s).length) {
    s.turn = "over";
    s.outcome = "won";
    log(s, "Every wild beast is calmed.", "good");
  }
}

// ------------------------------------------------------------------ end of turn, enemy turn

export function endTurn(s: BattleState): string | null {
  if (s.turn !== "player") return "It isn't your turn.";
  s.discard.push(...s.hand);
  s.hand = [];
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
        }
        break;
      }
    }
    checkOutcome(s);
  }
  if (isOver(s)) return;
  for (const sn of [...s.snares]) {
    const def = cardDef(sn.card.id);
    if (def.trigger !== "enemy-round-end" || !enemies(s).length) continue;
    const strongest = [...enemies(s)].sort((x, y) => y.atk - x.atk)[0];
    triggerSnare(s, sn, strongest);
  }
}

/** Single-target enemy attack. Guard-mode beasts intercept it (taunt); snares may spring. */
function enemyAttack(s: BattleState, e: Unit, amount: number, targetUid: number) {
  const guards = allies(s).filter((u) => u.mode === "guard");
  let target: Unit | null = targetUid ? unit(s, targetUid) ?? null : null;
  if (guards.length && !(target && target.mode === "guard")) {
    target = [...guards].sort((x, y) => y.def + y.hp - (x.def + x.hp))[0];
    log(s, `${target.name} steps in to guard.`, "info");
  }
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
    if (u.element === "earth") u.block += 1;
    if (u.keywords.includes("steadfast")) u.block += 2;
    if (u.keywords.includes("hearty")) heal(u, 1);
  }
  for (const g of allies(s).filter((u) => u.keywords.includes("hymn"))) {
    const hurt = allies(s).filter((u) => u.hp < u.maxHp).sort((x, y) => x.hp / x.maxHp - y.hp / y.maxHp)[0];
    if (hurt) heal(hurt, 2);
    void g;
  }
  checkOutcome(s);
  if (isOver(s)) return;
  // Ascension: every beast still standing grows; Kits that are ready evolve.
  for (const u of allies(s)) {
    u.ascension += 1;
    if (u.stage === 1 && u.ascension >= ascensionNeeded(s, u) && LINES[BEASTS[u.defId].line]?.[1]) evolve(s, u);
  }
  // Enemy block fades (as in Slay the Spire); player block persists only through Steadfast/Earth gains.
  for (const e of enemies(s)) e.block = 0;
}

// ------------------------------------------------------------------ queries for the UI and bots

export function legalTargets(s: BattleState, cardUid: number): number[] {
  const c = s.hand.find((x) => x.uid === cardUid);
  if (!c) return [];
  const def = cardDef(c.id);
  if (def.target === "enemy") return enemies(s).map((u) => u.uid);
  if (def.target === "ally") return allies(s).map((u) => u.uid);
  return [];
}
