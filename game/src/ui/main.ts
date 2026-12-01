// Hour of Ascension — browser UI. Renders the run state as HTML and routes taps to the engine.
// The engine is the source of truth; this file only reads state, calls engine functions, saves
// and re-renders.

import {
  ANIMALS, ANIMAL_GLYPH, BEASTS, ELEMENT_GLYPH, ELEMENT_NAME, ELEMENT_TRAIT, KEYWORD_TEXT, LINES, SPIRITS, STAGE_NAME,
  TALISMANS, TRINES, beastAbility, cardDef, kitOf,
} from "../content.ts";
import {
  RIVAL_KEEPER, RULES, allies, ascensionNeeded, attackBlocker, attackTargets, beastAttack, canPay, directAttackBlocker, effectiveAtk,
  elementMult, endTurn, enemies, feed, feedBlocker, growthBlocker, interceptor, offerCard, playCard, setMode, toBattle, unit as findUnit,
} from "../engine/battle.ts";
import {
  CAMPAIGN_KEY, CAMPAIGN_RULES, EVENTS, RUN_RULES, SAVE_KEY, afterBattleAction, availableNodes, campaignAddToDeck, campaignFinishUpkeep,
  campaignRemoveFromDeck, campaignRun, campaignTakeBonus, chooseEvent, closeCampaignRun, deserialize, deserializeCampaign, enterNode, finishReward, leaveNode,
  marketBuy, newCampaign, newRun, node, serialize, shrineAttune, shrineRemove, shrineRest, takeReward, useSpirit, type CampaignState,
  type GameMode, type RunState,
} from "../engine/run.ts";
import type { BattleState, CardDef, Cost, Element, Unit } from "../types.ts";

const ELEMENTS: Element[] = ["wood", "fire", "earth", "metal", "water"];

// ------------------------------------------------------------------ state

interface Ui {
  run: RunState | null;
  campaign: CampaignState | null;
  screen: "title" | "trine" | "game" | "campaign" | "upkeep" | "deckedit";
  offering: boolean; // choosing a card to offer for Qi
  rewardRemove: boolean; // choosing a card to let go instead of a reward card
  trine: string;
  trineMode: GameMode;
  selectedCard: number | null; // card uid in hand awaiting a target
  selectedUnit: number | null; // your beast whose actions are open
  attacking: number | null; // your beast choosing an attack target
  spiritIndex: number | null; // spirit awaiting an ally target
  elementFor: { cardUid: number; targetUid: number } | null;
  feedFor: number | null; // your beast awaiting a choice of Qi
  overlay: null | "deck" | "log" | "help" | "campaign-deck" | { kind: "card"; id: string } | { kind: "unit"; uid: number };
  shrineMode: null | "remove" | "attune";
  attuneCard: number | null;
  toast: string | null;
  evolveBanner: { name: string; art: string } | null;
}

const ui: Ui = {
  run: loadRun(),
  campaign: loadCampaign(),
  screen: "title",
  trine: "fire",
  trineMode: "roguelike",
  offering: false,
  rewardRemove: false,
  selectedCard: null,
  selectedUnit: null,
  attacking: null,
  spiritIndex: null,
  elementFor: null,
  feedFor: null,
  overlay: null,
  shrineMode: null,
  attuneCard: null,
  toast: null,
  evolveBanner: null,
};

function loadRun(): RunState | null {
  try {
    const t = localStorage.getItem(SAVE_KEY);
    return t ? deserialize(t) : null;
  } catch {
    return null;
  }
}
function loadCampaign(): CampaignState | null {
  try {
    const t = localStorage.getItem(CAMPAIGN_KEY);
    return t ? deserializeCampaign(t) : null;
  } catch {
    return null;
  }
}
function save() {
  try {
    if (ui.run) localStorage.setItem(SAVE_KEY, serialize(ui.run));
    else localStorage.removeItem(SAVE_KEY);
    if (ui.campaign) localStorage.setItem(CAMPAIGN_KEY, JSON.stringify(ui.campaign));
  } catch {
    /* storage unavailable (private mode): the game still plays, it just won't resume */
  }
}

const $app = document.getElementById("app")!;
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

// ------------------------------------------------------------------ art

/** <img> for an art key, trying FLUX art, then the SVG placeholder, then a glyph tile. */
function art(key: string | undefined, cls = "art", glyph = "?", element?: Element) {
  if (!key) return `<div class="${cls} glyph el-${element ?? "none"}">${glyph}</div>`;
  const isCard = key.startsWith("card:");
  const id = isCard ? key.slice(5) : key;
  const primary = isCard ? `../art/generated/card-${id}.jpg` : `../art/generated/${id}.jpg`;
  const fallback = isCard ? `../art/cards/${id}.svg` : `../art/creatures/${id}.svg`;
  return `<img class="${cls}" src="${primary}" data-fallback="${fallback}" alt="" draggable="false" onerror="if(this.dataset.fallback){this.src=this.dataset.fallback;this.dataset.fallback='';}else{this.style.visibility='hidden'}">`;
}

const cardArtKey = (def: CardDef) => def.art ?? (def.beast ? BEASTS[def.beast].art : undefined);

function costHtml(c: Cost) {
  const pips = Object.entries(c.pips ?? {}).flatMap(([e, n]) => Array.from({ length: n as number }, () => `<i class="pip el-${e}">${ELEMENT_GLYPH[e as Element]}</i>`));
  const gen = c.generic ? [`<i class="pip generic">${c.generic}</i>`] : [];
  return [...pips, ...gen].join("") || `<i class="pip free">0</i>`;
}

const KIND_LABEL: Record<string, string> = { beast: "Beast", technique: "Technique", snare: "Snare", well: "Well" };
const KEYWORD_NAME = (k: string) => KEYWORD_TEXT[k as keyof typeof KEYWORD_TEXT].split(":")[0];

/** The rules text a card face shows (short); the tooltip shows the full version. */
function cardShortText(d: CardDef) {
  if (d.beast) {
    const b = BEASTS[d.beast];
    return beastAbility(d.beast)?.text ?? [...b.keywords.map(KEYWORD_NAME)].join(" · ");
  }
  return d.text;
}

/** Where a beast's evolution goes if fed Qi of `el`. */
function nextForm(u: Unit, el: Element | null): string | null {
  const b = BEASTS[u.defId];
  const lineId = b.kind === "zodiac" && el ? ANIMALS[b.animal!].lines[el] : b.line;
  const id = LINES[lineId]?.[u.stage];
  return id ? BEASTS[id].name : null;
}

// ------------------------------------------------------------------ tooltips (hover on desktop, long-press on phones)

/** A beast's history: its lore, habitat and the real folklore it draws on. `full` shows all of it. */
function historyHtml(beastId: string, full: boolean) {
  const b = BEASTS[beastId];
  if (!b?.lore) return "";
  if (!full) {
    const first = b.lore.split(/(?<=[.!?])\s/)[0];
    return `<p class="lore">${esc(first)}</p>`;
  }
  return `<div class="history"><h4>History</h4><p class="lore">${esc(b.lore)}</p>
    ${b.habitat ? `<p class="dim"><b>Found:</b> ${esc(b.habitat)}</p>` : ""}
    ${b.folklore ? `<p class="dim"><b>Folklore (${esc(b.folklore.region)}):</b> ${esc(b.folklore.tradition)}</p>` : ""}</div>`;
}

