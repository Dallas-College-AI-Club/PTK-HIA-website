import "server-only";
import "onnxruntime-node";

import { env, pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";

import {
   EMBEDDING_DIMENSIONS,
   formatQueryForEmbedding,
   toHalfvecLiteral,
   validateEmbeddingVector,
} from "./embedding-utils";

const MODEL_ID = "Xenova/multilingual-e5-small";

const globalForEmbedding = globalThis as typeof globalThis & {
   __ptkEmbeddingPipelinePromise?: Promise<FeatureExtractionPipeline>;
};

function getExtractor(): Promise<FeatureExtractionPipeline> {
   if (process.env.VERCEL) {
      // Vercel serverless functions have a read-only /var/task filesystem; only /tmp is writable.
      env.cacheDir = "/tmp/transformers-cache";
   }
   if (!globalForEmbedding.__ptkEmbeddingPipelinePromise) {
      globalForEmbedding.__ptkEmbeddingPipelinePromise = pipeline("feature-extraction", MODEL_ID, {
         dtype: "int8",
      }).catch((error: unknown) => {
         // Clear failed load so subsequent invocations can retry cleanly.
         globalForEmbedding.__ptkEmbeddingPipelinePromise = undefined;
         throw error;
      });
   }
   return globalForEmbedding.__ptkEmbeddingPipelinePromise;
}

/**
 * Embeds a student query into a 384-dim L2-normalized vector using
 * Xenova/multilingual-e5-small ("query: " prefix, mean pooling).
 */
export async function embedQuery(query: string): Promise<number[]> {
   const prefixed = formatQueryForEmbedding(query);
   const extractor = await getExtractor();
   const output = await extractor(prefixed, {
      pooling: "mean",
      normalize: true,
   });
   return validateEmbeddingVector(output.data as ArrayLike<number>);
}

export { EMBEDDING_DIMENSIONS, toHalfvecLiteral, validateEmbeddingVector };

