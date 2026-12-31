// Preset provider OpenAI-compatibili: endpoint bloccato lato server sul preset.
export type AiProviderPreset = {
  id: string;
  label: string;
  endpoint: string;
  keyRequired: boolean;
  keyUrl?: string;
  modelSuggestions: string[];
};

export const AI_PROVIDERS: AiProviderPreset[] = [
  {
    id: 'openrouter',
    label: 'OpenRouter',
    endpoint: 'https://openrouter.ai/api/v1',
    keyRequired: true,
    keyUrl: 'https://openrouter.ai/keys',
    modelSuggestions: ['openai/gpt-4o-mini']
  },
  {
    id: 'openai',
    label: 'OpenAI',
    endpoint: 'https://api.openai.com/v1',
    keyRequired: true,
    keyUrl: 'https://platform.openai.com/api-keys',
    modelSuggestions: ['gpt-4o-mini']
  },
  {
    id: 'anthropic',
    label: 'Anthropic (compatibile OpenAI)',
    endpoint: 'https://api.anthropic.com/v1',
    keyRequired: true,
    keyUrl: 'https://console.anthropic.com/settings/keys',
    modelSuggestions: []
  },
  {
    id: 'gemini',
    label: 'Google Gemini (compatibile OpenAI)',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai',
    keyRequired: true,
    keyUrl: 'https://aistudio.google.com/apikey',
    modelSuggestions: ['gemini-2.5-flash']
  },
  {
    id: 'mistral',
    label: 'Mistral',
    endpoint: 'https://api.mistral.ai/v1',
    keyRequired: true,
    keyUrl: 'https://console.mistral.ai/api-keys',
    modelSuggestions: ['mistral-small-latest']
  },
  {
    id: 'groq',
    label: 'Groq',
    endpoint: 'https://api.groq.com/openai/v1',
    keyRequired: true,
    keyUrl: 'https://console.groq.com/keys',
    modelSuggestions: ['llama-3.3-70b-versatile']
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    endpoint: 'https://api.deepseek.com/v1',
    keyRequired: true,
    keyUrl: 'https://platform.deepseek.com/api_keys',
    modelSuggestions: ['deepseek-chat']
  },
  {
    id: 'ollama',
    label: 'Ollama (locale)',
    endpoint: 'http://localhost:11434/v1',
    keyRequired: false,
    modelSuggestions: ['llama3.1']
  },
  {
    id: 'custom',
    label: 'Personalizzato (OpenAI-compatibile)',
    endpoint: '',
    keyRequired: false,
    modelSuggestions: []
  }
];

export function aiProvider(id: string | null | undefined): AiProviderPreset {
  return AI_PROVIDERS.find((p) => p.id === id) ?? AI_PROVIDERS[0];
}
