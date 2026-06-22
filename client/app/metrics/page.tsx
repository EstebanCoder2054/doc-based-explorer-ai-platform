"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getMetrics, getSources } from "@/lib/api";
import { ExternalLink, Activity, Zap, DollarSign, Clock, Database } from "lucide-react";

interface Metrics {
  total_queries: number;
  avg_latency_ms: number;
  avg_input_tokens: number;
  avg_output_tokens: number;
  total_cost_usd: number;
  top_sources: { title: string; url: string; retrieval_count: number }[];
}

interface Source {
  id: string;
  title: string;
  url: string;
  category: string;
  created_at: string;
}

export default function MetricsPage() {
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [sources, setSources] = useState<Source[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([getMetrics(), getSources()])
      .then(([m, s]) => {
        setMetrics(m);
        setSources(s.sources ?? []);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="text-muted-foreground text-sm pt-8">Loading metrics...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Observability</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Platform metrics — inspired by LangSmith and Langfuse.
        </p>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard
          icon={<Activity className="h-4 w-4 text-blue-400" />}
          label="Total Queries"
          value={metrics?.total_queries ?? 0}
        />
        <KpiCard
          icon={<Clock className="h-4 w-4 text-yellow-400" />}
          label="Avg Latency"
          value={`${metrics?.avg_latency_ms ?? 0}ms`}
        />
        <KpiCard
          icon={<Zap className="h-4 w-4 text-purple-400" />}
          label="Avg Tokens (in/out)"
          value={`${metrics?.avg_input_tokens ?? 0} / ${metrics?.avg_output_tokens ?? 0}`}
        />
        <KpiCard
          icon={<DollarSign className="h-4 w-4 text-green-400" />}
          label="Total Cost"
          value={`$${(metrics?.total_cost_usd ?? 0).toFixed(4)}`}
        />
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        {/* Top sources */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Most Retrieved Sources</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {metrics?.top_sources && metrics.top_sources.length > 0 ? (
              metrics.top_sources.map((s, i) => (
                <div key={s.url} className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs text-muted-foreground w-4 shrink-0">{i + 1}.</span>
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs hover:text-primary truncate flex items-center gap-1"
                    >
                      {s.title.replace(" - Quanta Services", "")}
                      <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                    </a>
                  </div>
                  <Badge variant="outline" className="text-xs font-mono shrink-0">
                    {s.retrieval_count}×
                  </Badge>
                </div>
              ))
            ) : (
              <p className="text-xs text-muted-foreground">No retrieval data yet. Ask some questions first.</p>
            )}
          </CardContent>
        </Card>

        {/* Knowledge base */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <Database className="h-4 w-4" />
              Knowledge Base
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {sources.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Badge variant="outline" className="text-xs shrink-0">{s.category}</Badge>
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs hover:text-primary truncate flex items-center gap-1"
                  >
                    {s.title.replace(" - Quanta Services", "")}
                    <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                  </a>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Langfuse callout */}
      <Card className="border-primary/30 bg-primary/5">
        <CardContent className="pt-4 pb-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">Full traces in Langfuse</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Every query is traced with embeddings, retrieval, and generation spans.
              </p>
            </div>
            <a
              href="https://cloud.langfuse.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-primary hover:underline flex items-center gap-1"
            >
              Open Langfuse <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function KpiCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string | number }) {
  return (
    <Card>
      <CardContent className="pt-4 pb-4">
        <div className="flex items-center gap-2 mb-2">{icon}<span className="text-xs text-muted-foreground">{label}</span></div>
        <p className="text-2xl font-semibold font-mono">{value}</p>
      </CardContent>
    </Card>
  );
}
