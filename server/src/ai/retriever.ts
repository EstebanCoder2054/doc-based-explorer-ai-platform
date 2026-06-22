import { OpenAIEmbeddings } from "@langchain/openai";
import { supabase } from "../db/client";
import type { ChunkWithScore } from "shared";

const embeddings = new OpenAIEmbeddings({
  model: "text-embedding-3-small",
  dimensions: 1536,
});

export interface RetrievalResult {
  chunks: ChunkWithScore[];
  latency_ms: number;
}

export async function retrieve(
  question: string,
  topK = 5,
  similarityThreshold = 0.3
): Promise<RetrievalResult> {
  const start = Date.now();

  // Embed the question using the same model as the chunks
  const [queryVector] = await embeddings.embedDocuments([question]);

  // Call the match_chunks function we created in Supabase
  const { data, error } = await supabase.rpc("match_chunks", {
    query_embedding: queryVector,
    match_count: topK,
    similarity_threshold: similarityThreshold,
  });

  if (error) {
    throw new Error(`Retrieval failed: ${error.message}`);
  }

  const chunks: ChunkWithScore[] = (data ?? []).map((row: any) => ({
    id: row.id,
    document_id: row.document_id,
    chunk_text: row.chunk_text,
    chunk_index: row.chunk_index,
    token_count: row.token_count,
    similarity_score: row.similarity,
    created_at: "",
    document: {
      title: row.title,
      url: row.url,
      category: row.category,
    },
  }));

  return {
    chunks,
    latency_ms: Date.now() - start,
  };
}
