import "dotenv/config";
import { RecursiveCharacterTextSplitter } from "langchain/text_splitter";
import { supabase } from "../db/client";

const CHUNK_SIZE = 800;
const CHUNK_OVERLAP = 100;

// Rough token estimator: ~4 chars per token for English text
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

async function main() {
  console.log("QIRA Chunker starting...");
  console.log(`Config: chunk_size=${CHUNK_SIZE}, overlap=${CHUNK_OVERLAP}\n`);

  // Load all documents
  const { data: documents, error: docError } = await supabase
    .from("documents")
    .select("id, title, category, content")
    .order("created_at");

  if (docError) {
    console.error("Failed to load documents:", docError.message);
    process.exit(1);
  }

  if (!documents || documents.length === 0) {
    console.error("No documents found. Run the crawler first.");
    process.exit(1);
  }

  console.log(`Found ${documents.length} documents to chunk.\n`);

  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: CHUNK_SIZE,
    chunkOverlap: CHUNK_OVERLAP,
    // Split on paragraphs → sentences → words → characters
    separators: ["\n\n", "\n", ". ", "! ", "? ", " ", ""],
  });

  let totalChunks = 0;

  for (const doc of documents) {
    console.log(`Chunking: [${doc.category}] ${doc.title}`);

    // Delete existing chunks for this document (safe to re-run)
    await supabase.from("chunks").delete().eq("document_id", doc.id);

    const texts = await splitter.splitText(doc.content);

    const chunks = texts.map((text, index) => ({
      document_id: doc.id,
      chunk_text: text,
      chunk_index: index,
      token_count: estimateTokens(text),
    }));

    // Insert in batches of 50
    for (let i = 0; i < chunks.length; i += 50) {
      const batch = chunks.slice(i, i + 50);
      const { error } = await supabase.from("chunks").insert(batch);
      if (error) {
        console.error(`  Batch insert error: ${error.message}`);
      }
    }

    console.log(`  → ${chunks.length} chunks (avg ${Math.round(chunks.reduce((s, c) => s + c.token_count, 0) / chunks.length)} tokens each)`);
    totalChunks += chunks.length;
  }

  console.log(`\nChunking complete.`);
  console.log(`Total chunks stored: ${totalChunks}`);

  // Verification
  const { count } = await supabase
    .from("chunks")
    .select("*", { count: "exact", head: true });

  console.log(`Verified in DB: ${count} chunks`);
}

main().catch(console.error);
