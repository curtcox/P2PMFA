/** Limits checkup choices, kept on this device. The steps are LIMIT_STEPS in safety-guides.js. */
import { getSetting, updateSetting } from './store.js';

const SETTING = 'limitsCheckup';

/** { [step id]: { choice, at } } */
export const savedLimits = async () => (await getSetting(SETTING)) || {};
export const saveLimit = (stepId, choice) => updateSetting(SETTING, (saved) => ({ ...saved, [stepId]: { choice, at: Date.now() } }));
