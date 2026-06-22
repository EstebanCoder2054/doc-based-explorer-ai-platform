"use client";

import { useCallback, useState } from "react";
import ReactFlow, {
  Node,
  Edge,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  Handle,
  Position,
  NodeProps,
} from "reactflow";
import "reactflow/dist/style.css";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { streamChat } from "@/lib/api";
import type { RAGTrace } from "shared";
import { Loader2, Play } from "lucide-react";

// ── Custom node types — defined OUTSIDE component to avoid React Flow warning ──

function PipelineNode({ data }: NodeProps) {
  return (
    <div
      className={`rounded-lg border px-4 py-3 min-w-[160px] cursor-pointer transition-all ${
        data.active
          ? "border-primary bg-primary/10 shadow-lg shadow-primary/20"
          : data.done
          ? "border-green-500/50 bg-green-500/5"
          : "border-border bg-card"
      }`}
      onClick={data.onClick}
    >
      <Handle type="target" position={Position.Top} className="!bg-border" />
      <div className="flex items-center gap-2">
        <span className="text-lg">{data.icon}</span>
        <div>
          <p className="text-xs font-medium text-foreground">{data.label}</p>
          {data.sublabel && (
            <p className="text-xs text-muted-foreground">{data.sublabel}</p>
          )}
        </div>
        {data.active && <Loader2 className="h-3 w-3 animate-spin text-primary ml-auto" />}
        {data.done && !data.active && <span className="text-green-400 ml-auto text-xs">✓</span>}
      </div>
      <Handle type="source" position={Position.Bottom} className="!bg-border" />
    </div>
  );
}

const nodeTypes = { pipeline: PipelineNode };

// ── Initial graph layout ─────────────────────────────────────────────────────

function buildNodes(activeStep: string, doneSteps: Set<string>, onSelect: (id: string) => void): Node[] {
  const steps = [
    { id: "question", icon: "❓", label: "Question", sublabel: "User input", y: 0 },
    { id: "embedding", icon: "🔢", label: "Embedding", sublabel: "text-embedding-3-small", y: 100 },
    { id: "retrieval", icon: "🔍", label: "Retriever", sublabel: "pgvector cosine", y: 200 },
    { id: "chunks", icon: "📄", label: "Retrieved Chunks", sublabel: "Top K results", y: 300 },
    { id: "prompt", icon: "📝", label: "Prompt Assembly", sublabel: "Context injection", y: 400 },
    { id: "llm", icon: "🤖", label: "LLM", sublabel: "gpt-4o-mini", y: 500 },
    { id: "response", icon: "💬", label: "Response", sublabel: "Streamed answer", y: 600 },
  ];

  return steps.map((s) => ({
    id: s.id,
    type: "pipeline",
    position: { x: 200, y: s.y },
    data: {
      ...s,
      active: activeStep === s.id,
      done: doneSteps.has(s.id),
      onClick: () => onSelect(s.id),
    },
  }));
}

const EDGES: Edge[] = [
  { id: "e1", source: "question", target: "embedding", animated: false },
  { id: "e2", source: "embedding", target: "retrieval", animated: false },
  { id: "e3", source: "retrieval", target: "chunks", animated: false },
  { id: "e4", source: "chunks", target: "prompt", animated: false },
  { id: "e5", source: "prompt", target: "llm", animated: false },
  { id: "e6", source: "llm", target: "response", animated: false },
];

// ── Main component ────────────────────────────────────────────────────────────

