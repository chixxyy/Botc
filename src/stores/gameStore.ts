import { acceptHMRUpdate, defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import {
  getFirstNightRoles,
  getOtherNightRoles,
  PLAYER_COUNT_SETUP,
  ROLE_MAP,
  SCRIPT_MAP,
} from '../data/scripts';
import type {
  Alignment,
  DrawSlot,
  GamePhase,
  GameSnapshot,
  InfoHelperResult,
  NightGuideStep,
  PendingNightDeath,
  Player,
  RoleId,
  ScriptId,
  StatusToken,
  StorytellerAnnouncement,
  TokenExpiration,
  TokenType,
} from '../types/game';
import {
  calculateRoleInfo,
  isPlayerHealthy,
  isPlayerMad,
  TOKEN_EFFECTS,
  type InfoHelperOptions,
} from '../utils/infoHelper';

export { calculateRoleInfo, isPlayerHealthy, isPlayerMad, TOKEN_EFFECTS };

const STORAGE_KEY = 'botc_grimoire_state_v1';
const MAX_HISTORY_SNAPSHOTS = 100;

function createId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export interface RoleAssignment {
  playerId: string;
  trueRole: RoleId;
  /** 若 trueRole 為 'drunk' 或 'lunatic'，此欄位應指定他以為的角色 */
  perceivedRole?: RoleId;
  alignment?: Alignment;
}

export interface RoleSelectionValidation {
  valid: boolean;
  errors: string[];
  target: {
    Townsfolk: number;
    Outsider: number;
    Minion: number;
    Demon: number;
    allowedOutsiders: number[];
  } | null;
}

/**
 * 驗證說書人自選角色清單是否符合《血染鐘樓》人數與陣營配置規則（含男爵／方古／亡骨魔／教父修正）
 */
export function validateRoleSelection(
  roleIds: RoleId[],
  playerCount: number
): RoleSelectionValidation {
  const base = PLAYER_COUNT_SETUP[playerCount];
  if (!base) {
    return {
      valid: false,
      errors: [`不支援的玩家人數：${playerCount}（標準局請設定 7–15 人）`],
      target: null,
    };
  }

  const roleSet = new Set(roleIds);
  let outsiderDelta = 0;
  if (roleSet.has('baron')) outsiderDelta += 2;
  if (roleSet.has('fang_gu')) outsiderDelta += 1;
  if (roleSet.has('vigormortis')) outsiderDelta -= 1;

  const hasGodfather = roleSet.has('godfather');
  const hasDrunk = roleSet.has('drunk');
  const rawOutsider = base.Outsider + outsiderDelta;
  const allowedOutsiders = hasGodfather
    ? Array.from(new Set([Math.max(0, rawOutsider - 1), Math.max(0, rawOutsider + 1)]))
    : [Math.max(0, rawOutsider)];

  const defaultOutsider = allowedOutsiders[0]!;
  const totalGoodTarget = base.Townsfolk + base.Outsider;
  const drunkExtraTownsfolk = hasDrunk ? 1 : 0;
  const defaultTownsfolk =
    Math.max(0, totalGoodTarget - defaultOutsider) + drunkExtraTownsfolk;

  const counts = { Townsfolk: 0, Outsider: 0, Minion: 0, Demon: 0 };
  let evilCount = 0;
  for (const id of roleIds) {
    const def = ROLE_MAP[id];
    if (!def) continue;
    counts[def.team] += 1;
    if (def.defaultAlignment === 'EVIL') evilCount += 1;
  }

  const requiredSelectionTotal = playerCount + drunkExtraTownsfolk;
  const errors: string[] = [];
  if (roleIds.length !== requiredSelectionTotal) {
    errors.push(
      hasDrunk
        ? `已選「酒鬼」，須多選 1 位鎮民放入抽籤袋（共須選 ${requiredSelectionTotal} 項，目前 ${roleIds.length} 項）`
        : `請選滿 ${playerCount} 個角色（目前 ${roleIds.length} 個）`
    );
  }
  if (roleIds.length > 0 && evilCount === 0) {
    errors.push('不可全部選擇善良陣營，必須包含邪惡陣營（爪牙與惡魔）');
  }
  if (counts.Demon !== base.Demon) {
    errors.push(`惡魔須為 ${base.Demon} 位（目前 ${counts.Demon} 位）`);
  }
  if (counts.Minion !== base.Minion) {
    errors.push(`爪牙須為 ${base.Minion} 位（目前 ${counts.Minion} 位）`);
  }
  if (!allowedOutsiders.includes(counts.Outsider)) {
    errors.push(`外來者須為 ${allowedOutsiders.join(' 或 ')} 位（目前 ${counts.Outsider} 位）`);
  } else {
    const expectedTownsfolk =
      Math.max(0, totalGoodTarget - counts.Outsider) + drunkExtraTownsfolk;
    if (counts.Townsfolk !== expectedTownsfolk) {
      errors.push(
        hasDrunk
          ? `鎮民須為 ${expectedTownsfolk} 位（含酒鬼假身份 +1，目前 ${counts.Townsfolk} 位）`
          : `鎮民須為 ${expectedTownsfolk} 位（目前 ${counts.Townsfolk} 位）`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    target: {
      Townsfolk: defaultTownsfolk,
      Outsider: defaultOutsider,
      Minion: base.Minion,
      Demon: base.Demon,
      allowedOutsiders,
    },
  };
}

export const useGameStore = defineStore('game', () => {
  // ==================== State ====================
  const activeScript = ref<ScriptId>('TROUBLE_BREWING');
  const phase = ref<GamePhase>('SETUP');
  const dayCount = ref<number>(0);
  const players = ref<Player[]>([]);
  const drawPool = ref<DrawSlot[]>([]);
  const currentDrawIndex = ref<number>(0);
  const nightStepIndex = ref<number>(0);
  const hasDrunkInSetup = ref<boolean>(false);
  const nightInfoRecords = ref<Record<string, string>>({});
  const demonBluffs = ref<RoleId[]>([]);
  const pendingNightDeaths = ref<PendingNightDeath[]>([]);
  const executedTodayPlayerId = ref<string | null>(null);
  const winner = ref<Alignment | null>(null);
  const winReason = ref<string | null>(null);
  const actionLog = ref<string[]>([]);
  const history = ref<GameSnapshot[]>([]);
  const lastSavedAt = ref<number | null>(null);
  const pendingAnnouncement = ref<StorytellerAnnouncement | null>(null);

  // ==================== Persistence (localStorage) ====================
  interface PersistedState {
    activeScript: ScriptId;
    phase: GamePhase;
    dayCount: number;
    players: Player[];
    drawPool: DrawSlot[];
    currentDrawIndex: number;
    nightStepIndex?: number;
    hasDrunkInSetup?: boolean;
    nightInfoRecords?: Record<string, string>;
    demonBluffs: RoleId[];
    pendingNightDeaths: PendingNightDeath[];
    executedTodayPlayerId: string | null;
    winner: Alignment | null;
    winReason: string | null;
    actionLog: string[];
    history: GameSnapshot[];
    savedAt: number;
  }

  function loadFromStorage(): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (!parsed || !Array.isArray(parsed.players)) return;

      if (parsed.activeScript && SCRIPT_MAP[parsed.activeScript]) {
        activeScript.value = parsed.activeScript;
      }
      if (parsed.phase) phase.value = parsed.phase;
      if (typeof parsed.dayCount === 'number') dayCount.value = parsed.dayCount;
      players.value = parsed.players;
      if (Array.isArray(parsed.drawPool)) drawPool.value = parsed.drawPool;
      if (typeof parsed.currentDrawIndex === 'number') {
        currentDrawIndex.value = parsed.currentDrawIndex;
      }
      if (typeof parsed.nightStepIndex === 'number') {
        nightStepIndex.value = parsed.nightStepIndex;
      }
      if (typeof parsed.hasDrunkInSetup === 'boolean') {
        hasDrunkInSetup.value = parsed.hasDrunkInSetup;
      }
      if (parsed.nightInfoRecords && typeof parsed.nightInfoRecords === 'object') {
        nightInfoRecords.value = parsed.nightInfoRecords;
      }
      if (Array.isArray(parsed.demonBluffs)) demonBluffs.value = parsed.demonBluffs;
      if (Array.isArray(parsed.pendingNightDeaths)) {
        pendingNightDeaths.value = parsed.pendingNightDeaths;
      }
      executedTodayPlayerId.value = parsed.executedTodayPlayerId ?? null;
      winner.value = parsed.winner ?? null;
      winReason.value = parsed.winReason ?? null;
      if (Array.isArray(parsed.actionLog)) actionLog.value = parsed.actionLog;
      if (Array.isArray(parsed.history)) history.value = parsed.history;
      if (typeof parsed.savedAt === 'number') lastSavedAt.value = parsed.savedAt;
    } catch {
      // 若本機存檔損毀則略過，避免影響啟動
    }
  }

  function saveToStorage(): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const now = Date.now();
      const payload: PersistedState = {
        activeScript: activeScript.value,
        phase: phase.value,
        dayCount: dayCount.value,
        players: players.value,
        drawPool: drawPool.value,
        currentDrawIndex: currentDrawIndex.value,
        nightStepIndex: nightStepIndex.value,
        hasDrunkInSetup: hasDrunkInSetup.value,
        nightInfoRecords: nightInfoRecords.value,
        demonBluffs: demonBluffs.value,
        pendingNightDeaths: pendingNightDeaths.value,
        executedTodayPlayerId: executedTodayPlayerId.value,
        winner: winner.value,
        winReason: winReason.value,
        actionLog: actionLog.value,
        history: history.value,
        savedAt: now,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      lastSavedAt.value = now;
    } catch {
      // 忽略無痕模式或容量上限寫入錯誤
    }
  }

  function resetGame(): void {
    activeScript.value = 'TROUBLE_BREWING';
    phase.value = 'SETUP';
    dayCount.value = 0;
    players.value = [];
    drawPool.value = [];
    currentDrawIndex.value = 0;
    nightStepIndex.value = 0;
    hasDrunkInSetup.value = false;
    nightInfoRecords.value = {};
    demonBluffs.value = [];
    pendingNightDeaths.value = [];
    executedTodayPlayerId.value = null;
    winner.value = null;
    winReason.value = null;
    actionLog.value = [];
    history.value = [];
    lastSavedAt.value = null;
    pendingAnnouncement.value = null;
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  }

  // 初始化時自動讀取本機存檔，並監聽狀態變更自動儲存
  loadFromStorage();
  watch(
    [
      activeScript,
      phase,
      dayCount,
      players,
      drawPool,
      currentDrawIndex,
      demonBluffs,
      pendingNightDeaths,
      executedTodayPlayerId,
      winner,
      winReason,
      actionLog,
      history,
    ],
    () => {
      saveToStorage();
    },
    { deep: true }
  );

  // ==================== Getters ====================
  const canUndo = computed(() => history.value.length > 0);

  const currentScriptMeta = computed(() => SCRIPT_MAP[activeScript.value]);

  const sortedPlayers = computed(() =>
    [...players.value].sort((a, b) => a.seatIndex - b.seatIndex)
  );

  const alivePlayers = computed(() =>
    sortedPlayers.value.filter((p) => p.isAlive)
  );

  const apparentAlivePlayers = computed(() =>
    sortedPlayers.value.filter((p) => p.apparentAlive)
  );

  const currentNightQueue = computed(() => {
    const orderList =
      phase.value === 'FIRST_NIGHT'
        ? getFirstNightRoles(activeScript.value)
        : getOtherNightRoles(activeScript.value);

    return orderList
      .map((roleDef) => {
        const matchedPlayers = sortedPlayers.value.filter((p) => {
          const effectiveRole = p.perceivedRole ?? p.trueRole;
          if (effectiveRole !== roleDef.id) return false;
          if (
            (roleDef.id === 'ravenkeeper' || roleDef.id === 'sage') &&
            phase.value === 'NIGHT'
          ) {
            return pendingNightDeaths.value.some(
              (d) => d.targetPlayerId === p.id && !d.prevented
            );
          }
          return true;
        });
        return { role: roleDef, players: matchedPlayers };
      })
      .filter((entry) => entry.players.length > 0);
  });

  const nightGuideSteps = computed<NightGuideStep[]>(() => {
    if (phase.value !== 'FIRST_NIGHT' && phase.value !== 'NIGHT') return [];
    const steps: NightGuideStep[] = [];

    if (phase.value === 'FIRST_NIGHT') {
      const evilPlayers = sortedPlayers.value.filter(
        (p) => p.alignment === 'EVIL'
      );
      if (evilPlayers.length > 0) {
        steps.push({
          id: 'first-night-evil-info',
          kind: 'EVIL_INFO',
          title: '爪牙與惡魔相認（首夜資訊）',
          icon: '😈',
          prompt:
            '1) 喚醒所有爪牙，指出誰是惡魔（若場上有瘋子，惡魔需被告知但爪牙不需認瘋子）。\n2) 喚醒惡魔，指出誰是爪牙，並展示下方的 3 個惡魔偽裝身份。',
          players: evilPlayers,
        });
      }
    }

    for (const entry of currentNightQueue.value) {
      steps.push({
        id: `role-${entry.role.id}`,
        kind: 'ROLE',
        title: entry.role.name,
        icon: entry.role.icon,
        prompt: entry.role.storytellerPrompt,
        ability: entry.role.ability,
        roleId: entry.role.id,
        isInfoRole: entry.role.isInfoRole,
        players: entry.players,
      });
    }

    return steps;
  });

  const currentNightStep = computed<NightGuideStep | null>(() => {
    if (phase.value !== 'FIRST_NIGHT' && phase.value !== 'NIGHT') return null;
    return nightGuideSteps.value[nightStepIndex.value] ?? null;
  });

  const isNightGuideComplete = computed<boolean>(() => {
    if (phase.value !== 'FIRST_NIGHT' && phase.value !== 'NIGHT') return true;
    return nightStepIndex.value >= nightGuideSteps.value.length;
  });

  const currentDrawer = computed<Player | null>(() => {
    if (phase.value !== 'DRAWING') return null;
    return sortedPlayers.value[currentDrawIndex.value] ?? null;
  });

  const currentDrawSlot = computed<DrawSlot | null>(() => {
    if (phase.value !== 'DRAWING') return null;
    return drawPool.value[currentDrawIndex.value] ?? null;
  });

  const isDrawComplete = computed<boolean>(
    () =>
      phase.value === 'DRAWING' &&
      players.value.length > 0 &&
      currentDrawIndex.value >= sortedPlayers.value.length
  );

  const hasFortuneTellerWithoutRedHerring = computed<boolean>(() => {
    const hasFT = players.value.some(
      (p) => (p.perceivedRole ?? p.trueRole) === 'fortune_teller'
    );
    if (!hasFT) return false;
    return !players.value.some((p) => hasToken(p, 'RED_HERRING'));
  });

  // ==================== Snapshot & Undo ====================
  function saveSnapshot(): void {
    const snapshot: GameSnapshot = deepClone({
      activeScript: activeScript.value,
      phase: phase.value,
      dayCount: dayCount.value,
      players: players.value,
      drawPool: drawPool.value,
      currentDrawIndex: currentDrawIndex.value,
      nightStepIndex: nightStepIndex.value,
      hasDrunkInSetup: hasDrunkInSetup.value,
      nightInfoRecords: nightInfoRecords.value,
      demonBluffs: demonBluffs.value,
      pendingNightDeaths: pendingNightDeaths.value,
      executedTodayPlayerId: executedTodayPlayerId.value,
      winner: winner.value,
      winReason: winReason.value,
      actionLog: actionLog.value,
      timestamp: Date.now(),
    });
    history.value.push(snapshot);
    if (history.value.length > MAX_HISTORY_SNAPSHOTS) {
      history.value.shift();
    }
  }

  function undo(): boolean {
    const prev = history.value.pop();
    if (!prev) return false;

    activeScript.value = prev.activeScript;
    phase.value = prev.phase;
    dayCount.value = prev.dayCount;
    players.value = prev.players;
    drawPool.value = prev.drawPool;
    currentDrawIndex.value = prev.currentDrawIndex;
    nightStepIndex.value = prev.nightStepIndex ?? 0;
    hasDrunkInSetup.value = prev.hasDrunkInSetup ?? false;
    nightInfoRecords.value = prev.nightInfoRecords ?? {};
    demonBluffs.value = prev.demonBluffs ?? [];
    pendingNightDeaths.value = prev.pendingNightDeaths;
    executedTodayPlayerId.value = prev.executedTodayPlayerId;
    winner.value = prev.winner;
    winReason.value = prev.winReason;
    actionLog.value = prev.actionLog;
    pendingAnnouncement.value = null;
    return true;
  }

  const PHASE_LABELS: Record<GamePhase, string> = {
    SETUP: '準備',
    DRAWING: '抽籤',
    FIRST_NIGHT: '首夜',
    DAY: '白天',
    NIGHT: '夜晚',
    GAME_OVER: '結束',
  };

  function appendLog(message: string): void {
    actionLog.value.push(
      `[第${dayCount.value}天 ${PHASE_LABELS[phase.value]}] ${message}`
    );
  }

  // ==================== Internal Helpers ====================
  function findPlayer(playerId: string): Player | undefined {
    return players.value.find((p) => p.id === playerId);
  }

  function hasToken(player: Player, type: TokenType): boolean {
    return player.tokens.some((t) => t.type === type);
  }

  function clearExpiredTokens(expiration: TokenExpiration): void {
    for (const player of players.value) {
      player.tokens = player.tokens.filter((t) => t.expiresAt !== expiration);
    }
  }

  function clearPoisonFromSource(sourcePlayerId: string): void {
    for (const player of players.value) {
      player.tokens = player.tokens.filter(
        (t) => !(t.type === 'POISONED' && t.sourcePlayerId === sourcePlayerId)
      );
    }
  }

  function isProtectedByTeaLady(target: Player): boolean {
    const apparent = apparentAlivePlayers.value;
    if (apparent.length < 3) return false;
    const teaLadies = apparent.filter(
      (p) => p.trueRole === 'tea_lady' && isPlayerHealthy(p)
    );
    for (const tl of teaLadies) {
      const idx = apparent.findIndex((p) => p.id === tl.id);
      const left = apparent[(idx - 1 + apparent.length) % apparent.length]!;
      const right = apparent[(idx + 1) % apparent.length]!;
      if (
        (left.id === target.id || right.id === target.id) &&
        left.alignment === 'GOOD' &&
        right.alignment === 'GOOD'
      ) {
        return true;
      }
    }
    return false;
  }

  function checkDemonDeathAndContinuity(
    deadDemon: Player,
    byExecution: boolean
  ): void {
    // 1. 猩紅女郎接班
    const aliveCount = players.value.filter((p) => p.isAlive).length;
    const scarletWoman = players.value.find(
      (p) => p.isAlive && p.trueRole === 'scarlet_woman' && isPlayerHealthy(p)
    );
    if (scarletWoman && aliveCount >= 5) {
      scarletWoman.trueRole = 'imp';
      scarletWoman.perceivedRole = 'imp';
      scarletWoman.alignment = 'EVIL';
      appendLog(
        `${deadDemon.name} 死亡，場上存活 ${aliveCount} 人，猩紅女郎 ${scarletWoman.name} 成為新小惡魔！`
      );
      return;
    }

    // 2. 主謀（Mastermind）延長一天
    if (byExecution) {
      const mastermind = players.value.find(
        (p) => p.isAlive && p.trueRole === 'mastermind' && isPlayerHealthy(p)
      );
      if (mastermind) {
        appendLog(
          `惡魔 ${deadDemon.name} 被處決，但主謀 ${mastermind.name} 仍在場！遊戲將額外進行一天。`
        );
        return;
      }
    }

    // 3. 檢查是否還有其他真實存活的惡魔（含假死中的殭屍）
    const otherAliveDemon = players.value.some(
      (p) => p.isAlive && p.trueRole && ROLE_MAP[p.trueRole].team === 'Demon'
    );
    if (!otherAliveDemon) {
      winner.value = 'GOOD';
      winReason.value = `惡魔 ${deadDemon.name} 已徹底死亡，善良陣營獲勝！`;
      phase.value = 'GAME_OVER';
      appendLog(winReason.value);
    }
  }

  function applyDeathToPlayer(
    target: Player,
    reason: string,
    byExecution: boolean
  ): void {
    // 殭屍首次死亡：真活假死
    if (
      target.trueRole === 'zombuul' &&
      !hasToken(target, 'ZOMBUUL_FAKE_DEAD') &&
      isPlayerHealthy(target)
    ) {
      target.apparentAlive = false;
      target.tokens.push({
        id: createId('tok'),
        type: 'ZOMBUUL_FAKE_DEAD',
        sourcePlayerId: target.id,
        expiresAt: 'PERMANENT',
        note: '殭屍假死中，實際仍存活',
      });
      appendLog(`${target.name}（殭屍）觸發首次假死：表面死亡但實際仍存活！`);
      return;
    }

    target.isAlive = false;
    target.apparentAlive = false;

    if (target.trueRole === 'poisoner') {
      clearPoisonFromSource(target.id);
      appendLog(`投毒者 ${target.name} 死亡，其施加的中毒效果立即解除`);
    }

    appendLog(`${target.name} 死亡（${reason}）`);

    if (target.trueRole === 'saint' && byExecution && isPlayerHealthy(target)) {
      winner.value = 'EVIL';
      winReason.value = `聖徒 ${target.name} 因處決而死亡，邪惡陣營獲勝！`;
      phase.value = 'GAME_OVER';
      appendLog(winReason.value);
      return;
    }

    if (target.trueRole && ROLE_MAP[target.trueRole].team === 'Demon') {
      checkDemonDeathAndContinuity(target, byExecution);
    }
  }

  // ==================== Public Actions ====================
  function switchScript(scriptId: ScriptId): void {
    if (phase.value !== 'SETUP') return;
    if (activeScript.value === scriptId) return;
    activeScript.value = scriptId;
    players.value = players.value.map((p) => ({
      ...p,
      trueRole: null,
      perceivedRole: null,
      alignment: 'GOOD',
      isAlive: true,
      apparentAlive: true,
      hasGhostVote: true,
      tokens: [],
    }));
    pendingNightDeaths.value = [];
    phase.value = 'SETUP';
    dayCount.value = 0;
    executedTodayPlayerId.value = null;
    winner.value = null;
    winReason.value = null;
    appendLog(`切換劇本為《${SCRIPT_MAP[scriptId].name}》並重置角色`);
  }

  function setupPlayers(names: string[]): void {
    saveSnapshot();
    players.value = names.map((name, index) => ({
      id: createId('p'),
      name: name.trim() || `玩家 ${index + 1}`,
      seatIndex: index,
      trueRole: null,
      perceivedRole: null,
      alignment: 'GOOD',
      isAlive: true,
      apparentAlive: true,
      hasGhostVote: true,
      tokens: [],
    }));
    pendingNightDeaths.value = [];
    phase.value = 'SETUP';
    dayCount.value = 0;
    executedTodayPlayerId.value = null;
    winner.value = null;
    winReason.value = null;
    appendLog(`建立 ${players.value.length} 人座位表`);
  }

  function dealRoles(assignments: RoleAssignment[]): void {
    saveSnapshot();
    for (const item of assignments) {
      const player = findPlayer(item.playerId);
      if (!player) continue;
      const roleDef = ROLE_MAP[item.trueRole];
      player.trueRole = item.trueRole;
      player.perceivedRole =
        item.trueRole === 'drunk' || item.trueRole === 'lunatic'
          ? (item.perceivedRole ?? 'washerwoman')
          : item.trueRole;
      player.alignment = item.alignment ?? roleDef.defaultAlignment;
      player.isAlive = true;
      player.apparentAlive = true;
      player.hasGhostVote = true;
      player.tokens = [];
    }
    pendingNightDeaths.value = [];
    phase.value = 'FIRST_NIGHT';
    dayCount.value = 0;
    executedTodayPlayerId.value = null;
    winner.value = null;
    winReason.value = null;
    appendLog(`完成《${currentScriptMeta.value.name}》發牌，進入首夜`);
  }

  /**
   * 夜間產生死亡時先放入緩衝佇列，不直接修改 isAlive
   */
  function queueNightDeath(
    targetPlayerId: string,
    sourceRoleId: RoleId | null,
    sourcePlayerId: string | null = null,
    reason = '夜間能力擊殺'
  ): void {
    const target = findPlayer(targetPlayerId);
    if (!target || !target.apparentAlive) return;
    if (pendingNightDeaths.value.some((d) => d.targetPlayerId === targetPlayerId)) {
      return;
    }

    saveSnapshot();
    pendingNightDeaths.value.push({
      id: createId('death'),
      targetPlayerId,
      sourceRoleId,
      sourcePlayerId,
      reason,
      prevented: false,
    });
    appendLog(`夜間死亡佇列新增：${target.name}（來源：${reason}）`);
  }

  function removeNightDeath(targetPlayerId: string): void {
    const exists = pendingNightDeaths.value.some(
      (d) => d.targetPlayerId === targetPlayerId
    );
    if (!exists) return;
    saveSnapshot();
    pendingNightDeaths.value = pendingNightDeaths.value.filter(
      (d) => d.targetPlayerId !== targetPlayerId
    );
    const target = findPlayer(targetPlayerId);
    if (target) appendLog(`將 ${target.name} 移出夜間死亡佇列`);
  }

  function toggleNightDeathPrevented(
    deathId: string,
    prevented: boolean,
    preventReason?: string
  ): void {
    const item = pendingNightDeaths.value.find((d) => d.id === deathId);
    if (!item) return;
    saveSnapshot();
    item.prevented = prevented;
    item.preventReason = preventReason;
  }

  /**
   * 黎明統一結算 pendingNightDeaths，執行水手/弄臣/茶藝師/祖母陪葬等防呆檢查
   */
  function resolveDawnDeaths(): string[] {
    if (pendingNightDeaths.value.length === 0) return [];
    saveSnapshot();

    const finalAnnouncements: string[] = [];
    const publicDeadNames: string[] = [];
    const queueSnapshot = [...pendingNightDeaths.value];

    for (const entry of queueSnapshot) {
      if (entry.prevented) {
        finalAnnouncements.push(
          `[已免死] ${findPlayer(entry.targetPlayerId)?.name ?? '未知'}（${entry.preventReason ?? '手動略過'}）`
        );
        continue;
      }

      const target = findPlayer(entry.targetPlayerId);
      if (!target || !target.isAlive) continue;

      const isAssassinKill = entry.sourceRoleId === 'assassin';
      const isDemonKill =
        entry.sourceRoleId !== null && ROLE_MAP[entry.sourceRoleId].team === 'Demon';

      // 防呆保護檢查（刺客無視一切保護）
      if (!isAssassinKill) {
        if (hasToken(target, 'PROTECTED')) {
          finalAnnouncements.push(`[受保護免死] ${target.name}（僧侶/旅店老闆保護）`);
          continue;
        }
        if (target.trueRole === 'sailor' && isPlayerHealthy(target)) {
          finalAnnouncements.push(`[水手免死] ${target.name}（健康水手不會死亡）`);
          continue;
        }
        if (target.trueRole === 'soldier' && isDemonKill && isPlayerHealthy(target)) {
          finalAnnouncements.push(`[士兵免死] ${target.name}（健康士兵免疫惡魔攻擊）`);
          continue;
        }
        if (
          target.trueRole === 'fool' &&
          !hasToken(target, 'FOOL_USED') &&
          isPlayerHealthy(target)
        ) {
          target.tokens.push({
            id: createId('tok'),
            type: 'FOOL_USED',
            sourcePlayerId: target.id,
            expiresAt: 'PERMANENT',
          });
          finalAnnouncements.push(`[弄臣首次免死] ${target.name}（已標記 FOOL_USED）`);
          continue;
        }
        if (isProtectedByTeaLady(target)) {
          finalAnnouncements.push(`[茶藝師免死] ${target.name}（鄰近茶藝師且鄰座皆善良）`);
          continue;
        }
      }

      // 執行真實死亡（或殭屍假死）
      applyDeathToPlayer(target, entry.reason, false);
      publicDeadNames.push(target.name);
      finalAnnouncements.push(`💀 ${target.name}（${entry.reason}）`);

      // 檢查祖母孫子陪葬
      if (isDemonKill && hasToken(target, 'GRANDCHILD')) {
        const grandmother = players.value.find(
          (p) => p.isAlive && p.trueRole === 'grandmother' && isPlayerHealthy(p)
        );
        if (grandmother) {
          applyDeathToPlayer(grandmother, '祖母孫子遭惡魔殺害陪葬', false);
          publicDeadNames.push(grandmother.name);
          finalAnnouncements.push(`💀 ${grandmother.name}（祖母陪葬）`);
        }
      }
    }

    pendingNightDeaths.value = [];
    pendingAnnouncement.value = {
      title: '☀️ 黎明公告',
      publicLines:
        publicDeadNames.length > 0
          ? [`「天亮了，昨晚死亡的玩家是：${publicDeadNames.join('、')}。」`]
          : ['「天亮了，昨晚是平安夜，沒有玩家死亡。」'],
      storytellerDetails: finalAnnouncements,
    };
    appendLog(`黎明結算完成：${finalAnnouncements.join('；')}`);
    return finalAnnouncements;
  }

  function dismissAnnouncement(): void {
    pendingAnnouncement.value = null;
  }

  function nextNightStep(): void {
    if (phase.value !== 'FIRST_NIGHT' && phase.value !== 'NIGHT') return;
    if (nightStepIndex.value < nightGuideSteps.value.length) {
      saveSnapshot();
      nightStepIndex.value += 1;
    }
  }

  function prevNightStep(): void {
    if (phase.value !== 'FIRST_NIGHT' && phase.value !== 'NIGHT') return;
    if (nightStepIndex.value > 0) {
      saveSnapshot();
      nightStepIndex.value -= 1;
    }
  }

  function advancePhase(): void {
    if (phase.value === 'GAME_OVER') return;
    if (
      (phase.value === 'FIRST_NIGHT' || phase.value === 'NIGHT') &&
      !isNightGuideComplete.value
    ) {
      throw new Error('請先依序完成所有夜間喚醒步驟，才能天亮進入白天');
    }
    saveSnapshot();

    if (phase.value === 'SETUP') {
      nightStepIndex.value = 0;
      phase.value = 'FIRST_NIGHT';
      appendLog('進入首夜');
      return;
    }

    if (phase.value === 'FIRST_NIGHT' || phase.value === 'NIGHT') {
      if (pendingNightDeaths.value.length > 0) {
        // 結算尚未手動結算的夜間死亡
        resolveDawnDeaths();
      } else if (!pendingAnnouncement.value) {
        pendingAnnouncement.value = {
          title: '☀️ 黎明公告',
          publicLines: ['「天亮了，昨晚是平安夜，沒有玩家死亡。」'],
          storytellerDetails: ['夜間死亡佇列為空，無死亡事件。'],
        };
      }
      clearExpiredTokens('NEXT_DAWN');
      dayCount.value += 1;
      nightStepIndex.value = 0;
      executedTodayPlayerId.value = null;
      phase.value = 'DAY';
      appendLog(`天亮了，進入第 ${dayCount.value} 天白天`);
      return;
    }

    if (phase.value === 'DAY') {
      // 渦流（Vortox）：若白天無人被處決，邪惡陣營獲勝
      const healthyVortox =
        activeScript.value === 'SECTS_AND_VIOLETS' &&
        players.value.some((p) => p.isAlive && p.trueRole === 'vortox');
      if (healthyVortox && !executedTodayPlayerId.value) {
        winner.value = 'EVIL';
        winReason.value = '場上有存活的「渦流」且今天白天無人被處決，邪惡陣營獲勝！';
        phase.value = 'GAME_OVER';
        appendLog(winReason.value);
        return;
      }

      // 市長 3 人存活平安夜勝利條件
      const alive = players.value.filter((p) => p.isAlive);
      const healthyMayor = alive.find(
        (p) => p.trueRole === 'mayor' && isPlayerHealthy(p)
      );
      if (alive.length === 3 && !executedTodayPlayerId.value && healthyMayor) {
        winner.value = 'GOOD';
        winReason.value = `僅剩 3 名玩家存活且無人被處決，市長（${healthyMayor.name}）觸發善良陣營獲勝！`;
        phase.value = 'GAME_OVER';
        appendLog(winReason.value);
        return;
      }

      enterNightFromDay();
    }
  }

  function enterNightFromDay(): void {
    clearExpiredTokens('NEXT_DUSK');
    nightStepIndex.value = 0;
    phase.value = 'NIGHT';
    appendLog(`黃昏降臨（已清除 NEXT_DUSK 標記），進入第 ${dayCount.value} 夜`);
  }

  function applyToken(
    targetPlayerId: string,
    type: TokenType,
    sourcePlayerId: string | null = null,
    expiresAt: TokenExpiration = 'NEXT_DUSK',
    note?: string
  ): void {
    const target = findPlayer(targetPlayerId);
    if (!target) return;

    saveSnapshot();

    if (type === 'POISONED' && sourcePlayerId) {
      clearPoisonFromSource(sourcePlayerId);
    }
    if (type === 'RED_HERRING') {
      for (const p of players.value) {
        p.tokens = p.tokens.filter((t) => t.type !== 'RED_HERRING');
      }
    }
    if (type === 'BUTLER_MASTER' && sourcePlayerId) {
      for (const p of players.value) {
        p.tokens = p.tokens.filter(
          (t) => !(t.type === 'BUTLER_MASTER' && t.sourcePlayerId === sourcePlayerId)
        );
      }
    }

    const token: StatusToken = {
      id: createId('tok'),
      type,
      sourcePlayerId,
      expiresAt,
      note,
    };
    target.tokens.push(token);
    appendLog(`對 ${target.name} 添加標記 ${type}（到期：${expiresAt}）`);
  }

  function removeToken(targetPlayerId: string, tokenId: string): void {
    const target = findPlayer(targetPlayerId);
    if (!target) return;

    saveSnapshot();
    target.tokens = target.tokens.filter((t) => t.id !== tokenId);
    appendLog(`移除 ${target.name} 的狀態標記`);
  }

  function executePlayer(playerId: string): void {
    if (phase.value !== 'DAY' || executedTodayPlayerId.value !== null) return;
    const target = findPlayer(playerId);
    if (!target || !target.apparentAlive) return;

    saveSnapshot();
    executedTodayPlayerId.value = target.id;

    // 魔鬼代言人保護檢查
    if (hasToken(target, 'DEVILS_ADVOCATE')) {
      appendLog(`${target.name} 被處決，但受「魔鬼代言人」保護而未死亡`);
      pendingAnnouncement.value = {
        title: '⚖️ 處決結果公告',
        publicLines: [`「處決執行！但 ${target.name} 並沒有死亡。」`],
        storytellerDetails: [
          `🛡️ ${target.name} 受「魔鬼代言人」保護而免死。`,
          '🌙 今日處決已執行，關閉公告後將自動進入黑夜。',
        ],
      };
      enterNightFromDay();
      return;
    }

    // 水手健康免死檢查
    if (target.trueRole === 'sailor' && isPlayerHealthy(target)) {
      appendLog(`${target.name}（水手）被處決，但因能力免死`);
      pendingAnnouncement.value = {
        title: '⚖️ 處決結果公告',
        publicLines: [`「處決執行！但 ${target.name} 並沒有死亡。」`],
        storytellerDetails: [
          `🛡️ ${target.name} 為健康「水手」，處決免死。`,
          '🌙 今日處決已執行，關閉公告後將自動進入黑夜。',
        ],
      };
      enterNightFromDay();
      return;
    }

    // 邪惡雙子處決善良雙子檢查
    if (hasToken(target, 'EVIL_TWIN') && target.alignment === 'GOOD') {
      applyDeathToPlayer(target, '白天處決（善良雙子）', true);
      winner.value = 'EVIL';
      winReason.value = `善良雙子 ${target.name} 被處決，邪惡陣營獲勝！`;
      phase.value = 'GAME_OVER';
      appendLog(winReason.value);
      pendingAnnouncement.value = {
        title: '🏆 遊戲結束公告',
        publicLines: [
          `「${target.name} 已被處決死亡。」`,
          '「遊戲結束！邪惡陣營獲勝！」',
        ],
        storytellerDetails: [`善良雙子 ${target.name} 被處決，觸發邪惡陣營勝利。`],
      };
      return;
    }

    applyDeathToPlayer(target, '白天處決', true);
    if (winner.value) {
      pendingAnnouncement.value = {
        title: '🏆 遊戲結束公告',
        publicLines: [
          `「${target.name} 已被處決死亡。」`,
          `「遊戲結束！${winner.value === 'GOOD' ? '善良陣營' : '邪惡陣營'}獲勝！」`,
        ],
        storytellerDetails: [winReason.value ?? '處決後觸發勝負條件。'],
      };
    } else {
      pendingAnnouncement.value = {
        title: '⚖️ 處決結果公告',
        publicLines: [`「${target.name} 已被處決死亡。」`],
        storytellerDetails: [
          target.trueRole === 'zombuul' && !target.apparentAlive && target.isAlive
            ? `🧟 ${target.name} 為「殭屍」，觸發首次假死！`
            : `💀 ${target.name} 確認因處決死亡。`,
          '🌙 今日處決已執行，關閉公告後將自動進入黑夜。',
        ],
      };
      enterNightFromDay();
    }
  }

  function killPlayer(playerId: string, reason = '手動標記死亡'): void {
    const target = findPlayer(playerId);
    if (!target || !target.isAlive) return;
    saveSnapshot();
    applyDeathToPlayer(target, reason, false);
  }

  function revivePlayer(playerId: string): void {
    const target = findPlayer(playerId);
    if (!target) return;

    saveSnapshot();
    target.isAlive = true;
    target.apparentAlive = true;
    target.hasGhostVote = true;
    target.tokens = target.tokens.filter((t) => t.type !== 'ZOMBUUL_FAKE_DEAD');
    appendLog(`${target.name} 被復活`);
  }

  function flipAlignment(playerId: string): void {
    const target = findPlayer(playerId);
    if (!target) return;

    saveSnapshot();
    target.alignment = target.alignment === 'GOOD' ? 'EVIL' : 'GOOD';
    appendLog(`${target.name} 陣營轉變為${target.alignment === 'GOOD' ? '善良' : '邪惡'}`);
  }

  function changePlayerRole(
    playerId: string,
    newTrueRole: RoleId,
    newPerceivedRole?: RoleId,
    newAlignment?: Alignment
  ): void {
    const target = findPlayer(playerId);
    if (!target) return;

    saveSnapshot();
    target.trueRole = newTrueRole;
    target.perceivedRole = newPerceivedRole ?? newTrueRole;
    if (newAlignment) {
      target.alignment = newAlignment;
    }
    appendLog(
      `${target.name} 角色變更為 ${ROLE_MAP[newTrueRole].name}（陣營：${target.alignment}）`
    );
  }

  function useGhostVote(playerId: string): void {
    const target = findPlayer(playerId);
    if (!target || target.apparentAlive || !target.hasGhostVote) return;

    saveSnapshot();
    target.hasGhostVote = false;
    appendLog(`死亡玩家 ${target.name} 使用了幽靈票`);
  }

  function getPlayerInfo(
    targetPlayerId: string,
    options?: InfoHelperOptions
  ): InfoHelperResult {
    return calculateRoleInfo(
      {
        activeScript: activeScript.value,
        players: players.value,
        executedTodayPlayerId: executedTodayPlayerId.value,
      },
      targetPlayerId,
      options
    );
  }

  function generateDemonBluffs(): RoleId[] {
    const usedIds = new Set<RoleId>();
    for (const p of players.value) {
      if (p.trueRole) usedIds.add(p.trueRole);
      if (p.perceivedRole) usedIds.add(p.perceivedRole);
    }
    const candidates = SCRIPT_MAP[activeScript.value].roles.filter(
      (r) =>
        r.defaultAlignment === 'GOOD' &&
        r.id !== 'drunk' &&
        r.id !== 'lunatic' &&
        !usedIds.has(r.id)
    );
    return shuffleArray(candidates)
      .slice(0, 3)
      .map((r) => r.id);
  }

  function autoAssignRedHerring(): boolean {
    const hasFT = players.value.some(
      (p) => (p.perceivedRole ?? p.trueRole) === 'fortune_teller'
    );
    if (!hasFT) return false;
    if (players.value.some((p) => hasToken(p, 'RED_HERRING'))) return true;

    const goodCandidates = players.value.filter(
      (p) =>
        p.alignment === 'GOOD' &&
        (p.perceivedRole ?? p.trueRole) !== 'fortune_teller'
    );
    const fallbackCandidates = players.value.filter((p) => p.alignment === 'GOOD');
    const pool = goodCandidates.length > 0 ? goodCandidates : fallbackCandidates;
    if (pool.length === 0) return false;

    const chosen = shuffleArray(pool)[0]!;
    chosen.tokens.push({
      id: createId('tok'),
      type: 'RED_HERRING',
      sourcePlayerId: null,
      expiresAt: 'PERMANENT',
    });
    appendLog(`已自動將占卜師紅鯡魚設為 ${chosen.name}`);
    return true;
  }

  function shuffleArray<T>(list: T[]): T[] {
    const arr = [...list];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j]!, arr[i]!];
    }
    return arr;
  }

  /**
   * 依當前劇本與人數（7-15 人標準配置，含男爵 +2 外來者規則）隨機產生盲抽牌池
   */
  function buildRandomRoleBag(playerCount: number): DrawSlot[] {
    const baseSetup = PLAYER_COUNT_SETUP[playerCount];
    if (!baseSetup) {
      throw new Error(`不支援的玩家人數：${playerCount}（標準局請設定 7-15 人）`);
    }

    const scriptRoles = SCRIPT_MAP[activeScript.value].roles;
    const minions = shuffleArray(scriptRoles.filter((r) => r.team === 'Minion')).slice(
      0,
      baseSetup.Minion
    );
    const hasBaron = minions.some((m) => m.id === 'baron');

    const outsiderCount = baseSetup.Outsider + (hasBaron ? 2 : 0);
    const townsfolkCount = Math.max(0, baseSetup.Townsfolk - (hasBaron ? 2 : 0));

    const allTownsfolk = shuffleArray(scriptRoles.filter((r) => r.team === 'Townsfolk'));
    const townsfolk = allTownsfolk.slice(0, townsfolkCount);
    const unusedTownsfolk = allTownsfolk.slice(townsfolkCount);

    const outsiders = shuffleArray(scriptRoles.filter((r) => r.team === 'Outsider')).slice(
      0,
      outsiderCount
    );
    const demons = shuffleArray(scriptRoles.filter((r) => r.team === 'Demon')).slice(
      0,
      baseSetup.Demon
    );
    const unusedDemons = scriptRoles.filter(
      (r) => r.team === 'Demon' && !demons.some((d) => d.id === r.id)
    );

    const slots: DrawSlot[] = [];

    for (const r of [...townsfolk, ...minions, ...demons]) {
      slots.push({
        trueRole: r.id,
        perceivedRole: r.id,
        alignment: r.defaultAlignment,
      });
    }

    for (const r of outsiders) {
      let perceived = r.id;
      if (r.id === 'drunk' && unusedTownsfolk.length > 0) {
        perceived = unusedTownsfolk.pop()!.id;
      } else if (r.id === 'lunatic') {
        perceived = unusedDemons[0]?.id ?? demons[0]?.id ?? r.id;
      }
      slots.push({
        trueRole: r.id,
        perceivedRole: perceived,
        alignment: r.defaultAlignment,
      });
    }

    return shuffleArray(slots);
  }

  /**
   * 依說書人指定的角色清單產生盲抽牌池（酒鬼不進抽籤袋，改以多選的 1 位鎮民取代；瘋子自動配置假惡魔）
   */
  function buildCustomRoleBag(roleIds: RoleId[]): DrawSlot[] {
    const scriptRoles = SCRIPT_MAP[activeScript.value].roles;
    const roleIdSet = new Set(roleIds);
    const selectedDefs = roleIds
      .filter((id) => id !== 'drunk')
      .map((id) => {
        const def = ROLE_MAP[id];
        if (!def || def.script !== activeScript.value) {
          throw new Error(`角色 ${id} 不屬於目前劇本`);
        }
        return def;
      });

    const demons = selectedDefs.filter((r) => r.team === 'Demon');
    const unusedDemons = shuffleArray(
      scriptRoles.filter((r) => r.team === 'Demon' && !roleIdSet.has(r.id))
    );

    const slots: DrawSlot[] = selectedDefs.map((r) => {
      let perceived = r.id;
      if (r.id === 'lunatic') {
        perceived = unusedDemons[0]?.id ?? demons[0]?.id ?? r.id;
      }
      return {
        trueRole: r.id,
        perceivedRole: perceived,
        alignment: r.defaultAlignment,
      };
    });

    return shuffleArray(slots);
  }

  /**
   * 依當前劇本與人數產生一組標準隨機角色 ID（若抽到酒鬼則自動多帶 1 位鎮民）
   */
  function pickRandomRoleIds(playerCount: number): RoleId[] {
    const slots = buildRandomRoleBag(playerCount);
    const ids: RoleId[] = [];
    for (const slot of slots) {
      ids.push(slot.trueRole);
      if (slot.trueRole === 'drunk' && slot.perceivedRole !== 'drunk') {
        ids.push(slot.perceivedRole);
      }
    }
    return ids;
  }

  /**
   * 依當前劇本與已選角色，隨機挑選 3 個未出場善良角色作為惡魔偽裝
   */
  function pickRandomDemonBluffs(excludeRoleIds: RoleId[]): RoleId[] {
    const excluded = new Set(excludeRoleIds);
    const candidates = SCRIPT_MAP[activeScript.value].roles.filter(
      (r) =>
        r.defaultAlignment === 'GOOD' &&
        r.id !== 'drunk' &&
        r.id !== 'lunatic' &&
        !excluded.has(r.id)
    );
    return shuffleArray(candidates)
      .slice(0, 3)
      .map((r) => r.id);
  }

  /**
   * 寫入所有玩家名稱並啟動「依序盲抽」流程（限制 7-15 人）
   */
  function startRoleDraw(names: string[], selectedRoleIds?: RoleId[]): void {
    const cleaned = names.map((n, idx) => n.trim() || `玩家 ${idx + 1}`);
    if (cleaned.length < 7 || cleaned.length > 15) {
      throw new Error('標準血染鐘樓局人數限制為 7 至 15 人');
    }
    if (new Set(cleaned).size !== cleaned.length) {
      throw new Error('玩家名稱不可重複，請修改重複的名稱後再開始抽籤');
    }
    if (selectedRoleIds) {
      const validation = validateRoleSelection(selectedRoleIds, cleaned.length);
      if (!validation.valid) {
        throw new Error(validation.errors[0] ?? '角色配置不符合遊戲規則');
      }
    }

    saveSnapshot();
    players.value = cleaned.map((name, index) => ({
      id: createId('p'),
      name,
      seatIndex: index,
      trueRole: null,
      perceivedRole: null,
      alignment: 'GOOD',
      isAlive: true,
      apparentAlive: true,
      hasGhostVote: true,
      tokens: [],
    }));

    hasDrunkInSetup.value = Boolean(selectedRoleIds?.includes('drunk'));
    drawPool.value = selectedRoleIds
      ? buildCustomRoleBag(selectedRoleIds)
      : buildRandomRoleBag(cleaned.length);
    currentDrawIndex.value = 0;
    demonBluffs.value = [];
    nightInfoRecords.value = {};
    pendingNightDeaths.value = [];
    phase.value = 'DRAWING';
    dayCount.value = 0;
    executedTodayPlayerId.value = null;
    winner.value = null;
    winReason.value = null;
    appendLog(`建立 ${cleaned.length} 人名單，開始依序抽籤（${currentScriptMeta.value.name}）`);
  }

  /**
   * 目前玩家確認抽取結果後，寫入角色並輪到下一位；最後一位抽完後停留在交還提示畫面
   */
  function confirmCurrentDraw(): void {
    if (phase.value !== 'DRAWING') return;
    const player = currentDrawer.value;
    const slot = currentDrawSlot.value;
    if (!player || !slot) return;

    saveSnapshot();
    player.trueRole = slot.trueRole;
    player.perceivedRole = slot.perceivedRole;
    player.alignment = slot.alignment;

    appendLog(`${player.name} 完成抽籤`);
    currentDrawIndex.value += 1;

    if (currentDrawIndex.value >= sortedPlayers.value.length) {
      appendLog('全體玩家抽籤完畢，等待交還魔典給說書人');
    }
  }

  /**
   * 說書人拿回裝置後，若有酒鬼則套用指定的酒醉對象（邪惡陣營不可選），並寫入 3 個惡魔偽裝，正式開啟魔典並進入首夜
   */
  function finishDrawAndStartFirstNight(
    drunkPlayerId?: string,
    selectedDemonBluffs?: RoleId[]
  ): void {
    if (phase.value !== 'DRAWING') return;

    const currentDrunk = players.value.find((p) => p.trueRole === 'drunk');
    const needsDrunk = hasDrunkInSetup.value || Boolean(currentDrunk);
    if (needsDrunk && !drunkPlayerId) {
      throw new Error('本局包含酒鬼，請先指定一位善良陣營玩家進入酒醉狀態');
    }

    if (drunkPlayerId) {
      const target = players.value.find((p) => p.id === drunkPlayerId);
      if (!target) {
        throw new Error('找不到指定的酒鬼玩家');
      }
      if (target.alignment === 'EVIL') {
        throw new Error('邪惡陣營玩家不可設為酒鬼／酒醉狀態');
      }
    }

    if (selectedDemonBluffs) {
      if (selectedDemonBluffs.length !== 3 || new Set(selectedDemonBluffs).size !== 3) {
        throw new Error('請選滿 3 個不重複的惡魔偽裝身份');
      }
    }

    saveSnapshot();

    if (drunkPlayerId) {
      const target = players.value.find((p) => p.id === drunkPlayerId)!;
      if (currentDrunk && currentDrunk.id !== target.id) {
        const restoredRole = currentDrunk.perceivedRole;
        currentDrunk.trueRole = restoredRole;
        target.trueRole = 'drunk';
        appendLog(
          `說書人指定 ${target.name} 為酒鬼（原抽到酒鬼槽位的 ${currentDrunk.name} 恢復為 ${restoredRole ? ROLE_MAP[restoredRole].name : '原角色'}）`
        );
      } else {
        target.trueRole = 'drunk';
        appendLog(
          `說書人確認 ${target.name} 為酒鬼（假身份為 ${target.perceivedRole ? ROLE_MAP[target.perceivedRole].name : '鎮民'}，已標記酒醉）`
        );
      }
      if (!hasToken(target, 'DRUNK')) {
        target.tokens.push({
          id: createId('tok'),
          type: 'DRUNK',
          sourcePlayerId: null,
          expiresAt: 'PERMANENT',
          note: '酒鬼',
        });
      }
    }

    drawPool.value = [];
    currentDrawIndex.value = 0;
    nightStepIndex.value = 0;
    if (selectedDemonBluffs && selectedDemonBluffs.length === 3) {
      demonBluffs.value = [...selectedDemonBluffs];
    } else if (demonBluffs.value.length < 3) {
      const generated = generateDemonBluffs().filter(
        (id) => !demonBluffs.value.includes(id)
      );
      demonBluffs.value = [...demonBluffs.value, ...generated].slice(0, 3);
    }
    autoAssignRedHerring();
    phase.value = 'FIRST_NIGHT';
    appendLog('說書人已接手魔典，進入首夜（已配置 3 個惡魔偽裝）');
  }

  function formatPlayerWithRole(player: Player): string {
    const shownId =
      player.trueRole === 'drunk'
        ? (player.perceivedRole ?? player.trueRole)
        : player.trueRole;
    const roleText = shownId ? `${ROLE_MAP[shownId].icon}${ROLE_MAP[shownId].name}` : '未分配';
    const suffix = player.trueRole === 'drunk' ? '·酒鬼' : '';
    return `${player.name}（${roleText}${suffix}）`;
  }

  function recordNightInfo(playerId: string, summary: string): void {
    const player = findPlayer(playerId);
    if (!player) return;
    saveSnapshot();
    nightInfoRecords.value[playerId] = summary;
    appendLog(`紀錄 ${formatPlayerWithRole(player)} 夜間獲得資訊：${summary}`);
  }

  function useSlayerShot(shooterId: string, targetId: string): void {
    if (phase.value !== 'DAY') return;
    const shooter = findPlayer(shooterId);
    const target = findPlayer(targetId);
    if (!shooter || !target || !shooter.apparentAlive) return;

    saveSnapshot();
    const isRealSlayer = shooter.trueRole === 'slayer';
    const alreadyUsed = hasToken(shooter, 'SLAYER_USED');
    if (isRealSlayer && !alreadyUsed) {
      shooter.tokens.push({
        id: createId('tok'),
        type: 'SLAYER_USED',
        sourcePlayerId: target.id,
        expiresAt: 'PERMANENT',
        note: `射擊 ${target.name}`,
      });
    }

    const isDemonTarget =
      target.trueRole !== null && ROLE_MAP[target.trueRole].team === 'Demon';
    const hit =
      isRealSlayer &&
      !alreadyUsed &&
      isPlayerHealthy(shooter) &&
      isDemonTarget &&
      target.apparentAlive;

    appendLog(
      `🏹 獵手開槍：${formatPlayerWithRole(shooter)} 射擊 ${formatPlayerWithRole(target)} → ${
        hit ? '命中惡魔！目標立即死亡' : '未造成死亡'
      }`
    );

    if (hit) {
      applyDeathToPlayer(target, '獵手白天開槍命中', false);
      if (winner.value) {
        pendingAnnouncement.value = {
          title: '🏆 獵手開槍結果公告',
          publicLines: [
            `「${shooter.name} 宣告發動獵手能力射擊 ${target.name}！${target.name} 立即死亡！」`,
            `「遊戲結束！${winner.value === 'GOOD' ? '善良陣營' : '邪惡陣營'}獲勝！」`,
          ],
          storytellerDetails: [
            `🏹 ${formatPlayerWithRole(shooter)} 擊殺惡魔 ${formatPlayerWithRole(target)}。`,
            winReason.value ?? '觸發勝負條件。',
          ],
        };
      } else {
        pendingAnnouncement.value = {
          title: '🏹 獵手開槍結果公告',
          publicLines: [
            `「${shooter.name} 宣告發動獵手能力射擊 ${target.name}！${target.name} 立即死亡！」`,
          ],
          storytellerDetails: [
            `🏹 ${formatPlayerWithRole(shooter)} 擊殺 ${formatPlayerWithRole(target)}（注意：場上仍有其他惡魔或猩紅女郎接班）。`,
          ],
        };
      }
      return;
    }

    const reason = !isRealSlayer
      ? `${shooter.name} 並非真實獵手（假跳／酒鬼）。`
      : alreadyUsed
        ? `${shooter.name} 的獵手能力先前已使用過。`
        : !isPlayerHealthy(shooter)
          ? `${shooter.name} 目前處於中毒／醉酒狀態，能力無效。`
          : target.trueRole === 'recluse'
            ? `${target.name} 為「陌客」（若說書人判定視為惡魔也可改為死亡，需手動標記）。`
            : `${target.name} 並非惡魔。`;

    pendingAnnouncement.value = {
      title: '🏹 獵手開槍結果公告',
      publicLines: [
        `「${shooter.name} 宣告發動獵手能力射擊 ${target.name}，但什麼事也沒有發生。」`,
      ],
      storytellerDetails: [reason],
    };
  }

  function triggerVirginNomination(
    nominatorId: string,
    nomineeId: string
  ): { triggered: boolean; executedNominator: boolean; message: string } {
    if (phase.value !== 'DAY' || executedTodayPlayerId.value !== null) {
      return { triggered: false, executedNominator: false, message: '目前非白天或今日已處決過' };
    }
    const nominator = findPlayer(nominatorId);
    const nominee = findPlayer(nomineeId);
    if (!nominator || !nominee) {
      return { triggered: false, executedNominator: false, message: '找不到提名或被提名玩家' };
    }
    if (nominee.trueRole !== 'virgin' || hasToken(nominee, 'VIRGIN_USED')) {
      return { triggered: false, executedNominator: false, message: '未觸發貞潔者能力' };
    }

    saveSnapshot();
    nominee.tokens.push({
      id: createId('tok'),
      type: 'VIRGIN_USED',
      sourcePlayerId: nominator.id,
      expiresAt: 'PERMANENT',
    });

    const isTownsfolkNominator =
      nominator.trueRole !== null && ROLE_MAP[nominator.trueRole].team === 'Townsfolk';

    if (isPlayerHealthy(nominee) && isTownsfolkNominator) {
      appendLog(`${nominator.name}（鎮民）提名貞潔者 ${nominee.name}，觸發貞潔者能力立即處決！`);
      executePlayer(nominator.id);
      return {
        triggered: true,
        executedNominator: true,
        message: `${nominator.name} 為鎮民且貞潔者健康，已立即處決 ${nominator.name} 並進入黑夜！`,
      };
    }

    appendLog(`${nominator.name} 提名貞潔者 ${nominee.name}（未觸發處決，但貞潔者能力已消耗）`);
    return {
      triggered: true,
      executedNominator: false,
      message: `${nominee.name} 的貞潔者能力已消耗（因提名者非鎮民或貞潔者中毒／醉酒，無人死亡，繼續投票）。`,
    };
  }

  return {
    // state
    activeScript,
    phase,
    dayCount,
    players,
    drawPool,
    currentDrawIndex,
    nightStepIndex,
    hasDrunkInSetup,
    nightInfoRecords,
    demonBluffs,
    pendingNightDeaths,
    executedTodayPlayerId,
    winner,
    winReason,
    actionLog,
    history,
    lastSavedAt,
    pendingAnnouncement,
    // getters
    canUndo,
    currentScriptMeta,
    sortedPlayers,
    alivePlayers,
    apparentAlivePlayers,
    currentNightQueue,
    nightGuideSteps,
    currentNightStep,
    isNightGuideComplete,
    currentDrawer,
    currentDrawSlot,
    isDrawComplete,
    hasFortuneTellerWithoutRedHerring,
    // actions
    saveSnapshot,
    undo,
    resetGame,
    saveToStorage,
    switchScript,
    setupPlayers,
    dealRoles,
    buildRandomRoleBag,
    pickRandomRoleIds,
    pickRandomDemonBluffs,
    startRoleDraw,
    confirmCurrentDraw,
    finishDrawAndStartFirstNight,
    autoAssignRedHerring,
    queueNightDeath,
    removeNightDeath,
    toggleNightDeathPrevented,
    resolveDawnDeaths,
    dismissAnnouncement,
    nextNightStep,
    prevNightStep,
    advancePhase,
    applyToken,
    removeToken,
    executePlayer,
    killPlayer,
    revivePlayer,
    flipAlignment,
    changePlayerRole,
    useGhostVote,
    recordNightInfo,
    useSlayerShot,
    triggerVirginNomination,
    getPlayerInfo,
  };
});

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useGameStore, import.meta.hot));
}
