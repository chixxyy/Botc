export type ScriptId = 'TROUBLE_BREWING' | 'SECTS_AND_VIOLETS' | 'BAD_MOON_RISING';

export type Alignment = 'GOOD' | 'EVIL';

export type RoleTeam = 'Townsfolk' | 'Outsider' | 'Minion' | 'Demon';

export type TroubleBrewingRoleId =
  | 'washerwoman'
  | 'librarian'
  | 'investigator'
  | 'chef'
  | 'empath'
  | 'fortune_teller'
  | 'undertaker'
  | 'monk'
  | 'ravenkeeper'
  | 'virgin'
  | 'slayer'
  | 'soldier'
  | 'mayor'
  | 'butler'
  | 'drunk'
  | 'recluse'
  | 'saint'
  | 'poisoner'
  | 'spy'
  | 'scarlet_woman'
  | 'baron'
  | 'imp';

export type SectsAndVioletsRoleId =
  | 'clockmaker'
  | 'dreamer'
  | 'snake_charmer'
  | 'mathematician'
  | 'flowergirl'
  | 'town_crier'
  | 'oracle'
  | 'savant'
  | 'seamstress'
  | 'philosopher'
  | 'artist'
  | 'juggler'
  | 'sage'
  | 'mutant'
  | 'sweetheart'
  | 'barber'
  | 'klutz'
  | 'evil_twin'
  | 'witch'
  | 'cerenovus'
  | 'pit_hag'
  | 'fang_gu'
  | 'vigormortis'
  | 'no_dashii'
  | 'vortox';

export type BadMoonRisingRoleId =
  | 'grandmother'
  | 'sailor'
  | 'chambermaid'
  | 'exorcist'
  | 'innkeeper'
  | 'gambler'
  | 'gossip'
  | 'courtier'
  | 'professor'
  | 'minstrel'
  | 'tea_lady'
  | 'pacifist'
  | 'fool'
  | 'tinker'
  | 'moonchild'
  | 'goon'
  | 'lunatic'
  | 'godfather'
  | 'devils_advocate'
  | 'assassin'
  | 'mastermind'
  | 'zombuul'
  | 'pukka'
  | 'shabaloth'
  | 'po';

export type RoleId =
  | TroubleBrewingRoleId
  | SectsAndVioletsRoleId
  | BadMoonRisingRoleId;

export interface RoleDefinition<TId extends RoleId = RoleId> {
  id: TId;
  script: ScriptId;
  name: string;
  englishName: string;
  icon: string;
  team: RoleTeam;
  defaultAlignment: Alignment;
  firstNightOrder: number | null;
  otherNightOrder: number | null;
  ability: string;
  storytellerPrompt: string;
  isInfoRole: boolean;
}

export interface ScriptMetadata {
  id: ScriptId;
  name: string;
  englishName: string;
  description: string;
  roles: RoleDefinition[];
}

export type TokenType =
  | 'POISONED'
  | 'DRUNK'
  | 'PROTECTED'
  | 'MADNESS'
  | 'RED_HERRING'
  | 'EVIL_TWIN'
  | 'BUTLER_MASTER'
  | 'VIRGIN_USED'
  | 'SLAYER_USED'
  | 'GRANDCHILD'
  | 'DEVILS_ADVOCATE'
  | 'PUKKA_POISONED'
  | 'FOOL_USED'
  | 'MINSTREL_DRUNK'
  | 'ZOMBUUL_FAKE_DEAD';

export type TokenExpiration = 'NEXT_DUSK' | 'NEXT_DAWN' | 'PERMANENT';

export interface StatusToken {
  id: string;
  type: TokenType;
  sourcePlayerId: string | null;
  expiresAt: TokenExpiration;
  note?: string;
}

export interface Player {
  id: string;
  name: string;
  seatIndex: number;
  trueRole: RoleId | null;
  /** 玩家以為的角色（支援酒鬼、瘋子、失憶者或變形前認知） */
  perceivedRole: RoleId | null;
  /** 獨立於角色之外的陣營欄位（支援方古跳車、蛇魅交換、暴徒轉陣營等） */
  alignment: Alignment;
  /** 真實生死狀態 */
  isAlive: boolean;
  /** 表面生死狀態（支援殭屍 Zombuul 假死機制） */
  apparentAlive: boolean;
  hasGhostVote: boolean;
  tokens: StatusToken[];
}

export interface PendingNightDeath {
  id: string;
  targetPlayerId: string;
  sourceRoleId: RoleId | null;
  sourcePlayerId: string | null;
  reason: string;
  /** 若結算時發現無效（如水手醉酒免死、弄臣首次免死、僧侶保護），可標記跳過 */
  prevented: boolean;
  preventReason?: string;
}

export type GamePhase = 'SETUP' | 'DRAWING' | 'FIRST_NIGHT' | 'DAY' | 'NIGHT' | 'GAME_OVER';

export interface DrawSlot {
  trueRole: RoleId;
  perceivedRole: RoleId;
  alignment: Alignment;
}

export interface NightGuideStep {
  id: string;
  kind: 'EVIL_INFO' | 'ROLE';
  title: string;
  icon: string;
  prompt: string;
  ability?: string;
  roleId?: RoleId;
  isInfoRole?: boolean;
  players: Player[];
}

export interface GameSnapshot {
  activeScript: ScriptId;
  phase: GamePhase;
  dayCount: number;
  players: Player[];
  drawPool: DrawSlot[];
  currentDrawIndex: number;
  nightStepIndex: number;
  hasDrunkInSetup: boolean;
  nightInfoRecords: Record<string, string>;
  demonBluffs: RoleId[];
  pendingNightDeaths: PendingNightDeath[];
  executedTodayPlayerId: string | null;
  winner: Alignment | null;
  winReason: string | null;
  actionLog: string[];
  timestamp: number;
}

export interface GameState extends Omit<GameSnapshot, 'timestamp'> {
  history: GameSnapshot[];
}

export interface StorytellerAnnouncement {
  title: string;
  /** 可直接對全體玩家唸出的公開台詞（不含角色秘密） */
  publicLines: string[];
  /** 僅供說書人參考的內部判定原因（切勿唸出） */
  storytellerDetails: string[];
}

export interface InfoHelperResult {
  isHealthy: boolean;
  isMad: boolean;
  warning?: string;
  misregistrationWarnings?: string[];
  roleId: RoleId | null;
  roleName: string;
  summary: string;
  details: string[];
  storytellerNotes: string[];
  suggestedValue?: number | boolean | string;
}
