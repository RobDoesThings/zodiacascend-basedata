// Shared types for Hour of Ascension. The engine is pure and deterministic: every random choice
// goes through the seeded RNG stored in the state, so a run can be replayed from its seed.

export type Element = "wood" | "fire" | "earth" | "metal" | "water";
export const ELEMENTS: Element[] = ["wood", "fire", "earth", "metal", "water"];

export type Animal =
  | "rat" | "buffalo" | "tiger" | "cat" | "dragon" | "snake"
  | "horse" | "goat" | "monkey" | "rooster" | "dog" | "pig";

export type Keyword =
  | "decoy" // rat: the first hit each round misses
  | "steadfast" // buffalo: +2 block each round
  | "pounce" // tiger: may attack twice the turn it evolves
  | "ninelives" // cat: survives one lethal hit at 1 HP (once per fight)
  | "breath" // dragon Sovereign: attacks hit every enemy
  | "venom" // snake: hits apply 2 Poison
  | "haste" // horse: can attack the turn it is summoned
  | "hymn" // goat: heals the most hurt ally 2 each round
  | "mimic" // monkey: on evolving, its ATK becomes the highest enemy ATK if that is higher
  | "dawn" // rooster: first strike, no counterattack if the target is calmed
  | "ward" // dog: in Guard mode, +2 DEF
  | "hearty"; // pig: enters with 3 block and regenerates 1

/** A beast as printed on a card. */
export interface BeastDef {
  id: string;
  name: string;
  epithet?: string;
  kind: "zodiac" | "wanderer";
  animal?: Animal;
  family: string;
  element: Element;
  stage: 1 | 2 | 3;
  line: string; // line id, e.g. "rat-water" or a Wanderer line id
  atk: number;
  hp: number;
  def: number;
  keywords: Keyword[];
  mythical?: boolean;
  art: string; // image key
  /** Its history, from the Zodiac Ascendant bestiary. */
  lore?: string;
  habitat?: string;
  /** The real folklore it draws on: region and tradition. */
  folklore?: { region: string; tradition: string };
}

/** A beast's own effect, like a battlecry or deathrattle. "Foes" are the other side's beasts. */
export type AbilityEffect =
  | { kind: "hit-weakest"; amount: number }
  | { kind: "hit-strongest"; amount: number }
  | { kind: "hit-all"; amount: number }
  | { kind: "volley"; amount: number } // N hits of 1 on random foes
  | { kind: "execute"; amount: number } // calm the weakest foe if its HP is at most N
  | { kind: "hit-keeper"; amount: number } // the opposing Keeper (or the strongest foe if there is none)
  | { kind: "splash"; amount: number } // strike only: every other foe
  | { kind: "draw"; amount: number }
  | { kind: "draw-beast"; amount: number }
  | { kind: "qi"; amount: number }
  | { kind: "qi-element"; amount: number }
  | { kind: "block-allies"; amount: number }
  | { kind: "heal-allies"; amount: number }
  | { kind: "shield-weakest"; amount: number }
  | { kind: "fortify"; amount: number } // this beast gains block
  | { kind: "mend-self"; amount: number }
  | { kind: "grow"; amount: number } // this beast gains ATK for the fight
  | { kind: "guard-self" }
  | { kind: "cleanse" }
  | { kind: "ready" }
  | { kind: "keeper-block"; amount: number }
  | { kind: "heal-keeper"; amount: number }
  | { kind: "status-strongest"; status: Status; amount: number }
  | { kind: "status-all"; status: Status; amount: number }
  | { kind: "status-target"; status: Status; amount: number } // strike only
  | { kind: "weaken"; amount: number } // strongest foe loses ATK
  | { kind: "weaken-all"; amount: number }
  | { kind: "weaken-target"; amount: number } // strike only
  | { kind: "rally"; amount: number }
  | { kind: "recall"; amount: number }
  | { kind: "feed-ally"; amount: number }
  | { kind: "call"; beast: string; amount: number };

export interface Ability {
  /**
   * arrival: when summoned or when it evolves into this form. parting: when it leaves the field.
   * turn: at the start of its side's turn. strike: each time it attacks. calm: when its attack calms a foe.
   */
  when: "arrival" | "parting" | "turn" | "strike" | "calm";
  effects: AbilityEffect[];
  text: string;
}

/** A Qi cost: element pips that must be paid with that element (or wild Qi), plus generic Qi. */
export interface Cost {
  generic?: number;
  pips?: Partial<Record<Element, number>>;
}

export type CardKind = "beast" | "technique" | "snare" | "well";
export type Rarity = "starter" | "common" | "uncommon" | "rare";
export type TargetKind = "none" | "enemy" | "ally" | "any-beast";

export interface CardDef {
  id: string;
  name: string;
  kind: CardKind;
  rarity: Rarity;
  cost: Cost;
  text: string;
  element?: Element;
  beast?: string; // beast id for beast cards
  target?: TargetKind;
  effect?: Effect[];
  trigger?: SnareTrigger; // snares
  art?: string;
}

