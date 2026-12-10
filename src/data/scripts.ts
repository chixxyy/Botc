import type { RoleDefinition, RoleId, ScriptId, ScriptMetadata } from '../types/game';
import { BAD_MOON_RISING_ROLES } from './badMoonRising';
import { SECTS_AND_VIOLETS_ROLES } from './sectsAndViolets';
import { TROUBLE_BREWING_ROLES } from './troubleBrewing';

export const SCRIPT_MAP: Record<ScriptId, ScriptMetadata> = {
  TROUBLE_BREWING: {
    id: 'TROUBLE_BREWING',
    name: '暗流湧動',
    englishName: 'Trouble Brewing',
    description: '最適合新手與標準局的經典劇本，包含 22 名角色。',
    roles: TROUBLE_BREWING_ROLES,
  },
  SECTS_AND_VIOLETS: {
    id: 'SECTS_AND_VIOLETS',
    name: '夢殞春宵',
    englishName: 'Sects & Violets',
    description: '高資訊量、瘋狂（Madness）與角色變形機制，包含 25 名角色。',
    roles: SECTS_AND_VIOLETS_ROLES,
  },
  BAD_MOON_RISING: {
    id: 'BAD_MOON_RISING',
    name: '黯月初升',
    englishName: 'Bad Moon Rising',
    description: '高死亡率、免死保護與多死復活機制，包含 25 名角色。',
    roles: BAD_MOON_RISING_ROLES,
  },
};

export const ALL_ROLES: RoleDefinition[] = [
  ...TROUBLE_BREWING_ROLES,
  ...SECTS_AND_VIOLETS_ROLES,
  ...BAD_MOON_RISING_ROLES,
];

export const ROLE_MAP: Record<RoleId, RoleDefinition> = ALL_ROLES.reduce(
  (acc, role) => {
    acc[role.id] = role;
    return acc;
  },
  {} as Record<RoleId, RoleDefinition>
);

export function getFirstNightRoles(scriptId: ScriptId): RoleDefinition[] {
  return SCRIPT_MAP[scriptId].roles
    .filter((r): r is RoleDefinition & { firstNightOrder: number } => r.firstNightOrder !== null)
    .sort((a, b) => a.firstNightOrder - b.firstNightOrder);
}

export function getOtherNightRoles(scriptId: ScriptId): RoleDefinition[] {
  return SCRIPT_MAP[scriptId].roles
    .filter((r): r is RoleDefinition & { otherNightOrder: number } => r.otherNightOrder !== null)
    .sort((a, b) => a.otherNightOrder - b.otherNightOrder);
}

/** 依玩家人數決定標準陣營人數分配（未含男爵修正） */
export const PLAYER_COUNT_SETUP: Record<
  number,
  { Townsfolk: number; Outsider: number; Minion: number; Demon: number }
> = {
  5: { Townsfolk: 3, Outsider: 0, Minion: 1, Demon: 1 },
  6: { Townsfolk: 3, Outsider: 1, Minion: 1, Demon: 1 },
  7: { Townsfolk: 5, Outsider: 0, Minion: 1, Demon: 1 },
  8: { Townsfolk: 5, Outsider: 1, Minion: 1, Demon: 1 },
  9: { Townsfolk: 5, Outsider: 2, Minion: 1, Demon: 1 },
  10: { Townsfolk: 7, Outsider: 0, Minion: 2, Demon: 1 },
  11: { Townsfolk: 7, Outsider: 1, Minion: 2, Demon: 1 },
  12: { Townsfolk: 7, Outsider: 2, Minion: 2, Demon: 1 },
  13: { Townsfolk: 9, Outsider: 0, Minion: 3, Demon: 1 },
  14: { Townsfolk: 9, Outsider: 1, Minion: 3, Demon: 1 },
  15: { Townsfolk: 9, Outsider: 2, Minion: 3, Demon: 1 },
};
