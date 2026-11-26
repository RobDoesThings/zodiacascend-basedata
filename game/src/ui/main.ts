// Hour of Ascension — browser UI. Renders the run state as HTML and routes taps to the engine.
// The engine is the source of truth; this file only reads state, calls engine functions, saves
// and re-renders.

import {
  ANIMALS, ANIMAL_GLYPH, BEASTS, ELEMENT_GLYPH, ELEMENT_NAME, ELEMENT_TRAIT, KEYWORD_TEXT, SPIRITS, STAGE_NAME, TALISMANS, TRINES,
  cardDef, kitOf,
} from "../content.ts";
import {
  allies, ascensionNeeded, attackBlocker, beastAttack, canPay, effectiveAtk, elementMult, endTurn, enemies, playCard, setMode,
  trial, trialReady, unit as findUnit,
} from "../engine/battle.ts";
import {
  EVENTS, RUN_RULES, SAVE_KEY, afterBattleAction, availableNodes, chooseEvent, deserialize, enterNode, finishReward, leaveNode,
  marketBuy, newRun, node, serialize, shrineAttune, shrineRemove, shrineRest, takeReward, useSpirit, type RunState,
} from "../engine/run.ts";
import type { BattleState, CardDef, Cost, Element, Unit } from "../types.ts";

// ------------------------------------------------------------------ state

interface Ui {
  run: RunState | null;
  screen: "title" | "trine" | "game";
  trine: string;
  selectedCard: number | null; // card uid in hand awaiting a target
  selectedUnit: number | null; // your beast whose actions are open
  attacking: number | null; // your beast choosing an attack target
  spiritIndex: number | null; // spirit awaiting an ally target
  elementFor: { cardUid: number; targetUid: number } | null;
  overlay: null | "deck" | "log" | "help" | { kind: "card"; id: string } | { kind: "unit"; uid: number };
  shrineMode: null | "remove" | "attune";
  attuneCard: number | null;
  toast: string | null;
  evolveBanner: { name: string; art: string } | null;
}

const ui: Ui = {
  run: load(),
  screen: "title",
  trine: "fire",
  selectedCard: null,
  selectedUnit: null,
  attacking: null,
  spiritIndex: null,
  elementFor: null,
  overlay: null,
  shrineMode: null,
  attuneCard: null,
  toast: null,
  evolveBanner: null,
};

function load(): RunState | null {
  try {
    const t = localStorage.getItem(SAVE_KEY);
    const r = t ? deserialize(t) : null;
    return r && r.screen !== "victory" && r.screen !== "defeat" ? r : r;
  } catch {
    return null;
  }
}
function save() {
  try {
    if (ui.run) localStorage.setItem(SAVE_KEY, serialize(ui.run));
    else localStorage.removeItem(SAVE_KEY);
  } catch {
    /* storage unavailable (private mode): the run still plays, it just won't resume */
  }
}

const $app = document.getElementById("app")!;
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// ------------------------------------------------------------------ art

/** <img> for an art key, trying FLUX art, then the SVG placeholder, then a glyph tile. */
function art(key: string | undefined, cls = "art", glyph = "?", element?: Element) {
  if (!key) return `<div class="${cls} glyph el-${element ?? "none"}">${glyph}</div>`;
  const isCard = key.startsWith("card:");
  const id = isCard ? key.slice(5) : key;
  const primary = isCard ? `../art/generated/card-${id}.jpg` : `../art/generated/${id}.jpg`;
  const fallback = isCard ? `../art/cards/${id}.svg` : `../art/creatures/${id}.svg`;
  return `<img class="${cls}" src="${primary}" data-fallback="${fallback}" alt="" onerror="if(this.dataset.fallback){this.src=this.dataset.fallback;this.dataset.fallback='';}else{this.style.visibility='hidden'}">`;
}

const cardArtKey = (def: CardDef) => def.art ?? (def.beast ? BEASTS[def.beast].art : undefined);

function costHtml(c: Cost) {
  const pips = Object.entries(c.pips ?? {}).flatMap(([e, n]) => Array.from({ length: n as number }, () => `<i class="pip el-${e}">${ELEMENT_GLYPH[e as Element]}</i>`));
  const gen = c.generic ? [`<i class="pip generic">${c.generic}</i>`] : [];
  return [...pips, ...gen].join("") || `<i class="pip free">0</i>`;
}

// ------------------------------------------------------------------ render

function render() {
  const r = ui.run;
  let html = "";
  if (ui.screen === "title" || !r) html = ui.screen === "trine" ? renderTrine() : renderTitle();
  else if (ui.screen === "trine") html = renderTrine();
  else {
    html = renderTop(r);
    switch (r.screen) {
      case "map": html += renderMap(r); break;
      case "battle": html += renderBattle(r); break;
      case "reward": html += renderReward(r); break;
      case "shrine": html += renderShrine(r); break;
      case "market": html += renderMarket(r); break;
      case "event": html += renderEvent(r); break;
      case "victory":
      case "defeat": html += renderEnd(r); break;
    }
  }
  html += renderOverlay();
  if (ui.toast) html += `<div class="toast" data-action="dismiss-toast">${esc(ui.toast)}</div>`;
  if (ui.evolveBanner) html += `<div class="evolve-banner" data-action="dismiss-evolve">${art(ui.evolveBanner.art, "evolve-art")}<div><small>Evolution!</small><b>${esc(ui.evolveBanner.name)}</b></div></div>`;
  $app.innerHTML = html;
}

