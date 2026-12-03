import "server-only";

import { sql } from "drizzle-orm";
import { z } from "zod";

import { devToolsEnabled } from "@/lib/dev-tools";
import { embedQuery, toHalfvecLiteral } from "@/lib/server/embedding";

import {
   CANDIDATE_LIMIT,
   MAX_RESULTS,
   resolveSimilarityThreshold,
   selectDiverseResources,
   type ResourceChunkCandidateRow,
   type SearchResourceOutput,
} from "./search-resources-core";

/**
 * search_resources: finds PTK's verified resources for a question (issue #42).
 *
 * Searches the `resource` and `resource_chunk` tables in Neon PostgreSQL (#15, #16, #47)
 * using Xenova/multilingual-e5-small ("query: " prefix, 384-dim halfvec cosine distance)
 * and returns up to MAX_RESULTS (3) distinct resources above the calibrated similarity threshold.
 */

/** What the AI reads to decide when and how to use this tool. */
export const DESCRIPTION = [
   "Searches PTK's verified Dallas College student resources and returns the closest matches.",
   "Covers: ESL (night and weekend classes, ESOL, registration steps), admissions and class",
   "schedules, childcare (Child Care Resources, Family Care Program), counseling (CAPS),",
   "Student Care Network, free DART GoPass bus/train pass, financial aid (FAFSA, TASFA,",
   "payments, scholarships), Dreamers/community resources, food pantries, health services,",
   "accessibility services, credit for prior learning, and student ID info.",
   "",
   "Call this tool before answering any question about Dallas College services.",
   "",
   "Examples:",
   '- "how do I get a free bus pass"',
   '- "Is there child care help on campus?"',
   '- "¿Hay clases de inglés por la noche?"',
   '- "كيف أحجز موعدًا للإرشاد؟"',
   "",
   "Pass the student's question in its original language; do not translate it to English.",
   "Search ONCE per question: rewording the same query does not find different records.",
   "",
   "Each result's text IS the verified answer: use its facts. The page shows each result's source_url.",
   "Results are short excerpts: do not add details (dates, amounts, rules) they don't state.",
   "If found is false, the information is not in PTK's verified resources. Say so,",
   "suggest the Talk to Someone page or a Dallas College Success Coach, and do not guess.",
].join("\n");

/** What the AI must send. The SDK checks it before EXECUTE runs. */
export const INPUT_SCHEMA = z.object({
   query: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .describe("What to search for, in the student's language, e.g. 'free bus pass' or '¿Hay clases de inglés por la noche?'."),
});

export type SearchResourcesDeps = {
   embedQuery: (query: string) => Promise<number[]>;
   queryChunks: (vectorLiteral: string, limit: number) => Promise<ResourceChunkCandidateRow[]>;
   isDevToolsEnabled: () => boolean;
   getThreshold: () => number;
};

async function queryNeonChunks(vectorLiteral: string, limit: number): Promise<ResourceChunkCandidateRow[]> {
   if (!process.env.DATABASE_URL?.trim()) {
      throw new Error("Database connection string is not configured.");
   }
   const { db } = await import("@/lib/db");
   const result = await db.execute(sql`
      WITH q AS (
         SELECT CAST(${vectorLiteral} AS halfvec(384)) AS vec
      )
      SELECT r.id AS resource_id,
             r.title,
             r.source_url,
             rc.content AS text,
             1 - (rc.embedding <=> q.vec) AS similarity
      FROM resource_chunk rc
      JOIN resource r ON r.id = rc.resource_id
      CROSS JOIN q
      ORDER BY rc.embedding <=> q.vec
      LIMIT ${limit}
   `);

   const rows = Array.isArray(result) ? result : (result as { rows?: unknown[] }).rows;
   return Array.isArray(rows) ? (rows as ResourceChunkCandidateRow[]) : [];
}

const defaultDeps: SearchResourcesDeps = {
   embedQuery,
   queryChunks: queryNeonChunks,
   isDevToolsEnabled: devToolsEnabled,
   getThreshold: () => resolveSimilarityThreshold(),
};

/** Executes resource search with injectable dependencies for unit testing. */
export async function runSearchResources(
   input: z.infer<typeof INPUT_SCHEMA>,
   deps: SearchResourcesDeps = defaultDeps,
): Promise<SearchResourceOutput> {
   const { query } = INPUT_SCHEMA.parse(input);

   // Dev-only switch for /dev/chat-test error UI verification; never triggerable in production.
   if (deps.isDevToolsEnabled() && query.toLowerCase().includes("fail-test")) {
      throw new Error("Test failure: the search query contained 'fail-test'.");
   }

   try {
      const vector = await deps.embedQuery(query);
      const vectorLiteral = toHalfvecLiteral(vector);
      const rows = await deps.queryChunks(vectorLiteral, CANDIDATE_LIMIT);
      const results = selectDiverseResources(rows, deps.getThreshold(), MAX_RESULTS);
      return { found: results.length > 0, results };
   } catch {
      // Log only a static safe tag; never log query text, credentials, or raw driver errors.
      console.error("[search_resources] search_failed");
      return { found: false, results: [] };
   }
}

/** Runs on our server when the AI calls the tool. What it returns goes back to the AI. */
export async function EXECUTE(input: z.infer<typeof INPUT_SCHEMA>): Promise<SearchResourceOutput> {
   return runSearchResources(input);
}
