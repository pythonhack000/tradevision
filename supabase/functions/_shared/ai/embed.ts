// Embeddings from the model built into the Supabase Edge Runtime: free and no external quota.

type EmbedSession = { run: (input: string, options: { mean_pool: boolean; normalize: boolean }) => Promise<number[]> }
declare const Supabase: { ai: { Session: new (model: string) => EmbedSession } }

export const EMBEDDING_DIMS = 384

let session: EmbedSession | null = null

export async function embed(text: string): Promise<number[]> {
  session ??= new Supabase.ai.Session('gte-small')
  const vector = await session.run(text, { mean_pool: true, normalize: true })
  if (!Array.isArray(vector) || vector.length !== EMBEDDING_DIMS) throw new Error(`embedding has ${vector?.length} dims`)
  return vector
}

/** pgvector text literal for a parameter cast to extensions.vector. */
export function toVector(vector: readonly number[]): string {
  return `[${vector.join(',')}]`
}
