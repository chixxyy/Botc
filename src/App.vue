<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { PLAYER_COUNT_SETUP, ROLE_MAP, SCRIPT_MAP } from './data/scripts';
import {
  isPlayerHealthy,
  TOKEN_EFFECTS,
  useGameStore,
  validateRoleSelection,
} from './stores/gameStore';
import type {
  GamePhase,
  Player,
  RoleId,
  RoleTeam,
  ScriptId,
  TokenExpiration,
  TokenType,
} from './types/game';

const PHASE_LABELS: Record<GamePhase, string> = {
  SETUP: '準備名單',
  DRAWING: '依序抽籤',
  FIRST_NIGHT: '首夜',
  DAY: '白天',
  NIGHT: '夜晚',
  GAME_OVER: '遊戲結束',
};

const TEAM_LABELS: Record<RoleTeam, string> = {
  Townsfolk: '鎮民',
  Outsider: '外來者',
  Minion: '爪牙',
  Demon: '惡魔',
};

const TOKEN_LABELS: Record<TokenType, string> = {
  POISONED: '中毒',
  DRUNK: '醉酒',
  PROTECTED: '受保護',
  MADNESS: '瘋狂',
  RED_HERRING: '紅鯡魚',
  EVIL_TWIN: '雙子',
  BUTLER_MASTER: '管家主人',
  VIRGIN_USED: '貞潔者已觸發',
  SLAYER_USED: '獵手已開槍',
  GRANDCHILD: '祖母孫子',
  DEVILS_ADVOCATE: '魔鬼代言人',
  PUKKA_POISONED: '普卡中毒',
  FOOL_USED: '弄臣已免死',
  MINSTREL_DRUNK: '詩人醉酒',
  ZOMBUUL_FAKE_DEAD: '殭屍假死',
};

const EXPIRATION_LABELS: Record<TokenExpiration, string> = {
  NEXT_DUSK: '至黃昏',
  NEXT_DAWN: '至黎明',
  PERMANENT: '永久',
};

const store = useGameStore();

const draftNames = ref<string[]>([
  '玩家 1',
  '玩家 2',
  '玩家 3',
  '玩家 4',
  '玩家 5',
  '玩家 6',
  '玩家 7',
]);
const setupError = ref<string>('');
const isRoleRevealed = ref<boolean>(false);
const selectedRoleIds = ref<RoleId[]>([]);
const selectedDemonBluffs = ref<RoleId[]>([]);
const isDrunkSelectionOpen = ref<boolean>(false);
const selectedDrunkPlayerId = ref<string>('');
const drunkSelectionError = ref<string>('');

const currentSetupDistribution = computed(
  () => PLAYER_COUNT_SETUP[draftNames.value.length] ?? null
);

const selectedRoleSet = computed(() => new Set(selectedRoleIds.value));

const roleValidation = computed(() =>
  validateRoleSelection(selectedRoleIds.value, draftNames.value.length)
);

const targetTeamDistribution = computed(() => roleValidation.value.target);

const selectedTeamCounts = computed(() => {
  const counts: Record<RoleTeam, number> = {
    Townsfolk: 0,
    Outsider: 0,
    Minion: 0,
    Demon: 0,
  };
  for (const id of selectedRoleIds.value) {
    const def = ROLE_MAP[id];
    if (def) counts[def.team] += 1;
  }
  return counts;
});

const groupedScriptRoles = computed(() => {
  const teams: RoleTeam[] = ['Townsfolk', 'Outsider', 'Minion', 'Demon'];
  return teams.map((team) => ({
    team,
    label: TEAM_LABELS[team],
    roles: store.currentScriptMeta.roles.filter((r) => r.team === team),
  }));
});

const requiredSetupSelectionCount = computed(
  () => draftNames.value.length + (selectedRoleSet.value.has('drunk') ? 1 : 0)
);

const isRoleCountMatched = computed(
  () => selectedRoleIds.value.length === requiredSetupSelectionCount.value
);

const inPlayRoleIdSetForBluffs = computed(() => {
  const set = new Set<RoleId>();
  for (const p of store.players) {
    if (p.trueRole) set.add(p.trueRole);
    if (p.perceivedRole) set.add(p.perceivedRole);
  }
  return set;
});

const availableDemonBluffs = computed(() =>
  store.currentScriptMeta.roles.filter(
    (r) =>
      r.defaultAlignment === 'GOOD' &&
      r.id !== 'drunk' &&
      r.id !== 'lunatic' &&
      !inPlayRoleIdSetForBluffs.value.has(r.id)
  )
);

const selectedDemonBluffSet = computed(() => new Set(selectedDemonBluffs.value));
const isBluffsValid = computed(() => selectedDemonBluffs.value.length === 3);

function toggleDemonBluff(roleId: RoleId): void {
  drunkSelectionError.value = '';
  const idx = selectedDemonBluffs.value.indexOf(roleId);
  if (idx >= 0) {
    selectedDemonBluffs.value.splice(idx, 1);
    return;
  }
  if (selectedDemonBluffs.value.length >= 3) {
    drunkSelectionError.value = '惡魔偽裝身份最多只能選擇 3 個，請先取消其中一個再改選。';
    return;
  }
  selectedDemonBluffs.value.push(roleId);
}

function handleAutoPickBluffs(): void {
  drunkSelectionError.value = '';
  selectedDemonBluffs.value = store.pickRandomDemonBluffs([
    ...inPlayRoleIdSetForBluffs.value,
  ]);
}

function handleClearBluffs(): void {
  drunkSelectionError.value = '';
  selectedDemonBluffs.value = [];
}

function toggleRoleSelection(roleId: RoleId): void {
  setupError.value = '';
  const idx = selectedRoleIds.value.indexOf(roleId);
  if (idx >= 0) {
    selectedRoleIds.value.splice(idx, 1);
    return;
  }
  const maxAllowed =
    draftNames.value.length +
    (roleId === 'drunk' || selectedRoleSet.value.has('drunk') ? 1 : 0);
  if (selectedRoleIds.value.length >= maxAllowed) {
    setupError.value = `已選滿 ${maxAllowed} 項角色，請先取消其他角色再改選。`;
    return;
  }
  selectedRoleIds.value.push(roleId);
}

function handleAutoPickRoles(): void {
  setupError.value = '';
  selectedRoleIds.value = store.pickRandomRoleIds(draftNames.value.length);
}

function handleClearRoles(): void {
  setupError.value = '';
  selectedRoleIds.value = [];
  selectedDemonBluffs.value = [];
}

