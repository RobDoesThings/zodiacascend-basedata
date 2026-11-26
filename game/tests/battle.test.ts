import { test } from "node:test";
import assert from "node:assert/strict";
import { ANIMALS, BEASTS, CARDS, ENCOUNTERS, LINES, cardDef, kitOf } from "../src/content.ts";
import {
  allies, beastAttack, canPay, createBattle, elementMult, endTurn, enemies, playCard, setMode, trial, trialReady,
} from "../src/engine/battle.ts";
import type { BattleState, CardInstance } from "../src/types.ts";

let uid = 1;
const card = (id: string): CardInstance => ({ uid: uid++, id });
const enc = (id: string) => ENCOUNTERS.find((e) => e.id === id)!;

/** A battle whose hand is exactly `hand` (the rest of the deck is filler). */
function battle(hand: string[], opts: { encounter?: string; seals?: string[]; talismans?: string[]; field?: any } = {}): BattleState {
  const deck = [...hand.map(card), ...Array.from({ length: 10 }, () => card("spark"))];
  const s = createBattle({
    deck, keeperHp: 60, keeperMaxHp: 60, encounter: enc(opts.encounter ?? "mice"),
    seals: (opts.seals ?? []) as any, talismans: opts.talismans ?? [], seed: 7, field: opts.field ?? "earth",
  });
  // Put the wanted cards in hand regardless of shuffle.
  const all = [...s.hand, ...s.draw];
  s.hand = hand.map((id) => all.splice(all.findIndex((c) => c.id === id), 1)[0]);
  s.draw = all;
  return s;
}
const handCard = (s: BattleState, id: string) => s.hand.find((c) => c.id === id)!.uid;

test("every encounter, card and line refers to real data", () => {
  for (const e of ENCOUNTERS) for (const b of e.enemies) assert.ok(BEASTS[b], `${e.id}: ${b}`);
  for (const e of ENCOUNTERS) if (e.boss) assert.ok(BEASTS[e.boss.next], e.id);
  for (const [id, ids] of Object.entries(LINES)) for (const b of ids) assert.ok(BEASTS[b], `${id}: ${b}`);
  for (const a of Object.keys(ANIMALS)) assert.equal(Object.keys((ANIMALS as any)[a].lines).length, 5, a);
  for (const c of Object.values(CARDS)) assert.ok(c.text.length > 0, c.id);
});

test("element wheel multipliers follow the canon cycles", () => {
  assert.equal(elementMult("water", "fire"), 1.5); // water controls fire
  assert.equal(elementMult("wood", "fire"), 0.5); // wood generates fire
  assert.equal(elementMult("fire", "fire"), 1);
});

test("Qi: element pips use matching Qi first, then wild; one Well per turn", () => {
  const s = battle(["well-fire", "well-water", "spark"]);
  assert.equal(s.qi.wild, 2);
  assert.equal(playCard(s, handCard(s, "well-fire")), null);
  assert.equal(s.qi.fire, 1);
  assert.match(playCard(s, handCard(s, "well-water")) ?? "", /one Well/);
  assert.ok(canPay(s, { pips: { fire: 1 }, generic: 2 }));
  assert.ok(!canPay(s, { pips: { fire: 1 }, generic: 3 }));
  assert.ok(canPay(s, { pips: { water: 2 } })); // wild covers missing pips
});

test("summoned beasts can't attack until next turn unless they have Haste", () => {
  const tiger = kitOf("tiger", "wood");
  const horse = kitOf("horse", "fire");
  const s = battle([`beast:${tiger}`, `beast:${horse}`]);
  playCard(s, handCard(s, `beast:${tiger}`));
  playCard(s, handCard(s, `beast:${horse}`));
  const [t, h] = allies(s);
  const target = enemies(s)[0].uid;
  assert.match(beastAttack(s, t.uid, target) ?? "", /just summoned/);
  assert.equal(beastAttack(s, h.uid, target), null);
});

test("Guard mode beasts intercept single-target attacks aimed at the Keeper", () => {
  const buffalo = kitOf("buffalo", "earth");
  const s = battle([`beast:${buffalo}`]);
  playCard(s, handCard(s, `beast:${buffalo}`));
  const b = allies(s)[0];
  // Guard is chosen on the next turn (a fresh beast has not acted, so it may switch now).
  assert.equal(setMode(s, b.uid, "guard"), null);
  for (const e of enemies(s)) e.intent = { kind: "attack", amount: 3, times: 1, target: 0 };
  const hp = s.keeperHp;
  endTurn(s);
  assert.equal(s.keeperHp, hp, "Keeper took no damage while a beast guarded");
});

