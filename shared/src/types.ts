// Core domain types — derived from Zod schemas in schemas.ts

export interface Document {
  id: string;
  title: string;
  url: string;
  category: string;
  content: string;
  created_at: string;
}

export interface Chunk {
  id: string;
  document_id: string;
  chunk_text: string;
  chunk_index: number;
  token_count: number;
  created_at: string;
}

export interface ChunkWithScore extends Chunk {
  similarity_score: number;
  document?: Pick<Document, "title" | "url" | "category">;
}

export interface Query {
  id: string;
  question: string;
  response: string;
  latency_ms: number;
  input_tokens: number;
  output_tokens: number;
  cost_estimate: number;
  created_at: string;
}

// The trace object — this is the heart of the observability layer.
// Every /chat response includes one of these so the UI can power
// the Flow Visualizer, Chunk Explorer, and Prompt Explorer.
export interface RAGTrace {
  embedding: {
    model: string;
    dimensions: number;
    latency_ms: number;
  };
  retrieval: {
    chunks: ChunkWithScore[];
    latency_ms: number;
  };
  prompt: {
    template: string;
    context: string;
    final_prompt: string;
  };
  generation: {
    model: string;
    input_tokens: number;
    output_tokens: number;
    latency_ms: number;
    cost_usd: number;
  };
}

export interface ChatResponse {
  answer: string;
  query_id: string;
  trace: RAGTrace;
}

export interface MetricsResponse {
  total_queries: number;
  avg_latency_ms: number;
  avg_input_tokens: number;
  avg_output_tokens: number;
  total_cost_usd: number;
  top_sources: Array<{ url: string; title: string; retrieval_count: number }>;
}
