import "dotenv/config";
import puppeteer from "puppeteer";
import { supabase } from "../db/client";

const PAGES = [
  { url: "https://www.quantaservices.com/capabilities", category: "capabilities" },
  { url: "https://www.quantaservices.com/capabilities/electric-power", category: "electric-power" },
  { url: "https://www.quantaservices.com/capabilities/underground-utility", category: "underground-utility" },
  { url: "https://www.quantaservices.com/capabilities/renewables", category: "renewables" },
  { url: "https://www.quantaservices.com/capabilities/broadband", category: "broadband" },
  { url: "https://www.quantaservices.com/capabilities/engineering", category: "engineering" },
  { url: "https://www.quantaservices.com/culture", category: "culture" },
  { url: "https://www.quantaservices.com/culture/safety", category: "safety" },
  { url: "https://www.quantaservices.com/culture/sustainability", category: "sustainability" },
  { url: "https://www.quantaservices.com/companies", category: "companies" },
  { url: "https://www.quantaservices.com/careers", category: "careers" },
];

function cleanText(raw: string): string {
  return raw
    .replace(/\s+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function crawlPage(
  url: string,
  category: string,
  page: Awaited<ReturnType<typeof import("puppeteer").launch>>["newPage"] extends () => Promise<infer P> ? P : never
): Promise<void> {
  console.log(`\nCrawling: ${url}`);

  try {
    await page.goto(url, { waitUntil: "networkidle2", timeout: 30000 });

    // Wait for main content to appear
    await page.waitForSelector("body", { timeout: 10000 });

    const { title, content } = await page.evaluate(() => {
      // Remove noise
      const remove = document.querySelectorAll(
        "script, style, nav, footer, header, iframe, noscript, svg, [aria-hidden='true'], .cookie-banner, .modal"
      );
      remove.forEach((el) => el.remove());

      const title =
        document.querySelector("h1")?.innerText?.trim() ||
        document.title.trim() ||
        "";

      const main =
        document.querySelector("main")?.innerText ||
        document.querySelector("article")?.innerText ||
        document.querySelector('[role="main"]')?.innerText ||
        document.body.innerText ||
        "";

      return { title, content: main };
    });

    const cleaned = cleanText(content);

    if (cleaned.length < 100) {
      console.log(`  Skipping — too little content (${cleaned.length} chars)`);
      return;
    }

    const { error } = await supabase
      .from("documents")
      .upsert({ title, url, category, content: cleaned }, { onConflict: "url" });

    if (error) {
      console.error(`  DB error: ${error.message}`);
    } else {
      console.log(`  Saved: "${title}" (${cleaned.length} chars)`);
    }
  } catch (err: any) {
    console.error(`  Failed: ${err.message}`);
  }
}

async function main() {
  console.log("QIRA Crawler starting (headless browser)...");
  console.log(`Target: ${PAGES.length} pages\n`);

  const browser = await puppeteer.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--ignore-certificate-errors", // handles corporate SSL
    ],
  });

  const page = await browser.newPage();
  await page.setUserAgent(
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
  );

  for (const target of PAGES) {
    await crawlPage(target.url, target.category, page as any);
    await new Promise((r) => setTimeout(r, 1500));
  }

  await browser.close();

  console.log("\nCrawl complete. Verifying stored documents...");

  const { data, error } = await supabase
    .from("documents")
    .select("id, title, category")
    .order("created_at");

  if (error) {
    console.error("Verification error:", error.message);
  } else {
    console.log(`\nDocuments in DB: ${data?.length ?? 0}`);
    data?.forEach((doc) => console.log(`  [${doc.category}] ${doc.title}`));
  }
}

main().catch(console.error);
