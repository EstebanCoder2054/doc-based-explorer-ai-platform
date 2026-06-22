import { Router, Request, Response } from "express";
import { supabase } from "../db/client";

const router = Router();

router.get("/", async (_req: Request, res: Response) => {
  const [queriesResult, topSourcesResult] = await Promise.all([
    supabase
      .from("queries")
      .select("latency_ms, input_tokens, output_tokens, cost_estimate"),
    supabase
      .from("retrievals")
      .select(`
        chunk_id,
        chunks ( document_id, documents ( title, url ) )
      `)
      .limit(500),
  ]);

  if (queriesResult.error) {
    res.status(500).json({ error: queriesResult.error.message });
    return;
  }

  const queries = queriesResult.data ?? [];

  const total_queries = queries.length;
  const avg_latency_ms =
    total_queries > 0
      ? Math.round(queries.reduce((s, q) => s + q.latency_ms, 0) / total_queries)
      : 0;
  const avg_input_tokens =
    total_queries > 0
      ? Math.round(queries.reduce((s, q) => s + q.input_tokens, 0) / total_queries)
      : 0;
  const avg_output_tokens =
    total_queries > 0
      ? Math.round(queries.reduce((s, q) => s + q.output_tokens, 0) / total_queries)
      : 0;
  const total_cost_usd = queries.reduce((s, q) => s + Number(q.cost_estimate), 0);

  // Count retrievals per source document
  const sourceCounts: Record<string, { title: string; url: string; count: number }> = {};
  for (const r of queriesResult.data ?? []) {
    // We calculate top sources from retrievals separately
  }

  const retrievals = queriesResult.error ? [] : (topSourcesResult.data ?? []);
  for (const r of retrievals as any[]) {
    const doc = r?.chunks?.documents;
    if (!doc) continue;
    const key = doc.url;
    if (!sourceCounts[key]) sourceCounts[key] = { title: doc.title, url: doc.url, count: 0 };
    sourceCounts[key].count++;
  }

  const top_sources = Object.values(sourceCounts)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
    .map((s) => ({ title: s.title, url: s.url, retrieval_count: s.count }));

  res.json({
    total_queries,
    avg_latency_ms,
    avg_input_tokens,
    avg_output_tokens,
    total_cost_usd: Number(total_cost_usd.toFixed(6)),
    top_sources,
  });
});

export default router;
