import { ROLE_MAP } from '../data/scripts';
import type { GameState, InfoHelperResult, Player, TokenType } from '../types/game';

export const TOKEN_EFFECTS: Record<TokenType, string> = {
  POISONED: '能力失效，說書人應給予錯誤或任意資訊（若為被動／保護角色，能力同樣失效）。',
  DRUNK: '能力失效且玩家本人不知情，說書人應給予錯誤資訊（被動／保護能力同樣失效）。',
  PROTECTED: '今晚不會被惡魔或一般夜間能力殺死（但無法抵擋刺客的強制擊殺）。',
  MADNESS: '明天白天必須對指定角色保持「瘋狂」表現，若違反則說書人可立即處決該玩家。',
  RED_HERRING: '占卜師查驗到此玩家時會得到「是（點頭）」，即使他是善良陣營。',
  EVIL_TWIN: '雙子互認目標：若善良雙子被處決，邪惡陣營立即獲勝；只要雙子皆存活，善良陣營無法獲勝。',
  BUTLER_MASTER: '此玩家為管家的主人，管家明天只有在主人已投票或同時舉手時才能投票。',
  VIRGIN_USED: '貞潔者的首次被提名能力已觸發並耗盡，後續被提名不再觸發處決。',
  SLAYER_USED: '獵手的一次性開槍能力已使用完畢。',
  GRANDCHILD: '此玩家為祖母的孫子：若惡魔在夜晚殺死他，健康的祖母也會一同死亡。',
  DEVILS_ADVOCATE: '受魔鬼代言人保護：明天白天若被處決，不會死亡。',
  PUKKA_POISONED: '受普卡下毒中，能力失效，並將於下一個夜晚死亡且解除毒效。',
  FOOL_USED: '弄臣的首次免死能力已消耗完畢，下次將正常死亡。',
  MINSTREL_DRUNK: '因吟遊詩人能力影響，目前處於醉酒狀態至下個黃昏。',
  ZOMBUUL_FAKE_DEAD: '殭屍已觸發首次假死（真實仍存活、表面已死亡）；若再次死亡將徹底出局。',
};

export interface InfoHelperOptions {
  /** 占卜師當晚選擇的兩名目標玩家 ID */
  fortuneTellerTargets?: [string, string];
}

function hasToken(player: Player, type: Player['tokens'][number]['type']): boolean {
  return player.tokens.some((t) => t.type === type);
}

function formatPlayerLabel(player: Player): string {
  const roleName = player.trueRole ? ROLE_MAP[player.trueRole].name : '未發牌';
  return `#${player.seatIndex + 1} ${player.name}（${roleName}）`;
}

/**
 * 判斷玩家是否處於「清醒且健康」狀態（非酒鬼/瘋子，且無中毒或醉酒標記）
 */
export function isPlayerHealthy(player: Player): boolean {
  if (player.trueRole === 'drunk' || player.trueRole === 'lunatic') return false;
  if (
    hasToken(player, 'POISONED') ||
    hasToken(player, 'DRUNK') ||
    hasToken(player, 'PUKKA_POISONED') ||
    hasToken(player, 'MINSTREL_DRUNK')
  ) {
    return false;
  }
  return true;
}

/**
 * 判斷玩家是否處於「瘋狂（Madness）」狀態
 */
export function isPlayerMad(player: Player): boolean {
  return hasToken(player, 'MADNESS');
}

/**
 * 防呆資訊計算器（純函式）
 * 支援三大基礎劇本、獨立陣營（alignment）、假死（apparentAlive）與瘋狂狀態檢查
 */