test("Kits evolve after two rounds, into the line of their infused element", () => {
  const rat = kitOf("rat", "water"); // Pipwhisk
  const s = battle([`beast:${rat}`, "kindle"], { field: "earth" });
  playCard(s, handCard(s, `beast:${rat}`));
  const u = allies(s)[0];
  assert.equal(u.defId, "pipwhisk");
  // Make the enemies harmless so the test is about evolution.
  for (const e of enemies(s)) { e.atk = 0; e.pattern = [{ kind: "guard", amount: 1 }]; e.intent = { kind: "guard", amount: 1, times: 1 }; }
  s.qi.wild += 1;
  assert.equal(playCard(s, handCard(s, "kindle"), { uid: u.uid }), null);
  assert.equal(u.infusion, "fire");
  endTurn(s); // round 1 ends: ascension 1
  assert.equal(allies(s)[0].stage, 1);
  endTurn(s); // round 2 ends: ascension 2 → evolves
  const evolved = allies(s)[0];
  assert.equal(evolved.stage, 2);
  assert.equal(evolved.defId, LINES[ANIMALS.rat.lines.fire][1], "evolved into the Fire rat Adept");
  assert.equal(evolved.element, "fire");
  assert.equal(evolved.hp, evolved.maxHp, "heals fully on evolving");
});

test("the Trial of the Hour needs the animal's Zodiac Seal and enough Ascension", () => {
  const s = battle([`beast:shadecrawl`], { seals: [] });
  s.qi.wild += 3;
  playCard(s, handCard(s, "beast:shadecrawl"));
  const u = allies(s)[0];
  u.ascension = 3;
  assert.equal(trialReady(s, u), "need-seal");
  assert.match(trial(s, u.uid) ?? "", /Zodiac Seal/);
  s.seals.push("rat");
  assert.equal(trialReady(s, u), "ready");
  s.qi = { wild: 2, wood: 0, fire: 0, earth: 0, metal: 0, water: 0 };
  assert.equal(trial(s, u.uid), null);
  assert.equal(allies(s)[0].defId, "nezrath");
});

test("a snare cancels an enemy attack", () => {
  const s = battle(["bamboo-spring-snare"]);
  assert.equal(playCard(s, handCard(s, "bamboo-spring-snare")), null);
  const [first] = enemies(s);
  first.intent = { kind: "attack", amount: 9, times: 1, target: 0 };
  for (const e of enemies(s).slice(1)) e.intent = { kind: "guard", amount: 1, times: 1 };
  const hp = s.keeperHp;
  endTurn(s);
  assert.equal(s.keeperHp, hp);
  assert.equal(s.snares.length, 0, "the snare was used");
});

test("a boss evolves into its Sovereign at half HP", () => {
  const s = battle(["spark"], { encounter: "boss-gyuurok" });
  const boss = enemies(s)[0];
  assert.equal(boss.defId, "plowhorn");
  boss.hp = Math.floor(boss.maxHp / 2) + 1;
  s.qi.wild = 5;
  playCard(s, handCard(s, "spark"), { uid: boss.uid });
  assert.equal(enemies(s)[0].defId, "gyuurok");
  assert.equal(enemies(s)[0].bossPhase, 2);
});

test("the same seed plays out the same way", () => {
  const run = () => {
    uid = 1;
    const s = battle(["spark"], { encounter: "whistlers" });
    for (let i = 0; i < 6 && s.turn !== "over"; i++) endTurn(s);
    return JSON.stringify([s.keeperHp, s.units.map((u) => [u.defId, u.hp]), s.log.length]);
  };
  assert.equal(run(), run());
});

test("card definitions cover every Kit as a beast card", () => {
  for (const a of Object.keys(ANIMALS) as (keyof typeof ANIMALS)[]) {
    const def = cardDef(`beast:${kitOf(a, ANIMALS[a].native)}`);
    assert.equal(def.kind, "beast");
    assert.ok(def.cost.pips);
  }
});