function tipFor(key: string, full = false): string {
  const [kind, ...rest] = key.split(":");
  const val = rest.join(":");
  const s = ui.run?.battle;
  if (kind === "card") {
    const d = cardDef(val);
    const b = d.beast ? BEASTS[d.beast] : null;
    const lines: string[] = [];
    if (b) {
      lines.push(`<p class="tstats"><b>${b.atk}</b> ATK · <b>${b.hp}</b> HP · <b>${b.def}</b> DEF</p>`);
      lines.push(`<p class="dim">${STAGE_NAME[b.stage]} · ${ELEMENT_NAME[b.element]} · ${b.kind === "zodiac" ? `${cap(b.animal!)} line` : "Wanderer"}</p>`);
      const ab = beastAbility(b.id);
      if (ab) lines.push(`<p class="ability">${esc(ab.text)}${ab.when === "arrival" ? " <span class=\"dim\">(also when it evolves into this)</span>" : ""}</p>`);
      lines.push(historyHtml(b.id, full));
      lines.push(`<ul>${b.keywords.map((k) => `<li>${esc(KEYWORD_TEXT[k])}</li>`).join("")}<li>${esc(ELEMENT_TRAIT[b.element])}</li></ul>`);
      if (LINES[b.line]?.[b.stage]) lines.push(`<p class="dim">Evolves when fed ${b.stage === 1 ? RULES.kitToAdept : RULES.adeptToSovereign} Qi${b.stage === 2 && b.kind === "zodiac" ? " (needs its Zodiac Seal)" : ""}.</p>`);
    } else {
      lines.push(`<p>${esc(d.text)}</p>`);
      if (d.kind === "snare") lines.push(`<p class="dim">Set face down. Springs by itself on the enemy turn.</p>`);
    }
    return `<div class="thead"><b>${esc(d.name)}</b><span class="cost">${d.kind === "well" ? "" : costHtml(d.cost)}</span></div><p class="tkind">${KIND_LABEL[d.kind]}${d.element ? ` · ${ELEMENT_NAME[d.element]}` : ""}</p>${lines.join("")}`;
  }
  if (kind === "unit" && s) {
    const u = findUnit(s, Number(val));
    if (!u) return "";
    const b = BEASTS[u.defId];
    const mine = u.side === "player";
    const st: Record<string, string> = { burn: "Burn: takes damage each round", poison: "Poison: takes damage each round", soak: "Soak: −1 ATK each", stun: "Stunned: skips its next action", root: "Rooted: can't attack", charged: "Charged: next attack hits twice as hard" };
    const statuses = Object.entries(u.statuses).filter(([, v]) => v).map(([k, v]) => `<li>${esc(st[k] ?? k)} (${v})</li>`).join("");
    const grow = mine && !growthBlocker(s, u) ? `<p class="gold">Fed ${u.ascension}/${ascensionNeeded(s, u)} Qi → ${esc(nextForm(u, u.infusion) ?? "?")}</p>` : mine ? `<p class="dim">${esc(growthBlocker(s, u))}</p>` : "";
    return `<div class="thead"><b>${esc(u.name)}</b><span class="dim">${STAGE_NAME[u.stage]}</span></div>
      <p class="tstats"><b>${effectiveAtk(s, u)}</b> ATK · <b>${u.hp}/${u.maxHp}</b> HP · <b>${u.def}</b> DEF${u.block ? ` · ${u.block} block` : ""}</p>
      <p class="tkind">${u.mode === "guard" ? "🛡 Guard mode: DEF soaks up to half of each hit, and it protects its Keeper from direct attacks. It can't attack." : "⚔ Attack mode: can attack, and strikes back for half its ATK when hit."}</p>
      ${beastAbility(u.defId) ? `<p class="ability ${mine ? "" : "foe"}">${esc(beastAbility(u.defId)!.text)}</p>` : ""}${grow}<ul>${u.keywords.map((k) => `<li>${esc(KEYWORD_TEXT[k])}</li>`).join("")}<li>${esc(ELEMENT_TRAIT[u.element])}</li>${statuses}</ul>
      ${!mine && u.intent ? `<p class="bad">Next: ${intentWords(s, u)}</p>` : ""}${b.epithet ? `<p class="dim"><i>${esc(b.epithet)}</i></p>` : ""}${historyHtml(u.defId, full)}`;
  }
  if (kind === "rival" && s?.rival) {
    const r = s.rival;
    const guarded = directAttackBlocker(s);
    return `<div class="thead"><b>${esc(r.name)}</b><span class="dim">${esc(r.title)}</span></div>
      <p class="tstats">♥ <b>${r.hp}/${r.maxHp}</b> · Hand <b>${r.hand.length}</b> · Deck <b>${r.deck.length}</b></p>
      <p>Bring their HP to 0 to win. ${guarded ? "Right now a beast in Guard mode protects them: calm it or wait for it to switch to Attack." : "No beast is guarding them: your beasts can attack them directly."}</p>
      <p class="dim">They draw a card and summon or play techniques after their attacks each turn (Qi ${Math.min(r.maxQi, s.round + 1)} next turn).</p>`;
  }
  if (kind === "keeper" && s) return `<div class="thead"><b>Your Keeper</b></div><p class="tstats">♥ <b>${s.keeperHp}/${s.keeperMaxHp}</b></p><p>If this reaches 0 the run ends. Beasts in Guard mode stop every single-target attack from reaching you.</p>`;
  if (kind === "spirit") return `<div class="thead"><b>${esc(SPIRITS[val].name)}</b><span class="dim">Vessel spirit</span></div><p>${esc(SPIRITS[val].text)}</p><p class="dim">Single use. Release it any time on your turn.</p>`;
  if (kind === "text") return `<p>${esc(decodeURIComponent(val))}</p>`;
  return "";
}

const $tip = document.createElement("div");
$tip.className = "tip";
$tip.hidden = true;
document.body.appendChild($tip);
let tipPinned = false;

function showTip(el: HTMLElement, pinned: boolean) {
  const html = tipFor(el.dataset.tip!, pinned);
  if (!html) return;
  $tip.innerHTML = html + (pinned ? `<p class="tclose">Tap anywhere to close</p>` : "");
  $tip.hidden = false;
  $tip.classList.toggle("pinned", pinned);
  tipPinned = pinned;
  if (pinned) {
    $tip.style.left = "";
    $tip.style.top = "";
    return;
  }
  const r = el.getBoundingClientRect();
  const w = $tip.offsetWidth;
  const h = $tip.offsetHeight;
  const left = Math.min(window.innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2));
  const top = r.top - h - 8 > 8 ? r.top - h - 8 : Math.min(window.innerHeight - h - 8, r.bottom + 8);
  $tip.style.left = `${left}px`;
  $tip.style.top = `${top}px`;
}
function hideTip() {
  $tip.hidden = true;
  tipPinned = false;
}

document.addEventListener("pointerover", (ev) => {
  if (ev.pointerType !== "mouse") return;
  const el = (ev.target as HTMLElement).closest<HTMLElement>("[data-tip]");
  if (el) showTip(el, false);
});
document.addEventListener("pointerout", (ev) => {
  if (ev.pointerType !== "mouse" || tipPinned) return;
  const to = ev.relatedTarget as HTMLElement | null;
  const from = (ev.target as HTMLElement).closest("[data-tip]");
  if (from && to && from.contains(to)) return;
  hideTip();
});

