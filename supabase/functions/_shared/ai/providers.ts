// Free official LLM tiers, all OpenAI-compatible. Checked 2026-11-29 against provider docs and
// open-free-llm-api/awesome-freellm-apis. Model ids drift: each one can be overridden with the
// `<ID>_MODEL` secret without a code change. GitHub Models was retired on 2026-07-30.
//
// trainsOnData: true when the free tier's terms allow using prompts for training, or when we could
// not confirm they don't. Those providers never receive personal records (privacy option "b").

export type ProviderId = 'groq' | 'cerebras' | 'gemini' | 'openrouter' | 'mistral' | 'nvidia' | 'ovh' | 'kilo' | 'pollinations'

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

/** Chain order: providers that don't train on prompts come first. */
export const PROVIDERS: readonly ProviderSpec[] = [
  { id: 'groq', baseUrl: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b', envKey: 'GROQ_API_KEY', modelEnv: 'GROQ_MODEL', trainsOnData: false },
  { id: 'cerebras', baseUrl: 'https://api.cerebras.ai/v1', model: 'gpt-oss-120b', envKey: 'CEREBRAS_API_KEY', modelEnv: 'CEREBRAS_MODEL', trainsOnData: false },
  { id: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-flash-latest', envKey: 'GEMINI_API_KEY', modelEnv: 'GEMINI_MODEL', trainsOnData: true, extraBody: { reasoning_effort: 'low' } },
  { id: 'nvidia', baseUrl: 'https://integrate.api.nvidia.com/v1', model: 'moonshotai/kimi-k2.6', envKey: 'NVIDIA_API_KEY', modelEnv: 'NVIDIA_MODEL', trainsOnData: true },
  { id: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'nvidia/nemotron-3-ultra-550b-a55b:free', envKey: 'OPENROUTER_API_KEY', modelEnv: 'OPENROUTER_MODEL', trainsOnData: true },
  { id: 'mistral', baseUrl: 'https://api.mistral.ai/v1', model: 'mistral-small-latest', envKey: 'MISTRAL_API_KEY', modelEnv: 'MISTRAL_MODEL', trainsOnData: true },
  // Keyless official endpoints, found via 0xzr/freellmpool and probed live on 2026-11-29.
  // Rate limits are per IP, and every call comes from the Supabase IP, so they sit after the keyed ones.
  { id: 'ovh', baseUrl: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1', model: 'gpt-oss-120b', envKey: 'OVH_API_KEY', modelEnv: 'OVH_MODEL', trainsOnData: true, isKeyless: true },
  { id: 'kilo', baseUrl: 'https://api.kilo.ai/api/gateway', model: 'kilo-auto/free', envKey: 'KILO_API_KEY', modelEnv: 'KILO_MODEL', trainsOnData: true, isKeyless: true },
  // Its feed has shown prompts publicly, hence isPublic + private flag.
  { id: 'pollinations', baseUrl: 'https://text.pollinations.ai/openai', model: 'openai', envKey: 'POLLINATIONS_API_KEY', modelEnv: 'POLLINATIONS_MODEL', trainsOnData: true, isKeyless: true, isPublic: true, extraBody: { private: true } },
]
