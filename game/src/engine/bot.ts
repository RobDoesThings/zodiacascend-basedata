// A simple automatic player, used by tests and the balance simulator. Deliberately plain:
// if a mediocre bot can win sometimes, a person who plans can win more.

import { BEASTS, CONTROLS, SPIRITS, cardDef } from "../content.ts";
import { Rng } from "../rng.ts";
import type { BattleState, Element } from "../types.ts";
import {
  allies, attackBlocker, beastAttack, canPay, effectiveAtk, elementMult, endTurn, enemies, playCard, setMode, trial, trialReady,
} from "./battle.ts";
import {
  afterBattleAction, availableNodes, chooseEvent, EVENTS, enterNode, finishReward, leaveNode, marketBuy, shrineRemove, shrineRest,
  takeReward, useSpirit, type RunState,
} from "./run.ts";

/** Plays the player's turn: wells, beasts, techniques, snares, attacks, Trials, then ends the turn. */
export function botTurn(s: BattleState) {
  const tryPlay = (filter: (id: string) => boolean, target?: () => { uid?: number; element?: Element } | null) => {
    for (const c of [...s.hand]) {
      if (s.turn !== "player" || !filter(c.id)) continue;
      const def = cardDef(c.id);
      if (def.kind !== "well" && !canPay(s, def.cost)) continue;
      const t = target ? target() : {};
      if (t === null) continue;
      playCard(s, c.uid, t);
    }
  };
  const weakestEnemy = () => [...enemies(s)].sort((a, b) => a.hp - b.hp)[0];
  // Wells: prefer the element most needed by beast cards in hand.
  const needed = s.hand.map((c) => cardDef(c.id)).filter((d) => d.kind === "beast").map((d) => d.element);
  tryPlay((id) => id.startsWith("well-") && (!needed.length || needed.includes(id.slice(5) as Element)));
  tryPlay((id) => id.startsWith("well-"));
  tryPlay((id) => cardDef(id).kind === "beast" && allies(s).length < s.maxUnits);
  for (const u of allies(s)) if (trialReady(s, u) === "ready") trial(s, u.uid);
  tryPlay((id) => cardDef(id).kind === "snare" && s.snares.length < s.snareSlots);
  tryPlay((id) => { const d = cardDef(id); return d.kind === "technique" && d.target === "enemy"; }, () => (weakestEnemy() ? { uid: weakestEnemy().uid } : null));
  tryPlay((id) => { const d = cardDef(id); return d.kind === "technique" && d.target === "ally"; }, () => {
    const a = [...allies(s)].sort((x, y) => x.hp / x.maxHp - y.hp / y.maxHp)[0];
    return a ? { uid: a.uid, element: CONTROLS[a.element] === enemies(s)[0]?.element ? a.element : (Object.keys(CONTROLS) as Element[]).find((e) => CONTROLS[e] === enemies(s)[0]?.element) } : null;
  });
  tryPlay((id) => { const d = cardDef(id); return d.kind === "technique" && (d.target ?? "none") === "none"; });
  // Guard when the Keeper is under heavy attack; otherwise attack the best target.
  const incoming = enemies(s).reduce((n, e) => n + (e.intent?.kind === "attack" && e.intent.target === 0 ? e.intent.amount * e.intent.times : 0), 0);
  for (const u of allies(s)) {
    if (s.turn !== "player") break;
    if (incoming >= s.keeperHp / 3 && u.hp > u.maxHp / 2 && !allies(s).some((x) => x.mode === "guard")) {
      setMode(s, u.uid, "guard");
      continue;
    }
    if (u.mode === "guard" && incoming < s.keeperHp / 4) setMode(s, u.uid, "attack");
    for (let i = 0; i < 2; i++) {
      if (attackBlocker(s, u) || !enemies(s).length || !s.units.includes(u)) break;
      const target = [...enemies(s)].sort((a, b) => b.hp <= effectiveAtk(s, u) * elementMult(u.element, b.element) ? 1 : a.hp - b.hp)[0];
      beastAttack(s, u.uid, target.uid);
    }
  }
  if (s.turn === "player") endTurn(s);
}

/** Plays a whole run with simple choices. Returns why it stopped. */
export function botRun(r: RunState, maxSteps = 3000): { result: "victory" | "defeat" | "stuck"; steps: number } {
  const rng = new Rng({ rng: r.seed ^ 0x5bd1e995 } as { rng: number });
  let steps = 0;
  while (steps++ < maxSteps) {
    switch (r.screen) {
      case "victory":
      case "defeat":
        return { result: r.screen, steps };
      case "map": {
        const options = availableNodes(r);
        if (!options.length) return { result: "stuck", steps };
        const hurt = r.keeper.hp < r.keeper.maxHp * 0.5;
        const pick = options.find((n) => hurt && n.type === "shrine") ?? options.find((n) => !hurt && n.type === "elite") ?? rng.pick(options);
        enterNode(r, pick.id);
        break;
      }
      case "battle": {
        const b = r.battle!;
        if (b.round > 60) return { result: "stuck", steps };
        if (r.spirits.length && b.keeperHp < 20) {
          const i = r.spirits.findIndex((id) => SPIRITS[id].target === "none");
          if (i >= 0) useSpirit(r, i);
        }
        if (b.turn === "player") botTurn(b);
        afterBattleAction(r);
        break;
      }
      case "reward": {
        const rw = r.reward!;
        if (rw.recruit) takeReward(r, "recruit", rw.recruit);
        else if (rw.cards.length) takeReward(r, "card", rw.cards[0]);
        if (rw.talisman) takeReward(r, "talisman");
        if (rw.seals?.length) takeReward(r, "seal", rw.seals[0]);
        if (rw.chest?.length) takeReward(r, "chest", rw.chest[0].id);
        finishReward(r);
        break;
      }
      case "shrine":
        if (r.keeper.hp < r.keeper.maxHp * 0.75) shrineRest(r);
        else {
          const spark = r.deck.find((c) => c.id === "spark");
          if (!spark || shrineRemove(r, spark.uid)) shrineRest(r);
        }
        break;
      case "market":
        for (let i = 0; i < (r.market?.cards.length ?? 0); i++) if (r.cash > 90) marketBuy(r, "card", i);
        leaveNode(r);
        break;
      case "event":
        if (!r.event!.resolved) chooseEvent(r, 0);
        else leaveNode(r);
        break;
    }
  }
  return { result: "stuck", steps };
}

export { BEASTS };
