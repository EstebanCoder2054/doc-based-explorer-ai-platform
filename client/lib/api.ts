import type { RAGTrace, ChunkWithScore } from "shared";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export interface StreamEvent {
  type: "retrieval" | "prompt" | "token" | "done" | "error";
  data: any;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  trace?: RAGTrace;
  query_id?: string;
  chunks?: ChunkWithScore[];
  isStreaming?: boolean;
}

export async function* streamChat(
  question: string,
  topK = 5
): AsyncGenerator<StreamEvent> {
  const response = await fetch(`${API_URL}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, top_k: topK }),
  });

  if (!response.ok || !response.body) {
    throw new Error(`API error: ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    let event = "";
    for (const line of lines) {
      if (line.startsWith("event: ")) {
        event = line.slice(7).trim();
      } else if (line.startsWith("data: ")) {
        try {
          const data = JSON.parse(line.slice(6));
          yield { type: event as StreamEvent["type"], data };
        } catch {
          // skip malformed
        }
        event = "";
      }
    }
  }
}

export async function* streamAgent(question: string): AsyncGenerator<StreamEvent> {
  const response = await fetch(`${API_URL}/agent`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, top_k: 5 }),
  });

  if (!response.ok || !response.body) {
    throw new Error(`API error: ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    let event = "";
    for (const line of lines) {
      if (line.startsWith("event: ")) { event = line.slice(7).trim(); }
      else if (line.startsWith("data: ")) {
        try { yield { type: event as StreamEvent["type"], data: JSON.parse(line.slice(6)) }; } catch {}
        event = "";
      }
    }
  }
}

export async function getSources() {
  const res = await fetch(`${API_URL}/sources`);
  return res.json();
}

export async function getMetrics() {
  const res = await fetch(`${API_URL}/metrics`);
  return res.json();
}

export async function getChunks(queryId?: string) {
  const url = queryId
    ? `${API_URL}/chunks?query_id=${queryId}`
    : `${API_URL}/chunks`;
  const res = await fetch(url);
  return res.json();
}