export default function FlowVisualizer() {
  const [question, setQuestion] = useState("What does Quanta do in renewable energy?");
  const [activeStep, setActiveStep] = useState("");
  const [doneSteps, setDoneSteps] = useState<Set<string>>(new Set());
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [trace, setTrace] = useState<RAGTrace | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [answer, setAnswer] = useState("");

  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState(EDGES);

  const refreshNodes = useCallback((active: string, done: Set<string>) => {
    setNodes(buildNodes(active, done, setSelectedNode));
  }, [setNodes]);

  async function runFlow() {
    if (isRunning) return;
    setIsRunning(true);
    setAnswer("");
    setTrace(null);

    const done = new Set<string>();

    const step = (id: string) => {
      setActiveStep(id);
      refreshNodes(id, done);
    };

    const complete = (id: string) => {
      done.add(id);
      refreshNodes("", done);
    };

    try {
      step("question");
      await delay(400);
      complete("question");

      step("embedding");

      for await (const event of streamChat(question)) {
        if (event.type === "retrieval") {
          complete("embedding");
          step("retrieval");
          await delay(300);
          complete("retrieval");
          step("chunks");
          await delay(300);
          complete("chunks");
          step("prompt");
        } else if (event.type === "prompt") {
          complete("prompt");
          step("llm");
          setTrace((prev) => ({ ...prev, prompt: event.data } as any));
        } else if (event.type === "token") {
          setAnswer((prev) => prev + event.data.token);
        } else if (event.type === "done") {
          complete("llm");
          step("response");
          setTrace(event.data.trace);
          await delay(300);
          complete("response");
          setActiveStep("");
        }
      }
    } catch (err: any) {
      console.error(err);
    } finally {
      setIsRunning(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Flow Visualizer</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Watch the RAG pipeline execute step by step. Click any node to inspect its data.
        </p>
      </div>

      {/* Controls */}
      <div className="flex gap-2">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          className="flex-1 bg-card border border-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
          placeholder="Enter a question to trace..."
        />
        <Button onClick={runFlow} disabled={isRunning} className="gap-2">
          {isRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
          {isRunning ? "Running..." : "Run Pipeline"}
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-4 h-[600px]">
        {/* Flow graph */}
        <div className="col-span-2 border border-border rounded-lg overflow-hidden bg-card/30">
          <ReactFlow
            nodes={nodes.length ? nodes : buildNodes("", new Set(), setSelectedNode)}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            nodeTypes={nodeTypes}
            fitView
            proOptions={{ hideAttribution: true }}
          >
            <Background color="#333" gap={20} />
            <Controls />
            <MiniMap nodeColor="#444" maskColor="rgba(0,0,0,0.5)" />
          </ReactFlow>
        </div>

        {/* Inspector panel */}
        <div className="border border-border rounded-lg bg-card overflow-auto p-4 space-y-4">
          <h3 className="text-sm font-medium">Inspector</h3>

          {!trace && !answer && (
            <p className="text-xs text-muted-foreground">
              Run the pipeline to see node details here.
            </p>
          )}

          {answer && (
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Answer</p>
              <p className="text-xs leading-relaxed">{answer}</p>
            </div>
          )}

          {trace && (
            <>
              {trace.embedding && (
                <NodeDetail title="Embedding" icon="🔢">
                  <KV k="Model" v={trace.embedding.model} />
                  <KV k="Dimensions" v={trace.embedding.dimensions} />
                  <KV k="Latency" v={`${trace.embedding.latency_ms}ms`} />
                </NodeDetail>
              )}

              {trace.retrieval && (
                <NodeDetail title="Retrieval" icon="🔍">
                  <KV k="Chunks" v={trace.retrieval.chunks.length} />
                  <KV k="Latency" v={`${trace.retrieval.latency_ms}ms`} />
                  {trace.retrieval.chunks.slice(0, 3).map((c, i) => (
                    <div key={i} className="text-xs text-muted-foreground mt-1">
                      {(c.similarity_score * 100).toFixed(0)}% — {c.document?.title?.replace(" - Quanta Services", "")}
                    </div>
                  ))}
                </NodeDetail>
              )}

              {trace.generation && (
                <NodeDetail title="LLM" icon="🤖">
                  <KV k="Model" v={trace.generation.model} />
                  <KV k="Input tokens" v={trace.generation.input_tokens} />
                  <KV k="Output tokens" v={trace.generation.output_tokens} />
                  <KV k="Latency" v={`${trace.generation.latency_ms}ms`} />
                  <KV k="Cost" v={`$${trace.generation.cost_usd.toFixed(5)}`} />
                </NodeDetail>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function NodeDetail({ title, icon, children }: { title: string; icon: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium flex items-center gap-1">
        <span>{icon}</span> {title}
      </p>
      <div className="pl-4 space-y-0.5">{children}</div>
    </div>
  );
}

function KV({ k, v }: { k: string; v: string | number }) {
  return (
    <div className="flex justify-between text-xs">
      <span className="text-muted-foreground">{k}</span>
      <span className="font-mono">{v}</span>
    </div>
  );
}

function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}
