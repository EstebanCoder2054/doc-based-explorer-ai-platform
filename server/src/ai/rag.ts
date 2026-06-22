import "dotenv/config";
import { ChatOpenAI } from "@langchain/openai";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { Langfuse } from "langfuse";
import { supabase } from "../db/client";
import { retrieve } from "./retriever";
import { RAG_SYSTEM_PROMPT, RAG_PROMPT_TEMPLATE } from "../prompts/rag";
import type { RAGTrace, ChatResponse } from "shared";

const GENERATION_MODEL = "gpt-4o-mini";

// Cost per 1K tokens (gpt-4o-mini pricing)
const INPUT_COST_PER_1K = 0.00015;
const OUTPUT_COST_PER_1K = 0.0006;

const llm = new ChatOpenAI({
  model: GENERATION_MODEL,
  temperature: 0.2,
  streaming: false,
});

const langfuse = new Langfuse({
  secretKey: process.env.LANGFUSE_SECRET_KEY!,
  publicKey: process.env.LANGFUSE_PUBLIC_KEY!,
  baseUrl: process.env.LANGFUSE_BASE_URL ?? "https://cloud.langfuse.com",
});

export async function runRAG(
  question: string,
  topK = 5
): Promise<ChatResponse> {
  const trace = langfuse.trace({ name: "qira-rag", input: { question } });

  // ── Stage 1: Retrieval ──────────────────────────────────────────────────
  const retrievalSpan = trace.span({ name: "retrieval", input: { question, topK } });
  const embeddingStart = Date.now();

  const { chunks, latency_ms: retrievalLatency } = await retrieve(question, topK);

  const embeddingLatency = Date.now() - embeddingStart;
  retrievalSpan.end({ output: { chunk_count: chunks.length } });

  // ── Stage 2: Prompt Assembly ────────────────────────────────────────────
  const context = chunks
    .map((c, i) => `[${i + 1}] ${c.document?.title ?? "Source"} (score: ${(c.similarity_score * 100).toFixed(0)}%):\n${c.chunk_text}`)
    .join("\n\n");

  const finalPrompt = RAG_PROMPT_TEMPLATE
    .replace("{system}", RAG_SYSTEM_PROMPT)
    .replace("{context}", context)
    .replace("{question}", question);

  // ── Stage 3: LLM Generation ─────────────────────────────────────────────
  const generationSpan = trace.span({ name: "generation", input: { prompt_length: finalPrompt.length } });
  const generationStart = Date.now();

  const response = await llm.invoke([
    new SystemMessage(RAG_SYSTEM_PROMPT),
    new HumanMessage(
      `--- RELEVANT CONTEXT ---\n${context}\n--- END CONTEXT ---\n\nQuestion: ${question}\n\nAnswer:`
    ),
  ]);

  const generationLatency = Date.now() - generationStart;
  const answer = response.content as string;

  const inputTokens = response.usage_metadata?.input_tokens ?? 0;
  const outputTokens = response.usage_metadata?.output_tokens ?? 0;
  const costUsd =
    (inputTokens / 1000) * INPUT_COST_PER_1K +
    (outputTokens / 1000) * OUTPUT_COST_PER_1K;

  generationSpan.end({
    output: { answer, input_tokens: inputTokens, output_tokens: outputTokens },
  });

  // ── Stage 4: Persist to Supabase ────────────────────────────────────────
  const totalLatency = embeddingLatency + generationLatency;

  const { data: queryRow, error: queryError } = await supabase
    .from("queries")
    .insert({
      question,
      response: answer,
      latency_ms: totalLatency,
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      cost_estimate: costUsd,
    })
    .select("id")
    .single();

  if (queryError) {
    console.error("Failed to save query:", queryError.message);
  }

  // Save retrievals for observability
  if (queryRow?.id && chunks.length > 0) {
    await supabase.from("retrievals").insert(
      chunks.map((c) => ({
        query_id: queryRow.id,
        chunk_id: c.id,
        similarity_score: c.similarity_score,
      }))
    );
  }

  // ── Stage 5: Build trace object ─────────────────────────────────────────
  const ragTrace: RAGTrace = {
    embedding: {
      model: "text-embedding-3-small",
      dimensions: 1536,
      latency_ms: embeddingLatency,
    },
    retrieval: {
      chunks,
      latency_ms: retrievalLatency,
    },
    prompt: {
      template: RAG_PROMPT_TEMPLATE,
      context,
      final_prompt: finalPrompt,
    },
    generation: {
      model: GENERATION_MODEL,
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      latency_ms: generationLatency,
      cost_usd: costUsd,
    },
  };

  trace.update({ output: { answer, cost_usd: costUsd } });
  await langfuse.flushAsync();

  return {
    answer,
    query_id: queryRow?.id ?? "",
    trace: ragTrace,
  };
}