const duplicateNameSet = computed(() => {
  const counts = new Map<string, number>();
  for (let i = 0; i < draftNames.value.length; i++) {
    const name = draftNames.value[i]!.trim() || `玩家 ${i + 1}`;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const dupes = new Set<string>();
  for (const [name, count] of counts.entries()) {
    if (count > 1) dupes.add(name);
  }
  return dupes;
});

function isDuplicateName(idx: number): boolean {
  const name = draftNames.value[idx]!.trim() || `玩家 ${idx + 1}`;
  return duplicateNameSet.value.has(name);
}

const drawnRoleDef = computed(() => {
  const slot = store.currentDrawSlot;
  return slot ? ROLE_MAP[slot.perceivedRole] : null;
});

function addDraftPlayer(): void {
  if (draftNames.value.length >= 15) return;
  draftNames.value.push(`玩家 ${draftNames.value.length + 1}`);
}

function removeDraftPlayer(index: number): void {
  if (draftNames.value.length <= 7) return;
  draftNames.value.splice(index, 1);
}

function handleStartDraw(): void {
  setupError.value = '';
  if (!roleValidation.value.valid) {
    setupError.value = roleValidation.value.errors.join('；');
    return;
  }
  try {
    isRoleRevealed.value = false;
    isDrunkSelectionOpen.value = false;
    selectedDrunkPlayerId.value = '';
    selectedDemonBluffs.value = [];
    drunkSelectionError.value = '';
    store.startRoleDraw(draftNames.value, selectedRoleIds.value);
  } catch (err) {
    setupError.value = err instanceof Error ? err.message : '啟動抽籤失敗';
  }
}

function handleConfirmDraw(): void {
  isRoleRevealed.value = false;
  store.confirmCurrentDraw();
}

const hasDrunkInPlay = computed(
  () =>
    store.hasDrunkInSetup || store.players.some((p) => p.trueRole === 'drunk')
);

function handleFinishDraw(): void {
  if (hasDrunkInPlay.value) {
    const defaultDrunk =
      store.players.find(
        (p) =>
          p.alignment === 'GOOD' &&
          p.trueRole &&
          ROLE_MAP[p.trueRole].team === 'Townsfolk'
      ) ?? store.players.find((p) => p.alignment === 'GOOD');
    selectedDrunkPlayerId.value = defaultDrunk?.id ?? '';
  } else {
    selectedDrunkPlayerId.value = '';
  }
  selectedDemonBluffs.value = [];
  drunkSelectionError.value = '';
  isDrunkSelectionOpen.value = true;
}

function handleConfirmDrunkSelection(): void {
  drunkSelectionError.value = '';
  if (hasDrunkInPlay.value) {
    const target = store.players.find((p) => p.id === selectedDrunkPlayerId.value);
    if (!target) {
      drunkSelectionError.value = '請先選擇一位善良陣營玩家作為酒鬼對象';
      return;
    }
    if (target.alignment === 'EVIL') {
      drunkSelectionError.value = '邪惡陣營玩家不可設為酒鬼／酒醉狀態';
      return;
    }
  }
  if (!isBluffsValid.value) {
    drunkSelectionError.value = `請先選滿 3 個惡魔偽裝身份（目前 ${selectedDemonBluffs.value.length} 個）`;
    return;
  }
  try {
    store.finishDrawAndStartFirstNight(
      hasDrunkInPlay.value ? selectedDrunkPlayerId.value : undefined,
      selectedDemonBluffs.value
    );
    isDrunkSelectionOpen.value = false;
    selectedDrunkPlayerId.value = '';
    selectedDemonBluffs.value = [];
    if (store.players[0]) {
      selectedPlayerId.value = store.players[0].id;
    }
  } catch (err) {
    drunkSelectionError.value = err instanceof Error ? err.message : '設定失敗';
  }
}

const selectedPlayerId = ref<string | null>(null);
const ftTargetA = ref<string>('');
const ftTargetB = ref<string>('');
const mobileTab = ref<'grimoire' | 'info' | 'night' | 'logs'>('grimoire');
const isMobileSheetOpen = ref<boolean>(false);
const isSpyViewOpen = ref<boolean>(false);
const isGuideOpen = ref<boolean>(false);
const guidePage = ref<number>(0);
const isNightModalMinimized = ref<boolean>(false);
const daySubStage = ref<'PRIVATE_CHAT' | 'PUBLIC_CHAT'>('PRIVATE_CHAT');
const isVotingModalOpen = ref<boolean>(false);
const votingNominatorId = ref<string>('');
const votingNomineeId = ref<string>('');
const votingVoterIds = ref<string[]>([]);
const virginNotice = ref<string>('');
const butlerNotice = ref<string>('');
const onTheBlockPlayerId = ref<string | null>(null);
const onTheBlockVotes = ref<number>(0);
const isTieOnBlock = ref<boolean>(false);
const nominatedByTodayIds = ref<string[]>([]);
const nominatedTargetTodayIds = ref<string[]>([]);

const onTheBlockPlayer = computed(
  () => store.players.find((p) => p.id === onTheBlockPlayerId.value) ?? null
);

const nightInfoRecordPlayerIds = ref<string[]>([]);
const nightInfoRecordNote = ref<string>('');

function displayRoleId(p: Player): RoleId | null {
  if (p.trueRole === 'drunk') return p.perceivedRole ?? p.trueRole;
  return p.trueRole;
}

function toggleNightInfoRecordPlayer(playerId: string): void {
  const idx = nightInfoRecordPlayerIds.value.indexOf(playerId);
  if (idx >= 0) {
    nightInfoRecordPlayerIds.value.splice(idx, 1);
  } else {
    if (nightInfoRecordPlayerIds.value.length >= 2) {
      nightInfoRecordPlayerIds.value.shift();
    }
    nightInfoRecordPlayerIds.value.push(playerId);
  }
}

function saveNightInfoRecordForActor(actor: Player): void {
  const chosenPlayers = store.sortedPlayers.filter((p) =>
    nightInfoRecordPlayerIds.value.includes(p.id)
  );
  const playerPart =
    chosenPlayers.length > 0
      ? chosenPlayers
          .map((p) => `${roleIcon(displayRoleId(p))}#${p.seatIndex + 1} ${p.name}`)
          .join('、')
      : '';
  const notePart = nightInfoRecordNote.value.trim();
  const combined = [playerPart, notePart].filter(Boolean).join('｜');
  if (!combined) return;
  store.recordNightInfo(actor.id, combined);
  nightInfoRecordPlayerIds.value = [];
  nightInfoRecordNote.value = '';
}

const majorityThreshold = computed(() =>
  Math.max(1, Math.ceil(store.apparentAlivePlayers.length / 2))
);

const isVoteMajority = computed(
  () => votingVoterIds.value.length >= majorityThreshold.value
);

const votingVoterPlayers = computed(() =>
  store.sortedPlayers.filter((p) => votingVoterIds.value.includes(p.id))
);

function checkVirginOnNomination(): void {
  virginNotice.value = '';
  if (!votingNominatorId.value || !votingNomineeId.value) return;
  const result = store.triggerVirginNomination(
    votingNominatorId.value,
    votingNomineeId.value
  );
  if (result.triggered) {
    if (result.executedNominator) {
      isVotingModalOpen.value = false;
      votingNominatorId.value = '';
      votingNomineeId.value = '';
      votingVoterIds.value = [];
    } else {
      virginNotice.value = result.message;
    }
  }
}

function selectVotingNominator(playerId: string): void {
  votingNominatorId.value = playerId;
  checkVirginOnNomination();
}

function selectVotingNominee(playerId: string): void {
  votingNomineeId.value = playerId;
  checkVirginOnNomination();
}

function openVotingModal(preselectNomineeId?: string): void {
  votingNominatorId.value = '';
  votingNomineeId.value = preselectNomineeId ?? '';
  votingVoterIds.value = [];
  virginNotice.value = '';
  butlerNotice.value = '';
  isVotingModalOpen.value = true;
}

function toggleVoter(playerId: string): void {
  butlerNotice.value = '';
  const player = store.players.find((p) => p.id === playerId);
  if (!player) return;
  if (!player.apparentAlive && !player.hasGhostVote) return;

  const lockReason = getButlerVoteLockReason(player);
  if (lockReason) {
    butlerNotice.value = `🎩 管家防呆：#${player.seatIndex + 1} ${player.name} 目前無法上票（${lockReason}）。`;
    return;
  }

  const idx = votingVoterIds.value.indexOf(playerId);
  if (idx >= 0) {
    votingVoterIds.value.splice(idx, 1);
    // 若取消投票者是健康管家的主人，同步取消該管家的票
    const affectedButlers = store.players.filter((b) => {
      if (b.trueRole !== 'butler' || !isPlayerHealthy(b)) return false;
      const master = getButlerMasterPlayer(b.id);
      return master?.id === playerId && votingVoterIds.value.includes(b.id);
    });
    if (affectedButlers.length > 0) {
      for (const b of affectedButlers) {
        const bIdx = votingVoterIds.value.indexOf(b.id);
        if (bIdx >= 0) votingVoterIds.value.splice(bIdx, 1);
      }
      butlerNotice.value = `🎩 主人 #${player.seatIndex + 1} ${player.name} 已取消上票，系統自動同步取消管家（${affectedButlers.map((b) => b.name).join('、')}）的投票。`;
    }
  } else {
    votingVoterIds.value.push(playerId);
  }
}

function consumeDeadVoterGhostVotes(): void {
  for (const voterId of votingVoterIds.value) {
    const voter = store.players.find((p) => p.id === voterId);
    if (voter && !voter.apparentAlive && voter.hasGhostVote) {
      store.useGhostVote(voter.id);
    }
  }
}

function recordTodayNominationUsage(): void {
  if (
    votingNominatorId.value &&
    !nominatedByTodayIds.value.includes(votingNominatorId.value)
  ) {
    nominatedByTodayIds.value.push(votingNominatorId.value);
  }
  if (
    votingNomineeId.value &&
    !nominatedTargetTodayIds.value.includes(votingNomineeId.value)
  ) {
    nominatedTargetTodayIds.value.push(votingNomineeId.value);
  }
}

function finishCurrentNominationRound(): void {
  if (!votingNomineeId.value) return;
  recordTodayNominationUsage();
  consumeDeadVoterGhostVotes();
  const count = votingVoterIds.value.length;
  if (count >= majorityThreshold.value) {
    if (!onTheBlockPlayerId.value && !isTieOnBlock.value) {
      onTheBlockPlayerId.value = votingNomineeId.value;
      onTheBlockVotes.value = count;
      isTieOnBlock.value = false;
    } else if (count > onTheBlockVotes.value) {
      onTheBlockPlayerId.value = votingNomineeId.value;
      onTheBlockVotes.value = count;
      isTieOnBlock.value = false;
    } else if (count === onTheBlockVotes.value) {
      onTheBlockPlayerId.value = null;
      isTieOnBlock.value = true;
    }
  }
  votingNominatorId.value = '';
  votingNomineeId.value = '';
  votingVoterIds.value = [];
  virginNotice.value = '';
}

const effectiveExecutionTargetId = computed<string | null>(() => {
  const count = votingVoterIds.value.length;
  if (votingNomineeId.value && count >= majorityThreshold.value) {
    if (count > onTheBlockVotes.value) return votingNomineeId.value;
    if (count === onTheBlockVotes.value && onTheBlockVotes.value > 0) return null;
  }
  return onTheBlockPlayerId.value;
});

function handleExecuteFromVoting(): void {
  recordTodayNominationUsage();
  const count = votingVoterIds.value.length;
  if (votingNomineeId.value && count > 0) {
    consumeDeadVoterGhostVotes();
  }
  const targetId = effectiveExecutionTargetId.value;
  if (!targetId) return;

  isVotingModalOpen.value = false;
  votingNominatorId.value = '';
  votingNomineeId.value = '';
  votingVoterIds.value = [];
  virginNotice.value = '';
  onTheBlockPlayerId.value = null;
  onTheBlockVotes.value = 0;
  isTieOnBlock.value = false;
  store.executePlayer(targetId);
}

function handleFailedVoteReset(): void {
  consumeDeadVoterGhostVotes();
  votingNominatorId.value = '';
  votingNomineeId.value = '';
  votingVoterIds.value = [];
  virginNotice.value = '';
}

const isNightPhase = computed(
  () => store.phase === 'FIRST_NIGHT' || store.phase === 'NIGHT'
);

const showNightGuideModal = computed(
  () =>
    isNightPhase.value &&
    !store.isNightGuideComplete &&
    !isNightModalMinimized.value &&
    !store.pendingAnnouncement &&
    !isSpyViewOpen.value
);

watch(
  () => store.currentNightStep?.id,
  () => {
    nightInfoRecordPlayerIds.value = [];
    nightInfoRecordNote.value = '';
  }
);

watch(
  () => store.phase,
  (nextPhase) => {
    if (nextPhase === 'FIRST_NIGHT' || nextPhase === 'NIGHT') {
      isNightModalMinimized.value = false;
    }
    if (nextPhase === 'DAY') {
      daySubStage.value = 'PRIVATE_CHAT';
      isVotingModalOpen.value = false;
      votingNominatorId.value = '';
      votingNomineeId.value = '';
      votingVoterIds.value = [];
      onTheBlockPlayerId.value = null;
      onTheBlockVotes.value = 0;
      isTieOnBlock.value = false;
      nominatedByTodayIds.value = [];
      nominatedTargetTodayIds.value = [];
    }
  }
);

function jumpToPlayerFromNightGuide(playerId: string): void {
  selectedPlayerId.value = playerId;
  isNightModalMinimized.value = true;
  if (typeof window !== 'undefined' && window.innerWidth < 1024) {
    isMobileSheetOpen.value = true;
  }
}

function handleCompleteNightAndAdvance(): void {
  store.nextNightStep();
  if (store.isNightGuideComplete) {
    store.advancePhase();
  }
}

interface NightTargetConfig {
  label: string;
  kind: 'TOKEN' | 'NIGHT_KILL' | 'FORTUNE_TELLER';
  tokenType?: TokenType;
  expiresAt?: TokenExpiration;
  note?: string;
  excludeSelf?: boolean;
  aliveOnly?: boolean;
  maxTargets: number;
  optional?: boolean;
  allowDrunkToggle?: boolean;
}

const NIGHT_TARGET_CONFIG: Partial<Record<RoleId, NightTargetConfig>> = {
  poisoner: {
    label: '選擇今晚下毒的對象（毒效持續至明日黃昏）',
    kind: 'TOKEN',
    tokenType: 'POISONED',
    expiresAt: 'NEXT_DUSK',
    maxTargets: 1,
  },
  monk: {
    label: '選擇今晚保護的對象（不可選自己，免受惡魔殺害至黎明）',
    kind: 'TOKEN',
    tokenType: 'PROTECTED',
    expiresAt: 'NEXT_DAWN',
    excludeSelf: true,
    aliveOnly: true,
    maxTargets: 1,
    optional: true,
  },
  innkeeper: {
    label: '選擇今晚保護的 2 位存活玩家（其中 1 位會醉酒）',
    kind: 'TOKEN',
    tokenType: 'PROTECTED',
    expiresAt: 'NEXT_DAWN',
    aliveOnly: true,
    maxTargets: 2,
    allowDrunkToggle: true,
  },
  butler: {
    label: '選擇明天白天投票必須跟隨的主人（不可選自己）',
    kind: 'TOKEN',
    tokenType: 'BUTLER_MASTER',
    expiresAt: 'NEXT_DUSK',
    excludeSelf: true,
    maxTargets: 1,
  },
  devils_advocate: {
    label: '選擇明天白天免於處決死亡的存活玩家',
    kind: 'TOKEN',
    tokenType: 'DEVILS_ADVOCATE',
    expiresAt: 'NEXT_DUSK',
    aliveOnly: true,
    maxTargets: 1,
  },
  grandmother: {
    label: '選擇孫子（一名善良玩家，若孫子被惡魔殺死則祖母陪葬）',
    kind: 'TOKEN',
    tokenType: 'GRANDCHILD',
    expiresAt: 'PERMANENT',
    aliveOnly: true,
    maxTargets: 1,
  },
  sailor: {
    label: '選擇今晚乾杯的存活玩家（自己或對方之一會醉酒）',
    kind: 'TOKEN',
    tokenType: 'DRUNK',
    expiresAt: 'NEXT_DUSK',
    aliveOnly: true,
    maxTargets: 1,
  },
  courtier: {
    label: '若使用一次性能力，選擇要使其醉酒 3 天 3 夜的對象',
    kind: 'TOKEN',
    tokenType: 'DRUNK',
    expiresAt: 'PERMANENT',
    maxTargets: 1,
    optional: true,
  },
  cerenovus: {
    label: '選擇明天需保持「瘋狂」的對象',
    kind: 'TOKEN',
    tokenType: 'MADNESS',
    expiresAt: 'NEXT_DUSK',
    maxTargets: 1,
  },
  witch: {
    label: '選擇今晚詛咒的對象（明天若提名將立即死亡）',
    kind: 'TOKEN',
    tokenType: 'MADNESS',
    expiresAt: 'NEXT_DUSK',
    note: '女巫詛咒',
    maxTargets: 1,
  },
  pukka: {
    label: '選擇今晚下毒的對象（明晚將死亡；若昨晚有中毒者請一併加入夜死）',
    kind: 'TOKEN',
    tokenType: 'PUKKA_POISONED',
    expiresAt: 'PERMANENT',
    maxTargets: 1,
  },
  fortune_teller: {
    label: '點選 2 位玩家進行占卜查驗（立即計算合法提示）',
    kind: 'FORTUNE_TELLER',
    maxTargets: 2,
  },
  imp: {
    label: '選擇今晚擊殺的對象（加入夜死佇列，天亮統一結算）',
    kind: 'NIGHT_KILL',
    maxTargets: 1,
  },
  zombuul: {
    label: '選擇今晚擊殺的對象（僅限今天白天無人死亡時可殺）',
    kind: 'NIGHT_KILL',
    maxTargets: 1,
    optional: true,
  },
  fang_gu: {
    label: '選擇今晚擊殺的對象（若殺到外來者則跳車轉生）',
    kind: 'NIGHT_KILL',
    maxTargets: 1,
  },
  vigormortis: {
    label: '選擇今晚擊殺的對象（殺死爪牙可保留其能力並毒鄰近鎮民）',
    kind: 'NIGHT_KILL',
    maxTargets: 1,
  },
  no_dashii: {
    label: '選擇今晚擊殺的對象（兩側鄰近鎮民持續中毒）',
    kind: 'NIGHT_KILL',
    maxTargets: 1,
  },
  vortox: {
    label: '選擇今晚擊殺的對象（場上所有鎮民資訊皆為假）',
    kind: 'NIGHT_KILL',
    maxTargets: 1,
  },
  shabaloth: {
    label: '選擇今晚擊殺的 2 位對象（加入夜死佇列）',
    kind: 'NIGHT_KILL',
    maxTargets: 2,
  },
  po: {
    label: '選擇今晚擊殺的對象（蓄力後可選最多 3 位，加入夜死佇列）',
    kind: 'NIGHT_KILL',
    maxTargets: 3,
    optional: true,
  },
  assassin: {
    label: '若使用一次性能力，選擇今晚刺殺的對象（無視保護與免死）',
    kind: 'NIGHT_KILL',
    maxTargets: 1,
    optional: true,
  },
  godfather: {
    label: '若今天白天有外來者死亡，選擇今晚擊殺的對象',
    kind: 'NIGHT_KILL',
    maxTargets: 1,
    optional: true,
  },
};

const currentNightTargetConfig = computed(() => {
  const roleId = store.currentNightStep?.roleId;
  return roleId ? (NIGHT_TARGET_CONFIG[roleId] ?? null) : null;
});

const currentNightActor = computed(
  () => store.currentNightStep?.players[0] ?? null
);

function isNightTargetSelected(playerId: string): boolean {
  const cfg = currentNightTargetConfig.value;
  if (!cfg) return false;
  if (cfg.kind === 'NIGHT_KILL') {
    return store.pendingNightDeaths.some((d) => d.targetPlayerId === playerId);
  }
  if (cfg.kind === 'FORTUNE_TELLER') {
    return ftTargetA.value === playerId || ftTargetB.value === playerId;
  }
  if (cfg.kind === 'TOKEN' && cfg.tokenType) {
    const p = store.players.find((pl) => pl.id === playerId);
    if (!p) return false;
    return p.tokens.some(
      (t) =>
        t.type === cfg.tokenType &&
        (!currentNightActor.value ||
          t.sourcePlayerId === currentNightActor.value.id ||
          t.sourcePlayerId === null)
    );
  }
  return false;
}

const currentNightSelectedTargets = computed(() =>
  store.sortedPlayers.filter((p) => isNightTargetSelected(p.id))
);

const nightStepMissingRequirement = computed<string | null>(() => {
  const cfg = currentNightTargetConfig.value;
  const actor = currentNightActor.value;
  if (!cfg || !actor || !actor.isAlive || cfg.optional || actor.trueRole === 'lunatic') {
    return null;
  }

  const eligibleCount = store.sortedPlayers.filter((candidate) => {
    if (cfg.excludeSelf && candidate.id === actor.id) return false;
    if (cfg.aliveOnly && !candidate.apparentAlive) return false;
    return true;
  }).length;

  const requiredCount = Math.min(cfg.maxTargets, eligibleCount);
  const currentCount = currentNightSelectedTargets.value.length;
  if (currentCount < requiredCount) {
    return `此角色存活時須先選擇 ${requiredCount} 位對象（目前已選 ${currentCount} 位）`;
  }
  return null;
});

function getButlerMasterPlayer(butlerId: string): Player | null {
  return (
    store.players.find((p) =>
      p.tokens.some(
        (t) =>
          t.type === 'BUTLER_MASTER' &&
          (t.sourcePlayerId === butlerId || t.sourcePlayerId === null)
      )
    ) ?? null
  );
}

function getButlerMasterLabel(butlerId: string): string | null {
  const master = getButlerMasterPlayer(butlerId);
  return master ? `#${master.seatIndex + 1} ${master.name}` : null;
}

function getButlerVoteLockReason(voter: Player): string | null {
  if (voter.trueRole !== 'butler') return null;
  if (!isPlayerHealthy(voter)) return null;
  const master = getButlerMasterPlayer(voter.id);
  if (!master) return '尚未指定主人';
  if (!votingVoterIds.value.includes(master.id)) {
    return `主人 #${master.seatIndex + 1} ${master.name} 尚未上票`;
  }
  return null;
}

function getNightWakeWarning(
  p: Player,
  isInfoRole?: boolean
): { title: string; reasons: string[]; guidance: string } | null {
  if (isPlayerHealthy(p)) return null;

  const reasons: string[] = [];
  if (p.trueRole === 'drunk') {
    reasons.push(`真實身份為「酒鬼」（以為自己是 ${roleLabel(p.perceivedRole)}）`);
  } else if (p.trueRole === 'lunatic') {
    reasons.push(`真實身份為「瘋子」（以為自己是 ${roleLabel(p.perceivedRole)}）`);
  }

  if (p.tokens.some((t) => t.type === 'POISONED' || t.type === 'PUKKA_POISONED')) {
    reasons.push('身上帶有「中毒」標記');
  }
  if (p.tokens.some((t) => t.type === 'DRUNK' || t.type === 'MINSTREL_DRUNK')) {
    reasons.push('身上帶有「醉酒」標記');
  }

  let guidance = '請照常請他睜眼並完成動作，但實際能力無效（或給予假資訊）。';
  if (p.trueRole === 'lunatic') {
    guidance =
      '請照常請他睜眼並指出擊殺對象，但切勿加入真實夜死佇列（此為假惡魔行動，稍後由真惡魔決定是否跟殺）。';
  } else if (isInfoRole) {
    guidance =
      '請照常請他睜眼，並給予「假資訊」（可故意給錯人數或錯誤玩家，不可讓他察覺異常）。';
  }

  return {
    title: '👁️ 請照常喚醒睜眼！但能力無效／需給假資訊',
    reasons,
    guidance,
  };
}

interface InfoVisualChip {
  icon: string;
  label: string;
  playerLabel: string;
  tone: 'sky' | 'teal' | 'amber' | 'rose' | 'slate';
}

function getNightInfoVisualChips(actor: Player): InfoVisualChip[] {
  const effectiveId = actor.perceivedRole ?? actor.trueRole;
  if (!effectiveId) return [];

  if (effectiveId === 'washerwoman') {
    return store.sortedPlayers
      .filter(
        (p) =>
          p.id !== actor.id &&
          p.trueRole &&
          (ROLE_MAP[p.trueRole].team === 'Townsfolk' || p.trueRole === 'spy')
      )
      .map((p) => ({
        icon: roleIcon(p.trueRole),
        label: p.trueRole === 'spy' ? '間諜（可偽裝為鎮民）' : roleLabel(p.trueRole),
        playerLabel: `#${p.seatIndex + 1} ${p.name}`,
        tone: (p.trueRole === 'spy' ? 'amber' : 'sky') as 'amber' | 'sky',
      }));
  }

  if (effectiveId === 'librarian') {
    const outsiders = store.sortedPlayers.filter(
      (p) =>
        p.id !== actor.id &&
        p.trueRole &&
        (ROLE_MAP[p.trueRole].team === 'Outsider' || p.trueRole === 'spy')
    );
    if (outsiders.length === 0) {
      return [{ icon: '0️⃣', label: '0 外來者', playerLabel: '場上無其他外來者', tone: 'slate' }];
    }
    return outsiders.map((p) => ({
      icon: roleIcon(p.trueRole),
      label: p.trueRole === 'spy' ? '間諜（可偽裝為外來者）' : roleLabel(p.trueRole),
      playerLabel: `#${p.seatIndex + 1} ${p.name}`,
      tone: (p.trueRole === 'spy' ? 'amber' : 'teal') as 'amber' | 'teal',
    }));
  }

  if (effectiveId === 'investigator') {
    return store.sortedPlayers
      .filter(
        (p) =>
          p.id !== actor.id &&
          p.trueRole &&
          (ROLE_MAP[p.trueRole].team === 'Minion' || p.trueRole === 'recluse')
      )
      .map((p) => ({
        icon: roleIcon(p.trueRole),
        label: p.trueRole === 'recluse' ? '陌客（可偽裝為爪牙）' : roleLabel(p.trueRole),
        playerLabel: `#${p.seatIndex + 1} ${p.name}`,
        tone: (p.trueRole === 'recluse' ? 'rose' : 'amber') as 'rose' | 'amber',
      }));
  }

  if (effectiveId === 'undertaker') {
    if (!store.executedTodayPlayerId) {
      return [{ icon: '🕊️', label: '今日無人處決', playerLabel: '無須給資訊', tone: 'slate' }];
    }
    const executed = store.players.find((p) => p.id === store.executedTodayPlayerId);
    if (!executed) return [];
    return [
      {
        icon: roleIcon(executed.trueRole),
        label: roleLabel(executed.trueRole),
        playerLabel: `#${executed.seatIndex + 1} ${executed.name}`,
        tone: executed.alignment === 'EVIL' ? 'rose' : 'sky',
      },
    ];
  }

  if (effectiveId === 'empath') {
    const alive = store.sortedPlayers.filter((p) => p.isAlive);
    const idx = alive.findIndex((p) => p.id === actor.id);
    if (idx < 0 || alive.length < 2) return [];
    const left = alive[(idx - 1 + alive.length) % alive.length]!;
    const right = alive[(idx + 1) % alive.length]!;
    return [left, right].map((n) => ({
      icon: roleIcon(n.trueRole),
      label: `${roleLabel(n.trueRole)}（${n.alignment === 'EVIL' ? '邪惡' : '善良'}）`,
      playerLabel: `#${n.seatIndex + 1} ${n.name}`,
      tone: n.alignment === 'EVIL' ? 'rose' : 'sky',
    }));
  }

  if (effectiveId === 'chef') {
    return store.sortedPlayers
      .filter(
        (p) =>
          p.alignment === 'EVIL' ||
          p.trueRole === 'recluse' ||
          p.trueRole === 'spy'
      )
      .map((p) => {
        if (p.trueRole === 'spy') {
          return {
            icon: roleIcon(p.trueRole),
            label: '間諜（干擾：可視為善良）',
            playerLabel: `#${p.seatIndex + 1} ${p.name}`,
            tone: 'amber' as const,
          };
        }
        if (p.trueRole === 'recluse') {
          return {
            icon: roleIcon(p.trueRole),
            label: '陌客（干擾：可視為邪惡）',
            playerLabel: `#${p.seatIndex + 1} ${p.name}`,
            tone: 'amber' as const,
          };
        }
        return {
          icon: roleIcon(p.trueRole),
          label: roleLabel(p.trueRole),
          playerLabel: `#${p.seatIndex + 1} ${p.name}`,
          tone: 'rose' as const,
        };
      });
  }

  if (effectiveId === 'grandmother') {
    const grandchild = store.players.find((p) =>
      p.tokens.some((t) => t.type === 'GRANDCHILD')
    );
    if (!grandchild) return [];
    return [
      {
        icon: roleIcon(grandchild.trueRole),
        label: roleLabel(grandchild.trueRole),
        playerLabel: `孫子：#${grandchild.seatIndex + 1} ${grandchild.name}`,
        tone: 'sky',
      },
    ];
  }

  return [];
}

const nightFortuneTellerResult = computed(() => {
  const cfg = currentNightTargetConfig.value;
  const actor = currentNightActor.value;
  if (cfg?.kind !== 'FORTUNE_TELLER' || !actor || !ftTargetA.value || !ftTargetB.value) {
    return null;
  }
  return store.getPlayerInfo(actor.id, {
    fortuneTellerTargets: [ftTargetA.value, ftTargetB.value],
  });
});

function toggleNightTarget(targetPlayerId: string): void {
  const cfg = currentNightTargetConfig.value;
  const actor = currentNightActor.value;
  if (!cfg || !actor) return;

  if (cfg.kind === 'FORTUNE_TELLER') {
    if (ftTargetA.value === targetPlayerId) {
      ftTargetA.value = ftTargetB.value;
      ftTargetB.value = '';
    } else if (ftTargetB.value === targetPlayerId) {
      ftTargetB.value = '';
    } else if (!ftTargetA.value) {
      ftTargetA.value = targetPlayerId;
    } else if (!ftTargetB.value) {
      ftTargetB.value = targetPlayerId;
    } else {
      ftTargetA.value = ftTargetB.value;
      ftTargetB.value = targetPlayerId;
    }
    return;
  }

  if (cfg.kind === 'NIGHT_KILL') {
    const exists = store.pendingNightDeaths.some(
      (d) => d.targetPlayerId === targetPlayerId
    );
    if (exists) {
      store.removeNightDeath(targetPlayerId);
      return;
    }
    if (cfg.maxTargets === 1) {
      for (const d of [...store.pendingNightDeaths]) {
        if (d.sourcePlayerId === actor.id) {
          store.removeNightDeath(d.targetPlayerId);
        }
      }
    }
    store.queueNightDeath(
      targetPlayerId,
      actor.trueRole,
      actor.id,
      `${roleLabel(actor.trueRole)} 夜間擊殺`
    );
    return;
  }

  if (cfg.kind === 'TOKEN' && cfg.tokenType) {
    const target = store.players.find((p) => p.id === targetPlayerId);
    if (!target) return;
    const existing = target.tokens.find(
      (t) =>
        t.type === cfg.tokenType &&
        (t.sourcePlayerId === actor.id || t.sourcePlayerId === null)
    );
    if (existing) {
      store.removeToken(targetPlayerId, existing.id);
      return;
    }
    if (cfg.maxTargets === 1) {
      for (const p of store.players) {
        const oldTok = p.tokens.find(
          (t) => t.type === cfg.tokenType && t.sourcePlayerId === actor.id
        );
        if (oldTok) store.removeToken(p.id, oldTok.id);
      }
    } else {
      const currentCount = currentNightSelectedTargets.value.length;
      if (currentCount >= cfg.maxTargets) {
        const first = currentNightSelectedTargets.value[0];
        if (first) {
          const oldTok = first.tokens.find(
            (t) => t.type === cfg.tokenType && t.sourcePlayerId === actor.id
          );
          if (oldTok) store.removeToken(first.id, oldTok.id);
        }
      }
    }
    store.applyToken(
      targetPlayerId,
      cfg.tokenType,
      actor.id,
      cfg.expiresAt ?? 'NEXT_DUSK',
      cfg.note
    );
  }
}

function toggleInnkeeperDrunk(playerId: string): void {
  const actor = currentNightActor.value;
  const p = store.players.find((pl) => pl.id === playerId);
  if (!p) return;
  const existing = p.tokens.find((t) => t.type === 'DRUNK');
  if (existing) {
    store.removeToken(playerId, existing.id);
  } else {
    store.applyToken(playerId, 'DRUNK', actor?.id ?? null, 'NEXT_DUSK', '旅店老闆醉酒');
  }
}

const GUIDE_STEPS = [
  {
    icon: '🎭',
    title: '選劇本與依序盲抽',
    desc: '選擇劇本並輸入 7–15 位不重複玩家即可盲抽。發牌後劇本會自動鎖定，最後一位抽完需交還魔典給說書人。',
  },
  {
    icon: '🌙',
    title: '首夜準備與間諜魔典',
    desc: '首夜自動備好 3 個惡魔偽裝與占卜師紅鯡魚。場上有間諜時，點「👁️ 間諜魔典」給他唯讀查看，不怕被誤觸。',
  },
  {
    icon: '🏷️',
    title: '上狀態與防呆資訊計算',
    desc: '點擊玩家即可上中毒、醉酒、瘋狂、保護或轉陣營。資訊計算器會自動檢查健康狀態，並顯示標記效果說明。',
  },
  {
    icon: '💀',
    title: '死亡佇列與公開宣讀',
    desc: '夜殺先點「加入夜死佇列」，天亮自動結算免死與陪葬並彈出公告（只唸黃框台詞，切勿唸出黑框內部判定）。',
  },
  {
    icon: '💾',
    title: '復原與本機自動存檔',
    desc: '所有關鍵操作皆支援 100 步「復原」，對局進度會即時自動存在裝置中，重新整理也不會遺失。',
  },
] as const;

function openGuide(): void {
  guidePage.value = 0;
  isGuideOpen.value = true;
}

const hasSpyInPlay = computed(() =>
  store.players.some((p) => p.trueRole === 'spy')
);

function openSpyGrimoire(): void {
  const spy = store.players.find((p) => p.trueRole === 'spy');
  if (spy && !isPlayerHealthy(spy)) {
    confirmModal.value = {
      title: '⚠️ 間諜目前中毒／醉酒',
      message: `${spy.name}（間諜）目前處於中毒或醉酒狀態，能力無效，依規則不能查看真實魔典（或可由說書人自行給予假魔典）。確定仍要開啟嗎？`,
      confirmText: '仍要開啟只讀魔典',
      onConfirm: () => {
        isSpyViewOpen.value = true;
        confirmModal.value = null;
      },
    };
    return;
  }
  isSpyViewOpen.value = true;
}

const confirmModal = ref<{
  title: string;
  message: string;
  confirmText: string;
  onConfirm: () => void;
} | null>(null);

const showMobileBar = computed(
  () => store.phase !== 'SETUP' && store.phase !== 'DRAWING'
);

function selectPlayer(playerId: string): void {
  selectedPlayerId.value = playerId;
}

function openMobilePlayerSheet(playerId: string): void {
  selectedPlayerId.value = playerId;
  isMobileSheetOpen.value = true;
}

function inspectPlayerInfoFromSheet(): void {
  isMobileSheetOpen.value = false;
  mobileTab.value = 'info';
}

function executeResetGame(keepNames = true): void {
  if (keepNames && store.players.length >= 7) {
    draftNames.value = store.sortedPlayers.map((p) => p.name);
  }
  selectedPlayerId.value = null;
  isRoleRevealed.value = false;
  isDrunkSelectionOpen.value = false;
  selectedDrunkPlayerId.value = '';
  drunkSelectionError.value = '';
  selectedRoleIds.value = [];
  selectedDemonBluffs.value = [];
  isVotingModalOpen.value = false;
  votingNomineeId.value = '';
  votingVoterIds.value = [];
  setupError.value = '';
  mobileTab.value = 'grimoire';
  store.resetGame();
}

function handleResetGame(): void {
  if (store.phase === 'SETUP') {
    executeResetGame();
    return;
  }
  confirmModal.value = {
    title: '確認開新局？',
    message: '目前的對局進度、玩家角色與本機存檔將會全部清除且無法復原。',
    confirmText: '確定開新局',
    onConfirm: () => {
      executeResetGame();
      confirmModal.value = null;
    },
  };
}

function handleScriptChange(event: Event): void {
  const selectEl = event.target as HTMLSelectElement;
  const nextScript = selectEl.value as ScriptId;
  if (store.phase !== 'SETUP' || nextScript === store.activeScript) {
    selectEl.value = store.activeScript;
    return;
  }
  selectedRoleIds.value = [];
  selectedDemonBluffs.value = [];
  isVotingModalOpen.value = false;
  votingNomineeId.value = '';
  votingVoterIds.value = [];
  setupError.value = '';
  store.switchScript(nextScript);
}

const selectedPlayer = computed(
  () => store.players.find((p) => p.id === selectedPlayerId.value) ?? null
);

const selectedPlayerInfo = computed(() => {
  if (!selectedPlayer.value) return null;
  const targets =
    ftTargetA.value && ftTargetB.value
      ? ([ftTargetA.value, ftTargetB.value] as [string, string])
      : undefined;
  return store.getPlayerInfo(selectedPlayer.value.id, {
    fortuneTellerTargets: targets,
  });
});

function quickApplyToken(
  playerId: string,
  type: TokenType,
  expiresAt: TokenExpiration
): void {
  const poisoner = store.players.find((p) => p.trueRole === 'poisoner');
  const sourceId = type === 'POISONED' ? (poisoner?.id ?? null) : null;
  store.applyToken(playerId, type, sourceId, expiresAt);
}

function roleLabel(roleId: RoleId | null): string {
  return roleId ? ROLE_MAP[roleId].name : '未分配';
}

const isSlayerModalOpen = ref<boolean>(false);
const slayerShooterId = ref<string>('');
const slayerTargetId = ref<string>('');

function openSlayerModal(): void {
  const defaultSlayer =
    store.sortedPlayers.find(
      (p) =>
        p.apparentAlive &&
        (p.perceivedRole ?? p.trueRole) === 'slayer' &&
        !p.tokens.some((t) => t.type === 'SLAYER_USED')
    ) ?? null;
  slayerShooterId.value = defaultSlayer?.id ?? '';
  slayerTargetId.value = '';
  isSlayerModalOpen.value = true;
}

function handleConfirmSlayerShot(): void {
  if (!slayerShooterId.value || !slayerTargetId.value) return;
  const shooterId = slayerShooterId.value;
  const targetId = slayerTargetId.value;
  isSlayerModalOpen.value = false;
  slayerShooterId.value = '';
  slayerTargetId.value = '';
  store.useSlayerShot(shooterId, targetId);
}

function roleIcon(roleId: RoleId | null): string {
  return roleId ? ROLE_MAP[roleId].icon : '❔';
}

function teamBadgeClass(roleId: RoleId | null): string {
  if (!roleId) return 'bg-slate-800 text-slate-300';
  const team = ROLE_MAP[roleId].team;
  if (team === 'Townsfolk') return 'bg-sky-900/70 text-sky-200 border border-sky-700/60';
  if (team === 'Outsider') return 'bg-teal-900/70 text-teal-200 border border-teal-700/60';
  if (team === 'Minion') return 'bg-amber-900/70 text-amber-200 border border-amber-700/60';
  return 'bg-rose-900/80 text-rose-200 border border-rose-700/60';
}

function canRemoveToken(tok: { type: TokenType; expiresAt: TokenExpiration }): boolean {
  if ((tok.type === 'DRUNK' || tok.type === 'MINSTREL_DRUNK') && tok.expiresAt === 'PERMANENT') {
    return false;
  }
  return true;
}

function tokenBadgeClass(type: TokenType): string {
  if (type === 'PROTECTED' || type === 'DEVILS_ADVOCATE') {
    return 'bg-emerald-950/90 border border-emerald-600/70 text-emerald-200 hover:bg-emerald-900';
  }
  if (
    type === 'VIRGIN_USED' ||
    type === 'SLAYER_USED' ||
    type === 'FOOL_USED' ||
    type === 'BUTLER_MASTER'
  ) {
    return 'bg-slate-800/90 border border-slate-600/70 text-slate-300 hover:bg-slate-700';
  }
  return 'bg-rose-950/90 border border-rose-700/60 text-rose-200 hover:bg-rose-900';
}
</script>

<template>
  <div
    class="bg-slate-950 text-slate-100 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:p-4 md:p-6"
    :class="
      showMobileBar
        ? 'h-[100dvh] overflow-hidden flex flex-col lg:block lg:h-auto lg:min-h-screen lg:overflow-visible pb-0 lg:pb-6'
        : 'min-h-screen pb-[max(1.5rem,env(safe-area-inset-bottom))]'
    "
  >
    <div
      class="max-w-7xl w-full mx-auto"
      :class="
        showMobileBar
          ? 'flex-1 min-h-0 flex flex-col gap-3 lg:block lg:space-y-6'
          : 'space-y-4 sm:space-y-6'
      "
    >
      <!-- Header / Toolbar -->
      <header
        class="shrink-0 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/80 p-3.5 sm:p-4"
      >
        <div>
          <h1 class="text-lg sm:text-xl font-bold tracking-wide text-rose-400">
            血染鐘樓 — 說書人魔典
          </h1>
          <p class="text-xs sm:text-sm text-slate-400 mt-0.5 leading-relaxed">
            劇本：<span class="font-semibold text-indigo-300">{{ store.currentScriptMeta.name }}</span>
            · <span class="font-semibold text-slate-200">{{ PHASE_LABELS[store.phase] }}</span>
            · {{ store.dayCount === 0 ? '首夜前' : `第 ${store.dayCount} 天` }}
            · 存活 <span class="font-semibold text-emerald-400">{{ store.alivePlayers.length }}</span>/{{ store.players.length }}
            <span v-if="store.lastSavedAt" class="text-emerald-400/90 ml-1">
              · 已存檔
            </span>
          </p>
        </div>

        <!-- 抽籤階段鎖定說書人工具列，避免玩家傳遞手機時誤觸 -->
        <div
          v-if="store.phase === 'DRAWING'"
          class="flex items-center justify-between gap-3 w-full lg:w-auto rounded-lg border border-indigo-700/50 bg-indigo-950/50 px-3 py-2 text-xs text-indigo-200"
        >
          <span>🔒 抽籤防窺鎖定中（已隱藏說書人操作）</span>
          <button
            class="underline text-slate-400 hover:text-rose-300 shrink-0 cursor-pointer"
            @click="handleResetGame"
          >
            中止抽籤
          </button>
        </div>

        <div
          v-else
          class="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto"
        >
          <div class="relative col-span-2 sm:w-auto">
            <select
              :value="store.activeScript"
              :disabled="store.phase !== 'SETUP'"
              :title="store.phase !== 'SETUP' ? '發牌後不可更改劇本，請點擊「開新局」重選' : '選擇劇本'"
              class="appearance-none w-full min-h-[40px] bg-slate-950 border border-slate-700 rounded-lg pl-3 pr-9 py-1.5 text-base sm:text-sm text-slate-200 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              @change="handleScriptChange"
            >
              <option
                v-for="script in Object.values(SCRIPT_MAP)"
                :key="script.id"
                :value="script.id"
              >
                {{ script.name }} ({{ script.roles.length }}角色)
              </option>
            </select>
            <span
              v-if="store.phase !== 'SETUP'"
              class="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400"
              aria-hidden="true"
            >
              🔒
            </span>
            <svg
              v-else
              class="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-300"
              viewBox="0 0 20 20"
              fill="currentColor"
              aria-hidden="true"
            >
              <path
                fill-rule="evenodd"
                d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
                clip-rule="evenodd"
              />
            </svg>
          </div>

          <button
            class="min-h-[40px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-xs sm:text-sm font-medium transition cursor-pointer"
            :disabled="
              store.players.length === 0 ||
              store.phase === 'GAME_OVER' ||
              (isNightPhase && !store.isNightGuideComplete)
            "
            :title="
              isNightPhase && !store.isNightGuideComplete
                ? '請先依序完成所有夜間喚醒步驟'
                : '推進至下一階段'
            "
            @click="store.advancePhase()"
          >
            {{
              isNightPhase && !store.isNightGuideComplete
                ? '🔒 推進階段'
                : store.phase === 'DAY' && !store.executedTodayPlayerId
                  ? '🌙 平安日進入夜晚'
                  : '推進階段'
            }}
          </button>
          <button
            class="min-h-[40px] px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-xs sm:text-sm font-medium transition cursor-pointer"
            :disabled="!store.canUndo"
            @click="store.undo()"
          >
            復原 ({{ store.history.length }})
          </button>
          <button
            class="min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-900/80 text-slate-300 hover:text-rose-100 text-xs sm:text-sm font-medium transition cursor-pointer"
            @click="handleResetGame"
          >
            開新局
          </button>
          <button
            class="min-h-[40px] px-3 py-1.5 rounded-lg bg-indigo-950/90 hover:bg-indigo-900 border border-indigo-700/60 text-indigo-200 text-xs sm:text-sm font-medium transition cursor-pointer"
            @click="openGuide"
          >
            說明
          </button>
        </div>
      </header>

      <!-- Minimized Night Guide Banner -->
      <div
        v-if="isNightPhase && !store.isNightGuideComplete && isNightModalMinimized && store.currentNightStep"
        class="shrink-0 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-500/60 bg-indigo-950/70 px-4 py-2.5 text-xs sm:text-sm text-indigo-100"
      >
        <div class="flex items-center gap-2 min-w-0">
          <span class="shrink-0">🌙</span>
          <span class="font-semibold truncate">
            夜間引導中（{{ store.nightStepIndex + 1 }}/{{ store.nightGuideSteps.length }}）：{{ store.currentNightStep.icon }} {{ store.currentNightStep.title }}
          </span>
        </div>
        <button
          class="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white shrink-0 cursor-pointer"
          @click="isNightModalMinimized = false"
        >
          回到夜間引導彈窗
        </button>
      </div>

      <!-- Day Stage Guide Banner (Private Chat -> Public Chat -> Voting) -->
      <div
        v-if="store.phase === 'DAY' && !store.winner"
        class="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-600/50 bg-amber-950/30 px-4 py-3"
      >
        <div class="space-y-1.5">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-xs font-bold uppercase tracking-wider text-amber-300">
              ☀️ 第 {{ store.dayCount }} 天白天流程
            </span>
            <button
              type="button"
              class="text-xs px-2.5 py-1 rounded-lg border transition cursor-pointer"
              :class="
                daySubStage === 'PRIVATE_CHAT'
                  ? 'border-amber-400 bg-amber-900/70 text-amber-100 font-semibold'
                  : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-500'
              "
              @click="daySubStage = 'PRIVATE_CHAT'"
            >
              💬 1. 私聊階段
            </button>
            <button
              type="button"
              class="text-xs px-2.5 py-1 rounded-lg border transition cursor-pointer"
              :class="
                daySubStage === 'PUBLIC_CHAT'
                  ? 'border-amber-400 bg-amber-900/70 text-amber-100 font-semibold'
                  : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-500'
              "
              @click="daySubStage = 'PUBLIC_CHAT'"
            >
              🗣️ 2. 公聊階段
            </button>
          </div>
          <p class="text-xs text-amber-100/90">
            {{
              daySubStage === 'PRIVATE_CHAT'
                ? '💡 私聊提示：玩家可自由找說書人或彼此私下交談（可趁此處理獵手開槍、哲學家／藝術家／博學者等白天能力）。'
                : '💡 公聊提示：全員回座公開討論、對質資訊，準備好即可開啟「提名與投票」彈窗計票。'
            }}
          </p>
        </div>
        <div class="grid grid-cols-4 gap-2 w-full sm:w-auto sm:min-w-[360px] shrink-0">
          <button
            type="button"
            class="col-span-3 min-h-[42px] px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs sm:text-sm font-bold text-white transition cursor-pointer truncate"
            :disabled="store.executedTodayPlayerId !== null"
            @click="openVotingModal()"
          >
            ✋ 3. 開啟提名投票（過半 {{ majorityThreshold }} 票）
          </button>
          <button
            type="button"
            class="col-span-1 min-h-[42px] px-2 py-2 rounded-xl bg-amber-700 hover:bg-amber-600 text-xs sm:text-sm font-bold text-white transition cursor-pointer whitespace-nowrap"
            title="獵手開槍"
            @click="openSlayerModal()"
          >
            🏹 獵手
          </button>
        </div>
      </div>

      <!-- Winner Banner -->
      <div
        v-if="store.winner"
        class="shrink-0 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 sm:p-4 font-semibold"
        :class="
          store.winner === 'GOOD'
            ? 'border-sky-500/60 bg-sky-950/60 text-sky-200'
            : 'border-rose-500/60 bg-rose-950/60 text-rose-200'
        "
      >
        <span>遊戲結束：{{ store.winReason }}</span>
        <button
          class="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs sm:text-sm font-bold text-white shrink-0 cursor-pointer"
          @click="executeResetGame(true)"
        >
          🔁 再來一局（保留名單）
        </button>
      </div>

      <!-- Setup Phase: 7-15 Player Names & Start Draw -->
      <div
        v-if="store.phase === 'SETUP'"
        class="rounded-xl border border-slate-800 bg-slate-900/80 p-6 space-y-5"
      >
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-lg font-bold text-slate-100">
              步驟 1：建立玩家名單（標準局限制 7–15 人）
            </h2>
            <p class="text-xs text-slate-400 mt-0.5">
              {{ store.currentScriptMeta.description }}
              <span v-if="currentSetupDistribution" class="text-indigo-300 ml-2">
                標準配比：鎮民 {{ currentSetupDistribution.Townsfolk }} · 外來者
                {{ currentSetupDistribution.Outsider }} · 爪牙
                {{ currentSetupDistribution.Minion }} · 惡魔
                {{ currentSetupDistribution.Demon }}（若抽到男爵則外來者 +2 / 鎮民 -2）
              </span>
            </p>
          </div>
          <div class="flex items-center gap-2">
            <button
              class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium cursor-pointer"
              :disabled="draftNames.length >= 15"
              @click="addDraftPlayer"
            >
              + 新增玩家 ({{ draftNames.length }}/15)
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
          <div
            v-for="(_, idx) in draftNames"
            :key="idx"
            class="flex items-center gap-2 rounded-lg border bg-slate-950/70 px-3 py-2"
            :class="isDuplicateName(idx) ? 'border-rose-500 ring-1 ring-rose-500/40' : 'border-slate-800'"
          >
            <span class="text-xs font-mono text-slate-500 w-6">#{{ idx + 1 }}</span>
            <input
              v-model="draftNames[idx]"
              type="text"
              class="flex-1 min-w-0 bg-transparent text-base sm:text-sm text-slate-100 focus:outline-none py-1"
              :placeholder="`玩家 ${idx + 1}`"
            />
            <button
              class="min-w-[36px] min-h-[36px] flex items-center justify-center text-sm text-slate-500 hover:text-rose-400 disabled:opacity-30 cursor-pointer"
              :disabled="draftNames.length <= 7"
              title="移除（最少 7 人）"
              @click="removeDraftPlayer(idx)"
            >
              ✕
            </button>
          </div>
        </div>

        <!-- 步驟 2：說書人選擇本局角色 -->
        <div class="pt-4 border-t border-slate-800 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="text-lg font-bold text-slate-100">
                步驟 2：選擇本局角色（需選滿 {{ requiredSetupSelectionCount }} 項）
              </h2>
              <p v-if="targetTeamDistribution" class="text-xs text-slate-400 mt-0.5">
                建議配置：
                <span :class="selectedTeamCounts.Townsfolk === targetTeamDistribution.Townsfolk ? 'text-emerald-400 font-semibold' : 'text-sky-300'">
                  鎮民 {{ selectedTeamCounts.Townsfolk }}/{{ targetTeamDistribution.Townsfolk }}
                </span>
                ·
                <span :class="targetTeamDistribution.allowedOutsiders.includes(selectedTeamCounts.Outsider) ? 'text-emerald-400 font-semibold' : 'text-teal-300'">
                  外來者 {{ selectedTeamCounts.Outsider }}/{{ targetTeamDistribution.allowedOutsiders.join('或') }}
                </span>
                ·
                <span :class="selectedTeamCounts.Minion === targetTeamDistribution.Minion ? 'text-emerald-400 font-semibold' : 'text-amber-300'">
                  爪牙 {{ selectedTeamCounts.Minion }}/{{ targetTeamDistribution.Minion }}
                </span>
                ·
                <span :class="selectedTeamCounts.Demon === targetTeamDistribution.Demon ? 'text-emerald-400 font-semibold' : 'text-rose-300'">
                  惡魔 {{ selectedTeamCounts.Demon }}/{{ targetTeamDistribution.Demon }}
                </span>
                <span v-if="selectedRoleSet.has('baron')" class="text-amber-300 ml-1.5">
                  （已含男爵 +2 外來者）
                </span>
                <span v-if="selectedRoleSet.has('drunk')" class="text-amber-300 ml-1.5">
                  （已含酒鬼：需多選 1 位鎮民放入抽籤袋）
                </span>
              </p>
            </div>
            <div class="flex items-center gap-2">
                <span
                  class="text-xs font-semibold px-2.5 py-1 rounded-full"
                  :class="
                    roleValidation.valid
                      ? 'bg-emerald-950/90 text-emerald-300 border border-emerald-700/60'
                      : 'bg-slate-800 text-slate-300 border border-slate-700'
                  "
                >
                  已選 {{ selectedRoleIds.length }} / {{ requiredSetupSelectionCount }}
                </span>
              <button
                class="px-3 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-600 text-xs font-medium text-white cursor-pointer"
                @click="handleAutoPickRoles"
              >
                🎲 隨機帶入
              </button>
              <button
                class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-slate-300 cursor-pointer"
                :disabled="selectedRoleIds.length === 0"
                @click="handleClearRoles"
              >
                清空
              </button>
            </div>
          </div>

          <div class="space-y-3">
            <div
              v-for="group in groupedScriptRoles"
              :key="group.team"
              class="space-y-1.5"
            >
              <div class="text-xs font-semibold text-slate-400">
                {{ group.label }}（{{ selectedTeamCounts[group.team] }}）
              </div>
              <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                <button
                  v-for="role in group.roles"
                  :key="role.id"
                  type="button"
                  class="flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition cursor-pointer"
                  :class="
                    selectedRoleSet.has(role.id)
                      ? 'border-emerald-500 bg-emerald-950/60 text-emerald-100 ring-1 ring-emerald-500/40'
                      : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600'
                  "
                  :title="role.ability"
                  @click="toggleRoleSelection(role.id)"
                >
                  <span class="text-base shrink-0">{{ role.icon }}</span>
                  <span class="truncate font-medium flex-1">{{ role.name }}</span>
                  <span
                    v-if="selectedRoleSet.has(role.id)"
                    class="text-emerald-400 font-bold shrink-0"
                  >
                    ✓
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>



        <p v-if="duplicateNameSet.size > 0" class="text-sm text-rose-400">
          ⚠️ 偵測到重複的玩家名稱（{{ [...duplicateNameSet].join('、') }}），請修改後再開始抽籤。
        </p>
        <div
          v-else-if="selectedRoleIds.length > 0 && !roleValidation.valid"
          class="rounded-lg border border-rose-800/70 bg-rose-950/40 px-3.5 py-2.5 text-xs sm:text-sm text-rose-300 space-y-1"
        >
          <div class="font-semibold text-rose-200">⚠️ 角色配置尚未符合遊戲規則：</div>
          <ul class="list-disc list-inside space-y-0.5">
            <li v-for="err in roleValidation.errors" :key="err">{{ err }}</li>
          </ul>
        </div>
        <p v-else-if="setupError" class="text-sm text-rose-400">{{ setupError }}</p>

        <div class="flex flex-wrap items-center justify-end gap-3">
          <span v-if="!isRoleCountMatched" class="text-xs text-amber-300">
            還需{{
              selectedRoleIds.length < requiredSetupSelectionCount
                ? `再選 ${requiredSetupSelectionCount - selectedRoleIds.length} 個角色`
                : `取消 ${selectedRoleIds.length - requiredSetupSelectionCount} 個角色`
            }}才能開始抽籤
          </span>
          <button
            class="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-sm font-semibold transition cursor-pointer"
            :disabled="duplicateNameSet.size > 0 || !roleValidation.valid"
            @click="handleStartDraw"
          >
            開始依序抽籤（{{ draftNames.length }} 人）
          </button>
        </div>
      </div>

      <!-- Drawing Phase: Sequential Blind Draw -->
      <div
        v-else-if="store.phase === 'DRAWING' && store.currentDrawer && drawnRoleDef"
        class="max-w-xl mx-auto rounded-2xl border border-indigo-700/60 bg-slate-900/90 p-6 md:p-8 text-center space-y-6"
      >
        <div class="text-xs font-semibold uppercase tracking-widest text-indigo-300">
          依序盲抽階段 · 第 {{ store.currentDrawIndex + 1 }} / {{ store.players.length }} 位
        </div>

        <div v-if="!isRoleRevealed" class="space-y-5">
          <div class="text-2xl font-bold text-slate-100">
            請將裝置交給「#{{ store.currentDrawer.seatIndex + 1 }} {{ store.currentDrawer.name }}」
          </div>
          <p class="text-sm text-slate-400">
            請確認周圍其他玩家皆已避開視線，再點擊下方按鈕抽取你的身份。
          </p>
          <button
            class="px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-semibold text-base transition cursor-pointer"
            @click="isRoleRevealed = true"
          >
            我是 {{ store.currentDrawer.name }}，點擊抽籤
          </button>
        </div>

        <div v-else class="space-y-5">
          <div class="text-sm text-slate-400">
            {{ store.currentDrawer.name }}，你抽到的角色是：
          </div>
          <div class="rounded-xl border border-slate-700 bg-slate-950/80 p-5 space-y-3">
            <div
              class="w-20 h-20 mx-auto rounded-full flex items-center justify-center text-5xl shadow-inner"
              :class="teamBadgeClass(drawnRoleDef.id)"
            >
              {{ drawnRoleDef.icon }}
            </div>
            <span
              class="inline-block text-xs px-2.5 py-0.5 rounded-full font-semibold"
              :class="teamBadgeClass(drawnRoleDef.id)"
            >
              {{ TEAM_LABELS[drawnRoleDef.team] }} · {{ drawnRoleDef.defaultAlignment === 'GOOD' ? '善良陣營' : '邪惡陣營' }}
            </span>
            <div class="text-3xl font-extrabold text-slate-100">
              {{ drawnRoleDef.name }}
            </div>
            <p class="text-sm text-slate-300 pt-2 leading-relaxed">
              {{ drawnRoleDef.ability }}
            </p>
          </div>
          <button
            class="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 font-semibold transition cursor-pointer"
            @click="handleConfirmDraw"
          >
            {{
              store.currentDrawIndex + 1 >= store.players.length
                ? '我記住了，隱藏角色（最後一位）'
                : '我記住了，隱藏角色並換下一位'
            }}
          </button>
        </div>
      </div>

      <!-- Drawing Complete: Hand Grimoire Back to Storyteller & Optional Drunk Selection -->
      <div
        v-else-if="store.phase === 'DRAWING' && store.isDrawComplete && !isDrunkSelectionOpen"
        class="max-w-xl mx-auto rounded-2xl border border-amber-600/70 bg-slate-900/95 p-6 md:p-8 text-center space-y-5"
      >
        <div class="text-xs font-semibold uppercase tracking-widest text-amber-300">
          全體抽籤完成 · 防窺交接
        </div>
        <div class="text-2xl font-bold text-slate-100">
          請將魔典交還給說書人
        </div>
        <p class="text-sm text-slate-400">
          所有 {{ store.players.length }} 位玩家皆已抽取角色。請勿繼續操作，將裝置交還給說書人後再開啟魔典。
        </p>
        <button
          class="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 font-semibold transition cursor-pointer"
          @click="handleFinishDraw"
        >
          {{
            hasDrunkInPlay
              ? '我是說書人，開啟魔典（配置酒鬼與惡魔偽裝）'
              : '我是說書人，開啟魔典（選擇惡魔偽裝）'
          }}
        </button>
      </div>

      <!-- Post-Draw Storyteller Setup: Drunk Assignment (if in play) + 3 Demon Bluffs -->
      <div
        v-else-if="store.phase === 'DRAWING' && store.isDrawComplete && isDrunkSelectionOpen"
        class="max-w-3xl mx-auto rounded-2xl border border-amber-600/70 bg-slate-900/95 p-6 md:p-8 space-y-6"
      >
        <div class="space-y-1 text-center">
          <div class="text-xs font-semibold uppercase tracking-widest text-amber-300">
            抽籤完成 · 說書人開局配置
          </div>
          <h2 class="text-2xl font-bold text-slate-100">
            {{ hasDrunkInPlay ? '🍺 指定酒醉對象 & 🎭 選擇惡魔偽裝' : '🎭 選擇惡魔 3 個偽裝身份' }}
          </h2>
        </div>

        <!-- Section A: Drunk Assignment -->
        <div v-if="hasDrunkInPlay" class="space-y-3 pt-2 border-t border-slate-800">
          <div>
            <h3 class="text-base font-bold text-amber-300">
              1. 指定酒鬼／酒醉對象（邪惡陣營不可選）
            </h3>
            <p class="text-xs text-slate-400">
              該玩家將保留他抽到的鎮民假身份，並在魔典中標記為「🍺 酒醉（酒鬼）」。
            </p>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              v-for="p in store.sortedPlayers"
              :key="p.id"
              type="button"
              :disabled="p.alignment === 'EVIL'"
              class="flex items-center justify-between gap-2 rounded-xl border p-3 text-left transition"
              :class="
                p.alignment === 'EVIL'
                  ? 'border-slate-800 bg-slate-950/40 opacity-45 cursor-not-allowed'
                  : selectedDrunkPlayerId === p.id
                    ? 'border-amber-500 bg-amber-950/60 ring-1 ring-amber-500/50 cursor-pointer'
                    : 'border-slate-800 bg-slate-950/80 hover:border-slate-600 cursor-pointer'
              "
              @click="selectedDrunkPlayerId = p.id"
            >
              <div class="min-w-0">
                <div class="text-sm font-semibold text-slate-100 truncate">
                  #{{ p.seatIndex + 1 }} {{ p.name }}
                </div>
                <div class="text-xs text-slate-400 mt-0.5">
                  抽到：{{ roleIcon(p.perceivedRole) }} {{ roleLabel(p.perceivedRole) }}
                </div>
              </div>
              <div class="shrink-0 text-right">
                <span
                  v-if="p.alignment === 'EVIL'"
                  class="inline-block text-[11px] px-2 py-0.5 rounded-full bg-rose-950 text-rose-300 border border-rose-800/60"
                >
                  邪惡不可選
                </span>
                <span
                  v-else-if="selectedDrunkPlayerId === p.id"
                  class="inline-block text-[11px] px-2 py-0.5 rounded-full bg-amber-900 text-amber-200 border border-amber-600/70 font-semibold"
                >
                  🍺 酒醉對象
                </span>
                <span
                  v-else
                  class="inline-block text-[11px] px-2 py-0.5 rounded-full bg-sky-950 text-sky-300 border border-sky-800/60"
                >
                  善良可選
                </span>
              </div>
            </button>
          </div>
        </div>

        <!-- Section B: Demon Bluffs (Post-Draw) -->
        <div class="space-y-3 pt-2 border-t border-slate-800">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="text-base font-bold text-rose-300">
                {{ hasDrunkInPlay ? '2. ' : '' }}選擇惡魔偽裝身份（須選滿 3 個）
              </h3>
              <p class="text-xs text-slate-400">
                僅列出未在場上的善良角色（已自動避開所有玩家抽到的角色）。
              </p>
            </div>
            <div class="flex items-center gap-2">
              <span
                class="text-xs font-semibold px-2.5 py-1 rounded-full"
                :class="
                  selectedDemonBluffs.length === 3
                    ? 'bg-emerald-950/90 text-emerald-300 border border-emerald-700/60'
                    : 'bg-slate-800 text-slate-300 border border-slate-700'
                "
              >
                偽裝 {{ selectedDemonBluffs.length }} / 3
              </span>
              <button
                type="button"
                class="px-3 py-1.5 rounded-lg bg-rose-800/80 hover:bg-rose-700 text-xs font-medium text-rose-100 cursor-pointer"
                @click="handleAutoPickBluffs"
              >
                🎲 隨機偽裝
              </button>
              <button
                type="button"
                class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-slate-300 cursor-pointer"
                :disabled="selectedDemonBluffs.length === 0"
                @click="handleClearBluffs"
              >
                清空
              </button>
            </div>
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
            <button
              v-for="role in availableDemonBluffs"
              :key="role.id"
              type="button"
              class="flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition cursor-pointer"
              :class="
                selectedDemonBluffSet.has(role.id)
                  ? 'border-rose-500 bg-rose-950/60 text-rose-100 ring-1 ring-rose-500/40'
                  : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600'
              "
              :title="role.ability"
              @click="toggleDemonBluff(role.id)"
            >
              <span class="text-base shrink-0">{{ role.icon }}</span>
              <span class="truncate font-medium flex-1">{{ role.name }}</span>
              <span
                v-if="selectedDemonBluffSet.has(role.id)"
                class="text-rose-400 font-bold shrink-0"
              >
                ✓
              </span>
            </button>
          </div>
        </div>

        <p v-if="drunkSelectionError" class="text-sm text-rose-400 text-center">
          {{ drunkSelectionError }}
        </p>

        <button
          class="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed font-semibold transition cursor-pointer"
          :disabled="(hasDrunkInPlay && !selectedDrunkPlayerId) || !isBluffsValid"
          @click="handleConfirmDrunkSelection"
        >
          {{
            !isBluffsValid
              ? `請先選滿 3 個惡魔偽裝身份（目前 ${selectedDemonBluffs.length}/3）`
              : '確認設定並進入首夜'
          }}
        </button>
      </div>

      <!-- Main Grid (Single native scroll container on mobile, standard grid on desktop) -->
      <div
        v-else
        class="flex-1 min-h-0 overflow-y-auto pb-20 lg:pb-0 lg:overflow-visible grid grid-cols-1 lg:grid-cols-12 gap-6 content-start"
      >
        <!-- Left: Players Grimoire -->
        <section
          class="lg:col-span-7 space-y-3"
          :class="mobileTab === 'grimoire' ? 'block' : 'hidden lg:block'"
        >
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-sm font-semibold uppercase tracking-wider text-slate-400">
              魔典座位表
            </h2>
            <div class="flex items-center gap-2">
              <button
                v-if="hasSpyInPlay"
                class="text-xs px-2.5 py-1 rounded-lg bg-indigo-600/85 hover:bg-indigo-500 text-white font-semibold cursor-pointer"
                @click="openSpyGrimoire"
              >
                👁️ 間諜魔典
              </button>
              <span class="lg:hidden text-[11px] text-slate-400">
                <span class="text-sky-400">■ 善良</span> · <span class="text-rose-400">■ 邪惡</span>
              </span>
            </div>
          </div>

          <!-- Mobile Compact Player Buttons (< lg): 3-col grid fits 15 players easily -->
          <div class="grid grid-cols-3 sm:grid-cols-4 gap-2 lg:hidden">
            <button
              v-for="player in store.sortedPlayers"
              :key="player.id"
              class="relative flex flex-col items-start justify-between rounded-xl border p-2.5 text-left transition min-h-[72px] cursor-pointer"
              :class="[
                player.alignment === 'GOOD'
                  ? 'border-sky-600/60 bg-sky-950/35'
                  : 'border-rose-600/70 bg-rose-950/40',
                selectedPlayerId === player.id ? 'ring-2 ring-indigo-400' : '',
                !player.apparentAlive ? 'opacity-50' : '',
              ]"
              @click="openMobilePlayerSheet(player.id)"
            >
              <div class="flex items-center justify-between w-full gap-1">
                <span class="text-[11px] font-mono text-slate-400">#{{ player.seatIndex + 1 }}</span>
                <div class="flex items-center gap-1">
                  <span
                    v-if="player.tokens.length > 0"
                    class="w-2 h-2 rounded-full bg-amber-400"
                    :title="`有 ${player.tokens.length} 個狀態`"
                  />
                  <span v-if="!player.apparentAlive" class="text-[11px]">💀</span>
                </div>
              </div>
              <div class="w-full truncate text-sm font-bold text-slate-100 mt-0.5">
                {{ player.name }}
              </div>
              <div
                class="w-full truncate text-xs font-medium mt-0.5"
                :class="player.alignment === 'GOOD' ? 'text-sky-200' : 'text-rose-200'"
              >
                {{ roleIcon(player.trueRole) }} {{ roleLabel(player.trueRole) }}
              </div>
            </button>
          </div>

          <!-- Desktop Detailed Cards (lg+) -->
          <div class="hidden lg:grid lg:grid-cols-2 gap-3">
            <div
              v-for="player in store.sortedPlayers"
              :key="player.id"
              class="rounded-xl border p-3.5 transition cursor-pointer"
              :class="[
                selectedPlayerId === player.id
                  ? 'border-indigo-500 bg-slate-900 ring-1 ring-indigo-500/50'
                  : 'border-slate-800 bg-slate-900/60 hover:border-slate-700',
                !player.apparentAlive ? 'opacity-65' : '',
              ]"
              @click="selectPlayer(player.id)"
            >
              <div class="flex items-start justify-between gap-2">
                <div>
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="text-xs font-mono text-slate-500">#{{ player.seatIndex + 1 }}</span>
                    <span class="font-semibold">{{ player.name }}</span>
                    <span
                      class="text-[11px] px-1.5 py-0.5 rounded font-semibold"
                      :class="
                        player.alignment === 'GOOD'
                          ? 'bg-sky-950 text-sky-300 border border-sky-800'
                          : 'bg-rose-950 text-rose-300 border border-rose-800'
                      "
                    >
                      {{ player.alignment === 'GOOD' ? '善良' : '邪惡' }}
                    </span>
                    <span
                      v-if="!player.isAlive"
                      class="text-xs px-1.5 py-0.5 rounded bg-slate-800 text-slate-400"
                    >
                      死亡 {{ player.hasGhostVote ? '(有票)' : '(無票)' }}
                    </span>
                    <span
                      v-else-if="!player.apparentAlive"
                      class="text-xs px-1.5 py-0.5 rounded bg-purple-950 text-purple-300 border border-purple-700"
                    >
                      假死中
                    </span>
                  </div>
                  <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span
                      class="text-xs px-2 py-0.5 rounded-md font-medium"
                      :class="teamBadgeClass(displayRoleId(player))"
                    >
                      {{ player.trueRole === 'drunk' ? '身份：' : '真實：' }}{{ roleIcon(displayRoleId(player)) }} {{ roleLabel(displayRoleId(player)) }}
                    </span>
                    <span
                      v-if="player.trueRole === 'drunk'"
                      class="text-xs px-2 py-0.5 rounded-md bg-amber-950/90 text-amber-200 border border-amber-600/70 font-semibold"
                    >
                      🍺 酒醉（酒鬼）
                    </span>
                    <span
                      v-else-if="player.perceivedRole && player.perceivedRole !== player.trueRole"
                      class="text-xs px-2 py-0.5 rounded-md bg-purple-900/70 text-purple-200 border border-purple-700/60"
                    >
                      以為：{{ roleIcon(player.perceivedRole) }} {{ roleLabel(player.perceivedRole) }}
                    </span>
                  </div>
                </div>
              </div>

              <!-- Tokens -->
              <div v-if="player.tokens.length > 0" class="mt-2.5 flex flex-wrap gap-1.5">
                <component
                  :is="canRemoveToken(tok) ? 'button' : 'span'"
                  v-for="tok in player.tokens"
                  :key="tok.id"
                  class="text-xs px-2 py-0.5 rounded"
                  :class="[
                    tokenBadgeClass(tok.type),
                    canRemoveToken(tok) ? 'cursor-pointer' : 'cursor-default',
                  ]"
                  :title="canRemoveToken(tok) ? '點擊移除標記' : '依規則不可手動移除（誤觸請使用復原）'"
                  @click.stop="canRemoveToken(tok) && store.removeToken(player.id, tok.id)"
                >
                  {{ TOKEN_LABELS[tok.type] }}（{{ EXPIRATION_LABELS[tok.expiresAt] }}）<template v-if="canRemoveToken(tok)">×</template>
                </component>
              </div>

              <!-- Quick Actions -->
              <div class="mt-3 pt-2.5 border-t border-slate-800/80 flex flex-wrap gap-1.5">
                <button
                  class="text-xs px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                  @click.stop="quickApplyToken(player.id, 'POISONED', 'NEXT_DUSK')"
                >
                  +中毒
                </button>
                <button
                  class="text-xs px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                  @click.stop="quickApplyToken(player.id, 'DRUNK', 'NEXT_DUSK')"
                >
                  +醉酒
                </button>
                <button
                  class="text-xs px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-200 cursor-pointer"
                  @click.stop="quickApplyToken(player.id, 'MADNESS', 'NEXT_DUSK')"
                >
                  +瘋狂
                </button>
                <button
                  class="text-xs px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-emerald-200 cursor-pointer"
                  @click.stop="quickApplyToken(player.id, 'PROTECTED', 'NEXT_DAWN')"
                >
                  +保護
                </button>
                <button
                  class="text-xs px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-indigo-200 cursor-pointer"
                  @click.stop="store.flipAlignment(player.id)"
                >
                  轉陣營
                </button>
                <button
                  v-if="player.apparentAlive"
                  class="text-xs px-2 py-1 rounded bg-purple-900/70 hover:bg-purple-800 disabled:opacity-40 text-purple-100 cursor-pointer"
                  :disabled="store.pendingNightDeaths.some((d) => d.targetPlayerId === player.id)"
                  @click.stop="store.queueNightDeath(player.id, null, null, '惡魔夜間攻擊')"
                >
                  {{
                    store.pendingNightDeaths.some((d) => d.targetPlayerId === player.id)
                      ? '已在夜死佇列'
                      : '加入夜死佇列'
                  }}
                </button>
                <button
                  v-if="player.apparentAlive"
                  class="text-xs px-2 py-1 rounded bg-rose-900/70 hover:bg-rose-800 disabled:opacity-40 disabled:cursor-not-allowed text-rose-100 cursor-pointer"
                  :disabled="store.phase !== 'DAY' || store.executedTodayPlayerId !== null"
                  :title="store.phase !== 'DAY' ? '僅限白天處決' : store.executedTodayPlayerId ? '今日已處決過玩家' : '處決此玩家並進入黑夜'"
                  @click.stop="store.executePlayer(player.id)"
                >
                  處決
                </button>
                <button
                  v-else
                  class="text-xs px-2 py-1 rounded bg-emerald-900/70 hover:bg-emerald-800 text-emerald-100 cursor-pointer"
                  @click.stop="store.revivePlayer(player.id)"
                >
                  復活
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- Right: Night Death Queue + InfoHelper + Night Queue + Logs -->
        <aside class="lg:col-span-5 space-y-4 lg:space-y-5">
          <!-- Pending Night Deaths Queue -->
          <div
            class="rounded-xl border border-purple-800/60 bg-slate-900/80 p-4 space-y-3"
            :class="mobileTab === 'night' ? 'block' : 'hidden lg:block'"
          >
            <div class="flex items-center justify-between">
              <h2 class="text-sm font-semibold uppercase tracking-wider text-purple-300">
                夜間死亡緩衝佇列 ({{ store.pendingNightDeaths.length }})
              </h2>
              <button
                class="text-xs px-2.5 py-1 rounded bg-purple-600 hover:bg-purple-500 disabled:opacity-40 font-medium cursor-pointer"
                :disabled="store.pendingNightDeaths.length === 0"
                @click="store.resolveDawnDeaths()"
              >
                黎明結算死亡
              </button>
            </div>
            <div
              v-if="store.pendingNightDeaths.length === 0"
              class="text-xs text-slate-500"
            >
              目前無待結算的夜間死亡。
            </div>
            <div v-else class="space-y-1.5">
              <div
                v-for="item in store.pendingNightDeaths"
                :key="item.id"
                class="flex items-center justify-between text-xs rounded-lg bg-slate-950/70 border border-slate-800 p-2"
              >
                <span>
                  {{ store.players.find((p) => p.id === item.targetPlayerId)?.name ?? '未知' }}
                  — {{ item.reason }}
                </span>
                <button
                  class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 cursor-pointer"
                  @click="store.toggleNightDeathPrevented(item.id, !item.prevented, '說書人手動調整')"
                >
                  {{ item.prevented ? '已略過' : '正常結算' }}
                </button>
              </div>
            </div>
          </div>

          <!-- InfoHelper Panel -->
          <div
            class="rounded-xl border border-slate-800 bg-slate-900/80 p-4 space-y-3"
            :class="mobileTab === 'info' ? 'block' : 'hidden lg:block'"
          >
            <h2 class="text-sm font-semibold uppercase tracking-wider text-indigo-300">
              防呆資訊計算器
            </h2>

            <div v-if="!selectedPlayer" class="text-sm text-slate-400">
              請先從「魔典」選擇一名玩家。
            </div>

            <div v-else class="space-y-3">
              <div
                v-if="store.hasFortuneTellerWithoutRedHerring"
                class="flex items-center justify-between gap-2 rounded-lg border border-amber-600/60 bg-amber-950/50 p-2.5 text-xs text-amber-200"
              >
                <span>⚠️ 場上有占卜師但尚未設定紅鯡魚</span>
                <button
                  class="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white font-semibold shrink-0 cursor-pointer"
                  @click="store.autoAssignRedHerring()"
                >
                  一鍵隨機指定
                </button>
              </div>

              <div
                v-if="(selectedPlayer.perceivedRole ?? selectedPlayer.trueRole) === 'fortune_teller'"
                class="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-slate-950/70 border border-slate-800"
              >
                <select
                  v-model="ftTargetA"
                  class="bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-base sm:text-xs"
                >
                  <option value="">占卜目標 A</option>
                  <option v-for="p in store.sortedPlayers" :key="p.id" :value="p.id">
                    #{{ p.seatIndex + 1 }} {{ p.name }}
                  </option>
                </select>
                <select
                  v-model="ftTargetB"
                  class="bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-base sm:text-xs"
                >
                  <option value="">占卜目標 B</option>
                  <option v-for="p in store.sortedPlayers" :key="p.id" :value="p.id">
                    #{{ p.seatIndex + 1 }} {{ p.name }}
                  </option>
                </select>
              </div>

              <div v-if="selectedPlayerInfo">
                <div
                  class="rounded-lg p-3 border text-sm"
                  :class="
                    selectedPlayerInfo.isHealthy
                      ? 'border-emerald-700/60 bg-emerald-950/40 text-emerald-200'
                      : 'border-rose-700/70 bg-rose-950/60 text-rose-200'
                  "
                >
                  <div class="font-bold">
                    {{ selectedPlayer.name }}（{{ selectedPlayerInfo.roleName }}）—
                    {{ selectedPlayerInfo.isHealthy ? '清醒且健康' : '狀態異常' }}
                    <span v-if="selectedPlayerInfo.isMad" class="ml-1 text-amber-300">
                      [瘋狂中]
                    </span>
                  </div>
                  <p v-if="selectedPlayerInfo.warning" class="mt-1 font-semibold text-rose-300">
                    ⚠️ {{ selectedPlayerInfo.warning }}
                  </p>
                  <p class="mt-1 text-slate-200">{{ selectedPlayerInfo.summary }}</p>
                </div>

                <!-- Misregistration Warnings (Spy / Recluse) -->
                <div
                  v-if="selectedPlayerInfo.misregistrationWarnings && selectedPlayerInfo.misregistrationWarnings.length > 0"
                  class="mt-2 rounded-lg border border-purple-500/70 bg-purple-950/50 p-2.5 text-xs text-purple-100 space-y-1"
                >
                  <div class="font-bold text-amber-300">
                    ✨ 認知偏差干擾提醒（Spy / Recluse）：
                  </div>
                  <p
                    v-for="(mw, mIdx) in selectedPlayerInfo.misregistrationWarnings"
                    :key="mIdx"
                    class="leading-relaxed"
                  >
                    {{ mw }}
                  </p>
                </div>

                <ul
                  v-if="selectedPlayerInfo.details.length > 0"
                  class="mt-2 space-y-1 text-xs text-slate-300 list-disc list-inside"
                >
                  <li v-for="(d, idx) in selectedPlayerInfo.details" :key="idx">{{ d }}</li>
                </ul>

                <div
                  v-if="selectedPlayer.tokens.length > 0"
                  class="mt-2 rounded-lg border border-rose-800/50 bg-rose-950/30 p-2.5 text-xs space-y-1.5"
                >
                  <div class="font-semibold text-rose-300">🏷️ 目前標記效果說明：</div>
                  <div
                    v-for="tok in selectedPlayer.tokens"
                    :key="tok.id"
                    class="text-slate-200 leading-relaxed"
                  >
                    <span
                      class="inline-block font-semibold px-1.5 py-0.5 rounded mr-1"
                      :class="tokenBadgeClass(tok.type)"
                    >
                      {{ TOKEN_LABELS[tok.type] }}（{{ EXPIRATION_LABELS[tok.expiresAt] }}）
                    </span>
                    {{ TOKEN_EFFECTS[tok.type] }}
                  </div>
                </div>

                <div
                  v-if="selectedPlayerInfo.storytellerNotes.length > 0"
                  class="mt-2 rounded-lg border border-amber-700/50 bg-amber-950/40 p-2.5 text-xs text-amber-200 space-y-1"
                >
                  <div class="font-semibold">說書人備註：</div>
                  <p v-for="(note, idx) in selectedPlayerInfo.storytellerNotes" :key="idx">
                    • {{ note }}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <!-- Demon Bluffs (First Night / Storyteller Reference) -->
          <div
            v-if="store.demonBluffs.length > 0"
            class="rounded-xl border border-rose-800/50 bg-slate-900/80 p-4 space-y-2"
            :class="mobileTab === 'night' ? 'block' : 'hidden lg:block'"
          >
            <h2 class="text-sm font-semibold uppercase tracking-wider text-rose-300">
              😈 惡魔偽裝身份（3 個未在場善良角色）
            </h2>
            <p class="text-xs text-slate-400">
              首夜請向惡魔展示以下三個不在場角色作為偽裝（已自動避開酒鬼假身份）：
            </p>
            <div class="flex flex-wrap gap-2 pt-1">
              <span
                v-for="bluffId in store.demonBluffs"
                :key="bluffId"
                class="text-xs px-2.5 py-1 rounded-lg font-semibold"
                :class="teamBadgeClass(bluffId)"
              >
                {{ roleIcon(bluffId) }} {{ roleLabel(bluffId) }}
              </span>
            </div>
          </div>

          <!-- Night Queue -->
          <div
            class="rounded-xl border border-slate-800 bg-slate-900/80 p-4 space-y-2.5"
            :class="mobileTab === 'night' ? 'block' : 'hidden lg:block'"
          >
            <div class="flex items-center justify-between gap-2">
              <h2 class="text-sm font-semibold uppercase tracking-wider text-slate-400">
                夜間喚醒順序（{{ store.phase === 'FIRST_NIGHT' ? '首夜' : '他夜' }}）
              </h2>
              <button
                v-if="isNightPhase && !store.isNightGuideComplete"
                class="text-xs px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold cursor-pointer"
                @click="isNightModalMinimized = false"
              >
                🌙 引導彈窗 ({{ store.nightStepIndex + 1 }}/{{ store.nightGuideSteps.length }})
              </button>
            </div>
            <div class="space-y-2 lg:max-h-48 lg:overflow-y-auto pr-1">
              <div
                v-for="(step, idx) in store.nightGuideSteps"
                :key="step.id"
                class="rounded-lg border p-2.5 text-xs transition"
                :class="
                  idx === store.nightStepIndex
                    ? 'bg-indigo-950/60 border-indigo-500 text-slate-100'
                    : idx < store.nightStepIndex
                      ? 'bg-slate-950/40 border-slate-800/70 opacity-60'
                      : 'bg-slate-950/70 border-slate-800'
                "
              >
                <div class="flex items-center justify-between font-semibold text-slate-200">
                  <span>
                    <span v-if="idx < store.nightStepIndex" class="text-emerald-400 mr-1">✓</span>
                    <span v-else-if="idx === store.nightStepIndex" class="text-indigo-400 mr-1">▶</span>
                    {{ step.icon }} {{ step.title }}
                  </span>
                  <span class="text-indigo-300">
                    {{ step.players.map((p) => p.name).join('、') }}
                  </span>
                </div>
                <p class="text-slate-400 mt-1 whitespace-pre-line">{{ step.prompt }}</p>
                <button
                  v-if="step.roleId === 'spy'"
                  class="mt-2 w-full min-h-[36px] rounded-lg bg-indigo-600/80 hover:bg-indigo-500 text-white font-semibold cursor-pointer"
                  @click="openSpyGrimoire"
                >
                  👁️ 開啟間諜只讀魔典（遞給間諜看）
                </button>
              </div>
            </div>
          </div>

          <!-- Action Log -->
          <div
            class="rounded-xl border border-slate-800 bg-slate-900/80 p-4 space-y-2"
            :class="mobileTab === 'logs' ? 'block' : 'hidden lg:block'"
          >
            <h2 class="text-sm font-semibold uppercase tracking-wider text-slate-400">
              說書人日誌
            </h2>
            <div class="lg:max-h-40 lg:overflow-y-auto space-y-1 text-xs font-mono text-slate-400 pr-1">
              <div v-for="(log, idx) in [...store.actionLog].reverse()" :key="idx">
                {{ log }}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>

    <!-- Mobile Bottom Tab Bar (iPhone / < lg) -->
    <nav
      v-if="showMobileBar"
      class="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-800 bg-slate-900/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
    >
      <div class="grid grid-cols-4">
        <button
          class="min-h-[52px] flex flex-col items-center justify-center text-xs font-medium transition"
          :class="mobileTab === 'grimoire' ? 'text-rose-400' : 'text-slate-400'"
          @click="mobileTab = 'grimoire'"
        >
          <span>魔典 ({{ store.players.length }})</span>
        </button>
        <button
          class="min-h-[52px] flex flex-col items-center justify-center text-xs font-medium transition"
          :class="mobileTab === 'info' ? 'text-indigo-400' : 'text-slate-400'"
          @click="mobileTab = 'info'"
        >
          <span>資訊計算</span>
        </button>
        <button
          class="relative min-h-[52px] flex flex-col items-center justify-center text-xs font-medium transition"
          :class="mobileTab === 'night' ? 'text-purple-400' : 'text-slate-400'"
          @click="mobileTab = 'night'"
        >
          <span>夜間順序</span>
          <span
            v-if="store.pendingNightDeaths.length > 0"
            class="absolute top-1.5 right-3 px-1.5 py-0.2 rounded-full bg-purple-600 text-[10px] text-white font-bold"
          >
            {{ store.pendingNightDeaths.length }}
          </span>
        </button>
        <button
          class="min-h-[52px] flex flex-col items-center justify-center text-xs font-medium transition"
          :class="mobileTab === 'logs' ? 'text-amber-400' : 'text-slate-400'"
          @click="mobileTab = 'logs'"
        >
          <span>日誌</span>
        </button>
      </div>
    </nav>

    <!-- Mobile Player Action Sheet (< lg) -->
    <div
      v-if="isMobileSheetOpen && selectedPlayer"
      class="lg:hidden fixed inset-0 z-50 flex items-end justify-center bg-slate-950/80 backdrop-blur-sm"
      @click.self="isMobileSheetOpen = false"
    >
      <div
        class="w-full rounded-t-2xl border-t border-slate-700 bg-slate-900 p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4 max-h-[85vh] overflow-y-auto shadow-2xl"
      >
        <div class="flex items-start justify-between gap-3">
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-xs font-mono text-slate-400">#{{ selectedPlayer.seatIndex + 1 }}</span>
              <span class="text-lg font-bold text-slate-100">{{ selectedPlayer.name }}</span>
              <span
                class="text-xs px-2 py-0.5 rounded font-semibold"
                :class="
                  selectedPlayer.alignment === 'GOOD'
                    ? 'bg-sky-950 text-sky-300 border border-sky-700'
                    : 'bg-rose-950 text-rose-300 border border-rose-700'
                "
              >
                {{ selectedPlayer.alignment === 'GOOD' ? '善良' : '邪惡' }}
              </span>
              <span
                v-if="!selectedPlayer.isAlive"
                class="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300"
              >
                死亡 {{ selectedPlayer.hasGhostVote ? '(有幽靈票)' : '(無票)' }}
              </span>
              <span
                v-else-if="!selectedPlayer.apparentAlive"
                class="text-xs px-2 py-0.5 rounded bg-purple-950 text-purple-300 border border-purple-700"
              >
                假死中
              </span>
            </div>
            <div class="mt-2 flex flex-wrap gap-1.5">
              <span
                class="text-xs px-2 py-0.5 rounded-md font-medium"
                :class="teamBadgeClass(displayRoleId(selectedPlayer))"
              >
                {{ selectedPlayer.trueRole === 'drunk' ? '身份：' : '真實：' }}{{ roleIcon(displayRoleId(selectedPlayer)) }} {{ roleLabel(displayRoleId(selectedPlayer)) }}
              </span>
              <span
                v-if="selectedPlayer.trueRole === 'drunk'"
                class="text-xs px-2 py-0.5 rounded-md bg-amber-950/90 text-amber-200 border border-amber-600/70 font-semibold"
              >
                🍺 酒醉（酒鬼）
              </span>
              <span
                v-else-if="selectedPlayer.perceivedRole && selectedPlayer.perceivedRole !== selectedPlayer.trueRole"
                class="text-xs px-2 py-0.5 rounded-md bg-purple-900/70 text-purple-200 border border-purple-700/60"
              >
                以為：{{ roleIcon(selectedPlayer.perceivedRole) }} {{ roleLabel(selectedPlayer.perceivedRole) }}
              </span>
            </div>
          </div>
          <button
            class="min-w-[36px] min-h-[36px] rounded-lg bg-slate-800 text-slate-300 flex items-center justify-center cursor-pointer"
            @click="isMobileSheetOpen = false"
          >
            ✕
          </button>
        </div>

        <!-- Active Tokens -->
        <div class="space-y-1.5">
          <div class="text-xs font-semibold text-slate-400">目前狀態標記（點擊移除）</div>
          <div v-if="selectedPlayer.tokens.length === 0" class="text-xs text-slate-500">
            無任何狀態標記
          </div>
          <div v-else class="flex flex-wrap gap-1.5">
            <component
              :is="canRemoveToken(tok) ? 'button' : 'span'"
              v-for="tok in selectedPlayer.tokens"
              :key="tok.id"
              class="min-h-[34px] inline-flex items-center text-xs px-2.5 py-1 rounded-lg"
              :class="[
                tokenBadgeClass(tok.type),
                canRemoveToken(tok) ? 'cursor-pointer' : 'cursor-default',
              ]"
              @click="canRemoveToken(tok) && store.removeToken(selectedPlayer.id, tok.id)"
            >
              {{ TOKEN_LABELS[tok.type] }}（{{ EXPIRATION_LABELS[tok.expiresAt] }}）<template v-if="canRemoveToken(tok)">×</template>
            </component>
          </div>
        </div>

        <!-- Quick Status & Actions -->
        <div class="space-y-2">
          <div class="text-xs font-semibold text-slate-400">上狀態與操作</div>
          <div class="grid grid-cols-3 gap-2">
            <button
              class="min-h-[42px] text-xs rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium cursor-pointer"
              @click="quickApplyToken(selectedPlayer.id, 'POISONED', 'NEXT_DUSK')"
            >
              +中毒
            </button>
            <button
              class="min-h-[42px] text-xs rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium cursor-pointer"
              @click="quickApplyToken(selectedPlayer.id, 'DRUNK', 'NEXT_DUSK')"
            >
              +醉酒
            </button>
            <button
              class="min-h-[42px] text-xs rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-200 font-medium cursor-pointer"
              @click="quickApplyToken(selectedPlayer.id, 'MADNESS', 'NEXT_DUSK')"
            >
              +瘋狂
            </button>
            <button
              class="min-h-[42px] text-xs rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-200 font-medium cursor-pointer"
              @click="quickApplyToken(selectedPlayer.id, 'PROTECTED', 'NEXT_DAWN')"
            >
              +保護
            </button>
            <button
              class="min-h-[42px] text-xs rounded-xl bg-slate-800 hover:bg-slate-700 text-indigo-200 font-medium cursor-pointer"
              @click="store.flipAlignment(selectedPlayer.id)"
            >
              轉陣營
            </button>
            <button
              v-if="selectedPlayer.apparentAlive"
              class="min-h-[42px] text-xs rounded-xl bg-rose-900/80 hover:bg-rose-800 disabled:opacity-40 disabled:cursor-not-allowed text-rose-100 font-medium cursor-pointer"
              :disabled="store.phase !== 'DAY' || store.executedTodayPlayerId !== null"
              @click="store.executePlayer(selectedPlayer.id); isMobileSheetOpen = false"
            >
              處決
            </button>
            <button
              v-else
              class="min-h-[42px] text-xs rounded-xl bg-emerald-900/80 hover:bg-emerald-800 text-emerald-100 font-medium cursor-pointer"
              @click="store.revivePlayer(selectedPlayer.id)"
            >
              復活
            </button>
          </div>

          <div class="grid grid-cols-2 gap-2 pt-1">
            <button
              v-if="selectedPlayer.apparentAlive"
              class="min-h-[44px] text-xs rounded-xl bg-purple-900/80 hover:bg-purple-800 disabled:opacity-40 text-purple-100 font-semibold cursor-pointer"
              :disabled="store.pendingNightDeaths.some((d) => d.targetPlayerId === selectedPlayer!.id)"
              @click="store.queueNightDeath(selectedPlayer.id, null, null, '惡魔夜間攻擊')"
            >
              {{
                store.pendingNightDeaths.some((d) => d.targetPlayerId === selectedPlayer!.id)
                  ? '已在夜死佇列'
                  : '加入夜死佇列'
              }}
            </button>
            <button
              v-else-if="selectedPlayer.hasGhostVote"
              class="min-h-[44px] text-xs rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
              @click="store.useGhostVote(selectedPlayer.id)"
            >
              使用幽靈票
            </button>
            <button
              class="min-h-[44px] text-xs rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold cursor-pointer"
              :class="!selectedPlayer.apparentAlive && !selectedPlayer.hasGhostVote ? 'col-span-2' : ''"
              @click="inspectPlayerInfoFromSheet"
            >
              查看資訊計算
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Storyteller Guide Modal (Step-by-Step Carousel) -->
    <div
      v-if="isGuideOpen"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4"
      @click.self="isGuideOpen = false"
    >
      <div class="w-full max-w-md rounded-2xl border border-indigo-700/60 bg-slate-900 shadow-2xl overflow-hidden">
        <div class="flex items-center justify-between gap-2 border-b border-slate-800 px-5 py-3.5">
          <div class="flex items-center gap-2">
            <span class="text-sm font-bold text-indigo-300">📖 說書人指南</span>
            <span class="text-xs text-slate-400">{{ guidePage + 1 }} / {{ GUIDE_STEPS.length }}</span>
          </div>
          <button
            class="min-w-[32px] min-h-[32px] rounded-lg bg-slate-800 text-slate-300 flex items-center justify-center cursor-pointer"
            @click="isGuideOpen = false"
          >
            ✕
          </button>
        </div>

        <div class="p-6 text-center space-y-4">
          <div class="w-16 h-16 mx-auto rounded-full bg-indigo-950/80 border border-indigo-700/60 flex items-center justify-center text-4xl">
            {{ GUIDE_STEPS[guidePage]!.icon }}
          </div>
          <h3 class="text-lg font-extrabold text-slate-100">
            {{ GUIDE_STEPS[guidePage]!.title }}
          </h3>
          <p class="text-sm text-slate-300 leading-relaxed min-h-[68px]">
            {{ GUIDE_STEPS[guidePage]!.desc }}
          </p>

          <!-- Page Dots -->
          <div class="flex items-center justify-center gap-1.5 pt-1">
            <button
              v-for="(_, idx) in GUIDE_STEPS"
              :key="idx"
              class="h-2 rounded-full transition-all cursor-pointer"
              :class="idx === guidePage ? 'w-6 bg-indigo-400' : 'w-2 bg-slate-700 hover:bg-slate-600'"
              :aria-label="`第 ${idx + 1} 頁`"
              @click="guidePage = idx"
            />
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2.5 border-t border-slate-800 p-4">
          <button
            class="min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-sm font-medium text-slate-200 cursor-pointer"
            :disabled="guidePage === 0"
            @click="guidePage--"
          >
            ← 上一頁
          </button>
          <button
            v-if="guidePage < GUIDE_STEPS.length - 1"
            class="min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-bold text-white cursor-pointer"
            @click="guidePage++"
          >
            下一頁 →
          </button>
          <button
            v-else
            class="min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-bold text-white cursor-pointer"
            @click="isGuideOpen = false"
          >
            開始帶團
          </button>
        </div>
      </div>
    </div>

    <!-- Spy Read-Only Grimoire Modal -->
    <div
      v-if="isSpyViewOpen"
      class="fixed inset-0 z-50 flex flex-col bg-slate-950 text-slate-100 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <div class="max-w-3xl w-full mx-auto flex-1 min-h-0 flex flex-col gap-3">
        <div class="shrink-0 flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <h3 class="text-lg font-bold text-indigo-300">👁️ 間諜只讀魔典</h3>
            <p class="text-xs text-slate-400">僅供間諜查閱場上角色與標記，所有操作已鎖定</p>
          </div>
          <span class="text-xs px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-300">
            唯讀模式
          </span>
        </div>

        <div class="flex-1 min-h-0 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-2.5 content-start pr-1">
          <div
            v-for="p in store.sortedPlayers"
            :key="p.id"
            class="rounded-xl border p-2.5 space-y-1.5"
            :class="[
              p.alignment === 'GOOD'
                ? 'border-sky-700/60 bg-sky-950/30'
                : 'border-rose-700/70 bg-rose-950/35',
              !p.apparentAlive ? 'opacity-55' : '',
            ]"
          >
            <div class="flex items-center justify-between text-xs">
              <span class="font-mono text-slate-400">#{{ p.seatIndex + 1 }}</span>
              <span
                class="font-semibold"
                :class="p.alignment === 'GOOD' ? 'text-sky-300' : 'text-rose-300'"
              >
                {{ p.alignment === 'GOOD' ? '善良' : '邪惡' }}
                {{ !p.apparentAlive ? '💀' : '' }}
              </span>
            </div>
            <div class="font-bold text-sm text-slate-100 truncate">{{ p.name }}</div>
            <div class="text-xs font-medium text-amber-200">
              {{ roleIcon(displayRoleId(p)) }} {{ roleLabel(displayRoleId(p)) }}
              <span
                v-if="p.trueRole === 'drunk'"
                class="text-amber-300 font-semibold"
              >
                （🍺 酒醉／酒鬼）
              </span>
              <span
                v-else-if="p.perceivedRole && p.perceivedRole !== p.trueRole"
                class="text-purple-300"
              >
                （以為：{{ roleIcon(p.perceivedRole) }} {{ roleLabel(p.perceivedRole) }}）
              </span>
            </div>
            <div v-if="p.tokens.length > 0" class="flex flex-wrap gap-1 pt-0.5">
              <span
                v-for="tok in p.tokens"
                :key="tok.id"
                class="text-[10px] px-1.5 py-0.5 rounded"
                :class="tokenBadgeClass(tok.type)"
              >
                {{ TOKEN_LABELS[tok.type] }}
              </span>
            </div>
          </div>
        </div>

        <button
          class="shrink-0 w-full min-h-[48px] rounded-xl bg-indigo-600 hover:bg-indigo-500 font-bold text-base text-white cursor-pointer"
          @click="isSpyViewOpen = false"
        >
          我看完了，交還給說書人
        </button>
      </div>
    </div>

    <!-- Night Step-by-Step Guided Modal (Hard Control) -->
    <div
      v-if="showNightGuideModal && store.currentNightStep"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-3 sm:p-4"
    >
      <div
        class="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-2xl border border-indigo-500/70 bg-slate-900 shadow-2xl overflow-hidden"
      >
        <!-- Header & Progress -->
        <div class="p-4 sm:p-5 border-b border-slate-800 space-y-2.5 shrink-0">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-semibold uppercase tracking-wider text-indigo-300">
              {{ store.phase === 'FIRST_NIGHT' ? '首夜喚醒引導' : `第 ${store.dayCount} 夜喚醒引導` }}
              · 步驟 {{ store.nightStepIndex + 1 }} / {{ store.nightGuideSteps.length }}
            </span>
            <button
              class="text-xs px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              @click="isNightModalMinimized = true"
            >
              暫時收合（操作魔典）
            </button>
          </div>
          <div class="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              class="h-full bg-indigo-500 transition-all duration-300"
              :style="{
                width: `${((store.nightStepIndex + 1) / Math.max(1, store.nightGuideSteps.length)) * 100}%`,
              }"
            />
          </div>
        </div>

        <!-- Body -->
        <div class="p-4 sm:p-5 space-y-4 overflow-y-auto">
          <div class="flex items-center gap-3">
            <div class="w-12 h-12 rounded-xl bg-indigo-950/80 border border-indigo-700/60 flex items-center justify-center text-3xl shrink-0">
              {{ store.currentNightStep.icon }}
            </div>
            <div class="min-w-0">
              <h3 class="text-xl font-extrabold text-slate-100">
                {{ store.currentNightStep.title }}
              </h3>
              <p v-if="store.currentNightStep.ability" class="text-xs text-slate-400 mt-0.5 leading-relaxed">
                {{ store.currentNightStep.ability }}
              </p>
            </div>
          </div>

          <!-- Storyteller Instruction -->
          <div class="rounded-xl border border-indigo-600/50 bg-indigo-950/40 p-3.5 space-y-1.5">
            <div class="text-xs font-semibold text-indigo-300">
              📋 說書人行動指示：
            </div>
            <p class="text-sm text-indigo-100 leading-relaxed whitespace-pre-line">
              {{ store.currentNightStep.prompt }}
            </p>
          </div>

          <!-- First Night Evil Info: Demon Bluffs -->
          <div
            v-if="store.currentNightStep.kind === 'EVIL_INFO'"
            class="rounded-xl border border-rose-700/50 bg-rose-950/30 p-3.5 space-y-2"
          >
            <div class="text-xs font-semibold text-rose-300">
              🎭 惡魔 3 個偽裝身份（請展示給惡魔）：
            </div>
            <div class="flex flex-wrap gap-2">
              <span
                v-for="bluffId in store.demonBluffs"
                :key="bluffId"
                class="text-xs px-2.5 py-1 rounded-lg bg-slate-950 border border-rose-800/60 text-rose-100 font-semibold"
              >
                {{ roleIcon(bluffId) }} {{ roleLabel(bluffId) }}
              </span>
            </div>
          </div>

          <!-- Spy Grimoire Shortcut -->
          <button
            v-if="store.currentNightStep.roleId === 'spy'"
            class="w-full min-h-[42px] rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-semibold text-white cursor-pointer"
            @click="openSpyGrimoire"
          >
            👁️ 開啟間諜只讀魔典（遞給間諜看）
          </button>

          <!-- Target Players -->
          <div class="space-y-2">
            <div class="text-xs font-semibold text-slate-400">
              本步驟對應玩家：
            </div>
            <div
              v-for="p in store.currentNightStep.players"
              :key="p.id"
              class="rounded-xl border border-slate-800 bg-slate-950/80 p-3 space-y-2"
            >
              <div class="flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="text-sm font-bold text-slate-100">
                      #{{ p.seatIndex + 1 }} {{ p.name }}
                    </span>
                    <span
                      class="text-[11px] px-2 py-0.5 rounded-full font-semibold"
                      :class="
                        p.alignment === 'EVIL'
                          ? 'bg-rose-950 text-rose-300 border border-rose-800/60'
                          : 'bg-sky-950 text-sky-300 border border-sky-800/60'
                      "
                    >
                      {{ roleIcon(displayRoleId(p)) }} {{ displayRoleId(p) ? roleLabel(displayRoleId(p)) : '未知' }}
                      <template v-if="p.trueRole === 'drunk'">
                        · 🍺 酒醉（酒鬼）
                      </template>
                      <template v-else-if="p.perceivedRole && p.perceivedRole !== p.trueRole">
                        （以為是 {{ roleLabel(p.perceivedRole) }}）
                      </template>
                    </span>
                    <span
                      v-if="!p.isAlive"
                      class="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400"
                    >
                      已死亡（通常無須喚醒，除非死亡觸發）
                    </span>
                  </div>
                </div>
                <button
                  class="text-xs px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 shrink-0 cursor-pointer"
                  @click="jumpToPlayerFromNightGuide(p.id)"
                >
                  操作此玩家
                </button>
              </div>

              <div
                v-if="getNightWakeWarning(p, store.currentNightStep.isInfoRole)"
                class="rounded-lg border border-amber-500/70 bg-amber-950/60 px-3 py-2.5 text-xs text-amber-100 space-y-1"
              >
                <div class="font-bold text-amber-300">
                  {{ getNightWakeWarning(p, store.currentNightStep.isInfoRole)!.title }}
                </div>
                <div
                  v-for="reason in getNightWakeWarning(p, store.currentNightStep.isInfoRole)!.reasons"
                  :key="reason"
                  class="text-amber-200/95"
                >
                  • {{ reason }}
                </div>
                <div class="text-amber-100 font-medium pt-0.5">
                  👉 {{ getNightWakeWarning(p, store.currentNightStep.isInfoRole)!.guidance }}
                </div>
              </div>

              <div
                v-if="store.currentNightStep.isInfoRole && p.isAlive && store.currentNightStep.roleId !== 'fortune_teller'"
                class="rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-2 text-xs text-slate-300 space-y-2"
              >
                <div>
                  <span class="font-semibold text-sky-300">💡 資訊提示：</span>
                  {{ store.getPlayerInfo(p.id).summary }}
                </div>
                <div
                  v-if="store.getPlayerInfo(p.id).misregistrationWarnings?.length"
                  class="rounded-lg border border-purple-500/70 bg-purple-950/55 px-2.5 py-2 text-xs text-purple-100 space-y-1"
                >
                  <div class="font-bold text-amber-300">
                    ✨ 認知偏差干擾提醒（Spy / Recluse）：
                  </div>
                  <div
                    v-for="(mw, mIdx) in store.getPlayerInfo(p.id).misregistrationWarnings"
                    :key="mIdx"
                  >
                    {{ mw }}
                  </div>
                </div>
                <div
                  v-if="store.getPlayerInfo(p.id).storytellerNotes.length > 0"
                  class="rounded-lg border border-amber-700/50 bg-amber-950/35 px-2.5 py-1.5 text-[11px] text-amber-200 space-y-0.5"
                >
                  <div
                    v-for="(note, nIdx) in store.getPlayerInfo(p.id).storytellerNotes"
                    :key="nIdx"
                  >
                    • {{ note }}
                  </div>
                </div>
                <div
                  v-if="getNightInfoVisualChips(p).length > 0"
                  class="flex flex-wrap gap-1.5 pt-0.5"
                >
                  <span
                    v-for="(chip, cIdx) in getNightInfoVisualChips(p)"
                    :key="cIdx"
                    class="inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium"
                    :class="
                      chip.tone === 'rose'
                        ? 'border-rose-700/60 bg-rose-950/60 text-rose-200'
                        : chip.tone === 'amber'
                          ? 'border-amber-700/60 bg-amber-950/60 text-amber-200'
                          : chip.tone === 'teal'
                            ? 'border-teal-700/60 bg-teal-950/60 text-teal-200'
                            : chip.tone === 'sky'
                              ? 'border-sky-700/60 bg-sky-950/60 text-sky-200'
                              : 'border-slate-700 bg-slate-950 text-slate-300'
                    "
                  >
                    <span>{{ chip.icon }}</span>
                    <span class="font-bold">{{ chip.label }}</span>
                    <span class="opacity-80">({{ chip.playerLabel }})</span>
                  </span>
                </div>

                <!-- F4 / Info Role: View all players & Record what was shown -->
                <div class="pt-2 border-t border-slate-800 space-y-2">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[11px] font-semibold text-slate-300">
                      📋 全場玩家一覽（點選欲指向／紀錄之玩家）：
                    </span>
                    <span
                      v-if="store.nightInfoRecords[p.id]"
                      class="text-[11px] text-emerald-300 font-semibold"
                    >
                      已紀錄：{{ store.nightInfoRecords[p.id] }}
                    </span>
                  </div>
                  <div class="grid grid-cols-2 gap-1.5">
                    <button
                      v-for="pl in store.sortedPlayers"
                      :key="pl.id"
                      type="button"
                      class="flex items-center justify-between gap-1 rounded-lg border px-2 py-1.5 text-left text-[11px] transition cursor-pointer"
                      :class="
                        nightInfoRecordPlayerIds.includes(pl.id)
                          ? 'border-sky-500 bg-sky-950/60 text-sky-100 ring-1 ring-sky-500/40'
                          : pl.alignment === 'EVIL'
                            ? 'border-rose-900/60 bg-rose-950/25 text-rose-200 hover:border-rose-700'
                            : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600'
                      "
                      @click="toggleNightInfoRecordPlayer(pl.id)"
                    >
                      <span class="flex items-center gap-1 min-w-0">
                        <span class="shrink-0">{{ roleIcon(displayRoleId(pl)) }}</span>
                        <span class="truncate font-medium">
                          #{{ pl.seatIndex + 1 }} {{ pl.name }}
                        </span>
                      </span>
                      <span class="shrink-0 text-[10px] opacity-80">
                        {{ roleLabel(displayRoleId(pl)) }}
                      </span>
                    </button>
                  </div>
                  <div class="flex items-center gap-1.5">
                    <input
                      v-model="nightInfoRecordNote"
                      type="text"
                      placeholder="補充說明（如：告知為洗衣婦／數字 1）"
                      class="flex-1 min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
                    />
                    <button
                      type="button"
                      class="px-2.5 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-600 disabled:opacity-40 text-xs font-semibold text-white shrink-0 cursor-pointer"
                      :disabled="nightInfoRecordPlayerIds.length === 0 && !nightInfoRecordNote.trim()"
                      @click="saveNightInfoRecordForActor(p)"
                    >
                      📝 紀錄
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Lunatic Fake Action Notice -->
          <div
            v-if="currentNightActor?.trueRole === 'lunatic'"
            class="rounded-xl border border-amber-600/60 bg-amber-950/40 p-3.5 text-xs text-amber-200 space-y-1"
          >
            <div class="font-bold text-amber-300">
              🤪 瘋子假惡魔行動（不造成真實死亡）
            </div>
            <p>
              請照常喚醒他睜眼並讓他比劃擊殺對象，但無須加入夜死佇列；完成後直接點「下一步」即可。
            </p>
          </div>

          <!-- Interactive Target Selection for Ability Roles -->
          <div
            v-else-if="currentNightTargetConfig && currentNightActor"
            class="rounded-xl border border-emerald-700/50 bg-slate-950/90 p-3.5 space-y-3"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="text-xs font-semibold text-emerald-300">
                🎯 {{ currentNightTargetConfig.label }}
              </div>
            </div>

            <!-- Monk Poisoned/Drunk Notice + Manual Text Record -->
            <div
              v-if="store.currentNightStep.roleId === 'monk'"
              class="space-y-2"
            >
              <div
                v-if="!isPlayerHealthy(currentNightActor)"
                class="rounded-lg border border-amber-500/70 bg-amber-950/55 px-3 py-2 text-xs text-amber-100 space-y-1"
              >
                <div class="font-bold text-amber-300">
                  ⚠️ 僧侶目前中毒／醉酒，保護無效！
                </div>
                <p>
                  系統已允許直接跳過（不掛保護標記），你可於下方打字紀錄他選擇保護誰後直接點下一步。
                </p>
              </div>
              <div class="flex items-center gap-1.5">
                <input
                  v-model="nightInfoRecordNote"
                  type="text"
                  placeholder="紀錄僧侶選擇保護誰（如：想保 #3 玩家 3，但因中毒無效）"
                  class="flex-1 min-w-0 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  class="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-40 text-xs font-semibold text-white shrink-0 cursor-pointer"
                  :disabled="!nightInfoRecordNote.trim()"
                  @click="saveNightInfoRecordForActor(currentNightActor)"
                >
                  📝 紀錄
                </button>
              </div>
              <div
                v-if="store.nightInfoRecords[currentNightActor.id]"
                class="text-[11px] text-emerald-300 font-semibold"
              >
                已紀錄：{{ store.nightInfoRecords[currentNightActor.id] }}
              </div>
            </div>

            <!-- Selected Targets Display -->
            <div class="rounded-lg border border-slate-800 bg-slate-900/90 px-3 py-2 text-xs">
              <span class="text-slate-400">目前使用效果對象：</span>
              <span
                v-if="currentNightSelectedTargets.length === 0"
                class="text-amber-300 font-medium"
              >
                尚未選擇（請點擊下方玩家）
              </span>
              <span
                v-else
                class="text-emerald-300 font-bold"
              >
                {{
                  currentNightSelectedTargets
                    .map((t) => `${roleIcon(displayRoleId(t))} #${t.seatIndex + 1} ${t.name}（${roleLabel(displayRoleId(t))}）`)
                    .join('、')
                }}
              </span>
            </div>

            <!-- Innkeeper optional drunk toggle for protected targets -->
            <div
              v-if="currentNightTargetConfig.allowDrunkToggle && currentNightSelectedTargets.length > 0"
              class="flex flex-wrap items-center gap-2 text-xs"
            >
              <span class="text-slate-400">指定醉酒對象：</span>
              <button
                v-for="t in currentNightSelectedTargets"
                :key="t.id"
                type="button"
                class="px-2.5 py-1 rounded-lg border transition cursor-pointer"
                :class="
                  t.tokens.some((tok) => tok.type === 'DRUNK')
                    ? 'border-amber-500 bg-amber-950/70 text-amber-200 font-semibold'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                "
                @click="toggleInnkeeperDrunk(t.id)"
              >
                🍺 {{ t.name }} {{ t.tokens.some((tok) => tok.type === 'DRUNK') ? '（已醉酒）' : '' }}
              </button>
            </div>

            <!-- Fortune Teller: Set Red Herring (柱) on First Night Only -->
            <div
              v-if="currentNightTargetConfig.kind === 'FORTUNE_TELLER' && store.phase === 'FIRST_NIGHT'"
              class="rounded-lg border border-rose-700/50 bg-rose-950/25 p-2.5 space-y-2"
            >
              <div class="flex items-center justify-between gap-2 text-xs">
                <span class="font-semibold text-rose-300">
                  🔴 設定占卜師紅鯡魚（柱，僅限善良陣營）：
                </span>
                <span class="text-rose-200 font-bold">
                  {{
                    (() => {
                      const rh = store.players.find((pl) => pl.tokens.some((tok) => tok.type === 'RED_HERRING'));
                      return rh ? `${roleIcon(displayRoleId(rh))} #${rh.seatIndex + 1} ${rh.name}` : '尚未設定';
                    })()
                  }}
                </span>
              </div>
              <div class="grid grid-cols-2 gap-1.5">
                <button
                  v-for="pl in store.sortedPlayers"
                  :key="`rh-${pl.id}`"
                  type="button"
                  :disabled="pl.alignment === 'EVIL'"
                  class="flex items-center justify-between gap-1 rounded-lg border px-2 py-1.5 text-left text-[11px] transition"
                  :class="
                    pl.alignment === 'EVIL'
                      ? 'border-slate-800 bg-slate-950/30 opacity-40 cursor-not-allowed'
                      : pl.tokens.some((tok) => tok.type === 'RED_HERRING')
                        ? 'border-rose-500 bg-rose-950/70 text-rose-100 ring-1 ring-rose-500/50 cursor-pointer'
                        : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600 cursor-pointer'
                  "
                  @click="store.applyToken(pl.id, 'RED_HERRING', null, 'PERMANENT')"
                >
                  <span class="flex items-center gap-1 min-w-0">
                    <span class="shrink-0">{{ roleIcon(displayRoleId(pl)) }}</span>
                    <span class="truncate font-medium">#{{ pl.seatIndex + 1 }} {{ pl.name }}</span>
                  </span>
                  <span
                    v-if="pl.tokens.some((tok) => tok.type === 'RED_HERRING')"
                    class="text-rose-300 font-bold shrink-0"
                  >
                    🔴柱
                  </span>
                </button>
              </div>
            </div>
            <div
              v-else-if="currentNightTargetConfig.kind === 'FORTUNE_TELLER'"
              class="rounded-lg border border-rose-700/40 bg-rose-950/20 px-3 py-2 text-xs flex items-center justify-between gap-2"
            >
              <span class="text-rose-300 font-semibold">🔴 本局紅鯡魚（柱）：</span>
              <span class="text-rose-100 font-bold">
                {{
                  (() => {
                    const rh = store.players.find((pl) => pl.tokens.some((tok) => tok.type === 'RED_HERRING'));
                    return rh ? `${roleIcon(displayRoleId(rh))} #${rh.seatIndex + 1} ${rh.name}（維持首夜設定）` : '未設定';
                  })()
                }}
              </span>
            </div>

            <!-- Fortune Teller Result -->
            <div
              v-if="nightFortuneTellerResult"
              class="rounded-lg border border-sky-700/60 bg-sky-950/40 px-3 py-2 text-xs text-sky-200 space-y-1.5"
            >
              <div>
                🔮 <span class="font-semibold">占卜結果：</span>{{ nightFortuneTellerResult.summary }}
              </div>
              <div
                v-if="nightFortuneTellerResult.misregistrationWarnings?.length"
                class="rounded border border-purple-500/70 bg-purple-950/55 px-2 py-1.5 text-purple-100 space-y-0.5"
              >
                <div class="font-bold text-amber-300">✨ 認知偏差干擾提醒：</div>
                <div v-for="(mw, mIdx) in nightFortuneTellerResult.misregistrationWarnings" :key="mIdx">
                  {{ mw }}
                </div>
              </div>
              <div
                v-if="nightFortuneTellerResult.storytellerNotes.length > 0"
                class="text-[11px] text-amber-200"
              >
                <div v-for="(note, nIdx) in nightFortuneTellerResult.storytellerNotes" :key="nIdx">
                  • {{ note }}
                </div>
              </div>
            </div>

            <!-- Candidate Grid -->
            <div class="grid grid-cols-2 gap-2">
              <button
                v-for="candidate in store.sortedPlayers"
                :key="candidate.id"
                type="button"
                :disabled="
                  (currentNightTargetConfig.excludeSelf && candidate.id === currentNightActor.id) ||
                  (currentNightTargetConfig.aliveOnly && !candidate.apparentAlive)
                "
                class="flex items-center justify-between gap-1.5 rounded-lg border px-2.5 py-2 text-left text-xs transition"
                :class="
                  (currentNightTargetConfig.excludeSelf && candidate.id === currentNightActor.id) ||
                  (currentNightTargetConfig.aliveOnly && !candidate.apparentAlive)
                    ? 'border-slate-800/70 bg-slate-950/30 opacity-40 cursor-not-allowed'
                    : isNightTargetSelected(candidate.id)
                      ? 'border-emerald-500 bg-emerald-950/70 text-emerald-100 ring-1 ring-emerald-500/50 cursor-pointer'
                      : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600 cursor-pointer'
                "
                @click="toggleNightTarget(candidate.id)"
              >
                <span class="flex items-center gap-1.5 min-w-0">
                  <span class="text-base shrink-0">{{ roleIcon(displayRoleId(candidate)) }}</span>
                  <span class="min-w-0">
                    <span class="block truncate font-medium">
                      #{{ candidate.seatIndex + 1 }} {{ candidate.name }}
                    </span>
                    <span class="block truncate text-[10px] text-slate-400">
                      {{ roleLabel(displayRoleId(candidate)) }}{{ candidate.trueRole === 'drunk' ? ' · 🍺酒鬼' : '' }}
                    </span>
                  </span>
                </span>
                <span
                  v-if="currentNightTargetConfig.excludeSelf && candidate.id === currentNightActor.id"
                  class="text-[10px] text-slate-500 shrink-0"
                >
                  自己
                </span>
                <span
                  v-else-if="isNightTargetSelected(candidate.id)"
                  class="text-emerald-400 font-bold shrink-0"
                >
                  ✓
                </span>
                <span
                  v-else-if="!candidate.apparentAlive"
                  class="text-[10px] text-slate-500 shrink-0"
                >
                  已死
                </span>
              </button>
            </div>
          </div>
        </div>

        <!-- Footer Controls -->
        <div class="p-4 sm:p-5 border-t border-slate-800 bg-slate-900/95 space-y-2.5 shrink-0">
          <p
            v-if="nightStepMissingRequirement"
            class="text-xs text-amber-300 text-center font-medium"
          >
            ⚠️ {{ nightStepMissingRequirement }}
          </p>
          <div class="flex items-center gap-2.5">
            <button
              class="min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-sm font-medium text-slate-200 cursor-pointer"
              :disabled="store.nightStepIndex === 0"
              @click="store.prevNightStep()"
            >
              ← 上一步
            </button>
            <button
              v-if="store.nightStepIndex + 1 < store.nightGuideSteps.length"
              class="flex-1 min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-sm font-bold text-white transition cursor-pointer"
              :disabled="nightStepMissingRequirement !== null"
              @click="store.nextNightStep()"
            >
              完成此步驟，下一步 →
            </button>
            <button
              v-else
              class="flex-1 min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-sm font-bold text-white transition cursor-pointer"
              :disabled="nightStepMissingRequirement !== null"
              @click="handleCompleteNightAndAdvance"
            >
              ✅ 完成夜間所有步驟，天亮進入白天
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Day Nomination & Voting Modal -->
    <div
      v-if="isVotingModalOpen"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-3 sm:p-4"
      @click.self="isVotingModalOpen = false"
    >
      <div
        class="w-full max-w-xl max-h-[90dvh] flex flex-col rounded-2xl border border-rose-500/70 bg-slate-900 shadow-2xl overflow-hidden"
      >
        <div class="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div>
            <h3 class="text-lg font-extrabold text-rose-300">
              ✋ 提名與投票計票（第 {{ store.dayCount }} 天）
            </h3>
            <p class="text-xs text-slate-400 mt-0.5">
              目前存活 {{ store.apparentAlivePlayers.length }} 人 · 過半數門檻：<span class="text-amber-300 font-bold">{{ majorityThreshold }} 票</span>
            </p>
          </div>
          <button
            class="text-xs px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            @click="isVotingModalOpen = false"
          >
            關閉
          </button>
        </div>

        <div class="p-4 sm:p-5 space-y-4 overflow-y-auto">
          <!-- On The Block Status Banner -->
          <div
            class="rounded-xl border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
            :class="
              onTheBlockPlayer
                ? 'border-amber-500/70 bg-amber-950/40 text-amber-100'
                : isTieOnBlock
                  ? 'border-purple-500/70 bg-purple-950/40 text-purple-200'
                  : 'border-slate-800 bg-slate-950/70 text-slate-400'
            "
          >
            <span v-if="onTheBlockPlayer" class="font-bold">
              📌 目前最高票待處決：{{ roleIcon(displayRoleId(onTheBlockPlayer)) }} #{{ onTheBlockPlayer.seatIndex + 1 }} {{ onTheBlockPlayer.name }}（{{ onTheBlockVotes }} 票）
            </span>
            <span v-else-if="isTieOnBlock" class="font-bold">
              ⚖️ 目前最高票平票（{{ onTheBlockVotes }} 票），暫無待處決者
            </span>
            <span v-else>
              📌 目前待處決：尚無人過半（過半僅標記為待處決，不會直接死亡）
            </span>
          </div>

          <!-- 1. Nominator & 2. Nominee Dropdowns -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="space-y-1.5">
              <label class="block text-xs font-semibold text-indigo-300">
                1. 誰發起提名（提名者）：
              </label>
              <select
                v-model="votingNominatorId"
                class="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
                @change="checkVirginOnNomination()"
              >
                <option value="" disabled>請選擇發起提名玩家</option>
                <option
                  v-for="p in store.sortedPlayers"
                  :key="`nom-${p.id}`"
                  :value="p.id"
                  :disabled="!p.apparentAlive || nominatedByTodayIds.includes(p.id)"
                >
                  {{ roleIcon(displayRoleId(p)) }} #{{ p.seatIndex + 1 }} {{ p.name }}（{{ roleLabel(displayRoleId(p)) }}{{ p.trueRole === 'drunk' ? '·酒鬼' : '' }}）{{ !p.apparentAlive ? '【已死】' : nominatedByTodayIds.includes(p.id) ? '【今日已提名】' : '' }}
                </option>
              </select>
            </div>

            <div class="space-y-1.5">
              <label class="block text-xs font-semibold text-rose-300">
                2. 誰被提名（處決候選人）：
              </label>
              <select
                v-model="votingNomineeId"
                class="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-rose-500"
                @change="selectVotingNominee(votingNomineeId)"
              >
                <option value="" disabled>請選擇被提名玩家</option>
                <option
                  v-for="p in store.sortedPlayers"
                  :key="`target-${p.id}`"
                  :value="p.id"
                  :disabled="nominatedTargetTodayIds.includes(p.id)"
                >
                  {{ roleIcon(displayRoleId(p)) }} #{{ p.seatIndex + 1 }} {{ p.name }}（{{ roleLabel(displayRoleId(p)) }}{{ p.trueRole === 'drunk' ? '·酒鬼' : '' }}）{{ !p.apparentAlive ? '【已死】' : '' }}{{ nominatedTargetTodayIds.includes(p.id) ? '【今日已被提名】' : '' }}
                </option>
              </select>
            </div>
          </div>

          <div
            v-if="virginNotice"
            class="rounded-xl border border-amber-500/70 bg-amber-950/50 px-3 py-2.5 text-xs text-amber-200 font-medium"
          >
            ⚡ {{ virginNotice }}
          </div>

          <div
            v-if="butlerNotice"
            class="rounded-xl border border-sky-500/70 bg-sky-950/50 px-3 py-2 text-xs text-sky-200 font-medium"
          >
            {{ butlerNotice }}
          </div>

          <!-- 3. Voters Grid -->
          <div class="space-y-2 pt-2 border-t border-slate-800">
            <div class="text-xs font-semibold text-slate-300">
              3. 點選上票（舉手）玩家（過半不會直接死，可繼續多輪比較票數）：
            </div>
            <div class="grid grid-cols-2 gap-2">
              <button
                v-for="voter in store.sortedPlayers"
                :key="voter.id"
                type="button"
                :disabled="(!voter.apparentAlive && !voter.hasGhostVote) || Boolean(getButlerVoteLockReason(voter))"
                :title="getButlerVoteLockReason(voter) ?? undefined"
                class="flex items-center justify-between gap-1.5 rounded-xl border px-2.5 py-2 text-left text-xs transition"
                :class="
                  (!voter.apparentAlive && !voter.hasGhostVote) || Boolean(getButlerVoteLockReason(voter))
                    ? 'border-slate-800 bg-slate-950/30 opacity-45 cursor-not-allowed'
                    : votingVoterIds.includes(voter.id)
                      ? 'border-amber-500 bg-amber-950/70 text-amber-100 ring-1 ring-amber-500/50 cursor-pointer'
                      : 'border-slate-800 bg-slate-950/80 text-slate-300 hover:border-slate-600 cursor-pointer'
                "
                @click="toggleVoter(voter.id)"
              >
                <span class="flex items-center gap-1.5 min-w-0">
                  <span class="text-base shrink-0">{{ roleIcon(displayRoleId(voter)) }}</span>
                  <span class="min-w-0">
                    <span class="block truncate font-semibold">
                      #{{ voter.seatIndex + 1 }} {{ voter.name }}
                    </span>
                    <span class="block truncate text-[10px] text-slate-400">
                      {{ roleLabel(displayRoleId(voter)) }}
                      <template v-if="displayRoleId(voter) === 'butler'">
                        · 🎩主人:{{ getButlerMasterLabel(voter.id) ?? '未設' }}
                      </template>
                    </span>
                  </span>
                </span>
                <span class="shrink-0 text-[10px] font-semibold">
                  <template v-if="!voter.apparentAlive && !voter.hasGhostVote">
                    <span class="text-slate-500">👻已用</span>
                  </template>
                  <template v-else-if="getButlerVoteLockReason(voter)">
                    <span class="text-rose-300">🔒需主人</span>
                  </template>
                  <template v-else-if="votingVoterIds.includes(voter.id)">
                    <span class="text-amber-300">✋ 上票</span>
                  </template>
                  <template v-else-if="voter.trueRole === 'butler' && !isPlayerHealthy(voter)">
                    <span class="text-amber-300">⚠️毒/醉可投</span>
                  </template>
                  <template v-else-if="!voter.apparentAlive">
                    <span class="text-purple-300">👻有票</span>
                  </template>
                </span>
              </button>
            </div>
          </div>

          <!-- Tally Summary -->
          <div
            class="rounded-xl border p-3.5 space-y-2"
            :class="
              isVoteMajority
                ? 'border-emerald-500/70 bg-emerald-950/40'
                : 'border-amber-600/60 bg-amber-950/30'
            "
          >
            <div class="flex items-center justify-between gap-2">
              <span class="text-sm font-extrabold" :class="isVoteMajority ? 'text-emerald-300' : 'text-amber-300'">
                {{
                  isVoteMajority
                    ? `✅ 已過半數（${votingVoterIds.length} / ${majorityThreshold} 票）`
                    : `⏳ 未過半數（${votingVoterIds.length} / ${majorityThreshold} 票，還差 ${Math.max(0, majorityThreshold - votingVoterIds.length)} 票）`
                }}
              </span>
            </div>
            <div class="text-xs text-slate-300">
              <span class="text-slate-400">上票玩家：</span>
              <span v-if="votingVoterPlayers.length === 0" class="text-slate-500">
                尚無玩家上票
              </span>
              <span v-else class="font-medium text-slate-100">
                {{
                  votingVoterPlayers
                    .map((v) => `${roleIcon(v.trueRole)} #${v.seatIndex + 1} ${v.name}`)
                    .join('、')
                }}
              </span>
            </div>
          </div>
        </div>

        <div class="p-4 sm:p-5 border-t border-slate-800 bg-slate-900/95 flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            class="min-h-[44px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs sm:text-sm font-medium text-slate-200 cursor-pointer"
            :disabled="!votingNomineeId"
            @click="finishCurrentNominationRound"
          >
            📌 結束本輪（換下一位提名）
          </button>
          <button
            type="button"
            class="flex-1 min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-xs sm:text-sm font-bold text-white transition cursor-pointer"
            :disabled="!effectiveExecutionTargetId"
            @click="handleExecuteFromVoting"
          >
            ⚖️ 確認處決待處決者（入夜）
          </button>
        </div>
      </div>
    </div>

    <!-- Slayer Daytime Shot Modal -->
    <div
      v-if="isSlayerModalOpen"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-3 sm:p-4"
      @click.self="isSlayerModalOpen = false"
    >
      <div class="w-full max-w-md rounded-2xl border border-amber-500/70 bg-slate-900 p-5 space-y-4 shadow-2xl">
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-lg font-extrabold text-amber-300">
            🏹 獵手白天發動能力（開槍）
          </h3>
          <button
            class="text-xs px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            @click="isSlayerModalOpen = false"
          >
            關閉
          </button>
        </div>

        <div class="space-y-3">
          <div class="space-y-1.5">
            <label class="block text-xs font-semibold text-slate-300">
              1. 誰宣告發動獵手能力（開槍者）：
            </label>
            <select
              v-model="slayerShooterId"
              class="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            >
              <option value="" disabled>請選擇開槍玩家</option>
              <option
                v-for="p in store.sortedPlayers"
                :key="`slayer-${p.id}`"
                :value="p.id"
                :disabled="!p.apparentAlive"
              >
                {{ roleIcon(displayRoleId(p)) }} #{{ p.seatIndex + 1 }} {{ p.name }}（{{ roleLabel(displayRoleId(p)) }}{{ p.trueRole === 'drunk' ? '·酒鬼' : '' }}）{{ p.tokens.some((t) => t.type === 'SLAYER_USED') ? '【已開槍】' : !p.apparentAlive ? '【已死】' : '' }}
              </option>
            </select>
          </div>

          <div class="space-y-1.5">
            <label class="block text-xs font-semibold text-slate-300">
              2. 射擊目標：
            </label>
            <select
              v-model="slayerTargetId"
              class="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            >
              <option value="" disabled>請選擇射擊目標</option>
              <option
                v-for="p in store.sortedPlayers"
                :key="`slayer-t-${p.id}`"
                :value="p.id"
                :disabled="!p.apparentAlive"
              >
                {{ roleIcon(displayRoleId(p)) }} #{{ p.seatIndex + 1 }} {{ p.name }}（{{ roleLabel(displayRoleId(p)) }}{{ p.trueRole === 'drunk' ? '·酒鬼' : '' }}）{{ !p.apparentAlive ? '【已死】' : '' }}
              </option>
            </select>
          </div>
        </div>

        <button
          type="button"
          class="w-full min-h-[44px] rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-40 disabled:cursor-not-allowed text-sm font-bold text-white transition cursor-pointer"
          :disabled="!slayerShooterId || !slayerTargetId"
          @click="handleConfirmSlayerShot"
        >
          🏹 確認開槍（寫入紀錄並結算）
        </button>
      </div>
    </div>

    <!-- Storyteller Announcement Modal (Auto-Popup) -->
    <div
      v-if="store.pendingAnnouncement"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4"
    >
      <div
        class="w-full max-w-md rounded-2xl border border-amber-500/70 bg-slate-900 p-5 sm:p-6 space-y-4 shadow-2xl"
      >
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-lg font-extrabold text-amber-300">
            {{ store.pendingAnnouncement.title }}
          </h3>
          <span class="text-xs px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-700/60">
            需向全體宣讀
          </span>
        </div>

        <!-- Public Script -->
        <div class="rounded-xl border border-amber-600/50 bg-amber-950/40 p-4 space-y-2">
          <div class="text-xs font-semibold uppercase tracking-wider text-amber-400">
            📢 請照以下台詞唸給玩家聽：
          </div>
          <p
            v-for="(line, idx) in store.pendingAnnouncement.publicLines"
            :key="idx"
            class="text-base sm:text-lg font-bold text-amber-100 leading-relaxed"
          >
            {{ line }}
          </p>
        </div>

        <!-- Storyteller Private Details -->
        <div
          v-if="store.pendingAnnouncement.storytellerDetails.length > 0"
          class="rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 space-y-1.5"
        >
          <div class="text-xs font-semibold text-slate-400">
            🔒 說書人內部判定（請勿唸出）：
          </div>
          <p
            v-for="(detail, idx) in store.pendingAnnouncement.storytellerDetails"
            :key="idx"
            class="text-xs text-slate-300 leading-relaxed"
          >
            • {{ detail }}
          </p>
        </div>

        <button
          class="w-full min-h-[46px] rounded-xl bg-amber-600 hover:bg-amber-500 text-sm sm:text-base font-bold text-white transition cursor-pointer"
          @click="store.dismissAnnouncement()"
        >
          我已宣讀，關閉公告
        </button>
      </div>
    </div>

    <!-- Two-Step Confirmation Modal -->
    <div
      v-if="confirmModal"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
      @click.self="confirmModal = null"
    >
      <div class="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-4 shadow-2xl">
        <h3 class="text-lg font-bold text-slate-100">{{ confirmModal.title }}</h3>
        <p class="text-sm text-slate-300 leading-relaxed">{{ confirmModal.message }}</p>
        <div class="grid grid-cols-2 gap-2.5 pt-1">
          <button
            class="min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-medium text-slate-200 cursor-pointer"
            @click="confirmModal = null"
          >
            取消
          </button>
          <button
            class="min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-500 text-sm font-semibold text-white cursor-pointer"
            @click="confirmModal.onConfirm()"
          >
            {{ confirmModal.confirmText }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