export type SnareTrigger = "enemy-attack" | "enemy-summon" | "enemy-round-end";

export type Effect =
  | { kind: "damage"; amount: number; element?: Element }
  | { kind: "damage-all"; amount: number; element?: Element }
  | { kind: "block"; amount: number }
  | { kind: "block-all"; amount: number }
  | { kind: "heal"; amount: number }
  | { kind: "heal-all"; amount: number }
  | { kind: "atk"; amount: number } // this turn
  | { kind: "atk-all"; amount: number }
  | { kind: "infuse"; element: Element | "choose" }
  | { kind: "status"; status: Status; amount: number }
  | { kind: "draw"; amount: number }
  | { kind: "qi"; amount: number }
  | { kind: "ascend"; amount: number }
  | { kind: "cancel-attack" }
  | { kind: "reflect" }
  | { kind: "skip-enemy-attacks" }
  | { kind: "lose-hp"; amount: number };

export type Status = "burn" | "poison" | "soak" | "stun" | "root";

/** A beast on the battlefield. */
export interface Unit {
  uid: number;
  side: "player" | "enemy";
  defId: string;
  name: string;
  element: Element;
  stage: 1 | 2 | 3;
  atk: number;
  maxHp: number;
  hp: number;
  def: number;
  block: number;
  keywords: Keyword[];
  mode: "attack" | "guard";
  /** Qi fed to it this fight (player beasts). Enough Qi makes it evolve. */
  ascension: number;
  fedThisTurn: number;
  modeSet: boolean; // its mode was changed this turn
  infusion: Element | null;
  summonedThisTurn: boolean;
  acted: boolean; // attacked this turn
  extraAttack: boolean; // pounce
  tempAtk: number;
  statuses: Partial<Record<Status | "charged", number>>;
  decoyUsed: boolean;
  nineLivesUsed: boolean;
  firstHitDone: boolean; // metal: first hit each fight doubles
  cardUid?: number; // the card it came from (player)
  cardId?: string;
  intent?: Intent; // enemies
  pattern?: IntentTemplate[];
  patternIndex?: number;
  isBoss?: boolean;
  bossPhase?: 1 | 2;
  bossNext?: string; // beast id it evolves into at half HP
  phase2?: IntentTemplate[];
  recruitable?: boolean;
}

export type IntentTemplate =
  | { kind: "attack"; mult?: number; times?: number }
  | { kind: "guard"; amount: number }
  | { kind: "buff"; amount: number }
  | { kind: "summon"; beast: string }
  | { kind: "charge" }
  | { kind: "heal"; amount: number }
  | { kind: "attack-all"; mult?: number };

export interface Intent {
  kind: IntentTemplate["kind"];
  amount: number;
  times: number;
  /** uid of the targeted player unit, or 0 for the Keeper. */
  target?: number;
  beast?: string;
  charged?: boolean;
}

export interface CardInstance {
  uid: number;
  id: string; // CardDef id
}

export interface Snare {
  card: CardInstance;
}

export interface LogEntry {
  text: string;
  tone?: "good" | "bad" | "evolve" | "info";
}

/** A rival Keeper (elite and boss fights): an opponent with HP, a deck and a hand. */
export interface RivalState {
  name: string;
  title: string;
  hp: number;
  maxHp: number;
  deck: string[]; // rival card ids, top of deck last
  hand: string[];
  discard: string[];
  qi: number;
  maxQi: number;
}

export type Phase = "main" | "battle";

export interface BattleState {
  round: number;
  turn: "player" | "enemy" | "over";
  /** Your turn has a Main phase (cards, modes, feeding) and then a Battle phase (attacks). */
  phase: Phase;
  /** Keep your hand between turns (campaign mode) instead of discarding it. */
  keepHand: boolean;
  rival?: RivalState;
  outcome?: "won" | "lost";
  field: Element;
  keeperHp: number;
  keeperMaxHp: number;
  keeperBlock: number;
  wildQi: number; // per turn
  qi: Record<Element | "wild", number>;
  wells: Element[];
  wellPlayedThisTurn: boolean;
  /** You may discard one card a turn for 1 wild Qi. */
  offeredThisTurn: boolean;
  draw: CardInstance[];
  hand: CardInstance[];
  discard: CardInstance[];
  exhausted: CardInstance[]; // removed for this fight (played beasts live on the board)
  units: Unit[];
  snares: Snare[];
  snareSlots: number;
  maxUnits: number;
  nextUid: number;
  rng: number;
  log: LogEntry[];
  calmed: { defId: string; recruitable: boolean }[];
  seals: Animal[];
  talismans: string[];
  mirrorUsed: boolean;
  lanternUsed: boolean;
  skipEnemyAttacks: boolean;
  act: 1 | 2;
  inkDraw: number;
  /** Events the UI can animate (cleared by the UI). */
  fx: { kind: "evolve" | "hit" | "calm" | "snare"; uid?: number; text?: string }[];
}
