export const MODEL_PROVIDERS = ['ChatGPT', 'Gemini', 'Claude', 'DeepSeek'];
export const LEGACY_MODEL_NAME = 'Other / Legacy';
export const MODEL_COLORS = {
  ChatGPT: '#34D399',
  Gemini: '#60A5FA',
  Claude: '#F59E0B',
  DeepSeek: '#F472B6',
  [LEGACY_MODEL_NAME]: '#94A3B8',
};

export function buildSubmittedAnswers(answers) {
  return MODEL_PROVIDERS.flatMap((modelName) => {
    const answer =
      typeof answers[modelName] === 'string' ? answers[modelName].trim() : '';
    return answer ? [{ modelName, answer }] : [];
  });
}

export function normalizeModelName(name) {
  const normalized = name.toLowerCase().replace(/[^a-z0-9]/g, '');

  if (
    normalized.startsWith('chatgpt') ||
    normalized.startsWith('openai') ||
    /^gpt(?:\d|$)/.test(normalized)
  ) {
    return 'ChatGPT';
  }
  if (normalized.startsWith('gemini') || normalized.startsWith('googlegemini')) {
    return 'Gemini';
  }
  if (
    normalized.startsWith('claude') ||
    normalized.startsWith('anthropic')
  ) {
    return 'Claude';
  }
  if (normalized.startsWith('deepseek')) {
    return 'DeepSeek';
  }

  return LEGACY_MODEL_NAME;
}