export function calculateRoleInfo(
  state: Pick<GameState, 'activeScript' | 'players' | 'executedTodayPlayerId'>,
  targetPlayerId: string,
  options: InfoHelperOptions = {}
): InfoHelperResult {
  const target = state.players.find((p) => p.id === targetPlayerId);
  if (!target) {
    return {
      isHealthy: false,
      isMad: false,
      warning: '找不到目標玩家',
      roleId: null,
      roleName: '未知',
      summary: '無法計算資訊：玩家不存在。',
      details: [],
      storytellerNotes: [],
    };
  }

  const effectiveRoleId = target.perceivedRole ?? target.trueRole;
  const roleDef = effectiveRoleId ? ROLE_MAP[effectiveRoleId] : null;
  const roleName = roleDef ? roleDef.name : '未分配角色';

  const healthy = isPlayerHealthy(target);
  const mad = isPlayerMad(target);
  const storytellerNotes: string[] = [];

  if (!target.isAlive && target.trueRole !== 'ravenkeeper' && target.trueRole !== 'sage') {
    storytellerNotes.push('注意：該玩家已真實死亡，正常情況下夜間不再獲得資訊。');
  } else if (!target.apparentAlive && target.isAlive) {
    storytellerNotes.push('注意：該玩家目前處於假死狀態（如殭屍）。');
  }

  if (mad) {
    const madToken = target.tokens.find((t) => t.type === 'MADNESS');
    storytellerNotes.push(
      `該玩家處於「瘋狂」狀態${madToken?.note ? `（${madToken.note}）` : ''}：若其白天違反瘋狂條件，說書人可依規則處決之。`
    );
  }

  if (!healthy) {
    const reasons: string[] = [];
    if (target.trueRole === 'drunk') reasons.push('真實身份為「酒鬼」');
    if (target.trueRole === 'lunatic') reasons.push('真實身份為「瘋子」');
    if (hasToken(target, 'POISONED') || hasToken(target, 'PUKKA_POISONED')) {
      reasons.push('身上帶有中毒標記');
    }
    if (hasToken(target, 'DRUNK') || hasToken(target, 'MINSTREL_DRUNK')) {
      reasons.push('身上帶有醉酒標記');
    }
    storytellerNotes.push(`異常原因：${reasons.join('、')}。`);

    return {
      isHealthy: false,
      isMad: mad,
      warning: '該玩家目前中毒/醉酒，請給予錯誤資訊',
      roleId: effectiveRoleId,
      roleName,
      summary: `請給予假資訊（${roleName} 目前處於中毒或醉酒狀態）。`,
      details: [],
      storytellerNotes,
    };
  }

  if (!effectiveRoleId || !roleDef) {
    return {
      isHealthy: true,
      isMad: mad,
      roleId: null,
      roleName: '未分配角色',
      summary: '該玩家尚未分配角色。',
      details: [],
      storytellerNotes,
    };
  }

  // 檢查《夢殞春宵》渦流（Vortox）全局鎮民假資訊規則
  const vortoxInPlay =
    state.activeScript === 'SECTS_AND_VIOLETS' &&
    state.players.some((p) => p.isAlive && p.trueRole === 'vortox');
  if (vortoxInPlay && roleDef.team === 'Townsfolk') {
    storytellerNotes.push(
      '⚠️ 場上有存活的「渦流」，所有鎮民獲得的資訊必須為錯誤！'
    );
  }

  const sortedPlayers = [...state.players].sort((a, b) => a.seatIndex - b.seatIndex);
  const others = sortedPlayers.filter((p) => p.id !== target.id);
  const misregistrationWarnings: string[] = [];
  const spyInPlay = others.find((p) => p.trueRole === 'spy');
  const recluseInPlay = others.find((p) => p.trueRole === 'recluse');

  if (roleDef.defaultAlignment === 'GOOD') {
    if (spyInPlay) {
      misregistrationWarnings.push(
        `🕵️ 場上有間諜（${formatPlayerLabel(spyInPlay)}，${spyInPlay.apparentAlive ? '存活' : '已死亡'}）：間諜可合法被視為善良陣營、鎮民或外來者，並可列入對應選項。`
      );
    }
    if (recluseInPlay) {
      misregistrationWarnings.push(
        `🎭 場上有陌客（${formatPlayerLabel(recluseInPlay)}，${recluseInPlay.apparentAlive ? '存活' : '已死亡'}）：陌客可合法被視為邪惡陣營、爪牙或惡魔。`
      );
    }
  }

  switch (effectiveRoleId) {
    case 'washerwoman': {
      const townsfolk = others.filter(
        (p) => p.trueRole && ROLE_MAP[p.trueRole].team === 'Townsfolk'
      );
      const spy = others.find((p) => p.trueRole === 'spy');
      const decoys = others.filter(
        (p) => p.trueRole && ROLE_MAP[p.trueRole].team !== 'Townsfolk'
      );

      const details = townsfolk.map((p) => `真實鎮民：${formatPlayerLabel(p)}`);
      if (spy) {
        details.push(`間諜可合法視為鎮民：${formatPlayerLabel(spy)}`);
        storytellerNotes.push(
          `場上有間諜（${formatPlayerLabel(spy)}），可將其視為任意鎮民列入兩名指向對象。`
        );
      }
      if (decoys.length > 0) {
        details.push(
          `可搭配的干擾對象（非鎮民）：${decoys.map((d) => `#${d.seatIndex + 1} ${d.name}`).join('、')}`
        );
      }

      return {
        isHealthy: true,
        isMad: mad,
        misregistrationWarnings,
        roleId: effectiveRoleId,
        roleName,
        summary:
          townsfolk.length > 0
            ? `場上共有 ${townsfolk.length} 名其他鎮民可供選擇${spy ? '（含間諜可合法視為鎮民）' : ''}。`
            : spy
              ? '場上無其他真實鎮民，但有間諜可合法視為鎮民。'
              : '場上無其他鎮民（極端配置，僅能指向間諜或干擾項）。',
        details,
        storytellerNotes,
      };
    }

    case 'librarian': {
      const outsiders = others.filter(
        (p) => p.trueRole && ROLE_MAP[p.trueRole].team === 'Outsider'
      );
      const spy = others.find((p) => p.trueRole === 'spy');
      const details = outsiders.map((p) => `真實外來者：${formatPlayerLabel(p)}`);

      if (spy) {
        details.push(`間諜可合法視為外來者：${formatPlayerLabel(spy)}`);
        storytellerNotes.push(
          `場上有間諜（${formatPlayerLabel(spy)}），可將其視為任意外來者。`
        );
      }

      return {
        isHealthy: true,
        isMad: mad,
        misregistrationWarnings,
        roleId: effectiveRoleId,
        roleName,
        summary:
          outsiders.length > 0
            ? `場上有 ${outsiders.length} 名外來者${spy ? '（含間諜可合法視為外來者）' : ''}，可從中擇一搭配另名玩家提示。`
            : spy
              ? '場上無真實外來者，但有間諜：可合法比出「0」，或將間諜視為外來者指向兩名玩家。'
              : '場上沒有外來者，請對圖書管理員比出「0」。',
        details,
        storytellerNotes,
        suggestedValue: outsiders.length === 0 && !spy ? 0 : undefined,
      };
    }

    case 'investigator': {
      const minions = others.filter(
        (p) => p.trueRole && ROLE_MAP[p.trueRole].team === 'Minion'
      );
      const recluse = others.find((p) => p.trueRole === 'recluse');
      const decoys = others.filter(
        (p) => p.trueRole && ROLE_MAP[p.trueRole].team !== 'Minion'
      );

      const details = minions.map((p) => `真實爪牙：${formatPlayerLabel(p)}`);
      if (recluse) {
        details.push(`陌客可合法視為爪牙：${formatPlayerLabel(recluse)}`);
        storytellerNotes.push(
          `場上有陌客（${formatPlayerLabel(recluse)}），可將其視為任意爪牙列入提示。`
        );
      }
      if (decoys.length > 0) {
        details.push(
          `可搭配的干擾對象：${decoys.map((d) => `#${d.seatIndex + 1} ${d.name}`).join('、')}`
        );
      }

      return {
        isHealthy: true,
        isMad: mad,
        misregistrationWarnings,
        roleId: effectiveRoleId,
        roleName,
        summary:
          minions.length > 0
            ? `場上共有 ${minions.length} 名爪牙可供選擇${recluse ? '（含陌客可合法視為爪牙）' : ''}。`
            : recluse
              ? '場上無真實爪牙，但有陌客可合法視為爪牙。'
              : '場上無爪牙（若無陌客則無合法爪牙可指）。',
        details,
        storytellerNotes,
      };
    }

    case 'chef': {
      const n = sortedPlayers.length;
      if (n < 2) {
        return {
          isHealthy: true,
          isMad: mad,
          misregistrationWarnings,
          roleId: effectiveRoleId,
          roleName,
          summary: '玩家人數不足 2 人，無法計算相鄰邪惡對數。',
          details: [],
          storytellerNotes,
          suggestedValue: 0,
        };
      }

      let basePairs = 0;
      const pairDetails: string[] = [];

      for (let i = 0; i < n; i++) {
        const current = sortedPlayers[i]!;
        const next = sortedPlayers[(i + 1) % n]!;

        if (current.alignment === 'EVIL' && next.alignment === 'EVIL') {
          basePairs++;
          pairDetails.push(
            `相鄰邪惡：#${current.seatIndex + 1} ${current.name} & #${next.seatIndex + 1} ${next.name}`
          );
        }

        if (current.trueRole === 'recluse' || next.trueRole === 'recluse') {
          storytellerNotes.push(
            `座位 #${current.seatIndex + 1} 與 #${next.seatIndex + 1} 包含「陌客」，說書人可決定是否將其視為邪惡並影響對數。`
          );
        }
        if (current.trueRole === 'spy' || next.trueRole === 'spy') {
          storytellerNotes.push(
            `座位 #${current.seatIndex + 1} 與 #${next.seatIndex + 1} 包含「間諜」，說書人可決定是否將其視為善良以減少對數。`
          );
        }
      }

      const countPairsWithOverrides = (recluseEvil: boolean, spyGood: boolean): number => {
        let count = 0;
        for (let i = 0; i < n; i++) {
          const a = sortedPlayers[i]!;
          const b = sortedPlayers[(i + 1) % n]!;
          const aEvil =
            a.trueRole === 'recluse'
              ? recluseEvil
              : a.trueRole === 'spy'
                ? !spyGood
                : a.alignment === 'EVIL';
          const bEvil =
            b.trueRole === 'recluse'
              ? recluseEvil
              : b.trueRole === 'spy'
                ? !spyGood
                : b.alignment === 'EVIL';
          if (aEvil && bEvil) count++;
        }
        return count;
      };

      const candidateCounts = [
        countPairsWithOverrides(false, false),
        countPairsWithOverrides(true, false),
        countPairsWithOverrides(false, true),
        countPairsWithOverrides(true, true),
      ];
      const minPairs = Math.min(...candidateCounts);
      const maxPairs = Math.max(...candidateCounts);
      const rangeText =
        minPairs !== maxPairs ? `（合法數值區間：${minPairs} ～ ${maxPairs} 對）` : '';

      return {
        isHealthy: true,
        isMad: mad,
        misregistrationWarnings,
        roleId: effectiveRoleId,
        roleName,
        summary: `依目前陣營計算，場上共有 ${basePairs} 對相鄰邪惡玩家${rangeText}。`,
        details: pairDetails.length > 0 ? pairDetails : ['無相鄰的邪惡玩家。'],
        storytellerNotes,
        suggestedValue: basePairs,
      };
    }

    case 'empath': {
      // 跳過表面死亡（含真實死亡與殭屍假死）的玩家
      const apparentAlivePlayers = sortedPlayers.filter((p) => p.apparentAlive);
      const targetIdx = apparentAlivePlayers.findIndex((p) => p.id === target.id);

      if (targetIdx === -1 || apparentAlivePlayers.length < 2) {
        return {
          isHealthy: true,
          isMad: mad,
          roleId: effectiveRoleId,
          roleName,
          summary: '存活人數不足或共情者已死亡，無法計算鄰座。',
          details: [],
          storytellerNotes,
          suggestedValue: 0,
        };
      }

      const leftNeighbor =
        apparentAlivePlayers[
          (targetIdx - 1 + apparentAlivePlayers.length) % apparentAlivePlayers.length
        ]!;
      const rightNeighbor =
        apparentAlivePlayers[(targetIdx + 1) % apparentAlivePlayers.length]!;

      const neighbors =
        leftNeighbor.id === rightNeighbor.id
          ? [leftNeighbor]
          : [leftNeighbor, rightNeighbor];

      const evilCount = neighbors.filter((p) => p.alignment === 'EVIL').length;
      const details = neighbors.map(
        (p) =>
          `存活鄰座：${formatPlayerLabel(p)}（${p.alignment === 'EVIL' ? '邪惡' : '善良'}）`
      );

      for (const nb of neighbors) {
        if (nb.trueRole === 'recluse') {
          storytellerNotes.push(
            `鄰座 ${nb.name} 為「陌客」，說書人可選擇將其視為邪惡（+1）。`
          );
        }
        if (nb.trueRole === 'spy') {
          storytellerNotes.push(
            `鄰座 ${nb.name} 為「間諜」，說書人可選擇將其視為善良（-1）。`
          );
        }
      }

      const recluseNeighbors = neighbors.filter((p) => p.trueRole === 'recluse').length;
      const spyNeighbors = neighbors.filter((p) => p.trueRole === 'spy').length;
      const minEvil = Math.max(0, evilCount - spyNeighbors);
      const maxEvil = Math.min(neighbors.length, evilCount + recluseNeighbors);
      const empathRangeText =
        minEvil !== maxEvil ? `（合法數值區間：${minEvil} ～ ${maxEvil}）` : '';

      return {
        isHealthy: true,
        isMad: mad,
        misregistrationWarnings,
        roleId: effectiveRoleId,
        roleName,
        summary: `相鄰存活玩家中，邪惡陣營數量為 ${evilCount}${empathRangeText}。`,
        details,
        storytellerNotes,
        suggestedValue: evilCount,
      };
    }

    case 'fortune_teller': {
      const [idA, idB] = options.fortuneTellerTargets ?? [];
      if (!idA || !idB) {
        const redHerring = sortedPlayers.find((p) => hasToken(p, 'RED_HERRING'));
        return {
          isHealthy: true,
          isMad: mad,
          roleId: effectiveRoleId,
          roleName,
          summary: '請先指定占卜師選擇的兩名玩家，即可自動判斷結果。',
          details: redHerring
            ? [`目前紅鯡魚標記位於：${formatPlayerLabel(redHerring)}`]
            : ['提醒：場上尚未設定「紅鯡魚」標記！'],
          storytellerNotes,
        };
      }

      const chosen = [idA, idB]
        .map((id) => sortedPlayers.find((p) => p.id === id))
        .filter((p): p is Player => Boolean(p));

      let detected = false;
      const details: string[] = [];

      for (const p of chosen) {
        const isDemon = p.trueRole !== null && ROLE_MAP[p.trueRole].team === 'Demon';
        const isRedHerring = hasToken(p, 'RED_HERRING');
        if (isDemon || isRedHerring) {
          detected = true;
        }

        const tags: string[] = [];
        if (isDemon) tags.push('惡魔');
        if (isRedHerring) tags.push('紅鯡魚');
        if (p.trueRole === 'recluse') {
          tags.push('陌客');
          storytellerNotes.push(
            `目標 ${p.name} 為「陌客」，說書人可自行決定是否讓其觸發「是（點頭）」。`
          );
        }

        details.push(
          `查驗對象：${formatPlayerLabel(p)}${tags.length > 0 ? ` [${tags.join('、')}]` : ''}`
        );
      }

      const hasRecluseTarget = chosen.some((p) => p.trueRole === 'recluse');

      return {
        isHealthy: true,
        isMad: mad,
        misregistrationWarnings,
        roleId: effectiveRoleId,
        roleName,
        summary: detected
          ? '結果：是（點頭）— 目標含惡魔或紅鯡魚。'
          : hasRecluseTarget
            ? '結果：否（搖頭），或因目標含陌客可合法給「是（點頭）」。'
            : '結果：否（搖頭）。',
        details,
        storytellerNotes,
        suggestedValue: detected,
      };
    }

    case 'undertaker': {
      if (!state.executedTodayPlayerId) {
        return {
          isHealthy: true,
          isMad: mad,
          roleId: effectiveRoleId,
          roleName,
          summary: '今天白天無人被處決，今晚不需喚醒送葬者。',
          details: [],
          storytellerNotes,
        };
      }

      const executed = sortedPlayers.find(
        (p) => p.id === state.executedTodayPlayerId
      );
      if (!executed) {
        return {
          isHealthy: true,
          isMad: mad,
          roleId: effectiveRoleId,
          roleName,
          summary: '找不到今日被處決的玩家資料。',
          details: [],
          storytellerNotes,
        };
      }

      const executedRoleName = executed.trueRole
        ? ROLE_MAP[executed.trueRole].name
        : '未知';

      if (executed.trueRole === 'recluse') {
        storytellerNotes.push(
          '今日處決對象為「陌客」，說書人可選擇展示任意爪牙或惡魔角色。'
        );
      }
      if (executed.trueRole === 'spy') {
        storytellerNotes.push(
          '今日處決對象為「間諜」，說書人可選擇展示任意鎮民或外來者角色。'
        );
      }

      return {
        isHealthy: true,
        isMad: mad,
        misregistrationWarnings,
        roleId: effectiveRoleId,
        roleName,
        summary: `請向送葬者展示今日被處決者的真實角色：「${executedRoleName}」。`,
        details: [`今日被處決：${formatPlayerLabel(executed)}`],
        storytellerNotes,
        suggestedValue: executedRoleName,
      };
    }

    case 'clockmaker': {
      const demons = sortedPlayers.filter(
        (p) => p.trueRole && ROLE_MAP[p.trueRole].team === 'Demon'
      );
      const minions = sortedPlayers.filter(
        (p) => p.trueRole && ROLE_MAP[p.trueRole].team === 'Minion'
      );
      if (demons.length === 0 || minions.length === 0) {
        return {
          isHealthy: true,
          isMad: mad,
          roleId: effectiveRoleId,
          roleName,
          summary: '場上缺少惡魔或爪牙，無法計算鐘錶匠距離。',
          details: [],
          storytellerNotes,
        };
      }

      const n = sortedPlayers.length;
      let minDist = Infinity;
      for (const d of demons) {
        const idxD = sortedPlayers.findIndex((p) => p.id === d.id);
        for (const m of minions) {
          const idxM = sortedPlayers.findIndex((p) => p.id === m.id);
          const diff = Math.abs(idxD - idxM);
          const dist = Math.min(diff, n - diff);
          if (dist < minDist) minDist = dist;
        }
      }

      return {
        isHealthy: true,
        isMad: mad,
        roleId: effectiveRoleId,
        roleName,
        summary: `惡魔與最近爪牙的最短座位距離為 ${minDist} 步。`,
        details: [
          `惡魔：${demons.map((d) => formatPlayerLabel(d)).join('、')}`,
          `爪牙：${minions.map((m) => formatPlayerLabel(m)).join('、')}`,
        ],
        storytellerNotes,
        suggestedValue: minDist,
      };
    }

    case 'oracle': {
      const deadEvil = sortedPlayers.filter(
        (p) => !p.apparentAlive && p.alignment === 'EVIL'
      );
      const deadRecluseCount = sortedPlayers.filter(
        (p) => !p.apparentAlive && p.trueRole === 'recluse'
      ).length;
      const deadSpyCount = sortedPlayers.filter(
        (p) => !p.apparentAlive && p.trueRole === 'spy'
      ).length;
      const minOracle = Math.max(0, deadEvil.length - deadSpyCount);
      const maxOracle = deadEvil.length + deadRecluseCount;
      const oracleRange =
        minOracle !== maxOracle ? `（合法數值區間：${minOracle} ～ ${maxOracle}）` : '';

      return {
        isHealthy: true,
        isMad: mad,
        misregistrationWarnings,
        roleId: effectiveRoleId,
        roleName,
        summary: `目前死亡玩家中，邪惡陣營共有 ${deadEvil.length} 人${oracleRange}。`,
        details: deadEvil.map((p) => `已死亡邪惡：${formatPlayerLabel(p)}`),
        storytellerNotes,
        suggestedValue: deadEvil.length,
      };
    }

    default:
      return {
        isHealthy: true,
        isMad: mad,
        misregistrationWarnings,
        roleId: effectiveRoleId,
        roleName,
        summary: `${roleName}（${roleDef.script}）：請參考說書人指引進行操作。`,
        details: [roleDef.storytellerPrompt],
        storytellerNotes,
      };
  }
}
