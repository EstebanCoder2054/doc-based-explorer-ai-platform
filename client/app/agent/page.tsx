"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { streamAgent, type StreamEvent } from "@/lib/api";
import { Loader2, Play, GitBranch, CheckCircle, RefreshCw, Search, Sparkles, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { GraphStep } from "shared";

// Extend shared types inline for now
interface AgentStep {
  node: string;
  label: string;
  decision?: string;
  data?: Record<string, unknown>;
  latency_ms: number;
}

interface AgentResult {
  answer: string;
  steps: AgentStep[];
  was_rewritten: boolean;
  rewritten_query?: string;
  chunks: any[];
}

const NODE_CONFIG: Record<string, { icon: React.ReactNode; color: string; description: string }> = {
  retrieve: {
    icon: <Search className="h-4 w-4" />,
    color: "border-blue-500/50 bg-blue-500/10 text-blue-400",
    description: "Searches the vector database for relevant chunks",
  },
  grade: {
    icon: <AlertCircle className="h-4 w-4" />,
    color: "border-yellow-500/50 bg-yellow-500/10 text-yellow-400",
    description: "Evaluates whether retrieved context is relevant",
  },
  rewrite: {
    icon: <RefreshCw className="h-4 w-4" />,
    color: "border-orange-500/50 bg-orange-500/10 text-orange-400",
    description: "Rewrites the query to improve retrieval",
  },
  generate: {
    icon: <Sparkles className="h-4 w-4" />,
    color: "border-green-500/50 bg-green-500/10 text-green-400",
    description: "Generates the final answer using retrieved context",
  },
};

const EXAMPLE_QUESTIONS = [
  "What safety programs does Quanta have?",
  "How does Quanta approach renewable energy projects?",
  "What engineering capabilities does Quanta offer?",
  "Tell me about Quanta's broadband infrastructure work.",
];

export default function AgentPage() {
  const [question, setQuestion] = useState("");
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [activeNode, setActiveNode] = useState<string | null>(null);
  const [result, setResult] = useState<AgentResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runAgent(q?: string) {
    const query = q ?? question.trim();
    if (!query || isRunning) return;
    setQuestion(query);
    setSteps([]);
    setResult(null);
    setError(null);
    setActiveNode("thinking");
    setIsRunning(true);

    try {
      for await (const event of streamAgent(query)) {
        if (event.type === "thinking") {
          setActiveNode("retrieve");
        } else if (event.type === "step") {
          const step = event.data as AgentStep;
          setActiveNode(step.node);
          setSteps((prev) => [...prev, step]);
        } else if (event.type === "done") {
          setResult(event.data);
          setActiveNode(null);
        } else if (event.type === "error") {
          setError(event.data.message);
          setActiveNode(null);
        }
      }
    } catch (err: any) {
      setError(err.message);
      setActiveNode(null);
    } finally {
      setIsRunning(false);
    }
  }

  const hasRewrite = steps.some((s) => s.node === "rewrite");

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 mb-1">
          <GitBranch className="h-5 w-5 text-primary" />
          <h1 className="text-2xl font-semibold">LangGraph Agent</h1>
        </div>
        <p className="text-muted-foreground">
          A stateful RAG workflow with query reflection. The agent grades retrieved chunks
          and rewrites the query if they're not relevant — then retrieves again before answering.
        </p>
      </div>

      {/* Graph diagram (static explanation) */}
      <Card className="border-primary/20 bg-primary/5">
        <CardContent className="pt-4 pb-4">
          <div className="flex items-center gap-2 flex-wrap text-sm font-mono">
            {["Question", "→", "Retrieve", "→", "Grade Chunks", "→ (good) →", "Generate", "→", "Answer"].map((s, i) => (
              <span key={i} className={s.startsWith("→") ? "text-muted-foreground" : "text-foreground"}>{s}</span>
            ))}
            <br />
            <span className="text-muted-foreground w-full mt-1 text-xs">
              ↳ if grade = poor: Rewrite Query → Retrieve again → Generate
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Input */}
      <div className="flex gap-2">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && runAgent()}
          placeholder="Ask a question to trigger the agent pipeline..."
          className="flex-1 bg-card border border-border rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
        />
        <Button onClick={() => runAgent()} disabled={!question.trim() || isRunning} className="gap-2">
          {isRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
          {isRunning ? "Running..." : "Run Agent"}
        </Button>
      </div>

      {/* Suggested questions */}
      {!isRunning && !result && (
        <div className="flex flex-wrap gap-2">
          {EXAMPLE_QUESTIONS.map((q) => (
            <button
              key={q}
              onClick={() => runAgent(q)}
              className="text-sm px-3 py-1.5 rounded-full border border-border hover:border-primary hover:bg-primary/10 transition-colors"
            >
              {q}
            </button>
          ))}
        </div>
      )}

      {error && (
        <Card className="border-destructive/50 bg-destructive/10">
          <CardContent className="pt-4 text-sm text-destructive">{error}</CardContent>
        </Card>
      )}

      {/* Live graph execution */}
      {(steps.length > 0 || isRunning) && (
        <div className="grid md:grid-cols-2 gap-4">
          {/* Step-by-step execution trace */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <GitBranch className="h-4 w-4 text-primary" />
                Graph Execution
                {hasRewrite && (
                  <Badge variant="outline" className="text-xs border-orange-500/50 text-orange-400">
                    Query Rewritten
                  </Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {steps.map((step, i) => {
                  const config = NODE_CONFIG[step.node] ?? NODE_CONFIG.retrieve;
                  return (
                    <div key={i} className="flex gap-3">
                      {/* Connector line */}
                      <div className="flex flex-col items-center">
                        <div className={cn("rounded-full p-1.5 border", config.color)}>
                          {config.icon}
                        </div>
                        {i < steps.length - 1 && (
                          <div className="w-px h-4 bg-border mt-1" />
                        )}
                      </div>
                      {/* Step content */}
                      <div className="flex-1 min-w-0 pb-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium">{step.label}</span>
                          <span className="text-xs text-muted-foreground font-mono shrink-0">
                            {step.latency_ms}ms
                          </span>
                        </div>
                        {step.decision && (
                          <p className="text-sm text-muted-foreground mt-0.5">
                            → {step.decision}
                          </p>
                        )}
                        {step.data && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {Object.entries(step.data).map(([k, v]) => (
                              <span key={k} className="text-xs px-2 py-0.5 rounded-md bg-muted font-mono">
                                {k}: {String(v)}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Active node indicator */}
                {isRunning && activeNode && (
                  <div className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <div className="rounded-full p-1.5 border border-primary/50 bg-primary/10">
                        <Loader2 className="h-4 w-4 text-primary animate-spin" />
                      </div>
                    </div>
                    <div className="flex-1 pt-1">
                      <span className="text-sm text-muted-foreground">
                        {NODE_CONFIG[activeNode]?.description ?? "Processing..."}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Answer panel */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                Agent Answer
              </CardTitle>
            </CardHeader>
            <CardContent>
              {result ? (
                <div className="space-y-4">
                  <p className="text-sm leading-relaxed">{result.answer}</p>

                  {result.was_rewritten && (
                    <div className="rounded-lg border border-orange-500/30 bg-orange-500/5 p-3 text-sm">
                      <p className="text-orange-400 font-medium mb-1">Query was rewritten</p>
                      <p className="text-muted-foreground">{result.rewritten_query}</p>
                    </div>
                  )}

                  {result.chunks.length > 0 && (
                    <div>
                      <p className="text-xs text-muted-foreground font-medium mb-2">Sources used</p>
                      <div className="flex flex-wrap gap-1.5">
                        {result.chunks.slice(0, 4).map((c: any, i: number) => (
                          <span key={i} className="text-xs px-2 py-1 rounded-full border border-border">
                            {c.document?.title?.replace(" - Quanta Services", "") ?? "Source"}{" "}
                            <span className="text-muted-foreground">
                              {(c.similarity_score * 100).toFixed(0)}%
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Summary stats */}
                  <div className="flex gap-3 pt-2 border-t border-border text-xs text-muted-foreground">
                    <span>{result.steps.length} nodes executed</span>
                    <span>{result.steps.reduce((s: number, n: any) => s + n.latency_ms, 0)}ms total</span>
                    {result.was_rewritten && <span className="text-orange-400">1 rewrite</span>}
                  </div>
                </div>
              ) : isRunning ? (
                <div className="flex items-center gap-2 text-muted-foreground text-sm">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Waiting for graph to complete...
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
