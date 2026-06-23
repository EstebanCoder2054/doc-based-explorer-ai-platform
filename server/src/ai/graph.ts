import "dotenv/config";
import { StateGraph, END, START, Annotation } from "@langchain/langgraph";
import { ChatOpenAI } from "@langchain/openai";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { retrieve } from "./retriever";
import { RAG_SYSTEM_PROMPT } from "../prompts/rag";
import { supabase } from "../db/client";
import type { ChunkWithScore } from "shared";

// ── Graph State ──────────────────────────────────────────────────────────────
// Every field here is readable by every node. This is what makes LangGraph
// different from a plain chain — state flows through the entire graph.

const GraphState = Annotation.Root({
  // Input
  original_question: Annotation<string>({ reducer: (_, v) => v }),
  // Current query (may be rewritten)
  current_query: Annotation<string>({ reducer: (_, v) => v }),
  // Retrieved chunks
  chunks: Annotation<ChunkWithScore[]>({ reducer: (_, v) => v }),
  // Grade: "good" | "poor"
  grade: Annotation<"good" | "poor">({ reducer: (_, v) => v }),
  // Final answer
  answer: Annotation<string>({ reducer: (_, v) => v }),
  // Step log — what the graph did, in order. Critical for UI visualization.
  steps: Annotation<GraphStep[]>({ reducer: (a, b) => [...a, ...b], default: () => [] }),
  // How many times we've rewritten (cap at 1 to avoid loops)
  rewrite_count: Annotation<number>({ reducer: (_, v) => v, default: () => 0 }),
});

export type GraphStateType = typeof GraphState.State;

export interface GraphStep {
  node: string;
  label: string;
  decision?: string;
  data?: Record<string, unknown>;
  latency_ms: number;
}

// ── LLM instances ────────────────────────────────────────────────────────────

const llm = new ChatOpenAI({ model: "gpt-4o-mini", temperature: 0 });
const gradingLlm = new ChatOpenAI({ model: "gpt-4o-mini", temperature: 0 });

// ── Node: retrieve ───────────────────────────────────────────────────────────

async function nodeRetrieve(state: GraphStateType): Promise<Partial<GraphStateType>> {
  const start = Date.now();
  const { chunks } = await retrieve(state.current_query, 5);
  const latency = Date.now() - start;

  return {
    chunks,
    steps: [{
      node: "retrieve",
      label: "Vector Retrieval",
      data: {
        query: state.current_query,
        chunks_found: chunks.length,
        top_score: chunks[0] ? (chunks[0].similarity_score * 100).toFixed(1) + "%" : "n/a",
      },
      latency_ms: latency,
    }],
  };
}

// ── Node: grade_chunks ────────────────────────────────────────────────────────
// Ask the LLM: "are these chunks relevant to the question?"
// This is the DECISION node — it determines whether we loop or proceed.

async function nodeGradeChunks(state: GraphStateType): Promise<Partial<GraphStateType>> {
  const start = Date.now();

  const avgScore =
    state.chunks.length > 0
      ? state.chunks.reduce((s, c) => s + c.similarity_score, 0) / state.chunks.length
      : 0;

  // Fast heuristic: if avg similarity < 0.45, skip LLM grading and mark poor
  if (avgScore < 0.45 || state.chunks.length === 0) {
    const latency = Date.now() - start;
    return {
      grade: "poor",
      steps: [{
        node: "grade",
        label: "Relevance Grader",
        decision: "poor — low similarity scores, will rewrite query",
        data: { avg_similarity: (avgScore * 100).toFixed(1) + "%", method: "heuristic" },
        latency_ms: latency,
      }],
    };
  }

  // LLM-based grading for borderline cases
  const context = state.chunks.slice(0, 3).map((c) => c.chunk_text).join("\n\n");
  const response = await gradingLlm.invoke([
    new SystemMessage(
      "You are a relevance grader. Given a question and retrieved context, respond with ONLY 'good' or 'poor'.\n" +
      "'good' = the context contains relevant information to answer the question.\n" +
      "'poor' = the context is off-topic or insufficient."
    ),
    new HumanMessage(`Question: ${state.original_question}\n\nContext:\n${context}`),
  ]);

  const grade = (response.content as string).toLowerCase().includes("good") ? "good" : "poor";
  const latency = Date.now() - start;

  return {
    grade,
    steps: [{
      node: "grade",
      label: "Relevance Grader",
      decision: grade === "good"
        ? `good — context is relevant (avg ${(avgScore * 100).toFixed(0)}% similarity)`
        : `poor — context not relevant enough, will rewrite query`,
      data: { avg_similarity: (avgScore * 100).toFixed(1) + "%", method: "llm", grade },
      latency_ms: latency,
    }],
  };
}

