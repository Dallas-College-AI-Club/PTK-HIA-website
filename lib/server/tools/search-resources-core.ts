/** Most distinct resources one search returns, so the AI gets a short, focused list. */
export const MAX_RESULTS = 3;

/** Candidate chunks fetched before deduplicating by resource.id (a single doc can have up to 11 chunks). */
export const CANDIDATE_LIMIT = 20;

/**
 * Default cosine similarity cutoff for Xenova/multilingual-e5-small (int8) against
 * the 120 English resource chunks.
 *
 * Known limitation (calibration pending live evaluation):
 * E5 similarity scores cluster tightly across languages, creating overlap between
 * legitimate non-English queries and some English off-topic distractors:
 * - English topic/starter queries: 0.8291–0.9048
 * - Cross-lingual queries (es/ar/my/sw): 0.7918–0.8602 (ar-esl 0.7918, es-esl 0.8045)
 * - Unrelated distractors: 0.7846–0.8330 (pizza 0.7846, joke 0.7858, weather 0.8281, used car 0.8330)
 *
 * Setting 0.79 preserves all 5 target languages, so off-topic English queries scoring
 * up to 0.8330 are NOT reliably rejected at the vector threshold alone; final cutoff
 * tuning remains pending end-to-end evaluation with .env.local. Override via
 * SEARCH_SIMILARITY_THRESHOLD.
 */
export const DEFAULT_SIMILARITY_THRESHOLD = 0.79;

export type SearchResourceResult = {
   title: string;
   source_url: string;
   text: string;
};

export type SearchResourceOutput = {
   found: boolean;
   results: SearchResourceResult[];
};

export type ResourceChunkCandidateRow = {
   resource_id: unknown;
   title: unknown;
   source_url: unknown;
   text: unknown;
   similarity: unknown;
};

/** Parses SEARCH_SIMILARITY_THRESHOLD (0 < t < 1), falling back to DEFAULT_SIMILARITY_THRESHOLD. */
export function resolveSimilarityThreshold(rawValue = process.env.SEARCH_SIMILARITY_THRESHOLD): number {
   if (!rawValue) return DEFAULT_SIMILARITY_THRESHOLD;
   const parsed = Number(rawValue.trim());
   if (!Number.isFinite(parsed) || parsed <= 0 || parsed >= 1) {
      return DEFAULT_SIMILARITY_THRESHOLD;
   }
   return parsed;
}

/**
 * Filters candidate chunk rows by similarity threshold and deduplicates by resource_id
 * (never by source_url, since distinct resources can share a citation URL), preserving
 * relevance order up to maxResults.
 */
export function selectDiverseResources(
   rows: readonly ResourceChunkCandidateRow[],
   threshold = resolveSimilarityThreshold(),
   maxResults = MAX_RESULTS,
): SearchResourceResult[] {
   const scored = rows
      .map((row) => {
         const similarity = typeof row.similarity === "number" ? row.similarity : Number(row.similarity);
         const resourceId = row.resource_id == null ? "" : String(row.resource_id).trim();
         const title = typeof row.title === "string" ? row.title : String(row.title ?? "");
         const sourceUrl = typeof row.source_url === "string" ? row.source_url : String(row.source_url ?? "");
         const text = typeof row.text === "string" ? row.text : String(row.text ?? "");
         return { resourceId, title, sourceUrl, text, similarity };
      })
      .filter(
         (row) =>
            row.resourceId.length > 0 &&
            row.title.length > 0 &&
            row.text.length > 0 &&
            Number.isFinite(row.similarity) &&
            row.similarity >= threshold,
      )
      .sort((a, b) => b.similarity - a.similarity);

   const seenResourceIds = new Set<string>();
   const results: SearchResourceResult[] = [];

   for (const row of scored) {
      if (seenResourceIds.has(row.resourceId)) continue;
      seenResourceIds.add(row.resourceId);
      results.push({
         title: row.title,
         source_url: row.sourceUrl,
         text: row.text,
      });
      if (results.length >= maxResults) break;
   }

   return results;
}

