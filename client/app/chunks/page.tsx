"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ExternalLink, Search } from "lucide-react";
import { getChunks } from "@/lib/api";

interface ChunkRow {
  id: string;
  chunk_text: string;
  chunk_index: number;
  token_count: number;
  similarity_score?: number;
  documents?: { title: string; url: string; category: string };
}

const CATEGORY_COLORS: Record<string, string> = {
  "electric-power": "bg-yellow-400/20 text-yellow-400 border-yellow-400/30",
  "renewables": "bg-green-400/20 text-green-400 border-green-400/30",
  "broadband": "bg-blue-400/20 text-blue-400 border-blue-400/30",
  "engineering": "bg-purple-400/20 text-purple-400 border-purple-400/30",
  "culture": "bg-pink-400/20 text-pink-400 border-pink-400/30",
  "careers": "bg-orange-400/20 text-orange-400 border-orange-400/30",
  "companies": "bg-cyan-400/20 text-cyan-400 border-cyan-400/30",
  "capabilities": "bg-indigo-400/20 text-indigo-400 border-indigo-400/30",
  "underground-utility": "bg-amber-400/20 text-amber-400 border-amber-400/30",
};

export default function ChunksPage() {
  const [chunks, setChunks] = useState<ChunkRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    getChunks()
      .then((data) => setChunks(data.chunks ?? []))
      .finally(() => setLoading(false));
  }, []);

  const filtered = chunks.filter(
    (c) =>
      !filter ||
      c.chunk_text.toLowerCase().includes(filter.toLowerCase()) ||
      c.documents?.title.toLowerCase().includes(filter.toLowerCase()) ||
      c.documents?.category.toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Chunk Explorer</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Inspect the knowledge base — every chunk stored in the vector database.
        </p>
      </div>

      {/* Stats bar */}
      <div className="flex gap-4 text-sm">
        <span className="text-muted-foreground">
          <span className="text-foreground font-medium">{chunks.length}</span> total chunks
        </span>
        <span className="text-muted-foreground">
          <span className="text-foreground font-medium">
            {Math.round(chunks.reduce((s, c) => s + (c.token_count ?? 0), 0) / (chunks.length || 1))}
          </span> avg tokens
        </span>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter chunks by text or category..."
          className="w-full pl-9 pr-4 py-2 bg-card border border-border rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-primary"
        />
      </div>

      {/* Chunks grid */}
      {loading ? (
        <div className="text-muted-foreground text-sm">Loading chunks...</div>
      ) : (
        <div className="grid gap-3">
          {filtered.map((chunk) => (
            <ChunkCard key={chunk.id} chunk={chunk} />
          ))}
          {filtered.length === 0 && (
            <div className="text-muted-foreground text-sm py-8 text-center">
              No chunks match your filter.
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ChunkCard({ chunk }: { chunk: ChunkRow }) {
  const [expanded, setExpanded] = useState(false);
  const category = chunk.documents?.category ?? "";
  const colorClass = CATEGORY_COLORS[category] ?? "bg-gray-400/20 text-gray-400 border-gray-400/30";

  return (
    <Card
      className="cursor-pointer hover:border-primary/50 transition-colors"
      onClick={() => setExpanded(!expanded)}
    >
      <CardHeader className="pb-2 pt-3 px-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="outline" className={`text-xs border ${colorClass}`}>
              {category}
            </Badge>
            <span className="text-xs text-muted-foreground">
              chunk #{chunk.chunk_index}
            </span>
            <Badge variant="outline" className="text-xs font-mono">
              {chunk.token_count} tokens
            </Badge>
          </div>
          {chunk.documents?.url && (
            <a
              href={chunk.documents.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="shrink-0 text-muted-foreground hover:text-foreground"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
        {chunk.documents?.title && (
          <p className="text-xs text-muted-foreground mt-1">{chunk.documents.title}</p>
        )}
      </CardHeader>
      <CardContent className="px-4 pb-3 space-y-2">
        <ScrollArea className={expanded ? "max-h-64" : "max-h-14 overflow-hidden"}>
          <p className="text-sm leading-relaxed text-foreground/80">
            {chunk.chunk_text}
          </p>
        </ScrollArea>
        {!expanded && chunk.chunk_text.length > 200 && (
          <p className="text-xs text-primary/70 border-t border-border pt-2">
            ↓ Click card to read full chunk
          </p>
        )}
      </CardContent>
    </Card>
  );
}
