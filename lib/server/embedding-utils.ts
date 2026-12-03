export const EMBEDDING_DIMENSIONS = 384;
export const QUERY_PREFIX = "query: ";
export const UNIT_NORM_MIN = 0.98;
export const UNIT_NORM_MAX = 1.02;

/** Formats a non-empty student query with the E5 query prefix. */
export function formatQueryForEmbedding(query: string): string {
   const trimmed = query.trim();
   if (!trimmed) {
      throw new Error("Embedding query must not be empty.");
   }
   return `${QUERY_PREFIX}${trimmed}`;
}

/** Validates that a vector has 384 finite numbers with an approximate unit L2 norm. */
export function validateEmbeddingVector(vec: ArrayLike<number>): number[] {
   const values = Array.from(vec);
   if (values.length !== EMBEDDING_DIMENSIONS) {
      throw new Error(`Expected ${EMBEDDING_DIMENSIONS}-dim embedding, got ${values.length}.`);
   }

   for (let i = 0; i < values.length; i++) {
      const value = values[i];
      if (typeof value !== "number" || !Number.isFinite(value)) {
         throw new Error(`Embedding contains non-finite value at index ${i}.`);
      }
   }

   const norm = Math.hypot(...values);
   if (norm < UNIT_NORM_MIN || norm > UNIT_NORM_MAX) {
      throw new Error(`Embedding norm ${norm.toFixed(4)} is outside [${UNIT_NORM_MIN}, ${UNIT_NORM_MAX}].`);
   }

   return values;
}

/** Formats a validated 384-dim vector as a pgvector halfvec literal string, e.g. "[0.1,0.2,...]". */
export function toHalfvecLiteral(vec: number[]): string {
   const validated = validateEmbeddingVector(vec);
   return `[${validated.join(",")}]`;
}