function renderTitle() {
  const r = ui.run;
  const canContinue = r && r.screen !== "victory" && r.screen !== "defeat";
  return `<main class="title">
    <div class="seal">刻</div>
    <h1>Hour of Ascension</h1>
    <p class="sub">A Zodiac Ascendant roguelike. Summon beasts, evolve them mid-battle, and climb to the Sovereigns.</p>
    ${canContinue ? `<button class="primary" data-action="continue">Continue run</button>` : ""}
    <button class="${canContinue ? "" : "primary"}" data-action="new-run">New run</button>
    <button data-action="help">How to play</button>
    <p class="fine">Prototype · progress saves in this browser</p>
  </main>`;
}

function renderTrine() {
  return `<main class="trine-pick">
    <h2>Choose your Trine</h2>
    <p class="sub">Three bonded animals start in your deck as Kits, with Wells of their elements.</p>
    <div class="trines">${TRINES.map((t) => `
      <button class="trine ${ui.trine === t.id ? "on" : ""}" data-action="pick-trine" data-id="${t.id}">
        <div class="trine-art">${t.animals.map((a) => art(kitOf(a, ANIMALS[a].native), "mini")).join("")}</div>
        <b>${t.name}</b><span>${t.animals.map((a) => `${ANIMAL_GLYPH[a]} ${cap(a)}`).join(" · ")}</span><small>${t.feel}</small>
      </button>`).join("")}</div>
    <button class="primary" data-action="start-run">Begin the climb</button>
    <button data-action="to-title">Back</button>
  </main>`;
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
function renderTop(r: RunState) {
  const hp = r.battle ? r.battle.keeperHp : r.keeper.hp;
  return `<header class="top">
    <span class="hp" title="Keeper HP">♥ ${hp}/${r.keeper.maxHp}</span>
    <span class="cash" title="Strings of cash">⛁ ${r.cash}</span>
    <span class="act">Act ${r.act}</span>
    <button class="chip" data-action="show-deck">Deck ${r.deck.length}</button>
    <span class="seals" title="Zodiac Seals">${r.seals.map((a) => `<i class="sealchip">${ANIMAL_GLYPH[a]}</i>`).join("")}</span>
    <span class="tal" title="Talismans">${r.talismans.length ? `✦${r.talismans.length}` : ""}</span>
    <button class="chip ghost" data-action="help">?</button>
  </header>`;
}

// ------------------------------------------------------------------ map

const NODE_ICON: Record<string, string> = { fight: "⚔", elite: "☠", shrine: "⛩", market: "⛁", event: "?", chest: "✧", boss: "♛" };
const NODE_NAME: Record<string, string> = { fight: "Wild beasts", elite: "Legendary beast", shrine: "Shrine", market: "Market", event: "Folklore", chest: "Chest", boss: "Sovereign" };

function renderMap(r: RunState) {
  const avail = new Set(availableNodes(r).map((n) => n.id));
  const rows = Math.max(...r.map.map((n) => n.row));
  const W = 340, H = (rows + 1) * 74 + 40;
  const x = (col: number) => 40 + col * 86;
  const y = (row: number) => H - 40 - row * 74;
  const lines = r.map.flatMap((n) => n.next.map((id) => {
    const m = node(r, id)!;
    const on = r.visited.includes(n.id) && (r.visited.includes(m.id) || avail.has(m.id));
    return `<line x1="${x(n.col)}" y1="${y(n.row)}" x2="${x(m.col)}" y2="${y(m.row)}" class="${on ? "on" : ""}"/>`;
  })).join("");
  const nodes = r.map.map((n) => {
    const cls = [n.type, avail.has(n.id) ? "avail" : "", r.visited.includes(n.id) ? "visited" : "", r.position === n.id ? "here" : ""].join(" ");
    return `<g class="node ${cls}" ${avail.has(n.id) ? `data-action="enter" data-id="${n.id}"` : ""}>
      <circle cx="${x(n.col)}" cy="${y(n.row)}" r="${n.type === "boss" ? 26 : 19}"/>
      <text x="${x(n.col)}" y="${y(n.row) + 6}" text-anchor="middle">${NODE_ICON[n.type]}</text></g>`;
  }).join("");
  return `<main class="map">
    ${r.message ? `<p class="msg">${esc(r.message)}</p>` : ""}
    <p class="sub">${r.act === 1 ? "Act 1 · The Hour of the Buffalo" : "Act 2 · The Hour of the Horse"}. Tap a glowing node.</p>
    <div class="legend">${Object.keys(NODE_ICON).map((k) => `<span>${NODE_ICON[k]} ${NODE_NAME[k]}</span>`).join("")}</div>
    <svg class="mapsvg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${lines}${nodes}</svg>
  </main>`;
}

// ------------------------------------------------------------------ battle

function intentText(s: BattleState, e: Unit) {
  const it = e.intent;
  if (!it) return `<span class="intent dim">…</span>`;
  if (e.statuses.stun) return `<span class="intent good">Stunned</span>`;
  const tgt = (t?: number) => (t === 0 || t === undefined ? "you" : findUnit(s, t)?.name ?? "you");
  switch (it.kind) {
    case "attack": return `<span class="intent bad">⚔ ${it.amount}${it.times > 1 ? `×${it.times}` : ""} → ${esc(tgt(it.target))}</span>`;
    case "attack-all": return `<span class="intent bad">⚔ ${it.amount} → all</span>`;
    case "guard": return `<span class="intent">🛡 +${it.amount}</span>`;
    case "buff": return `<span class="intent bad">▲ +${it.amount} ATK</span>`;
    case "heal": return `<span class="intent">✚ ${it.amount}</span>`;
    case "summon": return `<span class="intent bad">✦ calls ${esc(BEASTS[it.beast!]?.name ?? "help")}</span>`;
    case "charge": return `<span class="intent bad">⚡ charging</span>`;
  }
}

function statusChips(u: Unit) {
  const out: string[] = [];
  const map: Record<string, string> = { burn: "🔥", poison: "☠", soak: "💧", stun: "✱", root: "⌇", charged: "⚡" };
  for (const [k, v] of Object.entries(u.statuses)) if (v) out.push(`<i class="st" title="${k}">${map[k] ?? k}${v > 1 ? v : ""}</i>`);
  if (u.block) out.push(`<i class="st blk">🛡${u.block}</i>`);
  return out.join("");
}

function unitHtml(s: BattleState, u: Unit) {
  const b = BEASTS[u.defId];
  const mine = u.side === "player";
  const selectable =
    (ui.selectedCard !== null && targetOk(s, ui.selectedCard, u)) ||
    (ui.attacking !== null && !mine) ||
    (ui.spiritIndex !== null && mine);
  const need = mine ? ascensionNeeded(s, u) : 0;
  const tr = mine ? trialReady(s, u) : "not-adept";
  const canAct = mine && s.turn === "player" && !u.acted;
  const atkPreview = ui.attacking !== null && !mine ? (() => {
    const a = findUnit(s, ui.attacking!)!;
    const m = elementMult(a.element, u.element);
    return m !== 1 ? `<i class="mult ${m > 1 ? "good" : "bad"}">${m > 1 ? "×1.5" : "×½"}</i>` : "";
  })() : "";
  return `<div class="unit ${u.side} el-${u.element} ${u.mode} ${selectable ? "targetable" : ""} ${ui.selectedUnit === u.uid || ui.attacking === u.uid ? "sel" : ""} ${canAct ? "ready" : ""}"
      data-action="unit" data-uid="${u.uid}">
    ${art(b.art, "uart")}
    <div class="ubadges"><i class="el">${ELEMENT_GLYPH[u.element]}</i><i class="stg">${"●".repeat(u.stage)}</i>${u.mode === "guard" ? `<i class="guard">🛡</i>` : ""}${atkPreview}</div>
    <div class="uname">${esc(u.name)}</div>
    <div class="ustats"><b class="atk">${effectiveAtk(s, u)}</b><b class="hpv">${u.hp}/${u.maxHp}</b>${u.mode === "guard" ? `<b class="defv">${u.def}</b>` : ""}</div>
    <div class="ust">${statusChips(u)}</div>
    ${mine ? `<div class="asc" title="Ascension">${u.stage < 3 ? `↑${u.ascension}/${need}` : "Sovereign"}${u.infusion ? ` <i class="inf el-${u.infusion}">${ELEMENT_GLYPH[u.infusion]}</i>` : ""}${tr === "ready" ? ` <i class="trial">Trial!</i>` : ""}</div>` : intentText(s, u)}
  </div>`;
}

function targetOk(s: BattleState, cardUid: number, u: Unit) {
  const c = s.hand.find((x) => x.uid === cardUid);
  if (!c) return false;
  const d = cardDef(c.id);
  return (d.target === "enemy" && u.side === "enemy") || (d.target === "ally" && u.side === "player");
}

function qiHtml(s: BattleState) {
  const parts: string[] = [];
  for (let i = 0; i < s.qi.wild; i++) parts.push(`<i class="pip wild">✦</i>`);
  for (const e of ["wood", "fire", "earth", "metal", "water"] as Element[]) for (let i = 0; i < s.qi[e]; i++) parts.push(`<i class="pip el-${e}">${ELEMENT_GLYPH[e]}</i>`);
  return parts.join("") || `<span class="dim">no Qi</span>`;
}

function renderBattle(r: RunState) {
  const s = r.battle!;
  const sel = ui.selectedUnit !== null ? findUnit(s, ui.selectedUnit) : null;
  const hint = ui.attacking !== null ? "Tap an enemy to attack it." : ui.selectedCard !== null ? "Tap a highlighted beast as the target." : ui.spiritIndex !== null ? "Tap one of your beasts." : s.turn === "player" ? "Play cards, then tap your beasts to attack or guard." : "";
  const actionSheet = sel && sel.side === "player" && ui.attacking === null ? (() => {
    const blocker = attackBlocker(s, sel);
    const tr = trialReady(s, sel);
    return `<div class="sheet">
      <div class="sheet-head"><b>${esc(sel.name)}</b> <span class="dim">${STAGE_NAME[sel.stage]} · ${ELEMENT_NAME[sel.element]}</span></div>
      <div class="sheet-btns">
        <button class="primary" data-action="begin-attack" ${blocker ? "disabled" : ""}>⚔ Attack</button>
        <button data-action="mode" data-mode="${sel.mode === "guard" ? "attack" : "guard"}" ${sel.acted || s.turn !== "player" ? "disabled" : ""}>${sel.mode === "guard" ? "⚔ Attack mode" : "🛡 Guard mode"}</button>
        ${sel.stage === 2 && BEASTS[sel.defId].kind === "zodiac" ? `<button data-action="trial" ${tr !== "ready" ? "disabled" : ""}>☯ Trial (2 Qi)</button>` : ""}
        <button class="ghost" data-action="inspect-unit" data-uid="${sel.uid}">Info</button>
        <button class="ghost" data-action="cancel">Close</button>
      </div>
      <p class="sheet-note">${blocker ? esc(blocker) : "Ready to attack."}${sel.stage === 2 && tr !== "ready" && BEASTS[sel.defId].kind === "zodiac" ? ` Trial: ${tr === "need-seal" ? `needs the Seal of the ${cap(BEASTS[sel.defId].animal!)}` : `needs ${ascensionNeeded(s, sel)} Ascension`}.` : ""}</p>
    </div>`;
  })() : "";
  const elementPicker = ui.elementFor ? `<div class="sheet"><div class="sheet-head"><b>Infuse with which element?</b></div><div class="sheet-btns">${(["wood", "fire", "earth", "metal", "water"] as Element[]).map((e) => `<button class="el-btn el-${e}" data-action="pick-element" data-el="${e}">${ELEMENT_GLYPH[e]} ${ELEMENT_NAME[e]}</button>`).join("")}<button class="ghost" data-action="cancel">Cancel</button></div><p class="sheet-note">It will evolve into that element's line.</p></div>` : "";
  return `<main class="battle field-${s.field}">
    <div class="bar">
      <span class="field">Field: ${ELEMENT_GLYPH[s.field]} ${ELEMENT_NAME[s.field]}</span>
      <span class="round">Round ${s.round}</span>
      <button class="chip" data-action="show-log">Log</button>
    </div>
    <section class="side enemy-side">${enemies(s).map((u) => unitHtml(s, u)).join("")}</section>
    <div class="mid">
      <div class="keeper ${ui.selectedCard !== null || ui.attacking !== null ? "" : ""}"><b>Warden</b> ♥ ${s.keeperHp}</div>
      <div class="snares">${Array.from({ length: s.snareSlots }, (_, i) => `<i class="snare ${s.snares[i] ? "set" : ""}" title="Snare slot">${s.snares[i] ? "罠" : ""}</i>`).join("")}</div>
      <div class="spirits">${r.spirits.map((id, i) => `<button class="spirit ${ui.spiritIndex === i ? "sel" : ""}" data-action="spirit" data-i="${i}" title="${esc(SPIRITS[id].text)}">${art(id, "sart")}</button>`).join("")}${Array.from({ length: RUN_RULES.maxSpirits - r.spirits.length }, () => `<i class="spirit empty"></i>`).join("")}</div>
    </div>
    <section class="side player-side">${allies(s).map((u) => unitHtml(s, u)).join("") || `<p class="dim empty-side">Summon a beast from your hand.</p>`}</section>
    <div class="qi"><span>Qi</span>${qiHtml(s)}<span class="wells">Wells: ${s.wells.map((w) => ELEMENT_GLYPH[w]).join("") || "—"}</span></div>
    <p class="hint">${esc(hint)}</p>
    <section class="hand">${s.hand.map((c) => {
      const d = cardDef(c.id);
      const playable = s.turn === "player" && (d.kind === "well" ? !s.wellPlayedThisTurn : canPay(s, d.cost));
      return `<button class="card k-${d.kind} el-${d.element ?? "none"} ${playable ? "" : "unplayable"} ${ui.selectedCard === c.uid ? "sel" : ""}" data-action="card" data-uid="${c.uid}">
        <div class="cost">${d.kind === "well" ? `<i class="pip free">Well</i>` : costHtml(d.cost)}</div>
        ${d.kind === "well" ? `<div class="art glyph el-${d.element}">${ELEMENT_GLYPH[d.element!]}</div>` : art(cardArtKey(d), "art", "符", d.element)}
        <b class="cname">${esc(d.name)}</b>
        ${d.beast ? `<span class="cstats">${BEASTS[d.beast].atk}⚔ ${BEASTS[d.beast].hp}♥</span>` : `<span class="ckind">${d.kind === "snare" ? "Snare" : d.kind === "well" ? "Well" : "Technique"}</span>`}
      </button>`;
    }).join("")}</section>
    <div class="actions">
      <button class="ghost" data-action="inspect-selected" ${ui.selectedCard === null ? "disabled" : ""}>Card info</button>
      <span class="pile">Draw ${s.draw.length} · Discard ${s.discard.length}</span>
      <button class="primary end" data-action="end-turn" ${s.turn !== "player" ? "disabled" : ""}>End turn</button>
    </div>
    ${actionSheet}${elementPicker}
  </main>`;
}

// ------------------------------------------------------------------ other screens

function cardTile(id: string, action: string, extra = "", price?: number, sold?: boolean) {
  const d = cardDef(id);
  return `<button class="ctile ${sold ? "sold" : ""}" data-action="${action}" data-id="${esc(id)}" ${extra} ${sold ? "disabled" : ""}>
    ${d.kind === "well" ? `<div class="art glyph el-${d.element}">${ELEMENT_GLYPH[d.element!]}</div>` : art(cardArtKey(d), "art", "符", d.element)}
    <div class="ctxt"><b>${esc(d.name)}</b> <span class="cost">${d.kind === "well" ? "" : costHtml(d.cost)}</span>
    <small>${d.beast ? `${BEASTS[d.beast].atk}⚔ ${BEASTS[d.beast].hp}♥ · ` : ""}${esc(d.text)}</small>${price !== undefined ? `<span class="price">⛁ ${price}</span>` : ""}</div>
  </button>`;
}

function renderReward(r: RunState) {
  const rw = r.reward!;
  const chest = rw.chest ? `<h3>The chest holds… (choose one)</h3><div class="tiles">${rw.chest.map((it) => {
    if (it.kind === "card") return cardTile(it.id, "take-chest", `data-kind="card"`, undefined, rw.taken.chest);
    const t = it.kind === "seal" ? TALISMANS[`seal-${it.id}`] : TALISMANS[it.id];
    return `<button class="ctile ${rw.taken.chest ? "sold" : ""}" data-action="take-chest" data-id="${it.id}" ${rw.taken.chest ? "disabled" : ""}><div class="art glyph seal">${it.kind === "seal" ? ANIMAL_GLYPH[it.id as never] : "✦"}</div><div class="ctxt"><b>${esc(t.name)}</b><small>${esc(t.text)}</small></div></button>`;
  }).join("")}</div>` : "";
  return `<main class="reward">
    <h2>${rw.chest ? "Treasure" : "Victory"}</h2>
    <p class="sub">+${rw.cash} strings of cash.</p>
    ${chest}
    ${rw.cards.length ? `<h3>Add a card to your deck</h3><div class="tiles">${rw.cards.map((id) => cardTile(id, "take-card", "", undefined, rw.taken.card)).join("")}</div>` : ""}
    ${rw.recruit ? `<h3>A calmed beast offers to join you</h3><div class="tiles">${cardTile(rw.recruit, "take-recruit", "", undefined, rw.taken.card)}</div>` : ""}
    ${rw.talisman ? `<h3>Talisman</h3><div class="tiles"><button class="ctile ${rw.taken.talisman ? "sold" : ""}" data-action="take-talisman" ${rw.taken.talisman ? "disabled" : ""}><div class="art glyph">✦</div><div class="ctxt"><b>${esc(TALISMANS[rw.talisman].name)}</b><small>${esc(TALISMANS[rw.talisman].text)}</small></div></button></div>` : ""}
    ${rw.seals ? `<h3>Claim a Zodiac Seal (choose one)</h3><div class="tiles">${rw.seals.map((a) => `<button class="ctile ${rw.taken.seal ? "sold" : ""}" data-action="take-seal" data-id="${a}" ${rw.taken.seal ? "disabled" : ""}><div class="art glyph seal">${ANIMAL_GLYPH[a]}</div><div class="ctxt"><b>${esc(TALISMANS[`seal-${a}`].name)}</b><small>${esc(TALISMANS[`seal-${a}`].text)}</small></div></button>`).join("")}</div>` : ""}
    <button class="primary" data-action="finish-reward">Continue</button>
  </main>`;
}

function deckList(r: RunState, action: string, filter: (id: string) => boolean = () => true) {
  return `<div class="tiles">${r.deck.filter((c) => filter(c.id)).map((c) => cardTile(c.id, action, `data-uid="${c.uid}"`)).join("")}</div>`;
}

function renderShrine(r: RunState) {
  const heal = Math.round(r.keeper.maxHp * RUN_RULES.restHeal);
  if (ui.shrineMode === "remove") return `<main class="shrine"><h2>Let a card go</h2>${deckList(r, "shrine-remove")}<button data-action="shrine-back">Back</button></main>`;
  if (ui.shrineMode === "attune") {
    if (ui.attuneCard !== null) {
      const c = r.deck.find((x) => x.uid === ui.attuneCard)!;
      const b = BEASTS[cardDef(c.id).beast!];
      return `<main class="shrine"><h2>Attune ${esc(b.name)}</h2><p class="sub">Its card becomes the Kit of another ${cap(b.animal!)} line.</p>
        <div class="tiles">${(["wood", "fire", "earth", "metal", "water"] as Element[]).filter((e) => e !== b.element).map((e) => cardTile(`beast:${kitOf(b.animal!, e)}`, "shrine-attune", `data-el="${e}"`)).join("")}</div>
        <button data-action="shrine-back">Back</button></main>`;
    }
    return `<main class="shrine"><h2>Attune a beast</h2>${deckList(r, "attune-pick", (id) => id.startsWith("beast:") && BEASTS[id.slice(6)].kind === "zodiac")}<button data-action="shrine-back">Back</button></main>`;
  }
  return `<main class="shrine"><h2>⛩ Shrine</h2><p class="sub">Incense and quiet. Choose one.</p>
    <div class="choices">
      <button class="choice" data-action="shrine-rest"><b>Rest</b><span>Heal ${heal} HP.</span></button>
      <button class="choice" data-action="shrine-mode" data-mode="remove"><b>Let go</b><span>Remove a card from your deck.</span></button>
      <button class="choice" data-action="shrine-mode" data-mode="attune"><b>Attune</b><span>Switch a zodiac Kit to another element's line.</span></button>
    </div></main>`;
}

function renderMarket(r: RunState) {
  const m = r.market!;
  return `<main class="market"><h2>⛁ Market</h2><p class="sub">You have ⛁ ${r.cash}.</p>
    <h3>Cards</h3><div class="tiles">${m.cards.map((c, i) => cardTile(c.id, "buy", `data-kind="card" data-i="${i}"`, c.price, c.sold)).join("")}</div>
    <h3>Talismans</h3><div class="tiles">${m.talismans.map((t, i) => `<button class="ctile ${t.sold ? "sold" : ""}" data-action="buy" data-kind="talisman" data-i="${i}" ${t.sold ? "disabled" : ""}><div class="art glyph">✦</div><div class="ctxt"><b>${esc(TALISMANS[t.id].name)}</b><small>${esc(TALISMANS[t.id].text)}</small><span class="price">⛁ ${t.price}</span></div></button>`).join("")}</div>
    <h3>Vessel spirits</h3><div class="tiles">${m.spirits.map((sp, i) => `<button class="ctile ${sp.sold ? "sold" : ""}" data-action="buy" data-kind="spirit" data-i="${i}" ${sp.sold ? "disabled" : ""}>${art(sp.id, "art")}<div class="ctxt"><b>${esc(SPIRITS[sp.id].name)}</b><small>${esc(SPIRITS[sp.id].text)}</small><span class="price">⛁ ${sp.price}</span></div></button>`).join("")}</div>
    ${!m.removed ? `<h3>Card removal (⛁ ${m.removePrice})</h3>${ui.shrineMode === "remove" ? deckList(r, "market-remove") : `<button data-action="shrine-mode" data-mode="remove">Choose a card to remove</button>`}` : ""}
    <button class="primary" data-action="leave">Leave</button></main>`;
}

function renderEvent(r: RunState) {
  const ev = EVENTS.find((e) => e.id === r.event!.id)!;
  return `<main class="event">${art(ev.art, "event-art")}<h2>${esc(ev.title)}</h2><p>${esc(ev.text)}</p>
    ${r.event!.resolved ? `<p class="msg">${esc(r.event!.resolved)}</p><button class="primary" data-action="leave">Continue</button>`
      : `<div class="choices">${ev.options.map((o, i) => `<button class="choice" data-action="event" data-i="${i}"><b>${esc(o.label)}</b><span>${esc(o.detail)}</span></button>`).join("")}</div>`}
  </main>`;
}

function renderEnd(r: RunState) {
  const won = r.screen === "victory";
  return `<main class="endscreen ${won ? "won" : "lost"}"><h2>${won ? "The Hours bow to you" : "Your Keeper falls"}</h2>
    <p class="sub">${won ? "You climbed both Hours and calmed their Sovereigns." : `You reached Act ${r.act}.`}</p>
    <ul class="stats"><li>Fights: ${r.stats.fights}</li><li>Evolutions: ${r.stats.evolutions}</li><li>Beasts calmed: ${r.stats.calmed}</li><li>Deck: ${r.deck.length} cards</li><li>Seals: ${r.seals.length}</li></ul>
    <button class="primary" data-action="new-run">New run</button></main>`;
}

function renderOverlay() {
  const o = ui.overlay;
  if (!o) return "";
  const r = ui.run;
  let body = "";
  if (o === "deck" && r) body = `<h2>Your deck (${r.deck.length})</h2><div class="tiles">${r.deck.map((c) => cardTile(c.id, "inspect-card")).join("")}</div>
    ${r.talismans.filter((t) => TALISMANS[t]).length ? `<h3>Talismans</h3><ul class="plain">${r.talismans.filter((t) => TALISMANS[t]).map((t) => `<li><b>${esc(TALISMANS[t].name)}</b> — ${esc(TALISMANS[t].text)}</li>`).join("")}</ul>` : ""}
    ${r.seals.length ? `<h3>Zodiac Seals</h3><p>${r.seals.map((a) => `${ANIMAL_GLYPH[a]} ${cap(a)}`).join(" · ")}</p>` : ""}`;
  else if (o === "log" && r?.battle) body = `<h2>Battle log</h2><ol class="log">${[...r.battle.log].reverse().map((l) => `<li class="${l.tone ?? ""}">${esc(l.text)}</li>`).join("")}</ol>`;
  else if (o === "help") body = HELP;
  else if (typeof o === "object" && o.kind === "card") {
    const d = cardDef(o.id);
    const b = d.beast ? BEASTS[d.beast] : null;
    body = `${d.kind === "well" ? "" : art(cardArtKey(d), "big-art")}<h2>${esc(d.name)}</h2><p class="cost">${d.kind === "well" ? "" : costHtml(d.cost)}</p>
      ${b ? `<p><b>${b.atk}</b> ATK · <b>${b.hp}</b> HP · <b>${b.def}</b> DEF · ${STAGE_NAME[b.stage]} · ${ELEMENT_NAME[b.element]}</p>` : ""}
      <p>${esc(d.text)}</p>${b?.kind === "zodiac" ? `<p class="dim">Evolves after 2 rounds on the field, into the line of the element it's infused with.</p>` : ""}`;
  } else if (typeof o === "object" && o.kind === "unit" && r?.battle) {
    const u = findUnit(r.battle, o.uid);
    if (u) {
      const b = BEASTS[u.defId];
      body = `${art(b.art, "big-art")}<h2>${esc(u.name)}${b.epithet ? `, ${esc(b.epithet)}` : ""}</h2>
        <p><b>${effectiveAtk(r.battle, u)}</b> ATK · <b>${u.hp}/${u.maxHp}</b> HP · <b>${u.def}</b> DEF · ${STAGE_NAME[u.stage]} · ${ELEMENT_NAME[u.element]}</p>
        <ul class="plain">${u.keywords.map((k) => `<li>${esc(KEYWORD_TEXT[k])}</li>`).join("")}<li>${esc(ELEMENT_TRAIT[u.element])}</li></ul>`;
    }
  }
  return `<div class="overlay" data-action="close-overlay"><div class="panel" data-stop>${body}<button class="primary" data-action="close-overlay">Close</button></div></div>`;
}

const HELP = `<h2>How to play</h2>
<ul class="plain help">
<li><b>Goal:</b> climb the map to the Sovereign at the top of each Act. Two Acts win the run.</li>
<li><b>Qi:</b> you get 2 wild Qi (✦) each turn. Play one <b>Well</b> per turn: it adds 1 Qi of its element every turn for the rest of the fight. Element pips on a card need that element (or wild).</li>
<li><b>Summon</b> beasts from your hand. They can't attack the turn they arrive (unless they have Haste).</li>
<li><b>Tap your beast</b> to <b>Attack</b> (then tap an enemy) or switch to <b>Guard mode</b>. Guard beasts block attacks aimed at you, and their DEF reduces damage. Attack-mode beasts strike back for half their ATK.</li>
<li><b>Enemy intents</b> show what each enemy will do next. Plan around them.</li>
<li><b>Snares</b> are set face down and spring on the enemy turn.</li>
<li><b>Evolution:</b> every round a beast survives it gains Ascension. A Kit evolves into an <b>Adept</b> after 2. Element techniques <b>infuse</b> a beast, and it evolves into <b>that element's line</b>. An Adept with 3 Ascension and its animal's <b>Zodiac Seal</b> can take the <b>Trial</b> (2 Qi) to become a <b>Sovereign</b>.</li>
<li><b>Elements:</b> Wood › Earth › Water › Fire › Metal › Wood. Hitting the element you control deals ×1.5; hitting the one you feed deals ×½.</li>
<li>Evolutions reset after each fight. Seals come from chests and bosses.</li>
</ul>`;

// ------------------------------------------------------------------ input

function clearSelection() {
  ui.selectedCard = null;
  ui.selectedUnit = null;
  ui.attacking = null;
  ui.spiritIndex = null;
  ui.elementFor = null;
}

function after(err: string | null) {
  const r = ui.run;
  if (err) ui.toast = err;
  if (r?.battle) {
    const evo = r.battle.fx.find((f) => f.kind === "evolve");
    if (evo) {
      const u = evo.uid !== undefined ? findUnit(r.battle, evo.uid) : undefined;
      ui.evolveBanner = { name: `${evo.text}`, art: u ? BEASTS[u.defId].art : "" };
    }
    r.battle.fx = [];
  }
  if (r) afterBattleAction(r);
  save();
  render();
}

function onUnitTap(uid: number) {
  const r = ui.run!;
  const s = r.battle!;
  const u = findUnit(s, uid);
  if (!u) return;
  if (ui.spiritIndex !== null) {
    const i = ui.spiritIndex;
    clearSelection();
    return after(useSpirit(r, i, uid));
  }
  if (ui.selectedCard !== null) {
    const cardUid = ui.selectedCard;
    if (!targetOk(s, cardUid, u)) return after("That card can't target this beast.");
    const d = cardDef(s.hand.find((c) => c.uid === cardUid)!.id);
    if (d.effect?.some((e) => e.kind === "infuse" && e.element === "choose")) {
      ui.elementFor = { cardUid, targetUid: uid };
      ui.selectedCard = null;
      return render();
    }
    clearSelection();
    return after(playCard(s, cardUid, { uid }));
  }
  if (ui.attacking !== null) {
    if (u.side !== "enemy") {
      ui.attacking = null;
      ui.selectedUnit = u.uid;
      return render();
    }
    const a = ui.attacking;
    clearSelection();
    return after(beastAttack(s, a, uid));
  }
  if (u.side === "player") {
    ui.selectedUnit = ui.selectedUnit === uid ? null : uid;
    return render();
  }
  ui.overlay = { kind: "unit", uid };
  render();
}

function onCardTap(uid: number) {
  const s = ui.run!.battle!;
  const c = s.hand.find((x) => x.uid === uid);
  if (!c) return;
  const d = cardDef(c.id);
  if (ui.selectedCard === uid) {
    ui.selectedCard = null;
    return render();
  }
  clearSelection();
  if (d.target === "enemy" || d.target === "ally") {
    if (!canPay(s, d.cost)) return after("Not enough Qi.");
    if (d.target === "ally" && !allies(s).length) return after("You have no beasts to target.");
    ui.selectedCard = uid;
    return render();
  }
  after(playCard(s, uid));
}

document.addEventListener("click", (ev) => {
  const el = (ev.target as HTMLElement).closest<HTMLElement>("[data-action]");
  if (!el) return;
  if (el.dataset.action === "close-overlay" && (ev.target as HTMLElement).closest("[data-stop]") && !(ev.target as HTMLElement).matches("button")) return;
  const a = el.dataset.action!;
  const r = ui.run;
  const s = r?.battle;
  ui.toast = null;
  switch (a) {
    case "dismiss-toast": return render();
    case "dismiss-evolve": ui.evolveBanner = null; return render();
    case "new-run": ui.screen = "trine"; return render();
    case "to-title": ui.screen = "title"; return render();
    case "continue": ui.screen = "game"; return render();
    case "pick-trine": ui.trine = el.dataset.id!; return render();
    case "start-run":
      ui.run = newRun(`${Date.now()}-${Math.random()}`, ui.trine);
      ui.screen = "game";
      clearSelection();
      save();
      return render();
    case "help": ui.overlay = "help"; return render();
    case "show-deck": ui.overlay = "deck"; return render();
    case "show-log": ui.overlay = "log"; return render();
    case "close-overlay": ui.overlay = null; return render();
    case "inspect-card": ui.overlay = { kind: "card", id: el.dataset.id! }; return render();
    case "inspect-unit": ui.overlay = { kind: "unit", uid: Number(el.dataset.uid) }; return render();
    case "inspect-selected": if (s && ui.selectedCard !== null) ui.overlay = { kind: "card", id: s.hand.find((c) => c.uid === ui.selectedCard)!.id }; return render();
    case "enter": clearSelection(); return after(enterNode(r!, el.dataset.id!));
    case "unit": return onUnitTap(Number(el.dataset.uid));
    case "card": return onCardTap(Number(el.dataset.uid));
    case "cancel": clearSelection(); return render();
    case "begin-attack": ui.attacking = ui.selectedUnit; ui.selectedUnit = null; return render();
    case "mode": { const u = ui.selectedUnit!; clearSelection(); return after(setMode(s!, u, el.dataset.mode as "attack" | "guard")); }
    case "trial": { const u = ui.selectedUnit!; clearSelection(); return after(trial(s!, u)); }
    case "pick-element": { const f = ui.elementFor!; clearSelection(); return after(playCard(s!, f.cardUid, { uid: f.targetUid, element: el.dataset.el as Element })); }
    case "spirit": {
      const i = Number(el.dataset.i);
      const sp = SPIRITS[r!.spirits[i]];
      clearSelection();
      if (sp.target === "ally") { ui.spiritIndex = i; return render(); }
      return after(useSpirit(r!, i));
    }
    case "end-turn": clearSelection(); return after(endTurn(s!));
    case "take-card": return after(takeReward(r!, "card", el.dataset.id));
    case "take-recruit": return after(takeReward(r!, "recruit", el.dataset.id));
    case "take-talisman": return after(takeReward(r!, "talisman"));
    case "take-seal": return after(takeReward(r!, "seal", el.dataset.id));
    case "take-chest": return after(takeReward(r!, "chest", el.dataset.id));
    case "finish-reward": finishReward(r!); return after(null);
    case "shrine-rest": ui.shrineMode = null; return after(shrineRest(r!));
    case "shrine-mode": ui.shrineMode = el.dataset.mode as "remove" | "attune"; ui.attuneCard = null; return render();
    case "shrine-back": ui.shrineMode = null; ui.attuneCard = null; return render();
    case "shrine-remove":
    case "market-remove": { const res = shrineRemove(r!, Number(el.dataset.uid)); ui.shrineMode = null; return after(res); }
    case "attune-pick": ui.attuneCard = Number(el.dataset.uid); return render();
    case "shrine-attune": { const c = ui.attuneCard!; ui.shrineMode = null; ui.attuneCard = null; return after(shrineAttune(r!, c, el.dataset.el as Element)); }
    case "buy": return after(marketBuy(r!, el.dataset.kind as "card" | "talisman" | "spirit", Number(el.dataset.i)));
    case "event": return after(chooseEvent(r!, Number(el.dataset.i)));
    case "leave": ui.shrineMode = null; leaveNode(r!); return after(null);
  }
});

render();
