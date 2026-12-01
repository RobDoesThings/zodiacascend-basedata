import { test } from "node:test";
import assert from "node:assert/strict";
import { ANIMALS, BEASTS, CARDS, ENCOUNTERS, LINES, beastAbility, cardDef, kitOf } from "../src/content.ts";
import {
  RIVAL_KEEPER, allies, beastAttack, canPay, createBattle, directAttackBlocker, elementMult, endTurn, enemies, feed, feedBlocker,
  offerCard, playCard, setMode,
} from "../src/engine/battle.ts";
import type { BattleState, CardInstance } from "../src/types.ts";

let uid = 1;
const card = (id: string): CardInstance => ({ uid: uid++, id });
const enc = (id: string) => ENCOUNTERS.find((e) => e.id === id)!;

/** A battle whose hand is exactly `hand` (the rest of the deck is filler). */
function battle(hand: string[], opts: { encounter?: string; seals?: string[]; talismans?: string[]; field?: any; keepHand?: boolean } = {}): BattleState {
  const deck = [...hand.map(card), ...Array.from({ length: 10 }, () => card("spark"))];
  const s = createBattle({
    deck, keeperHp: 60, keeperMaxHp: 60, encounter: enc(opts.encounter ?? "mice"),
    seals: (opts.seals ?? []) as any, talismans: opts.talismans ?? [], seed: 7, field: opts.field ?? "earth", keepHand: opts.keepHand,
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

test("Kits evolve when fed 3 Qi, along the path of the element Qi they drank", () => {
  const rat = kitOf("rat", "water"); // Pipwhisk
  const s = battle([`beast:${rat}`], { field: "earth" });
  playCard(s, handCard(s, `beast:${rat}`));
  const u = allies(s)[0];
  assert.equal(u.defId, "pipwhisk");
  for (const e of enemies(s)) { e.atk = 0; e.pattern = [{ kind: "guard", amount: 1 }]; e.intent = { kind: "guard", amount: 1, times: 1 }; }
  s.qi = { wild: 1, wood: 0, fire: 2, earth: 0, metal: 0, water: 0 };
  assert.equal(feed(s, u.uid, "fire"), null);
  assert.equal(u.infusion, "fire");
  assert.equal(feed(s, u.uid, "fire"), null);
  assert.match(feed(s, u.uid, "wild") ?? "", /only 2 Qi a turn/);
  assert.equal(allies(s)[0].stage, 1, "no evolution just for surviving a round");
  endTurn(s);
  endTurn(s);
  assert.equal(allies(s)[0].stage, 1, "rounds alone never evolve a beast");
  assert.equal(feed(s, u.uid, "wild"), null);
  const evolved = allies(s)[0];
  assert.equal(evolved.stage, 2);
  assert.equal(evolved.defId, LINES[ANIMALS.rat.lines.fire][1], "evolved into the Fire rat Adept");
  assert.equal(evolved.hp, evolved.maxHp, "heals fully on evolving");
});

test("an Adept needs its Zodiac Seal and 5 Qi to pass the Trial and become a Sovereign", () => {
  const s = battle([`beast:shadecrawl`], { seals: [] });
  s.qi.wild += 3;
  playCard(s, handCard(s, "beast:shadecrawl"));
  const u = allies(s)[0];
  s.qi.wild = 5;
  assert.match(feedBlocker(s, u, "wild") ?? "", /Zodiac Seal/);
  s.seals.push("rat");
  u.ascension = 4;
  assert.equal(feed(s, u.uid, "wild"), null);
  assert.equal(allies(s)[0].defId, "nezrath");
});

test("phases: cards in Main only; attacking moves the turn into Battle", () => {
  const horse = kitOf("horse", "fire");
  const s = battle([`beast:${horse}`, "spark"]);
  playCard(s, handCard(s, `beast:${horse}`));
  const h = allies(s)[0];
  h.hp = h.maxHp = 99; // survive the counterattack
  assert.equal(s.phase, "main");
  assert.equal(beastAttack(s, h.uid, enemies(s)[0].uid), null);
  assert.equal(s.phase, "battle");
  assert.match(playCard(s, handCard(s, "spark"), { uid: enemies(s)[0]?.uid }) ?? "", /Main phase/);
  assert.match(setMode(s, h.uid, "guard") ?? "", /Main phase|already attacked/);
});

test("rival Keepers: no direct attacks while one of their beasts is in Guard mode", () => {
  const horse = kitOf("horse", "fire");
  const s = battle([`beast:${horse}`], { encounter: "sickle" });
  assert.ok(s.rival, "elites are rival Keepers");
  assert.ok(s.rival!.hand.length > 0, "the rival holds a hand");
  playCard(s, handCard(s, `beast:${horse}`));
  const h = allies(s)[0];
  enemies(s)[0].mode = "guard";
  assert.match(directAttackBlocker(s) ?? "", /Guard/);
  assert.match(beastAttack(s, h.uid, RIVAL_KEEPER) ?? "", /Guard/);
  enemies(s)[0].mode = "attack";
  const hp = s.rival!.hp;
  assert.equal(beastAttack(s, h.uid, RIVAL_KEEPER), null);
  assert.ok(s.rival!.hp < hp, "the direct attack landed");
});

test("rival fights are won by bringing their Keeper to 0, not by clearing the field", () => {
  const s = battle(["spark"], { encounter: "moonbiter" });
  s.units = s.units.filter((u) => u.side !== "enemy");
  endTurn(s);
  assert.notEqual(s.outcome, "won");
  s.rival!.hp = 1;
  const horse = kitOf("horse", "fire");
  s.hand.push(card(`beast:${horse}`));
  s.qi.wild = 3;
  for (const u of s.units.filter((x) => x.side === "enemy")) u.mode = "attack";
  playCard(s, s.hand.find((c) => c.id === `beast:${horse}`)!.uid);
  for (const u of s.units.filter((x) => x.side === "enemy")) u.mode = "attack";
  assert.equal(beastAttack(s, allies(s)[0].uid, RIVAL_KEEPER), null);
  assert.equal(s.outcome, "won");
});

test("campaign hands are kept between turns; roguelike hands are discarded", () => {
  const kept = battle(["spark", "shield", "infuse"], { keepHand: true });
  endTurn(kept);
  assert.ok(kept.hand.length >= 3, "kept hand plus new draws");
  assert.ok(kept.hand.some((c) => c.id === "infuse"));
  const fresh = battle(["spark", "shield", "infuse"]);
  endTurn(fresh);
  assert.equal(fresh.hand.length, 5);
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
  assert.ok(s.rival, "bosses are rival Keepers");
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

test("block fades at the start of your turn instead of piling up", () => {
  const buffalo = kitOf("buffalo", "earth");
  const s = battle([`beast:${buffalo}`, "shield"]);
  playCard(s, handCard(s, `beast:${buffalo}`));
  const b = allies(s)[0];
  for (const e of enemies(s)) { e.atk = 0; e.pattern = [{ kind: "guard", amount: 1 }]; e.intent = { kind: "guard", amount: 1, times: 1 }; }
  s.qi.wild = 5;
  playCard(s, handCard(s, "shield"), { uid: b.uid });
  assert.ok(b.block >= 5);
  for (let i = 0; i < 4; i++) endTurn(s);
  assert.ok(allies(s)[0].block <= 3, `block stays small (got ${allies(s)[0].block})`);
});

test("beast abilities: Arrival on summon and on evolving, Parting when it leaves", () => {
  const tiger = kitOf("tiger", "wood"); // Arrival: deal 2 to the weakest enemy
  const s = battle([`beast:${tiger}`]);
  const before = enemies(s).reduce((n, e) => n + e.hp, 0);
  playCard(s, handCard(s, `beast:${tiger}`));
  assert.ok(enemies(s).reduce((n, e) => n + e.hp, 0) < before || s.calmed.length > 0, "the Arrival hit landed");
  assert.match(cardDef(`beast:${tiger}`).text, /^Arrival:/);
  const pig = kitOf("pig", "water"); // Parting: heal your Keeper
  const t = battle([`beast:${pig}`]);
  playCard(t, handCard(t, `beast:${pig}`));
  t.keeperHp = 30;
  const p = allies(t)[0];
  p.block = 0; p.hp = 1;
  const [first, ...rest] = enemies(t);
  first.intent = { kind: "attack", amount: 50, times: 1, target: p.uid };
  for (const e of rest) e.intent = { kind: "guard", amount: 1, times: 1 };
  endTurn(t);
  assert.ok(!allies(t).length, "the pig left the field");
  assert.ok(t.keeperHp > 30, "Parting healed the Keeper");
});

test("you can offer one card a turn for 1 Qi, and field five beasts", () => {
  const s = battle(["spark", "shield"]);
  const q = s.qi.wild;
  assert.equal(offerCard(s, handCard(s, "spark")), null);
  assert.equal(s.qi.wild, q + 1);
  assert.match(offerCard(s, handCard(s, "shield")) ?? "", /one card a turn/);
  assert.equal(s.maxUnits, 5);
});

test("every beast line has its own ability, and every beast has a history", () => {
  const texts = new Set<string>();
  for (const [line, ids] of Object.entries(LINES)) {
    const ab = beastAbility(ids[0]);
    assert.ok(ab, `${line} has an ability`);
    texts.add(`${ab!.when}:${JSON.stringify(ab!.effects.map((e) => e.kind))}`);
    for (const id of ids) assert.ok(BEASTS[id].lore, `${id} has lore`);
  }
  assert.ok(texts.size >= 40, `abilities are varied (${texts.size} distinct)`);
});

test("breaking a rival's guard carries leftover damage to their Keeper", () => {
  const s = battle(["spark"], { encounter: "sickle" });
  const guard = enemies(s)[0];
  guard.mode = "guard"; guard.hp = 1; guard.block = 0; guard.def = 0;
  const tiger = kitOf("tiger", "fire");
  s.hand.push(card(`beast:${tiger}`));
  s.qi.wild = 3;
  playCard(s, s.hand.find((c) => c.id === `beast:${tiger}`)!.uid);
  const t = allies(s)[0];
  t.summonedThisTurn = false; t.atk = 9;
  const hp = s.rival!.hp;
  assert.equal(beastAttack(s, t.uid, guard.uid), null);
  assert.ok(s.rival!.hp < hp, "overflow reached the Keeper");
});

test("enemy beasts use their abilities too", () => {
  const s = battle(["spark"], { encounter: "foxfire" }); // Fox Ember: Strike: Burn its target
  const fox = enemies(s).find((e) => e.defId === "fox-ember")!;
  const buffalo = kitOf("buffalo", "earth");
  s.hand.push(card(`beast:${buffalo}`));
  s.qi.wild = 3;
  playCard(s, s.hand.find((c) => c.id === `beast:${buffalo}`)!.uid);
  const b = allies(s)[0];
  b.hp = b.maxHp = 99;
  fox.intent = { kind: "attack", amount: 2, times: 1, target: b.uid };
  for (const e of enemies(s)) if (e !== fox) e.intent = { kind: "guard", amount: 1, times: 1 };
  endTurn(s);
  assert.ok(s.log.some((l) => l.text.startsWith("Fox Ember — Strike")), "the fox's Strike ability fired");
});
