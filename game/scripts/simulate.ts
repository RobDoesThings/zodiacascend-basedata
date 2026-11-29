// npm run game:sim -- [runs]
// Plays many seeded runs with the bot and reports how far they get. Used to sanity-check balance.

import { TRINES } from "../src/content.ts";
import { botRun } from "../src/engine/bot.ts";
import { newRun } from "../src/engine/run.ts";

const N = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 200);
const mode = process.argv.includes("--campaign") ? "campaign" : "roguelike";
const deaths: Record<string, number> = {};
const rows: Record<string, { runs: number; wins: number; floors: number; evolutions: number; stuck: number; act2: number }> = {};
let crashes = 0;
for (const t of TRINES) rows[t.id] = { runs: 0, wins: 0, floors: 0, evolutions: 0, stuck: 0, act2: 0 };
for (let i = 0; i < N; i++) {
  const trine = TRINES[i % TRINES.length].id;
  try {
    const r = newRun(`sim-${i}`, trine, { mode });
    const out = botRun(r);
    const row = rows[trine];
    row.runs++;
    row.wins += out.result === "victory" ? 1 : 0;
    row.stuck += out.result === "stuck" ? 1 : 0;
    row.floors += r.stats.floorsCleared;
    row.evolutions += r.stats.evolutions;
    row.act2 += r.act === 2 ? 1 : 0;
    if (out.result === "defeat" && r.encounter) deaths[r.encounter] = (deaths[r.encounter] ?? 0) + 1;
  } catch (e) {
    crashes++;
    if (crashes <= 3) console.error(`run ${i} (${trine}) crashed:`, (e as Error).stack);
  }
}
console.log(`${N} bot runs (${mode}), ${crashes} crashes`);
console.log("trine  | win% | reached act 2 | avg fights won | avg evolutions | stuck");
for (const [t, r] of Object.entries(rows)) {
  if (!r.runs) continue;
  console.log(`${t.padEnd(6)} | ${((100 * r.wins) / r.runs).toFixed(0).padStart(3)}% | ${((100 * r.act2) / r.runs).toFixed(0).padStart(12)}% | ${(r.floors / r.runs).toFixed(1).padStart(14)} | ${(r.evolutions / r.runs).toFixed(1).padStart(14)} | ${r.stuck}`);
}
console.log("defeats by encounter:", Object.entries(deaths).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", "));
if (crashes) process.exit(1);
