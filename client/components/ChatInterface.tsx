"use client";

import { useState, useRef, useEffect } from "react";
import { Send, Loader2, ExternalLink, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { streamChat, type ChatMessage } from "@/lib/api";
import type { ChunkWithScore } from "shared";
import { cn } from "@/lib/utils";

const SUGGESTED_QUESTIONS = [
  "What does Quanta Services do in electric power?",
  "Tell me about Quanta's renewable energy capabilities.",
  "What is Quanta's approach to safety?",
  "How does Quanta support broadband infrastructure?",
];

export function ChatInterface() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function handleSend(question?: string) {
    const q = question ?? input.trim();
    if (!q || isLoading) return;

    setInput("");
    setIsLoading(true);

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: q,
    };

    const assistantId = crypto.randomUUID();
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      isStreaming: true,
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);

    try {
      let chunks: ChunkWithScore[] = [];

      for await (const event of streamChat(q)) {
        if (event.type === "retrieval") {
          chunks = event.data.chunks;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, chunks } : m
            )
          );
        } else if (event.type === "token") {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, content: m.content + event.data.token }
                : m
            )
          );
        } else if (event.type === "done") {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    isStreaming: false,
                    trace: event.data.trace,
                    query_id: event.data.query_id,
                    chunks: event.data.trace?.retrieval?.chunks ?? chunks,
                  }
                : m
            )
          );
        } else if (event.type === "error") {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, content: `Error: ${event.data.message}`, isStreaming: false }
                : m
            )
          );
        }
      }
    } catch (err: any) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: `Failed to connect to API: ${err.message}`, isStreaming: false }
            : m
        )
      );
    } finally {
      setIsLoading(false);
      inputRef.current?.focus();
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  const isEmpty = messages.length === 0;

  return (
    <div className="flex flex-col h-[calc(100vh-80px)]">
      {/* Messages area */}
      <ScrollArea className="flex-1 pr-2">
        {isEmpty ? (
          <div className="flex flex-col items-center justify-center h-full py-20 gap-6">
            <div className="text-center">
              <div className="flex items-center justify-center gap-2 mb-3">
                <Zap className="h-6 w-6 text-yellow-400" />
                <h2 className="text-xl font-semibold">QIRA Explorer</h2>
              </div>
              <p className="text-muted-foreground text-sm max-w-md">
                Ask anything about Quanta Services — powered by RAG over their public content.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-xl">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  onClick={() => handleSend(q)}
                  className="text-left text-sm p-3 rounded-lg border border-border hover:border-primary hover:bg-accent transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-6 py-4">
            {messages.map((msg) => (
              <MessageRow key={msg.id} message={msg} />
            ))}
            <div ref={bottomRef} />
          </div>
        )}
      </ScrollArea>

      {/* Input area */}
      <div className="pt-4 border-t border-border">
        <div className="flex gap-2 items-end">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about Quanta Services..."
            rows={1}
            className="flex-1 resize-none bg-card border border-border rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary placeholder:text-muted-foreground min-h-[44px] max-h-32"
          />
          <Button
            onClick={() => handleSend()}
            disabled={!input.trim() || isLoading}
            size="icon"
            className="h-11 w-11 shrink-0"
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground mt-2 text-center">
          Answers grounded in Quanta&apos;s public content · Powered by GPT-4o mini + pgvector
        </p>
      </div>
    </div>
  );
}

function MessageRow({ message }: { message: ChatMessage }) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="bg-primary text-primary-foreground rounded-2xl rounded-tr-sm px-4 py-2.5 max-w-[75%] text-sm">
          {message.content}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 max-w-[85%]">
      {/* Answer */}
      <div className="bg-card border border-border rounded-2xl rounded-tl-sm px-4 py-3 text-sm leading-relaxed">
        {message.content || (
          <span className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" />
            Thinking...
          </span>
        )}
        {message.isStreaming && message.content && (
          <span className="inline-block w-0.5 h-4 bg-primary animate-pulse ml-0.5 align-middle" />
        )}
      </div>

      {/* Metrics (shown after streaming is done) */}
      {!message.isStreaming && message.trace && (
        <div className="flex flex-wrap gap-2 text-xs">
          <Badge variant="outline" className="font-mono">
            {message.trace.generation.input_tokens + message.trace.generation.output_tokens} tokens
          </Badge>
          <Badge variant="outline" className="font-mono">
            {message.trace.generation.latency_ms + message.trace.retrieval.latency_ms}ms
          </Badge>
          <Badge variant="outline" className="font-mono text-green-400">
            ${message.trace.generation.cost_usd.toFixed(5)}
          </Badge>
          <Badge variant="outline">
            {message.trace.retrieval.chunks.length} chunks retrieved
          </Badge>
        </div>
      )}

      {/* Source cards */}
      {!message.isStreaming && message.chunks && message.chunks.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground font-medium">Sources</p>
          <div className="flex flex-wrap gap-2">
            {message.chunks.slice(0, 4).map((chunk, i) => (
              <SourceChip key={chunk.id ?? i} chunk={chunk} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function SourceChip({ chunk }: { chunk: ChunkWithScore }) {
  if (!chunk.document) return null;

  return (
    <a
      href={chunk.document.url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border border-border hover:border-primary hover:bg-accent transition-colors"
    >
      <span className={cn("w-1.5 h-1.5 rounded-full", getCategoryColor(chunk.document.category))} />
      <span>{chunk.document.title.replace(" - Quanta Services", "")}</span>
      <span className="text-muted-foreground">{(chunk.similarity_score * 100).toFixed(0)}%</span>
      <ExternalLink className="h-2.5 w-2.5 text-muted-foreground" />
    </a>
  );
}

function getCategoryColor(category: string): string {
  const colors: Record<string, string> = {
    "electric-power": "bg-yellow-400",
    "renewables": "bg-green-400",
    "broadband": "bg-blue-400",
    "engineering": "bg-purple-400",
    "culture": "bg-pink-400",
    "careers": "bg-orange-400",
    "companies": "bg-cyan-400",
    "capabilities": "bg-indigo-400",
    "underground-utility": "bg-amber-400",
  };
  return colors[category] ?? "bg-gray-400";
}
