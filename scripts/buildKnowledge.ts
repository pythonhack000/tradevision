// Bundles knowledge/*.md into the JSON the tv-seed edge function loads. Run: npm run knowledge
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { collectCards } from './knowledgeCards.ts'

const SOURCE_DIR = 'knowledge'
const OUTPUT = 'supabase/functions/_shared/ai/knowledge.json'

const files = readdirSync(SOURCE_DIR)
  .filter((name) => name.endsWith('.md'))
  .sort()
  .map((name) => [name, readFileSync(join(SOURCE_DIR, name), 'utf8')] as const)

const cards = collectCards(files)
writeFileSync(OUTPUT, `${JSON.stringify(cards, null, 2)}\n`)
console.info(`${cards.length} cards from ${files.length} files -> ${OUTPUT}`)
