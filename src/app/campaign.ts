import { resolveDefaults } from './defaults';
import { MISSIONS as advancedMissions } from '../missions/index';
import { CLASSROOM_MISSIONS } from '../missions/classroom';

export const defaults = resolveDefaults(new URLSearchParams(location.search), __CLASSROOM_DEFAULT__);
export const MISSIONS = defaults.mode === 'classroom' ? CLASSROOM_MISSIONS : advancedMissions;
