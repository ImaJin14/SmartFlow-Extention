/**
 * Utility functions for generating dynamic user prompts
 */

import { getStorage, setStorage } from './storageUtils';

/**
 * Types of prompts
 */
export const PROMPT_TYPES = {
  TAB_GROUP: 'tab_group',
  FOCUS_MODE: 'focus_mode',
  TAB_SUSPENSION: 'tab_suspension',
  PRODUCTIVITY: 'productivity'
};

/**
 * Generates context-aware prompts
 * @param {string} type - Type of prompt
 * @param {Object} context - Context data
 * @returns {Object} Prompt data
 */
export const generatePrompt = async (type, context) => {
  const lastPrompt = await getStorage('lastPrompt');
  const currentTime = Date.now();
  
  // Don't show prompts too frequently
  if (lastPrompt && (currentTime - lastPrompt.time) < 300000) {
    return null;
  }

  let prompt = null;

  switch (type) {
    case PROMPT_TYPES.TAB_GROUP:
      prompt = generateTabGroupPrompt(context);
      break;
    case PROMPT_TYPES.FOCUS_MODE:
      prompt = generateFocusModePrompt(context);
      break;
    case PROMPT_TYPES.TAB_SUSPENSION:
      prompt = generateTabSuspensionPrompt(context);
      break;
    case PROMPT_TYPES.PRODUCTIVITY:
      prompt = generateProductivityPrompt(context);
      break;
  }

  if (prompt) {
    await setStorage('lastPrompt', { type, time: currentTime });
  }

  return prompt;
};

/**
 * Generates tab group suggestions
 * @param {Object} context - Tab context
 * @returns {Object} Prompt data
 */
const generateTabGroupPrompt = (context) => {
  const { similarTabs } = context;
  
  if (similarTabs?.length >= 3) {
    return {
      type: PROMPT_TYPES.TAB_GROUP,
      message: `You have ${similarTabs.length} similar tabs open. Would you like to group them?`,
      action: 'group_tabs',
      data: { tabs: similarTabs }
    };
  }
  
  return null;
};

/**
 * Generates focus mode suggestions
 * @param {Object} context - User activity context
 * @returns {Object} Prompt data
 */
const generateFocusModePrompt = (context) => {
  const { activeTime, tabSwitches } = context;
  
  if (activeTime > 30 && tabSwitches > 10) {
    return {
      type: PROMPT_TYPES.FOCUS_MODE,
      message: "You seem distracted. Enable Focus Mode?",
      action: 'enable_focus_mode',
      data: { duration: 25 }
    };
  }
  
  return null;
};

/**
 * Generates tab suspension suggestions
 * @param {Object} context - Tab usage context
 * @returns {Object} Prompt data
 */
const generateTabSuspensionPrompt = (context) => {
  const { inactiveTabs } = context;
  
  if (inactiveTabs?.length > 5) {
    return {
      type: PROMPT_TYPES.TAB_SUSPENSION,
      message: `You have ${inactiveTabs.length} inactive tabs. Suspend them to save memory?`,
      action: 'suspend_tabs',
      data: { tabs: inactiveTabs }
    };
  }
  
  return null;
};

/**
 * Generates productivity suggestions
 * @param {Object} context - User behavior context
 * @returns {Object} Prompt data
 */
const generateProductivityPrompt = (context) => {
  const { workPattern } = context;
  
  if (workPattern === 'continuous') {
    return {
      type: PROMPT_TYPES.PRODUCTIVITY,
      message: "Time for a break? You've been working for a while.",
      action: 'suggest_break',
      data: { duration: 5 }
    };
  }
  
  return null;
};

export default {
  PROMPT_TYPES,
  generatePrompt
};