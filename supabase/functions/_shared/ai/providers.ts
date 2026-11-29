// Free official LLM tiers, all OpenAI-compatible. Checked 2026-11-29 against provider docs and
// open-free-llm-api/awesome-freellm-apis. Model ids drift: each one can be overridden with the
// `<ID>_MODEL` secret without a code change. GitHub Models was retired on 2026-07-30.
//
// trainsOnData: true when the free tier's terms allow using prompts for training, or when we could
// not confirm they don't. Those providers never receive personal records (privacy option "b").

export type ProviderId = 'groq' | 'cerebras' | 'gemini' | 'gemini_lite' | 'openrouter' | 'mistral' | 'nvidia' | 'ovh' | 'kilo' | 'kilo_particle' | 'pollinations'

export type ProviderSpec = {
  id: ProviderId
  baseUrl: string
  model: string
  envKey: string
  modelEnv: string
  trainsOnData: boolean
  /** Provider-specific request fields, e.g. a lower thinking budget so the answer is not empty. */
  extraBody?: Record<string, unknown>
  /** Works without an API key: always available as the last cloud resort. */
  isKeyless?: boolean
  /** Prompts may be shown publicly: never send personal memory, whatever the sharing mode. */
  isPublic?: boolean
}

/**
 * Chain order is by measured speed (2026-11-29): the first answer wins and the next provider starts
 * after a short hedge delay, so slow ones (an overloaded Gemini, a thinking model) never
 * hold the reply. Keyless rate limits are per IP and every call comes from the Supabase IP, so a 429
 * from them is expected and just moves the race on.
 */
export const PROVIDERS: readonly ProviderSpec[] = [
  { id: 'groq', baseUrl: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b', envKey: 'GROQ_API_KEY', modelEnv: 'GROQ_MODEL', trainsOnData: false, extraBody: { reasoning_effort: 'low' } },
  { id: 'cerebras', baseUrl: 'https://api.cerebras.ai/v1', model: 'gpt-oss-120b', envKey: 'CEREBRAS_API_KEY', modelEnv: 'CEREBRAS_MODEL', trainsOnData: false, extraBody: { reasoning_effort: 'low' } },
  // Same key, separate quota, and far less often overloaded than the full Flash.
  { id: 'gemini_lite', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-flash-lite-latest', envKey: 'GEMINI_API_KEY', modelEnv: 'GEMINI_LITE_MODEL', trainsOnData: true, extraBody: { reasoning_effort: 'low' } },
  { id: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-flash-latest', envKey: 'GEMINI_API_KEY', modelEnv: 'GEMINI_MODEL', trainsOnData: true, extraBody: { reasoning_effort: 'low' } },
  // Keyless official endpoints, found via 0xzr/freellmpool and probed live on 2026-11-29.
  // kilo-auto/free routes to slow thinking models; this one with low effort answered in 6-7 s.
  { id: 'kilo', baseUrl: 'https://api.kilo.ai/api/gateway', model: 'baidu/ernie-5.5-flash-preview:free', envKey: 'KILO_API_KEY', modelEnv: 'KILO_MODEL', trainsOnData: true, isKeyless: true, extraBody: { reasoning: { effort: 'low' } } },
  // Same gateway, another upstream model with its own rate limit.
  { id: 'kilo_particle', baseUrl: 'https://api.kilo.ai/api/gateway', model: 'particle-ai/particle-1:free', envKey: 'KILO_PARTICLE_API_KEY', modelEnv: 'KILO_PARTICLE_MODEL', trainsOnData: true, isKeyless: true, extraBody: { reasoning: { effort: 'low' } } },
  { id: 'ovh', baseUrl: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1', model: 'gpt-oss-120b', envKey: 'OVH_API_KEY', modelEnv: 'OVH_MODEL', trainsOnData: true, isKeyless: true, extraBody: { reasoning_effort: 'low' } },
  { id: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'baidu/ernie-5.5-flash-preview:free', envKey: 'OPENROUTER_API_KEY', modelEnv: 'OPENROUTER_MODEL', trainsOnData: true, extraBody: { reasoning: { effort: 'low' } } },
  { id: 'nvidia', baseUrl: 'https://integrate.api.nvidia.com/v1', model: 'moonshotai/kimi-k2.6', envKey: 'NVIDIA_API_KEY', modelEnv: 'NVIDIA_MODEL', trainsOnData: true },
  { id: 'mistral', baseUrl: 'https://api.mistral.ai/v1', model: 'mistral-small-latest', envKey: 'MISTRAL_API_KEY', modelEnv: 'MISTRAL_MODEL', trainsOnData: true },
  // Its feed has shown prompts publicly, hence isPublic + private flag.
  { id: 'pollinations', baseUrl: 'https://text.pollinations.ai/openai', model: 'openai', envKey: 'POLLINATIONS_API_KEY', modelEnv: 'POLLINATIONS_MODEL', trainsOnData: true, isKeyless: true, isPublic: true, extraBody: { private: true } },
]
