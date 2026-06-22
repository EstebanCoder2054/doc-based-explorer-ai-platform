import { Router, Request, Response } from "express";
import { ChatOpenAI } from "@langchain/openai";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { Langfuse } from "langfuse";
import { supabase } from "../db/client";
import { retrieve } from "../ai/retriever";
import { RAG_SYSTEM_PROMPT, RAG_PROMPT_TEMPLATE } from "../prompts/rag";
import { ChatRequestSchema } from "shared";

const router = Router();

const INPUT_COST_PER_1K = 0.00015;
const OUTPUT_COST_PER_1K = 0.0006;

const langfuse = new Langfuse({
  secretKey: process.env.LANGFUSE_SECRET_KEY!,
  publicKey: process.env.LANGFUSE_PUBLIC_KEY!,
  baseUrl: process.env.LANGFUSE_BASE_URL ?? "https://cloud.langfuse.com",
});

router.post("/", async (req: Request, res: Response) => {
  const parsed = ChatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const { question, top_k } = parsed.data;

  // SSE headers
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const send = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const trace = langfuse.trace({ name: "qira-chat", input: { question } });

    // ── Retrieval ────────────────────────────────────────────────────────
    const retrievalStart = Date.now();
    const { chunks } = await retrieve(question, top_k);
    const retrievalLatency = Date.now() - retrievalStart;

    send("retrieval", {
      chunks: chunks.map((c) => ({
        id: c.id,
        chunk_text: c.chunk_text,
        similarity_score: c.similarity_score,
        document: c.document,
      })),
      latency_ms: retrievalLatency,
    });

    // ── Prompt Assembly ──────────────────────────────────────────────────
    const context = chunks
      .map((c, i) => `[${i + 1}] ${c.document?.title ?? "Source"} (score: ${(c.similarity_score * 100).toFixed(0)}%):\n${c.chunk_text}`)
      .join("\n\n");

    const finalPrompt = RAG_PROMPT_TEMPLATE
      .replace("{system}", RAG_SYSTEM_PROMPT)
      .replace("{context}", context)
      .replace("{question}", question);

    send("prompt", {
      template: RAG_PROMPT_TEMPLATE,
      context,
      final_prompt: finalPrompt,
    });

    // ── Streaming Generation ─────────────────────────────────────────────
    const streamingLlm = new ChatOpenAI({
      model: "gpt-4o-mini",
      temperature: 0.2,
      streaming: true,
    });

    const generationStart = Date.now();
    let fullAnswer = "";
    let inputTokens = 0;
    let outputTokens = 0;

    const stream = await streamingLlm.stream([
      new SystemMessage(RAG_SYSTEM_PROMPT),
      new HumanMessage(
        `--- RELEVANT CONTEXT ---\n${context}\n--- END CONTEXT ---\n\nQuestion: ${question}\n\nAnswer:`
      ),
    ]);

    for await (const chunk of stream) {
      const token = chunk.content as string;
      if (token) {
        fullAnswer += token;
        send("token", { token });
      }
      if (chunk.usage_metadata) {
        inputTokens = chunk.usage_metadata.input_tokens ?? 0;
        outputTokens = chunk.usage_metadata.output_tokens ?? 0;
      }
    }

    const generationLatency = Date.now() - generationStart;
    const costUsd =
      (inputTokens / 1000) * INPUT_COST_PER_1K +
      (outputTokens / 1000) * OUTPUT_COST_PER_1K;

    // ── Persist ──────────────────────────────────────────────────────────
    const { data: queryRow } = await supabase
      .from("queries")
      .insert({
        question,
        response: fullAnswer,
        latency_ms: retrievalLatency + generationLatency,
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        cost_estimate: costUsd,
      })
      .select("id")
      .single();

    if (queryRow?.id && chunks.length > 0) {
      await supabase.from("retrievals").insert(
        chunks.map((c) => ({
          query_id: queryRow.id,
          chunk_id: c.id,
          similarity_score: c.similarity_score,
        }))
      );
    }

    trace.update({ output: { answer: fullAnswer, cost_usd: costUsd } });
    await langfuse.flushAsync();

    // ── Final event with full trace ───────────────────────────────────────
    send("done", {
      query_id: queryRow?.id ?? "",
      trace: {
        embedding: { model: "text-embedding-3-small", dimensions: 1536, latency_ms: retrievalLatency },
        retrieval: { chunks, latency_ms: retrievalLatency },
        prompt: { template: RAG_PROMPT_TEMPLATE, context, final_prompt: finalPrompt },
        generation: {
          model: "gpt-4o-mini",
          input_tokens: inputTokens,
          output_tokens: outputTokens,
          latency_ms: generationLatency,
          cost_usd: costUsd,
        },
      },
    });

    res.end();
  } catch (err: any) {
    send("error", { message: err.message });
    res.end();
  }
});

export default router;