// Long-press (touch): show the details pinned, and swallow the tap that ends the press.
let pressTimer: number | undefined;
let pressStart: { x: number; y: number } | null = null;
let swallowClick = false;
document.addEventListener("pointerdown", (ev) => {
  if (ev.pointerType === "mouse") return;
  if (tipPinned) {
    hideTip();
    swallowClick = true;
    return;
  }
  const el = (ev.target as HTMLElement).closest<HTMLElement>("[data-tip]");
  if (!el) return;
  pressStart = { x: ev.clientX, y: ev.clientY };
  pressTimer = window.setTimeout(() => {
    showTip(el, true);
    swallowClick = true;
  }, 420);
});
const cancelPress = () => {
  window.clearTimeout(pressTimer);
  pressStart = null;
};
document.addEventListener("pointerup", cancelPress);
document.addEventListener("pointercancel", cancelPress);
document.addEventListener("pointermove", (ev) => {
  if (pressStart && Math.hypot(ev.clientX - pressStart.x, ev.clientY - pressStart.y) > 10) cancelPress();
});
document.addEventListener("contextmenu", (ev) => {
  if ((ev.target as HTMLElement).closest("[data-tip]")) ev.preventDefault();
});

// ------------------------------------------------------------------ render

function render() {
  hideTip();
  const r = ui.run;
  let html = "";
  if (ui.screen === "trine") html = renderTrine();
  else if (ui.screen === "campaign") html = renderCampaign();
  else if (ui.screen === "upkeep") html = renderUpkeep();
  else if (ui.screen === "deckedit") html = renderDeckEdit();
  else if (ui.screen === "title" || !r) html = renderTitle();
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
  if (r?.screen === "battle" && ui.screen === "game") requestAnimationFrame(drawArrows);
}

// ------------------------------------------------------------------ title (a framed, old-school MMO-style menu)

function renderTitle() {
  const r = ui.run;
  const canContinue = r && r.screen !== "victory" && r.screen !== "defeat";
  const backdrop = LINES[ANIMALS.dragon.lines.earth][2];
  return `<main class="title retro" style="--backdrop:url('../art/generated/${backdrop}.jpg')">
    <div class="logo"><span class="logo-top">Zodiac Ascendant</span><span class="logo-main">Hour of Ascension</span></div>
    <section class="frame">
      <div class="frame-inner">
        <p class="welcome">Welcome, Keeper</p>
        <p class="frame-sub">${canContinue ? `A ${r!.mode === "campaign" ? "campaign" : "roguelike"} run is waiting for you (Act ${r!.act}).` : "Summon beasts, feed them Qi, and climb to the Sovereigns."}</p>
        <div class="frame-btns">
          ${canContinue ? `<button class="rbtn" data-action="continue">Continue run</button>` : ""}
          <button class="rbtn" data-action="new-run">New run</button>
          <button class="rbtn" data-action="campaign">Campaign</button>
          <button class="rbtn" data-action="help">How to play</button>
        </div>
      </div>
    </section>
    <p class="fine retro-fine">Prototype · progress saves in this browser · <a href="../">Card Codex</a></p>
  </main>`;
}

function renderTrine() {
  const camp = ui.trineMode === "campaign";
  return `<main class="trine-pick">
    <h2>${camp ? "Found a campaign" : "Choose your Trine"}</h2>
    <p class="sub">${camp ? "Your campaign deck starts from this Trine and keeps everything you win, run after run." : "Three bonded animals start in your deck as Kits, with Wells of their elements."}</p>
    <div class="trines">${TRINES.map((t) => `
      <button class="trine ${ui.trine === t.id ? "on" : ""}" data-action="pick-trine" data-id="${t.id}">
        <div class="trine-art">${t.animals.map((a) => art(kitOf(a, ANIMALS[a].native), "mini")).join("")}</div>
        <b>${t.name}</b><span>${t.animals.map((a) => `${ANIMAL_GLYPH[a]} ${cap(a)}`).join(" · ")}</span><small>${t.feel}</small>
      </button>`).join("")}</div>
    <button class="primary" data-action="start-run">${camp ? "Found the campaign" : "Begin the climb"}</button>
    <button data-action="to-title">Back</button>
  </main>`;
}

function renderCampaign() {
  const c = ui.campaign;
  const active = ui.run && ui.run.mode === "campaign" && ui.run.screen !== "victory" && ui.run.screen !== "defeat";
  if (!c) return `<main class="campaign"><h2>Campaign</h2>
    <p class="sub">One deck for every run. Cards you win stay in it; hands are kept between turns, like a duel. Between runs you tend the deck: let a few cards go and take a legacy card.</p>
    <button class="primary" data-action="found-campaign">Found a campaign</button><button data-action="to-title">Back</button></main>`;
  const trine = TRINES.find((t) => t.id === c.trine)!;
  return `<main class="campaign"><h2>Campaign</h2>
    <p class="sub">${esc(trine.name)} · ${c.runs} run${c.runs === 1 ? "" : "s"} · ${c.wins} won · best: ${c.bestAct >= 3 ? "both Acts" : c.bestAct ? `Act ${c.bestAct}` : "—"}</p>
    <ul class="plain"><li>Your deck carries from run to run (${c.deck.length} cards).</li><li>You keep your hand: ${RULES.handSize} cards to start a fight, then ${RULES.keepHandDraw} each turn (hand limit ${RULES.handLimit}).</li><li>Every card you win joins your collection. Between runs, build the deck from it (${CAMPAIGN_RULES.minDeck}–${CAMPAIGN_RULES.maxDeck} cards) and take a legacy card.</li></ul>
    ${active ? `<button class="primary" data-action="continue">Continue campaign run</button>` : `<button class="primary" data-action="campaign-run">Start a run with this deck</button>`}
    ${active ? `<button data-action="campaign-deck">View campaign deck</button>` : `<button data-action="deck-edit">Build your deck (${c.deck.length} in deck · ${c.collection.length} owned)</button>`}
    <button data-action="found-campaign">Start a new campaign</button>
    <button data-action="to-title">Back</button></main>`;
}

function renderUpkeep() {
  const c = ui.campaign;
  const u = c?.upkeep;
  if (!c || !u) return renderCampaign();
  return `<main class="campaign upkeep"><h2>${u.result === "victory" ? "A victorious return" : "You return to camp"}</h2>
    <p class="sub">${u.added} new card${u.added === 1 ? "" : "s"} joined your collection this run. Your deck holds ${c.deck.length}.</p>
    <h3>Take a legacy card</h3>
    <div class="tiles">${u.bonus.map((id) => cardTile(id, "upkeep-bonus", "", undefined, u.bonusTaken)).join("")}</div>
    <button class="primary" data-action="upkeep-edit">Build your deck</button>
    <button data-action="upkeep-done">Done</button></main>`;
}

/** Groups a list of card ids into [id, count] pairs, beasts first. */
function grouped(ids: string[]): [string, number][] {
  const m = new Map<string, number>();
  for (const id of ids) m.set(id, (m.get(id) ?? 0) + 1);
  const order = (id: string) => ({ beast: 0, technique: 1, snare: 2, well: 3 })[cardDef(id).kind];
  return [...m.entries()].sort((a, b) => order(a[0]) - order(b[0]) || cardDef(a[0]).name.localeCompare(cardDef(b[0]).name));
}

