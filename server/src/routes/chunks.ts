import { Router, Request, Response } from "express";
import { supabase } from "../db/client";

const router = Router();

// GET /chunks?query_id=xxx — get chunks retrieved for a specific query
// GET /chunks — get latest chunks across all queries
router.get("/", async (req: Request, res: Response) => {
  const { query_id, limit = "10" } = req.query;

  if (query_id) {
    const { data, error } = await supabase
      .from("retrievals")
      .select(`
        similarity_score,
        chunks (
          id, chunk_text, chunk_index, token_count,
          documents ( title, url, category )
        )
      `)
      .eq("query_id", query_id as string)
      .order("similarity_score", { ascending: false });

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }

    res.json({ chunks: data });
    return;
  }

  // Return a sample of all chunks
  const { data, error } = await supabase
    .from("chunks")
    .select(`id, chunk_text, chunk_index, token_count, documents ( title, url, category )`)
    .limit(parseInt(limit as string));

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  res.json({ chunks: data });
});

export default router;
