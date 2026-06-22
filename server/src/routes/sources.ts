import { Router, Request, Response } from "express";
import { supabase } from "../db/client";

const router = Router();

router.get("/", async (_req: Request, res: Response) => {
  const { data, error } = await supabase
    .from("documents")
    .select("id, title, url, category, created_at")
    .order("category");

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  res.json({ sources: data });
});

export default router;
