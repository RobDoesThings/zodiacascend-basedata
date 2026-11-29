import { test } from "node:test";
import assert from "node:assert/strict";
import { TRINES, cardDef } from "../src/content.ts";
import { botRun } from "../src/engine/bot.ts";
import {
  addCard, availableNodes, campaignFinishUpkeep, campaignRemove, campaignRun, campaignTakeBonus, closeCampaignRun, deserialize,
  deserializeCampaign, enterNode, finishReward, newCampaign, newRun, node, serialize, shrineAttune, takeReward, type RunState,
} from "../src/engine/run.ts";

test("each Trine starts with its three Kits, matching Wells and the basics", () => {
  for (const t of TRINES) {
    const r = newRun("start", t.id);
    const beasts = r.deck.map((c) => cardDef(c.id)).filter((d) => d.kind === "beast");
    assert.equal(beasts.length, 3, t.id);
    assert.equal(r.deck.filter((c) => c.id.startsWith("well-")).length, 3);
    assert.equal(r.deck.length, 11);
  }
});

test("the map is fully connected: every node is reachable and leads to the boss", () => {
  for (let i = 0; i < 25; i++) {
    const r = newRun(`map-${i}`, "fire");
    const reach = new Set(r.map.filter((n) => n.row === 0).map((n) => n.id));
    for (const n of [...r.map].sort((a, b) => a.row - b.row)) if (reach.has(n.id)) n.next.forEach((x) => reach.add(x));
    for (const n of r.map) assert.ok(reach.has(n.id), `unreachable ${n.id}`);
    const boss = r.map.find((n) => n.type === "boss")!;
    for (const n of r.map.filter((x) => x.row === boss.row - 1)) assert.deepEqual(n.next, [boss.id]);
    assert.ok(r.map.filter((n) => n.row === 4).every((n) => n.type === "chest"), "row 4 is the chest row");
  }
});

test("you can only move to connected nodes", () => {
  const r = newRun("move", "water");
  const far = r.map.find((n) => n.row === 3)!;
  assert.match(enterNode(r, far.id) ?? "", /can't reach/);
  assert.equal(enterNode(r, availableNodes(r)[0].id), null);
  assert.equal(r.screen, "battle");
});

test("Attune at a shrine switches a Kit card to another element line", () => {
  const r = newRun("attune", "fire");
  r.screen = "shrine";
  const tiger = r.deck.find((c) => c.id === "beast:stripling")!;
  assert.equal(shrineAttune(r, tiger.uid, "metal"), null);
  assert.equal(r.deck.find((c) => c.uid === tiger.uid)!.id, "beast:frostcub");
});

test("rewards: one card, then on to the map; the boss gives a Zodiac Seal and moves to Act 2", () => {
  const r = newRun("reward", "wood");
  r.screen = "reward";
  r.position = r.map.find((n) => n.type === "boss")!.id;
  r.reward = { cash: 10, cards: ["spark", "shield"], seals: ["cat", "goat"], taken: {} };
  assert.equal(takeReward(r, "card", "shield"), null);
  assert.match(takeReward(r, "card", "spark") ?? "", /already/);
  assert.equal(takeReward(r, "seal", "goat"), null);
  finishReward(r);
  assert.deepEqual(r.seals, ["goat"]);
  assert.equal(r.act, 2);
  assert.equal(r.screen, "map");
  assert.ok(node(r, availableNodes(r)[0].id)!.id.startsWith("a2"));
});

test("a run survives a save and load in the middle of a fight", () => {
  const r = newRun("save", "metal");
  enterNode(r, availableNodes(r)[0].id);
  const back = deserialize(serialize(r)) as RunState;
  assert.equal(serialize(back), serialize(r)); // JSON drops undefined fields, so compare serialized forms
  assert.equal(deserialize("not json"), null);
});

test("the bot finishes 40 seeded runs without crashing or stalling", () => {
  let stuck = 0;
  for (let i = 0; i < 40; i++) {
    const r = newRun(`bot-${i}`, TRINES[i % 4].id);
    const out = botRun(r);
    if (out.result === "stuck") stuck++;
  }
  assert.equal(stuck, 0);
});

test("campaign: the deck carries from run to run, then is tended between runs", () => {
  const c = newCampaign("fire");
  assert.equal(c.deck.length, 11);
  const r = campaignRun(c, "camp-1");
  assert.equal(r.mode, "campaign");
  addCard(r, "rally-cry");
  addCard(r, "hold-the-line");
  r.screen = "defeat";
  closeCampaignRun(c, r);
  assert.equal(c.deck.length, 13, "cards won in the run stay in the campaign deck");
  assert.equal(c.runs, 1);
  assert.equal(c.upkeep!.removalsLeft, 2);
  assert.equal(campaignRemove(c, 0), null);
  assert.equal(campaignRemove(c, 0), null);
  assert.match(campaignRemove(c, 0) ?? "", /all the cards/);
  const bonus = c.upkeep!.bonus[0];
  assert.equal(campaignTakeBonus(c, bonus), null);
  assert.match(campaignTakeBonus(c, bonus) ?? "", /isn't on offer/);
  campaignFinishUpkeep(c);
  assert.equal(c.deck.length, 12);
  const next = campaignRun(c, "camp-2");
  assert.deepEqual(next.deck.map((x) => x.id), c.deck);
  assert.equal(deserializeCampaign(JSON.stringify(c))!.deck.length, 12);
});

test("the bot finishes campaign-mode runs (kept hands) without stalling", () => {
  for (let i = 0; i < 12; i++) {
    const r = newRun(`camp-bot-${i}`, TRINES[i % 4].id, { mode: "campaign" });
    assert.notEqual(botRun(r).result, "stuck");
  }
});