function renderDeckEdit() {
  const c = ui.campaign;
  if (!c) return renderCampaign();
  const inDeck = grouped(c.deck);
  const spare = new Map<string, number>();
  for (const [id, n] of grouped(c.collection)) {
    const left = n - c.deck.filter((x) => x === id).length;
    if (left > 0) spare.set(id, left);
  }
  const row = (id: string, n: number, action: string, sign: string) => {
    const d = cardDef(id);
    const b = d.beast ? BEASTS[d.beast] : null;
    return `<button class="drow k-${d.kind} el-${d.element ?? "none"}" data-action="${action}" data-id="${esc(id)}" data-tip="card:${esc(id)}">
      <span class="dcost">${d.kind === "well" ? "Well" : costHtml(d.cost)}</span><b>${esc(d.name)}</b>
      <small>${b ? `${b.atk}⚔ ${b.hp}♥ · ${esc(beastAbility(b.id)?.text ?? "")}` : esc(d.text)}</small><span class="dn">×${n}</span><span class="dsign">${sign}</span></button>`;
  };
  const kinds = (list: [string, number][]) => {
    const count = (k: string) => list.filter(([id]) => cardDef(id).kind === k).reduce((n, [, x]) => n + x, 0);
    return `${count("beast")} beasts · ${count("technique")} techniques · ${count("snare")} snares · ${count("well")} wells`;
  };
  return `<main class="deckedit"><h2>Build your deck</h2>
    <p class="sub">Tap a card in your deck to take it out, or one from your collection to put it in. ${CAMPAIGN_RULES.minDeck}–${CAMPAIGN_RULES.maxDeck} cards. A thinner deck draws its best cards more often.</p>
    <h3>Deck — ${c.deck.length} cards</h3><p class="dim small">${kinds(inDeck)}</p>
    <div class="drows">${inDeck.map(([id, n]) => row(id, n, "deck-out", "−")).join("")}</div>
    <h3>Collection (not in deck)</h3>
    <div class="drows">${[...spare.entries()].map(([id, n]) => row(id, n, "deck-in", "+")).join("") || `<p class="dim">Every card you own is in the deck. Win more in your runs.</p>`}</div>
    <button class="primary" data-action="deck-edit-done">Done</button></main>`;
}

function renderTop(r: RunState) {
  const hp = r.battle ? r.battle.keeperHp : r.keeper.hp;
  return `<header class="top">
    <span class="hp" title="Keeper HP">♥ ${hp}/${r.keeper.maxHp}</span>
    <span class="cash" title="Strings of cash">⛁ ${r.cash}</span>
    <span class="act">Act ${r.act}${r.mode === "campaign" ? " · Campaign" : ""}</span>
    <button class="chip" data-action="show-deck">Deck ${r.deck.length}</button>
    <span class="seals" title="Zodiac Seals">${r.seals.map((a) => `<i class="sealchip">${ANIMAL_GLYPH[a]}</i>`).join("")}</span>
    <span class="tal" title="Talismans">${r.talismans.length ? `✦${r.talismans.length}` : ""}</span>
    <button class="chip ghost" data-action="to-title" title="Menu">☰</button>
    <button class="chip ghost" data-action="help">?</button>
  </header>`;
}

// ------------------------------------------------------------------ map

const NODE_ICON: Record<string, string> = { fight: "⚔", elite: "☠", shrine: "⛩", market: "⛁", event: "?", chest: "✧", boss: "♛" };
const NODE_NAME: Record<string, string> = { fight: "Wild beasts", elite: "Rival Keeper", shrine: "Shrine", market: "Market", event: "Folklore", chest: "Chest", boss: "Hour Keeper" };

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

function intentWords(s: BattleState, e: Unit) {
  const it = e.intent!;
  const tgt = (t?: number) => {
    const hit = interceptor(s, t ?? 0);
    const name = hit === 0 ? "you" : findUnit(s, hit)?.name ?? "you";
    return hit !== (t ?? 0) ? `${name} (guarding)` : name;
  };
  switch (it.kind) {
    case "attack": return `attacks ${tgt(it.target)} for ${it.amount}${it.times > 1 ? ` ×${it.times}` : ""}`;
    case "attack-all": return `attacks all your beasts for ${it.amount}`;
    case "guard": return s.rival ? "stays in Guard mode" : `braces for ${it.amount} block`;
    case "buff": return `rallies its pack (+${it.amount} ATK)`;
    case "heal": return `heals its side ${it.amount}`;
    case "summon": return `calls ${BEASTS[it.beast!]?.name ?? "help"}`;
    case "charge": return "gathers strength (next attack ×2)";
  }
}

