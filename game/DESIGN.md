# Zodiac Ascendant: Hour of Ascension — game design

> **Status:** playable prototype at **/play/** on the Pages site. Working title.
> Decisions from review (Nov 2026) are folded in below: tap-to-attack with Guard mode and free targeting,
> MTG-style element Qi with Wells, Zodiac Seals from chests and bosses, evolution resets each fight, 2 acts.
> A roguelike deck-builder in the Zodiac Ascendant world: you climb through the Twelve Hours,
> summon beasts into lanes like a trading card game, and watch them **evolve mid-battle, round by round**.

---

## 1. The pitch

*Slay the Spire's* run structure, with a *Magic: The Gathering* / *Yu-Gi-Oh!* battlefield.

- You are a **Keeper** climbing a map of fights, events and shrines toward a **Sovereign** boss.
- Your deck holds **beasts** you summon onto the board, **techniques** you cast, and **snares**: face-down traps that spring on the enemy's turn.
- **Beasts evolve during the fight.** A Kit that survives two rounds becomes an Adept. An Adept can take the Trial of the Hour and ascend into a Sovereign, mid-battle.
- **Evolution branches by element.** Infuse a Water rat with Fire just before it evolves, and it becomes the *Fire* Adept (Sparkgnaw) instead of the Water one (Shadecrawl). With five element lines per animal, every Kit has five possible futures.
- **Nothing is killed.** Wild beasts are *calmed*, and a calmed beast may choose to join your deck. Bond, never capture.

### Design pillars

1. **Growth you can see.** The board changes every round, and protecting a beast until it evolves is the core tension.
2. **Readable enemies, clever answers.** Enemies show their intent (as in Slay the Spire). Snares let you answer those intents in advance.
3. **The element wheel matters.** It's the same wheel as the tabletop game, simplified for a card game.
4. **Short runs, big swings.** A run takes 30–45 minutes. A well-timed Sovereign ascension should feel like a comeback.
5. **Phone first.** Every action is one or two taps, and everything fits a portrait screen.

---

## 2. A run, start to finish

1. **Choose a Keeper** (playstyle) and a **Trine** (your three starting animals).
2. **Climb Act 1** on a branching map of about 15 nodes. At the top is an act boss: a Sovereign.
3. Fights reward **cards**, **strings of cash** (gold) and sometimes **talismans** (relics).
4. Between fights: **shrines** (rest, or permanently evolve a card), **markets**, **folklore events** and **vessel spirits**.
5. **Three acts**, each an Hour of the day. Beat the final Sovereign to finish the run.
6. **Meta progression:** each finished or failed run unlocks Keepers, animals and Codex entries. The Codex is the card viewer you already have.

---

## 3. The battlefield

```
            ENEMY KEEPER / BOSS  (HP, intent)
   ┌──────────┬──────────┬──────────┐
   │  enemy   │  enemy   │  enemy   │   ← enemy lanes (wild beasts, with intents)
   ├──────────┼──────────┼──────────┤
   │  your    │  your    │  your    │   ← your lanes (summoned beasts)
   └──────────┴──────────┴──────────┘
   [Snare][Snare]   FIELD: Monsoon Delta     Qi ●●●○   Deck 14 · Discard 3
   ─────────── your hand (5 cards) ───────────
   YOU (Keeper HP 60)
```

- **3 lanes per side.** A beast in a lane fights whatever is opposite it.
- **Blocking:** an enemy attacking an empty lane hits **you**. Leaving a lane open is a real choice.
- **2 snare slots** for face-down traps.
- **1 shared Field**, the same Field cards as the tabletop game. Either side can change it.

### Resources

| Thing | Value | Notes |
|---|---|---|
| Keeper HP | 60 (varies by Keeper) | Carries over between fights; heal at shrines. Reach 0 and the run ends. |
| Qi per turn | 3 | Refills each turn. Spent on summons, techniques and snares. |
| Hand | Draw 5 each turn | Unplayed cards are discarded at end of turn (as in Slay the Spire). |
| Deck | Starts at 10 cards | Grows from rewards; shrinks at shrines. |

---

## 4. The round

One **round** is your turn followed by the enemy's turn.

**Your turn**
1. Refill Qi to 3; draw 5. Snares set earlier stay set.
2. Play cards in any order: summon beasts, cast techniques, set snares, infuse elements.
3. Press **End turn**. **Your beasts attack:** each strikes the enemy in its lane; a beast with no enemy opposite strikes the enemy Keeper or boss.

**Enemy turn**
1. Enemies carry out the intents they showed: attack, guard, summon, buff, charge a big move, or change the Field.
2. **Snares spring** when their trigger matches what an enemy does.
3. **End of round:** every beast still on the board gains **1 Ascension**. Beasts that are ready evolve now, with a flourish on screen.

---

## 5. Evolution — the headline mechanic

### 5.1 In battle, round by round

| Stage | Reached by | What changes |
|---|---|---|
| **Kit** | Summoned from your hand | Cheap and fragile; gains Ascension each round it survives. |
| **Adept** | **2 Ascension** | Bigger stats, a new keyword, heals fully. Happens automatically at end of round. |
| **Sovereign** | **3 more Ascension**, then the **Trial of the Hour** | Huge stats and its signature move. The Trial costs **2 Qi** on your turn and needs that animal's **Zodiac Seal** (see 5.4). |

- **Calming an enemy** gives the beast that did it **+1 Ascension**, which rewards aggressive play.
- **Withdrawing** a beast back to your hand (a technique) resets its Ascension. Protecting it is the point.
- Evolution **lasts for that fight only**. The card returns to your deck as a Kit unless it has evolved permanently (5.3).

### 5.2 Branching by element ("Infusion")

Every animal has **five lines**, one per element; the data already exists. A beast evolves into the line of the **last element it was infused with**:

- **Element techniques infuse** their target. Casting *Ember Spit* on your own Kit infuses it with Fire.
- **The Field infuses** beasts that weren't infused this round. Fighting under *Bamboo Sea* pulls evolutions toward Wood.
- An evolving beast keeps its animal and stage but **switches line**. A Water rat Kit (Pipwhisk) infused with Fire becomes **Sparkgnaw**, the Fire rat Adept, and could later become **Shuyen**, *The Lantern Thief*.

Element choice becomes a live tactical decision: evolve into the element that *controls* the enemy in front of you.

### 5.3 Permanent evolution between fights

- A card that evolved during a fight earns **1 Memory**. At **2 Memory**, choose whether to make the evolution permanent: the card now starts fights as that Adept and costs more.
- At **shrines** you can permanently evolve a card straight away (the deck-builder's "upgrade"), choosing the element line.
- A permanent Adept can still ascend to Sovereign mid-fight with the Trial.

### 5.4 Zodiac Seals

A Sovereign needs its animal's **Zodiac Seal**, a talisman you earn by calming an **elite** of that animal, buy at a rare market, or find in events. Seals turn the run into a hunt: *"I need the Tiger Seal before the Act 2 boss."*

---

## 6. Card types

| Type | What it does | Example |
|---|---|---|
| **Beast** | Summon into an empty lane of yours. Has ATK, HP, element and keywords. | **Pipwhisk** (Rat, Water Kit) · 1 Qi · 2/3 · *Decoy* |
| **Technique** | One-off effect, usually infusing its target. | **Ember Spit** · 1 Qi · deal 4 to an enemy, or infuse an ally with Fire |
| **Snare** | Set face down for its cost. Springs on the enemy turn when its trigger happens. The enemy (and you) see that a snare is set, not which. | **Bamboo Spring Snare** · 1 Qi · *When an enemy attacks:* it's Restrained (skips its attack) |
| **Talisman** | Permanent relic for the run, or equipped to a beast for a fight. | **Gourd of Plenty** · your first summon each fight costs 0 |
| **Field** | Replaces the shared Field. | **Monsoon Delta** · Water beasts +1 ATK; Fire techniques deal half |

Most snares, talismans and fields come straight from the existing **Keeper cards** and **Fields** data, adapted for this game.

### Vessel spirits = potions

The 25 **vessel spirits** are single-use consumables, like potions. You hold up to 3. Use one at any time in your turn and it's **released**, never kept. For example, **Gatecarp**: one of your beasts gains 2 Ascension now. **Shrine Dove**: no attacks from either side this round.

---

## 7. Combat numbers (first pass)

### 7.1 Beast stats by stage

| Stage | Summon cost | ATK | HP | Notes |
|---|---|---|---|---|
| Kit | 1 | 2 | 3 | |
| Adept | (2 if permanent) | 4 | 6 | Heals fully on evolving |
| Sovereign | — (Trial: 2 Qi) | 7 | 11 | Signature move once per fight |

The **animal** then shifts these (tank animals trade ATK for HP) and adds a keyword:

| Animal | Role in this game | Keyword (Kit → grows at Adept/Sovereign) |
|---|---|---|
| Rat | Trickster | **Decoy**: the first hit each round misses |
| Buffalo | Wall | **Steadfast**: +2 Guard each round; can't be moved |
| Tiger | Bruiser | **Pounce**: attacks twice the round it evolves |
| Cat | Lucky healer | **Nine Lives**: survives one lethal hit at 1 HP |
| Dragon | Late-game power | **Breath**: the Sovereign hits all three enemy lanes |
| Snake | Poison | **Venom**: hits apply Poison |
| Horse | Fast | **Haste**: attacks the turn it's summoned |
| Goat | Support | **Hymn**: heals the ally beside it each round |
| Monkey | Copycat | **Mimic**: copies the keyword of the enemy opposite |
| Rooster | Striker | **Dawn**: always attacks first; Blinds on evolving |
| Dog | Guardian | **Ward**: takes hits aimed at the Keeper |
| Pig | Sustain | **Hearty**: starts with a 3 shield; regenerates 1 |

### 7.2 Elements (simplified from the tabletop wheel)

- **Attacker controls defender** (Wood › Earth › Water › Fire › Metal › Wood): **×1.5 damage**.
- **Attacker generates defender** (Wood → Fire → Earth → Metal → Water → Wood): **×0.5 damage**.
- **Defender generates attacker**: the attacker's Keeper gains **1 Qi**, capped at once per turn.
- **Same element:** normal damage.

Element flavour on top, so a Fire Kit plays differently from a Water Kit of the same animal:

| Element | Flavour keyword |
|---|---|
| Wood | Regrow 1 HP each round |
| Fire | Hits apply 1 Burn |
| Earth | +1 Guard each round |
| Metal | First hit each fight deals double |
| Water | Hits Soak (−1 ATK next round) |

### 7.3 Trine bonus

Your starting Trine is three animals that are bonded in the lore. With **all three on the board**, each gets **+1 ATK and +1 Guard**. Kindred pairs (two animals) unlock a **combo technique** card when both are in play.

---

## 8. Keepers (starting characters)

| Keeper | HP | Passive | Starting deck leans on |
|---|---|---|---|
| **Warden** | 70 | Your beasts start each fight with 2 Guard | Beasts and defence |
| **Sage** | 55 | Your first technique each turn costs 1 less | Techniques and infusion |
| **Seeker** | 60 | You have 3 snare slots, and see the next enemy intent | Snares |
| **Envoy** | 60 | Calmed beasts are 50% more likely to join you | Collecting beasts |

Four of the six Keeper classes from the tabletop plan; the Wayfarer and Artisan unlock later.

### Choosing a Trine

| Trine | Animals | Feel |
|---|---|---|
| Trine of Water | Rat · Dragon · Monkey | Tricks, then a late-game Dragon |
| Trine of Metal | Buffalo · Snake · Rooster | Wall, poison, first strikes |
| Trine of Fire | Tiger · Horse · Dog | Aggressive, fast, protective |
| Trine of Wood | Cat · Goat · Pig | Sustain and healing |

**Starter deck (10 cards):** the three Trine Kits (native element) · 3× *Spark* (deal 3) · 2× *Shield* (give a beast 4 Guard) · 1× *Infuse* (infuse any element) · 1× Keeper signature card (for example the Seeker's *Ink Cloud* snare).

---

## 9. The map

Act map: about 15 floors, branching paths, Slay the Spire-style.

| Node | Icon | What happens |
|---|---|---|
| **Wild fight** | ⚔ | 1–3 wild beasts (Wanderers, zodiac Kits and Adepts). Reward: choose 1 of 3 cards and some cash. |
| **Elite** | ☠ | A mythical Wanderer or a zodiac Adept with a twist. Reward: talisman, cards, maybe a Zodiac Seal. |
| **Shrine** | ⛩ | Rest (heal 30%) **or** permanently evolve a card **or** remove a card. |
| **Market** | ⛁ | Buy cards, talismans, vessel spirits; pay to remove a card. |
| **Folklore event** | ? | Short story choices from the lore: help the Snail Maiden, race the kiang, answer the Ularien's riddle. |
| **Spirit pool** | ◎ | A free vessel spirit, or trade one. |
| **Boss** | ♛ | The act's Sovereign. |

### Acts and bosses

| Act | Hour | Boss (examples, randomised from the native Sovereigns) |
|---|---|---|
| 1 | The Hour of the Buffalo (dawn) | **Gyuurok**, *The Unbroken Yoke*: huge Guard, slow, punishes open lanes |
| 2 | The Hour of the Horse (noon) | **Umaren**, *The Sunrunner*: multi-hit Haste, changes the Field to fire |
| 3 | The Hour of the Rat (midnight) | **Nezrath**, *The First Hour*: decoys, steals your snares, copies your best beast |

Bosses **evolve too**. A boss starts as an Adept and ascends to Sovereign at half HP, with a new move set.

### Bond, not defeat

Enemy beasts have **Resolve** instead of HP. At 0 they're **calmed** and leave the field. After the fight, each calmed beast has a chance to **offer to join you** (Envoys more so): it's added to the card reward as a fourth option.

---

## 10. Enemies (first pass)

| Tier | Examples | Behaviour |
|---|---|---|
| Common | Granary Mouse, Callgecko, Pebblepika, Inkcarp, wild Kits | Simple intents; some summon friends |
| Uncommon | Mistprowler, Redwhistle packs, wild Adepts | Combos; buffs; one big telegraphed hit |
| Elite | Threefold Sickle, Thunderhide, Moonbiter, Tuskmane, Hollowcry | Unique rules (for example Moonbiter eats your Field; Hollowcry Blinds all lanes) |
| Boss | Native Sovereigns | Two phases; evolves at half Resolve |

---

## 11. Talismans (relics) — a sample

| Talisman | Effect |
|---|---|
| Jade Talisman | Calmed beasts always offer to join |
| Red Thread | Damage to a beast is split with the beast in the next lane |
| Bronze Mirror | The first enemy technique each fight is reflected |
| Peach Wood Charm | Your beasts can't be Frightened (skip-turn effects) |
| Element Shard (5 kinds) | Your beasts evolve 1 round sooner if infused with that element |
| Zodiac Seal (12 kinds) | Lets that animal take the Trial of the Hour |

---

## 12. Meta progression

- **Unlocks** come from playing, not paying: new Keepers, the other animals' Kits in the reward pool, harder "Hours" (difficulty levels, like Ascension levels).
- **The Codex.** Every card you've seen or evolved lights up in the Codex. It's the same viewer as the card site, with a "discovered" layer.
- **No pay-to-win.** Matches the franchise charter.

---

## 13. How it gets built

- **Browser game**, TypeScript, no framework, bundled with esbuild. Hosted on your GitHub Pages site at **`/play/`**.
- **Game logic separate from the screen.** A pure, deterministic rules engine with a seeded random generator, so every run can be replayed and unit-tested, and bugs can be reproduced from a seed.
- **Data from the existing drafts.** Card stats are generated from species, stage, animal and element by formulas, with hand-tuned overrides where needed. Art is the 267 FLUX images already made.
- **Saves** automatically to the browser, so you can close the tab and continue.
- **Portrait phone layout first**; works on desktop.

### Prototype milestone (what I'd build first)

1. One Keeper (Warden), one Trine (Fire), Act 1 only.
2. Fights with lanes, intents, snares, the element wheel, and **in-battle evolution with infusion branching**.
3. Card rewards, shrines (rest/evolve), one market and three folklore events.
4. Boss: Gyuurok, with a two-phase evolution.
5. Seeded runs plus an automated "bot" that plays thousands of runs to sanity-check balance.

Then we play it, tune the numbers and add Acts 2–3, more Keepers and Trines.

---

## 14. Decisions (review, Nov 2026) and how the prototype implements them

| Question | Decision | In the prototype |
|---|---|---|
| Turn feel | **Tap each beast to attack**, choose any target, plus a **Guard mode** | No lanes. Tap a beast → Attack (tap an enemy) or switch mode. Guard beasts intercept single-target attacks and subtract DEF; Attack-mode beasts counter for half ATK. Beasts can't attack the turn they're summoned (unless Haste). |
| Energy | **MTG-style energy** | 2 wild Qi per turn, plus **Wells**: play one per turn (like a land) for +1 Qi of its element every turn that fight. Cards cost element pips (wild Qi can pay any pip) and generic Qi. |
| Sovereign Trial | **Needs the animal's Zodiac Seal**, from **chests** (with rare cards) and **boss rewards** | A chest row sits mid-act; elites sometimes offer Seals; bosses always offer a choice of Seals. |
| Permanent evolution | **Resets every fight** | Section 5.3 is dropped. Shrines offer **Attune** instead: switch a Kit card to another element's line. |
| Run length | **2 acts** for now | Act 1: the Hour of the Buffalo (boss Plowhorn → Gyuurok). Act 2: the Hour of the Horse (boss Galeflank → Umaren). |
| Name | Hour of Ascension, for now | |

Other prototype details: the Field gives +1 ATK to beasts of its element (it doesn't infuse); the starting Keeper is the
Warden (70 HP, beasts enter with +2 block); 6 vessel spirits act as potions (hold 3); 5 folklore events; difficulty is tuned
with a bot (`npm run game:sim`), which wins about half its runs.

## 15. Playtest round 2 (Nov 2026): phases, Qi-fed evolution, rival Keepers, Campaign

Feedback from the first build: cards were hard to read, turns had no structure, evolution came too
easily (one Ascension per round survived), and direct attacks ignored Guard. Changes:

- **Card details on hover / long-press.** Every card, beast, Keeper, snare and spirit shows its full
  rules on hover (desktop) or when pressed and held (phone). Card faces also show a short rules line,
  and beast cards show ATK, HP and DEF.
- **Turn phases.** 1. **Main**: play cards, raise one Well, set modes (once per beast per turn),
  feed Qi. 2. **Battle**: attacks only, no cards. 3. **End**: the enemy acts. Declaring an attack
  moves you into Battle. A phase bar shows where you are.
- **Evolution is fed, not waited for.** Nothing evolves by surviving rounds or by calming enemies.
  In Main you feed a beast Qi, at most 2 per beast per turn. A Kit evolves at **3 Qi**, and an
  Adept with its animal's Zodiac Seal passes the Trial and becomes a Sovereign at **5 Qi**. Feeding
  **element** Qi also chooses which element's line it evolves into; wild Qi keeps its current path.
  Every Qi fed is a Qi not spent on summoning. Infuse, Harvest Moon and the Gatecarp still add fed
  Qi; Element Shards take 1 off the requirement.
- **Arrows.** Red arrows show every enemy's next attack and the beast that will actually take it
  (a guard steps in). Gold arrows show your beast's legal targets while you choose one.
- **Guard blocks direct attacks.** While any of a side's beasts is in Guard mode, nothing hits that
  side's Keeper directly. Guard DEF soaks up to half of each hit, so Guard slows a fight down but
  can't stop it entirely.
- **Rival Keepers for elite and boss fights only.** Common fights stay wild packs with intents.
  Elites and bosses are rival Keepers with HP, a shuffled deck and a hand (the card count is shown).
  After their attacks each turn they draw, refill Qi (up to 5), summon beasts, play techniques (War
  Drum, Herb Poultice, Stone Ward, Thrown Spear) and set Guard to protect themselves. You win by
  bringing their HP to 0. A boss's champion still ascends to its Sovereign at half HP.
- **Campaign mode.** One deck that persists from run to run. You **keep your hand** between turns:
  5 cards to start a fight, then 3 draws a turn, hand limit 8. Cards won in a run stay in the deck.
  After each run you tend the deck: let up to 3 (win) or 2 (loss) cards go, keeping at least 10, and
  take one legacy card from three. The roguelike ("New run") keeps discard-and-draw-5.
- **Title menu.** A framed, old-school MMO-style menu (carved stone frame, bevelled gold logo, chunky
  buttons). It is an original design in Zodiac Ascendant's own identity, not a copy of any game's
  screen.

Balance (bot simulator, `npm run game:sim`; `-- --campaign` for campaign rules): the roguelike went
from about 55% to about 35% bot wins, and about 18% for a first campaign run, which gets stronger as
the deck grows. Act 2 Keepers are the main wall. A planning human should clear it more often than
the bot.

## 16. Playtest round 3: abilities, block that fades, deckbuilding

- **Block no longer piles up.** Your beasts' and Keeper's block clears at the start of your turn,
  so a Shield (or Earth/Steadfast block, now granted at the start of your turn) protects you through
  one enemy turn. Defending is a choice every turn, not a wall you build once.
- **Every beast has an ability** (Hearthstone-style battlecries and deathrattles, in our own terms):
  **Arrival** (when summoned, and again when it evolves into that form), **Parting** (when it leaves
  the field) or **Each turn** (start of your turn). Zodiac lines share a signature per animal that
  grows by stage: Rat draws, Buffalo shields the team, Tiger hits the weakest enemy, Cat draws on
  Parting, Dragon hits every enemy, Snake poisons, Horse gives Qi, Goat heals each turn, Monkey
  returns techniques from your discard, Rooster soaks then stuns, Dog shields the Keeper, Pig heals
  the Keeper on Parting. Wanderer families have their own (Insectoids call Lantern Moths, Canines
  rally the pack, Turtles shield each turn, and so on); mythical Wanderers hit harder.
- **Five beast slots** (enemies still field at most four).
- **Offer:** once a turn in Main, discard a card for 1 wild Qi. Dead draws become fuel.
- **Deckbuilding:** a card reward can instead remove a card from your deck. In Campaign, every card
  you win joins a **collection**, and between runs a deck editor lets you build a 10–30 card deck
  from it (cards you take out stay in the collection).

## 17. Round 4: a unique ability per line, history on every card, harder battles

- **87 unique abilities** (`game/src/abilities.ts`): every evolution line, 60 zodiac and 27
  Wanderer, has its own, growing by stage. Triggers: **Arrival** (summoned or evolved into),
  **Parting**, **Each turn**, **Strike** (each time it attacks) and **On calming a foe**. Effects
  include execute, volley, splash, hitting the opposing Keeper, weakening, cleansing, readying
  fresh summons, drawing beasts, feeding allies Qi, calling kin and more. Each animal keeps its
  temperament and each element plays differently: the Wood Tiger pounces on the weakest, the Earth
  Tiger finishes off a wounded foe, the Metal Tiger grows with every strike.
- **Enemies use abilities too**, on summon, on strike, each turn and when calmed. Rival Keepers draw
  and gain Qi from theirs.
- **History on every card:** each beast's lore, habitat and the folklore it draws on, from the
  bestiary. Hover for the first line; press and hold, or tap Info, for the full history.
- **Breaking a guard:** when your attack calms a rival's guarding beast, the leftover damage
  carries through to their Keeper.
- **Harder, punchier fights:** base ATK up by about 1.5× for every beast (Kit 3, Adept 6, Sovereign
  10). Wild packs are tougher (HP ×4.2), Act 2 even more so, and rival champions and Keepers have
  more HP. Bot win rate: about 39% roguelike (from 47%), about 13% for a first Campaign run.