// ── Node: rewrite_query ───────────────────────────────────────────────────────
// If grader said "poor", rewrite the query to improve retrieval

async function nodeRewriteQuery(state: GraphStateType): Promise<Partial<GraphStateType>> {
  const start = Date.now();

  const response = await llm.invoke([
    new SystemMessage(
      "You are a query optimizer for a RAG system about Quanta Services. " +
      "Rewrite the given question to improve vector search retrieval. " +
      "Make it more specific and use terminology likely found in infrastructure/utility company content. " +
      "Respond with ONLY the rewritten question, nothing else."
    ),
    new HumanMessage(`Original question: ${state.original_question}`),
  ]);

  const rewrittenQuery = (response.content as string).trim();
  const latency = Date.now() - start;

  return {
    current_query: rewrittenQuery,
    rewrite_count: state.rewrite_count + 1,
    steps: [{
      node: "rewrite",
      label: "Query Rewriter",
      decision: `rewrote query for better retrieval`,
      data: {
        original: state.original_question,
        rewritten: rewrittenQuery,
      },
      latency_ms: latency,
    }],
  };
}

// ── Node: generate ────────────────────────────────────────────────────────────

async function nodeGenerate(state: GraphStateType): Promise<Partial<GraphStateType>> {
  const start = Date.now();

  const context = state.chunks
    .map((c, i) => `[${i + 1}] ${c.document?.title ?? "Source"} (${(c.similarity_score * 100).toFixed(0)}% match):\n${c.chunk_text}`)
    .join("\n\n");

  const response = await llm.invoke([
    new SystemMessage(RAG_SYSTEM_PROMPT),
    new HumanMessage(
      `--- RELEVANT CONTEXT ---\n${context}\n--- END CONTEXT ---\n\nQuestion: ${state.original_question}\n\nAnswer:`
    ),
  ]);

  const answer = response.content as string;
  const latency = Date.now() - start;

  return {
    answer,
    steps: [{
      node: "generate",
      label: "Answer Generation",
      decision: "generated answer from retrieved context",
      data: {
        context_chunks: state.chunks.length,
        query_used: state.current_query,
        was_rewritten: state.rewrite_count > 0,
      },
      latency_ms: latency,
    }],
  };
}

// ── Conditional edge ──────────────────────────────────────────────────────────
// This is the core of LangGraph: a function that decides which node to go to next.

function routeAfterGrading(state: GraphStateType): "rewrite_query" | "generate" {
  if (state.grade === "poor" && state.rewrite_count < 1) {
    return "rewrite_query";
  }
  return "generate";
}

// ── Build the graph ───────────────────────────────────────────────────────────

const workflow = new StateGraph(GraphState)
  .addNode("retrieve", nodeRetrieve)
  .addNode("grade_chunks", nodeGradeChunks)
  .addNode("rewrite_query", nodeRewriteQuery)
  .addNode("generate", nodeGenerate)
  .addEdge(START, "retrieve")
  .addEdge("retrieve", "grade_chunks")
  .addConditionalEdges("grade_chunks", routeAfterGrading, {
    rewrite_query: "rewrite_query",
    generate: "generate",
  })
  .addEdge("rewrite_query", "retrieve")   // loop back for a second retrieval
  .addEdge("generate", END);

export const ragGraph = workflow.compile();

// ── Public runner ─────────────────────────────────────────────────────────────

export interface GraphRunResult {
  answer: string;
  steps: GraphStep[];
  chunks: ChunkWithScore[];
  was_rewritten: boolean;
  rewritten_query?: string;
}

export async function runGraph(question: string): Promise<GraphRunResult> {
  const result = await ragGraph.invoke({
    original_question: question,
    current_query: question,
  });

  return {
    answer: result.answer,
    steps: result.steps,
    chunks: result.chunks,
    was_rewritten: result.rewrite_count > 0,
    rewritten_query: result.rewrite_count > 0 ? result.current_query : undefined,
  };
}