function intentText(s: BattleState, e: Unit) {
  const it = e.intent;
  if (!it) return `<span class="intent dim">${e.summonedThisTurn ? "just arrived" : "…"}</span>`;
  if (e.statuses.stun) return `<span class="intent good">Stunned</span>`;
  switch (it.kind) {
    case "attack": return `<span class="intent bad">⚔ ${it.amount}${it.times > 1 ? `×${it.times}` : ""}</span>`;
    case "attack-all": return `<span class="intent bad">⚔ ${it.amount} → all</span>`;
    case "guard": return `<span class="intent">🛡 ${s.rival ? "Guard" : `+${it.amount}`}</span>`;
    case "buff": return `<span class="intent bad">▲ +${it.amount} ATK</span>`;
    case "heal": return `<span class="intent">✚ ${it.amount}</span>`;
    case "summon": return `<span class="intent bad">✦ calls help</span>`;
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

function growthHtml(s: BattleState, u: Unit) {
  const blocked = growthBlocker(s, u);
  if (u.stage === 3) return `<div class="asc">Sovereign</div>`;
  if (blocked) return `<div class="asc dim">${u.stage === 2 && BEASTS[u.defId].kind === "zodiac" ? "needs Seal" : "final form"}</div>`;
  const need = ascensionNeeded(s, u);
  return `<div class="asc"><span class="qbar">${Array.from({ length: need }, (_, i) => `<i class="${i < u.ascension ? "on" : ""}"></i>`).join("")}</span>${u.infusion ? `<i class="inf el-${u.infusion}">${ELEMENT_GLYPH[u.infusion]}</i>` : ""}</div>`;
}

function unitHtml(s: BattleState, u: Unit) {
  const b = BEASTS[u.defId];
  const mine = u.side === "player";
  const selectable =
    (ui.selectedCard !== null && targetOk(s, ui.selectedCard, u)) ||
    (ui.attacking !== null && !mine) ||
    (ui.spiritIndex !== null && mine);
  const canAct = mine && s.turn === "player" && !attackBlocker(s, u);
  const atkPreview = ui.attacking !== null && !mine ? (() => {
    const a = findUnit(s, ui.attacking!)!;
    const m = elementMult(a.element, u.element);
    return m !== 1 ? `<i class="mult ${m > 1 ? "good" : "bad"}">${m > 1 ? "×1.5" : "×½"}</i>` : "";
  })() : "";
  return `<div class="unit ${u.side} el-${u.element} ${u.mode} ${selectable ? "targetable" : ""} ${ui.selectedUnit === u.uid || ui.attacking === u.uid ? "sel" : ""} ${canAct ? "ready" : ""}"
      data-action="unit" data-uid="${u.uid}" data-tip="unit:${u.uid}">
    ${art(b.art, "uart")}
    <div class="ubadges"><i class="el">${ELEMENT_GLYPH[u.element]}</i><i class="stg">${"●".repeat(u.stage)}</i>${u.mode === "guard" ? `<i class="guard">🛡 Guard</i>` : ""}${atkPreview}</div>
    <div class="uname">${esc(u.name)}</div>
    <div class="ustats"><b class="atk">${effectiveAtk(s, u)}</b><b class="hpv">${u.hp}/${u.maxHp}</b>${u.mode === "guard" ? `<b class="defv">${u.def}</b>` : ""}</div>
    <div class="ust">${statusChips(u)}</div>
    ${mine ? growthHtml(s, u) : intentText(s, u)}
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
  for (const e of ELEMENTS) for (let i = 0; i < s.qi[e]; i++) parts.push(`<i class="pip el-${e}">${ELEMENT_GLYPH[e]}</i>`);
  return parts.join("") || `<span class="dim">no Qi</span>`;
}

function phaseBar(s: BattleState) {
  const step = s.turn !== "player" ? 3 : s.phase === "main" ? 1 : 2;
  const names = ["Main", "Battle", "End"];
  const tips = [
    "Main phase: play cards, raise a Well, set modes and feed Qi to your beasts.",
    "Battle phase: tap your ready beasts to attack. No more cards this turn.",
    "End: the enemy acts, then a new turn begins.",
  ];
  return `<div class="phases">${names.map((n, i) => `<span class="${i + 1 === step ? "on" : i + 1 < step ? "done" : ""}" data-tip="text:${encodeURIComponent(tips[i])}">${i + 1}. ${n}</span>`).join("<b>›</b>")}</div>`;
}

function rivalHtml(s: BattleState) {
  const r = s.rival!;
  const guarded = directAttackBlocker(s);
  const targetable = ui.attacking !== null && !guarded;
  return `<div class="rival ${targetable ? "targetable" : ""} ${guarded ? "guarded" : ""}" id="keeper-rival" data-action="rival" data-tip="rival">
    <div class="rival-id"><b>${esc(r.name)}</b><small>${esc(r.title)}</small></div>
    <span class="rhp">♥ ${r.hp}/${r.maxHp}</span>
    <span class="rhand" title="Cards in their hand">${Array.from({ length: Math.min(r.hand.length, 7) }, () => `<i class="cardback"></i>`).join("")}<b>${r.hand.length}</b></span>
    <span class="rdeck" title="Cards left in their deck">Deck ${r.deck.length}</span>
    ${guarded ? `<span class="rguard">🛡 guarded</span>` : ""}
  </div>`;
}

function renderBattle(r: RunState) {
  const s = r.battle!;
  const sel = ui.selectedUnit !== null ? findUnit(s, ui.selectedUnit) : null;
  const hint = ui.offering ? "Tap a card in your hand to offer it for 1 wild Qi."
    : ui.attacking !== null ? (s.rival && !directAttackBlocker(s) ? "Tap an enemy beast, or their Keeper, to attack." : "Tap an enemy beast to attack it.")
    : ui.selectedCard !== null ? "Tap a highlighted beast as the target."
    : ui.spiritIndex !== null ? "Tap one of your beasts."
    : s.turn !== "player" ? ""
    : s.phase === "main" ? "Main phase: play cards, set modes, feed Qi. Hold or hover any card for details."
    : "Battle phase: tap a ready beast (gold edge) to attack.";
  const actionSheet = sel && sel.side === "player" && ui.attacking === null && ui.feedFor === null ? (() => {
    const blocker = attackBlocker(s, sel);
    const fb = feedBlocker(s, sel);
    const modeBlocked = s.phase !== "main" || sel.modeSet || sel.acted;
    const growth = growthBlocker(s, sel);
    return `<div class="sheet">
      <div class="sheet-head"><b>${esc(sel.name)}</b> <span class="dim">${STAGE_NAME[sel.stage]} · ${ELEMENT_NAME[sel.element]} · ${sel.mode === "guard" ? "Guard" : "Attack"} mode</span></div>
      <div class="sheet-btns">
        <button class="primary" data-action="begin-attack" ${blocker ? "disabled" : ""}>⚔ Attack${s.phase === "main" && !blocker ? " (to Battle)" : ""}</button>
        <button data-action="mode" data-mode="${sel.mode === "guard" ? "attack" : "guard"}" ${modeBlocked ? "disabled" : ""}>${sel.mode === "guard" ? "⚔ Attack mode" : "🛡 Guard mode"}</button>
        <button data-action="feed" ${fb ? "disabled" : ""}>☯ Feed Qi</button>
        <button class="ghost" data-action="inspect-unit" data-uid="${sel.uid}">Info</button>
        <button class="ghost" data-action="cancel">Close</button>
      </div>
      <p class="sheet-note">${esc(blocker ?? "Ready to attack.")} ${growth ? esc(growth) : `Fed ${sel.ascension}/${ascensionNeeded(s, sel)} Qi toward ${esc(nextForm(sel, sel.infusion) ?? "its next form")}${sel.fedThisTurn ? ` (${sel.fedThisTurn}/${RULES.feedPerTurn} this turn)` : ""}.`}${fb && !growth ? ` ${esc(fb)}` : ""}</p>
    </div>`;
  })() : "";
  const feedSheet = ui.feedFor !== null ? (() => {
    const u = findUnit(s, ui.feedFor!);
    if (!u) return "";
    const zodiac = BEASTS[u.defId].kind === "zodiac";
    const kinds = (["wild", ...ELEMENTS] as (Element | "wild")[]).filter((k) => s.qi[k] > 0);
    return `<div class="sheet"><div class="sheet-head"><b>Feed ${esc(u.name)} which Qi?</b></div>
      <div class="sheet-btns">${kinds.map((k) => `<button class="el-btn ${k === "wild" ? "" : `el-${k}`}" data-action="feed-kind" data-kind="${k}">${k === "wild" ? "✦ Wild" : `${ELEMENT_GLYPH[k]} ${ELEMENT_NAME[k]}`} ×${s.qi[k]}${zodiac ? `<small>→ ${esc(nextForm(u, k === "wild" ? u.infusion : k) ?? "?")}</small>` : ""}</button>`).join("")}<button class="ghost" data-action="cancel">Cancel</button></div>
      <p class="sheet-note">${zodiac ? "Element Qi also sets which element's line it evolves into. Wild Qi keeps its current path." : "Wanderers have one line: any Qi will do."} Fed ${u.ascension}/${ascensionNeeded(s, u)}.</p></div>`;
  })() : "";
  const elementPicker = ui.elementFor ? `<div class="sheet"><div class="sheet-head"><b>Infuse with which element?</b></div><div class="sheet-btns">${ELEMENTS.map((e) => `<button class="el-btn el-${e}" data-action="pick-element" data-el="${e}">${ELEMENT_GLYPH[e]} ${ELEMENT_NAME[e]}</button>`).join("")}<button class="ghost" data-action="cancel">Cancel</button></div><p class="sheet-note">It will evolve into that element's line.</p></div>` : "";
  const mainBtn = s.turn !== "player" ? `<button class="primary end" disabled>Enemy turn</button>`
    : s.phase === "main" ? `<button class="primary end" data-action="to-battle">⚔ To Battle</button>`
    : `<button class="primary end" data-action="end-turn">End turn</button>`;
  return `<main class="battle field-${s.field} phase-${s.phase}">
    <svg class="arrows" id="arrows" aria-hidden="true"></svg>
    <div class="bar">
      <span class="field" data-tip="text:${encodeURIComponent(`Field: beasts of ${ELEMENT_NAME[s.field]} get +1 ATK here.`)}">Field: ${ELEMENT_GLYPH[s.field]} ${ELEMENT_NAME[s.field]}</span>
      <span class="round">Round ${s.round}</span>
      <button class="chip" data-action="show-log">Log</button>
    </div>
    ${phaseBar(s)}
    ${s.rival ? rivalHtml(s) : ""}
    <section class="side enemy-side">${enemies(s).map((u) => unitHtml(s, u)).join("") || `<p class="dim empty-side">${s.rival ? "No beasts guard them. Strike!" : ""}</p>`}</section>
    <div class="mid">
      <div class="keeper" id="keeper-me" data-tip="keeper"><b>You</b> ♥ ${s.keeperHp}</div>
      <div class="snares">${Array.from({ length: s.snareSlots }, (_, i) => `<i class="snare ${s.snares[i] ? "set" : ""}" ${s.snares[i] ? `data-tip="card:${s.snares[i].card.id}"` : ""}>${s.snares[i] ? "罠" : ""}</i>`).join("")}</div>
      <div class="spirits">${r.spirits.map((id, i) => `<button class="spirit ${ui.spiritIndex === i ? "sel" : ""}" data-action="spirit" data-i="${i}" data-tip="spirit:${id}">${art(id, "sart")}</button>`).join("")}${Array.from({ length: RUN_RULES.maxSpirits - r.spirits.length }, () => `<i class="spirit empty"></i>`).join("")}</div>
    </div>
    <section class="side player-side five">${allies(s).map((u) => unitHtml(s, u)).join("") || `<p class="dim empty-side">Summon a beast from your hand.</p>`}</section>
    <div class="qi"><span>Qi</span>${qiHtml(s)}<span class="wells">Wells: ${s.wells.map((w) => ELEMENT_GLYPH[w]).join("") || "—"}</span></div>
    <p class="hint">${esc(hint)}</p>
    <section class="hand">${s.hand.map((c) => {
      const d = cardDef(c.id);
      const playable = s.turn === "player" && s.phase === "main" && (d.kind === "well" ? !s.wellPlayedThisTurn : canPay(s, d.cost));
      const b = d.beast ? BEASTS[d.beast] : null;
      return `<button class="card k-${d.kind} el-${d.element ?? "none"} ${playable ? "" : "unplayable"} ${ui.selectedCard === c.uid ? "sel" : ""}" data-action="card" data-uid="${c.uid}" data-tip="card:${esc(c.id)}">
        <div class="cost">${d.kind === "well" ? `<i class="pip free">Well</i>` : costHtml(d.cost)}</div>
        ${d.kind === "well" ? `<div class="art glyph el-${d.element}">${ELEMENT_GLYPH[d.element!]}</div>` : art(cardArtKey(d), "art", "符", d.element)}
        <b class="cname">${esc(d.name)}</b>
        ${b ? `<span class="cstats"><b>${b.atk}</b>⚔ <b>${b.hp}</b>♥ <b>${b.def}</b>🛡</span>` : `<span class="ckind">${KIND_LABEL[d.kind]}</span>`}
        <span class="ctext">${esc(cardShortText(d))}</span>
      </button>`;
    }).join("")}</section>
    <div class="actions">
      ${s.turn === "player" && s.phase === "main" ? `<button class="ghost offer ${ui.offering ? "on" : ""}" data-action="offer" ${s.offeredThisTurn || !s.hand.length ? "disabled" : ""} data-tip="text:${encodeURIComponent("Offer: once a turn, discard a card from your hand to gain 1 wild Qi.")}">⟲ Offer</button>` : ""}
      <span class="pile">Draw ${s.draw.length} · Discard ${s.discard.length}${s.keepHand ? ` · Hand ${s.hand.length}/${RULES.handLimit}` : ""}</span>
      ${s.turn === "player" && s.phase === "main" ? `<button class="ghost end2" data-action="end-turn">End turn</button>` : ""}
      ${mainBtn}
    </div>
    ${actionSheet}${feedSheet}${elementPicker}
  </main>`;
}

// ------------------------------------------------------------------ arrows: who attacks whom

function drawArrows() {
  const svg = document.getElementById("arrows") as SVGSVGElement | null;
  const s = ui.run?.battle;
  if (!svg || !s) return;
  const host = svg.parentElement!.getBoundingClientRect();
  svg.setAttribute("viewBox", `0 0 ${host.width} ${host.height}`);
  svg.setAttribute("width", String(host.width));
  svg.setAttribute("height", String(host.height));
  const box = (el: globalThis.Element | null) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left - host.left + r.width / 2, top: r.top - host.top, bottom: r.bottom - host.top, cy: r.top - host.top + r.height / 2 };
  };
  const unitEl = (uid: number) => uid === 0 ? document.getElementById("keeper-me") : uid === RIVAL_KEEPER ? document.getElementById("keeper-rival") : document.querySelector(`.unit[data-uid="${uid}"]`);
  const paths: string[] = [];
  const arrow = (fromUid: number, toUid: number, cls: string, label?: string) => {
    const a = box(unitEl(fromUid));
    const b = box(unitEl(toUid));
    if (!a || !b) return;
    const down = b.cy > a.cy;
    const y1 = down ? a.bottom - 6 : a.top + 6;
    const y2 = down ? b.top + 4 : b.bottom - 4;
    const bend = (b.x - a.x) * 0.15 + (down ? 18 : -18);
    const mx = (a.x + b.x) / 2 + bend;
    const my = (y1 + y2) / 2;
    paths.push(`<path class="${cls}" d="M${a.x},${y1} Q${mx},${my} ${b.x},${y2}" marker-end="url(#head-${cls})"/>`);
    if (label) paths.push(`<text class="alabel ${cls}" x="${mx}" y="${my}">${esc(label)}</text>`);
  };
  if (s.turn === "player") {
    for (const e of enemies(s)) {
      const it = e.intent;
      if (!it || e.statuses.stun) continue;
      if (it.kind === "attack") arrow(e.uid, interceptor(s, it.target ?? 0), "foe", `${it.amount}${it.times > 1 ? `×${it.times}` : ""}`);
      if (it.kind === "attack-all") {
        const mine = allies(s);
        if (!mine.length) arrow(e.uid, 0, "foe", String(it.amount));
        else for (const u of mine) arrow(e.uid, u.uid, "foe");
      }
    }
    if (ui.attacking !== null) for (const t of attackTargets(s)) arrow(ui.attacking, t, "mine");
  }
  svg.innerHTML = `<defs>
    <marker id="head-foe" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#e2685a"/></marker>
    <marker id="head-mine" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#d4a63a"/></marker>
  </defs>${paths.join("")}`;
}
window.addEventListener("resize", () => requestAnimationFrame(drawArrows));
document.addEventListener("scroll", () => requestAnimationFrame(drawArrows), { capture: true, passive: true });

