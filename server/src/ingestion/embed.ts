import "dotenv/config";
import { OpenAIEmbeddings } from "@langchain/openai";
import { supabase } from "../db/client";

const BATCH_SIZE = 20;
const EMBEDDING_MODEL = "text-embedding-3-small";
const EMBEDDING_DIMENSIONS = 1536;

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function embedWithRetry(
  embeddings: OpenAIEmbeddings,
  texts: string[],
  attempt = 1
): Promise<number[][]> {
  try {
    return await embeddings.embedDocuments(texts);
  } catch (err: any) {
    if (attempt >= 3) throw err;
    const wait = attempt * 2000;
    console.log(`  Rate limit hit — retrying in ${wait / 1000}s...`);
    await sleep(wait);
    return embedWithRetry(embeddings, texts, attempt + 1);
  }
}

async function main() {
  console.log("QIRA Embedder starting...");
  console.log(`Model: ${EMBEDDING_MODEL} (${EMBEDDING_DIMENSIONS} dimensions)\n`);

  const embeddings = new OpenAIEmbeddings({
    model: EMBEDDING_MODEL,
    dimensions: EMBEDDING_DIMENSIONS,
  });

  // Load all chunks that don't have an embedding yet
  const { data: chunks, error } = await supabase
    .from("chunks")
    .select("id, chunk_text, token_count")
    .is("embedding", null)
    .order("chunk_index");

  if (error) {
    console.error("Failed to load chunks:", error.message);
    process.exit(1);
  }

  if (!chunks || chunks.length === 0) {
    console.log("All chunks already embedded.");
    return;
  }

  console.log(`Chunks to embed: ${chunks.length}`);

  const totalTokens = chunks.reduce((sum, c) => sum + c.token_count, 0);
  const costEstimate = (totalTokens / 1_000_000) * 0.02; // $0.02 per 1M tokens
  console.log(`Estimated tokens: ${totalTokens}`);
  console.log(`Estimated cost: $${costEstimate.toFixed(6)}\n`);

  let embedded = 0;

  for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
    const batch = chunks.slice(i, i + BATCH_SIZE);
    const texts = batch.map((c) => c.chunk_text);

    process.stdout.write(`Embedding batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(chunks.length / BATCH_SIZE)} (${batch.length} chunks)...`);

    const vectors = await embedWithRetry(embeddings, texts);

    // Update each chunk with its embedding vector
    for (let j = 0; j < batch.length; j++) {
      const { error: updateError } = await supabase
        .from("chunks")
        .update({ embedding: vectors[j] })
        .eq("id", batch[j].id);

      if (updateError) {
        console.error(`\n  Update error for chunk ${batch[j].id}: ${updateError.message}`);
      }
    }

    embedded += batch.length;
    console.log(` done.`);

    // Small pause between batches to respect rate limits
    if (i + BATCH_SIZE < chunks.length) await sleep(500);
  }

  console.log(`\nEmbedding complete.`);
  console.log(`Chunks embedded: ${embedded}`);

  // Verify
  const { count } = await supabase
    .from("chunks")
    .select("*", { count: "exact", head: true })
    .not("embedding", "is", null);

  console.log(`Verified with embeddings in DB: ${count}`);
}

main().catch(console.error);