// ------------------------------------------------------------------ other screens

function cardTile(id: string, action: string, extra = "", price?: number, sold?: boolean) {
  const d = cardDef(id);
  return `<button class="ctile ${sold ? "sold" : ""}" data-action="${action}" data-id="${esc(id)}" data-tip="card:${esc(id)}" ${extra} ${sold ? "disabled" : ""}>
    ${d.kind === "well" ? `<div class="art glyph el-${d.element}">${ELEMENT_GLYPH[d.element!]}</div>` : art(cardArtKey(d), "art", "符", d.element)}
    <div class="ctxt"><b>${esc(d.name)}</b> <span class="cost">${d.kind === "well" ? "" : costHtml(d.cost)}</span>
    <small>${d.beast ? `${BEASTS[d.beast].atk}⚔ ${BEASTS[d.beast].hp}♥ ${BEASTS[d.beast].def}🛡 · ` : `${KIND_LABEL[d.kind]} · `}${esc(d.text)}</small>${price !== undefined ? `<span class="price">⛁ ${price}</span>` : ""}</div>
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
    <p class="sub">+${rw.cash} strings of cash.${r.mode === "campaign" ? " Cards you take join your campaign deck for good." : ""}</p>
    ${chest}
    ${rw.cards.length ? `<h3>Add a card to your deck</h3><div class="tiles">${rw.cards.map((id) => cardTile(id, "take-card", "", undefined, rw.taken.card)).join("")}</div>
      ${rw.taken.card ? "" : ui.rewardRemove ? `<h3>…or let one of your cards go</h3>${deckList(r, "reward-remove")}<button data-action="reward-remove-cancel">Back to the rewards</button>` : `<button class="wide" data-action="reward-remove-start">Instead, let a card go (thin your deck)</button>`}` : ""}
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
        <div class="tiles">${ELEMENTS.filter((e) => e !== b.element).map((e) => cardTile(`beast:${kitOf(b.animal!, e)}`, "shrine-attune", `data-el="${e}"`)).join("")}</div>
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
  const camp = r.mode === "campaign";
  return `<main class="endscreen ${won ? "won" : "lost"}"><h2>${won ? "The Hours bow to you" : "Your Keeper falls"}</h2>
    <p class="sub">${won ? "You climbed both Hours and bested their Keepers." : `You reached Act ${r.act}.`}</p>
    <ul class="stats"><li>Fights: ${r.stats.fights}</li><li>Evolutions: ${r.stats.evolutions}</li><li>Beasts calmed: ${r.stats.calmed}</li><li>Deck: ${r.deck.length} cards</li><li>Seals: ${r.seals.length}</li></ul>
    ${camp ? `<p>Your deck returns to the campaign with everything it gained.</p><button class="primary" data-action="to-upkeep">Tend your campaign deck</button>` : `<button class="primary" data-action="new-run">New run</button>`}
    <button data-action="to-title">Menu</button></main>`;
}

function renderOverlay() {
  const o = ui.overlay;
  if (!o) return "";
  const r = ui.run;
  let body = "";
  if (o === "deck" && r) body = `<h2>Your deck (${r.deck.length})</h2><div class="tiles">${r.deck.map((c) => cardTile(c.id, "inspect-card")).join("")}</div>
    ${r.talismans.filter((t) => TALISMANS[t]).length ? `<h3>Talismans</h3><ul class="plain">${r.talismans.filter((t) => TALISMANS[t]).map((t) => `<li><b>${esc(TALISMANS[t].name)}</b> — ${esc(TALISMANS[t].text)}</li>`).join("")}</ul>` : ""}
    ${r.seals.length ? `<h3>Zodiac Seals</h3><p>${r.seals.map((a) => `${ANIMAL_GLYPH[a]} ${cap(a)}`).join(" · ")}</p>` : ""}`;
  else if (o === "campaign-deck" && ui.campaign) body = `<h2>Campaign deck (${ui.campaign.deck.length})</h2><div class="tiles">${ui.campaign.deck.map((id) => cardTile(id, "inspect-card")).join("")}</div>`;
  else if (o === "log" && r?.battle) body = `<h2>Battle log</h2><ol class="log">${[...r.battle.log].reverse().map((l) => `<li class="${l.tone ?? ""}">${esc(l.text)}</li>`).join("")}</ol>`;
  else if (o === "help") body = HELP;
  else if (typeof o === "object" && o.kind === "card") {
    const d = cardDef(o.id);
    body = `${d.kind === "well" ? "" : art(cardArtKey(d), "big-art")}<div class="tipbody">${tipFor(`card:${o.id}`, true)}</div>`;
  } else if (typeof o === "object" && o.kind === "unit" && r?.battle) {
    const u = findUnit(r.battle, o.uid);
    if (u) body = `${art(BEASTS[u.defId].art, "big-art")}<div class="tipbody">${tipFor(`unit:${u.uid}`, true)}</div>`;
  }
  return `<div class="overlay" data-action="close-overlay"><div class="panel" data-stop>${body}<button class="primary" data-action="close-overlay">Close</button></div></div>`;
}

const HELP = `<h2>How to play</h2>
<ul class="plain help">
<li><b>Goal:</b> climb the map to the Hour Keeper at the top of each Act. Two Acts win the run.</li>
<li><b>Details:</b> hover (desktop) or press and hold (phone) any card, beast or Keeper to read exactly what it does.</li>
<li><b>Your turn has phases.</b> <b>1. Main:</b> play cards, raise one Well, set beast modes, feed Qi. <b>2. Battle:</b> attack with your ready beasts (no more cards). <b>3. End:</b> the enemy acts. Declaring an attack moves you into Battle.</li>
<li><b>Qi:</b> 2 wild Qi (✦) each turn, plus 1 of its element from each Well you've raised this fight.</li>
<li><b>Summon</b> up to ${RULES.maxUnits} beasts. They can't attack the turn they arrive (unless they have Haste). Every line of beasts has its own ability: <b>Arrival</b> (when summoned, and again when it evolves), <b>Parting</b> (when it leaves the field), <b>Each turn</b>, <b>Strike</b> (each time it attacks) or <b>On calming a foe</b>. Enemy beasts use theirs too.</li>
<li><b>Breaking a guard:</b> when your attack calms a rival's guarding beast, the leftover damage hits their Keeper.</li>
<li><b>History:</b> press and hold a card (or tap Info) to read its lore and the folklore it comes from.</li>
<li><b>Offer:</b> once a turn, discard a card from your hand for 1 wild Qi.</li>
<li><b>Block</b> protects through the next enemy turn, then fades at the start of yours.</li>
<li><b>Deckbuilding:</b> after a fight you may let a card go instead of taking one. In Campaign every card you win joins your collection, and you build your deck from it between runs.</li>
<li><b>Modes:</b> once per turn in Main, set a beast to <b>Attack</b> or <b>Guard</b>. Guard beasts can't attack, soak damage with their DEF (up to half of each hit) and stop every single-target attack from reaching their Keeper.</li>
<li><b>Arrows</b> show what every enemy will attack next turn, and who you can hit while choosing a target.</li>
<li><b>Wild beasts</b> show their intent. <b>Rival Keepers</b> (☠ elites and ♛ bosses) have HP, a deck and a hand (you can see how many cards). Bring their HP to 0. You can only attack them directly while <b>none of their beasts is in Guard mode</b>.</li>
<li><b>Evolution: feed it Qi.</b> In Main, spend Qi on a beast (up to ${RULES.feedPerTurn} a turn). A Kit becomes an <b>Adept</b> at ${RULES.kitToAdept} Qi; an Adept with its animal's <b>Zodiac Seal</b> passes the Trial and becomes a <b>Sovereign</b> at ${RULES.adeptToSovereign}. Feeding element Qi sets which element's line it evolves into. Qi you feed isn't spent on summons, so choose.</li>
<li><b>Elements:</b> Wood › Earth › Water › Fire › Metal › Wood. Hitting the element you control deals ×1.5; hitting the one you feed deals ×½.</li>
<li><b>Modes of play:</b> <b>New run</b> is a roguelike: fresh deck, discard your hand each turn. <b>Campaign</b> keeps one deck from run to run, and you keep your hand between turns (${RULES.keepHandDraw} draws a turn, hand limit ${RULES.handLimit}).</li>
</ul>`;

// ------------------------------------------------------------------ input

function clearSelection() {
  ui.selectedCard = null;
  ui.selectedUnit = null;
  ui.attacking = null;
  ui.spiritIndex = null;
  ui.elementFor = null;
  ui.feedFor = null;
  ui.offering = false;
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
  if (r && ui.campaign && r.mode === "campaign") closeCampaignRun(ui.campaign, r);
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
    // In the Battle phase, tapping a ready beast goes straight to choosing its target.
    if (s.phase === "battle" && !attackBlocker(s, u)) {
      clearSelection();
      ui.attacking = uid;
      return render();
    }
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
  if (ui.offering) {
    clearSelection();
    return after(offerCard(s, uid));
  }
  if (ui.selectedCard === uid) {
    ui.selectedCard = null;
    return render();
  }
  clearSelection();
  if (s.phase !== "main") return after("Cards are played in your Main phase.");
  if (d.target === "enemy" || d.target === "ally") {
    if (!canPay(s, d.cost)) return after("Not enough Qi.");
    if (d.target === "ally" && !allies(s).length) return after("You have no beasts to target.");
    if (d.target === "enemy" && !enemies(s).length) return after("There's no enemy beast to target.");
    ui.selectedCard = uid;
    return render();
  }
  after(playCard(s, uid));
}

function startRun(mode: GameMode) {
  const seed = `${Date.now()}-${Math.random()}`;
  if (mode === "campaign") {
    if (!ui.campaign) return;
    ui.run = campaignRun(ui.campaign, seed);
  } else ui.run = newRun(seed, ui.trine);
  ui.screen = "game";
  clearSelection();
  save();
  render();
}

document.addEventListener("click", (ev) => {
  if (swallowClick) {
    swallowClick = false;
    ev.preventDefault();
    ev.stopPropagation();
    return;
  }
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
    case "new-run": ui.trineMode = "roguelike"; ui.screen = "trine"; return render();
    case "campaign": ui.screen = ui.campaign?.upkeep ? "upkeep" : "campaign"; return render();
    case "found-campaign": ui.trineMode = "campaign"; ui.screen = "trine"; return render();
    case "campaign-run": return startRun("campaign");
    case "campaign-deck": ui.overlay = "campaign-deck"; return render();
    case "to-title": clearSelection(); ui.screen = "title"; return render();
    case "continue": ui.screen = "game"; return render();
    case "pick-trine": ui.trine = el.dataset.id!; return render();
    case "start-run":
      if (ui.trineMode === "campaign") {
        if (ui.campaign && ui.campaign.runs > 0 && !confirm("Start a new campaign? Your current campaign deck will be replaced.")) return;
        ui.campaign = newCampaign(ui.trine);
        if (ui.run?.mode === "campaign") ui.run = null;
        save();
        ui.screen = "campaign";
        return render();
      }
      return startRun("roguelike");
    case "to-upkeep": ui.screen = "upkeep"; return render();
    case "upkeep-edit": ui.screen = "deckedit"; return render();
    case "deck-edit": ui.screen = "deckedit"; return render();
    case "deck-in": return after2(campaignAddToDeck(ui.campaign!, el.dataset.id!));
    case "deck-out": return after2(campaignRemoveFromDeck(ui.campaign!, el.dataset.id!));
    case "deck-edit-done":
      if (ui.campaign?.upkeep) { campaignFinishUpkeep(ui.campaign); if (ui.run?.mode === "campaign") ui.run = null; }
      ui.screen = "campaign"; save(); return render();
    case "offer": { const on = !ui.offering; clearSelection(); ui.offering = on; return render(); }
    case "reward-remove-start": ui.rewardRemove = true; return render();
    case "reward-remove-cancel": ui.rewardRemove = false; return render();
    case "reward-remove": ui.rewardRemove = false; return after(takeReward(r!, "remove", el.dataset.uid));
    case "upkeep-bonus": return after2(campaignTakeBonus(ui.campaign!, el.dataset.id!));
    case "upkeep-done": campaignFinishUpkeep(ui.campaign!); if (ui.run?.mode === "campaign") ui.run = null; ui.screen = "campaign"; save(); return render();
    case "help": ui.overlay = "help"; return render();
    case "show-deck": ui.overlay = "deck"; return render();
    case "show-log": ui.overlay = "log"; return render();
    case "close-overlay": ui.overlay = null; return render();
    case "inspect-card": ui.overlay = { kind: "card", id: el.dataset.id! }; return render();
    case "inspect-unit": ui.overlay = { kind: "unit", uid: Number(el.dataset.uid) }; return render();
    case "enter": clearSelection(); return after(enterNode(r!, el.dataset.id!));
    case "unit": return onUnitTap(Number(el.dataset.uid));
    case "rival": {
      if (ui.attacking === null) { ui.overlay = null; return render(); }
      const at = ui.attacking;
      clearSelection();
      return after(beastAttack(s!, at, RIVAL_KEEPER));
    }
    case "card": return onCardTap(Number(el.dataset.uid));
    case "cancel": clearSelection(); return render();
    case "begin-attack": ui.attacking = ui.selectedUnit; ui.selectedUnit = null; return render();
    case "mode": { const u = ui.selectedUnit!; const res = setMode(s!, u, el.dataset.mode as "attack" | "guard"); return after(res); }
    case "feed": {
      const u = findUnit(s!, ui.selectedUnit!)!;
      const kinds = (["wild", ...ELEMENTS] as (Element | "wild")[]).filter((k) => s!.qi[k] > 0);
      if (kinds.length === 1) return after(feed(s!, u.uid, kinds[0]));
      ui.feedFor = u.uid;
      return render();
    }
    case "feed-kind": { const u = ui.feedFor!; ui.feedFor = null; ui.selectedUnit = u; return after(feed(s!, u, el.dataset.kind as Element | "wild")); }
    case "pick-element": { const f = ui.elementFor!; clearSelection(); return after(playCard(s!, f.cardUid, { uid: f.targetUid, element: el.dataset.el as Element })); }
    case "spirit": {
      const i = Number(el.dataset.i);
      const sp = SPIRITS[r!.spirits[i]];
      clearSelection();
      if (sp.target === "ally") { ui.spiritIndex = i; return render(); }
      return after(useSpirit(r!, i));
    }
    case "to-battle": clearSelection(); return after(toBattle(s!));
    case "end-turn": clearSelection(); return after(endTurn(s!));
    case "take-card": return after(takeReward(r!, "card", el.dataset.id));
    case "take-recruit": return after(takeReward(r!, "recruit", el.dataset.id));
    case "take-talisman": return after(takeReward(r!, "talisman"));
    case "take-seal": return after(takeReward(r!, "seal", el.dataset.id));
    case "take-chest": return after(takeReward(r!, "chest", el.dataset.id));
    case "finish-reward": ui.rewardRemove = false; finishReward(r!); return after(null);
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
}, { capture: true });

function after2(err: string | null) {
  if (err) ui.toast = err;
  save();
  render();
}

render();
