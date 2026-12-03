import {
   contactRequestSchema,
   type ContactRequest,
   type ContactRequestErrorKey,
} from "@/lib/contact-request";
import type { NewContactRequestRow } from "@/lib/db/schema";

export type ContactFormState = {
   status: "idle" | "error" | "sent";
   /** Field name -> error key from en.ts (getConnected.errors). */
   fieldErrors?: Partial<Record<string, ContactRequestErrorKey>>;
   /** What the visitor typed, so the form keeps it after an error. */
   values?: Record<string, string>;
};

export type ContactRequestDeps = {
   createRequestId: () => string;
   insertContactRequest: (row: NewContactRequestRow) => Promise<void>;
   sendContactEmail: (requestId: string, request: ContactRequest) => Promise<void>;
   logError?: (message: string) => void;
};

/**
 * Normalizes a validated ContactRequest for persistence in `contact_requests`.
 * Blank optional strings (`email`, `phone`, `notes`) are stored as `NULL`.
 */
export function toContactRequestRow(
   requestId: string,
   request: ContactRequest,
): NewContactRequestRow {
   return {
      requestId,
      fullName: request.fullName,
      email: request.email.trim() || null,
      phone: request.phone.trim() || null,
      preferredLanguage: request.preferredLanguage,
      situation: request.situation,
      helpWith: request.helpWith,
      notes: request.notes.trim() || null,
   };
}

function getSafeErrorName(error: unknown): string {
   return error instanceof Error && error.name ? error.name : "UnknownError";
}

/**
 * Core submission handler for Get Connected requests.
 *
 * Ordering & retry policy (non-atomic DB write + SMTP email):
 * 1. Validate inputs first (no DB write or email on invalid input).
 * 2. Generate one `requestId` shared by the DB row and staff email.
 * 3. Persist to `contact_requests` FIRST. If persistence fails, return a generic
 *    error and do NOT send an email (nothing is saved or delivered).
 * 4. Send the staff email SECOND. If email delivery fails after DB insert, KEEP
 *    the saved DB row so the student's inquiry is never silently lost, and still
 *    return a generic error so the user is not shown a false confirmation. If
 *    the user retries, a new `requestId` is generated (documented tradeoff to
 *    avoid silent data loss during transient email outages).
 * 5. Never log submitted form fields, credentials, or raw driver error objects.
 */
export async function processContactRequest(
   formData: FormData,
   deps: ContactRequestDeps,
): Promise<ContactFormState> {
   const values = Object.fromEntries(
      [...formData.entries()]
         .filter(([key]) => !key.startsWith("$ACTION_"))
         .map(([key, value]) => [key, String(value)]),
   );

   const result = contactRequestSchema.safeParse(values);

   if (!result.success) {
      const fieldErrors: ContactFormState["fieldErrors"] = {};
      for (const issue of result.error.issues) {
         const field = String(issue.path[0]);
         // Keep the first error per field.
         fieldErrors[field] ??= issue.message as ContactRequestErrorKey;
      }
      return { status: "error", fieldErrors, values };
   }

   const logError = deps.logError ?? ((msg: string) => console.error(msg));
   const requestId = deps.createRequestId();
   const row = toContactRequestRow(requestId, result.data);

   try {
      await deps.insertContactRequest(row);
   } catch (error) {
      logError(`Get Connected DB persistence failed (${requestId}) [${getSafeErrorName(error)}]`);
      return { status: "error", fieldErrors: { form: "generic" }, values };
   }

   try {
      await deps.sendContactEmail(requestId, result.data);
   } catch (error) {
      // Keep the persisted row in Neon so the request is never silently lost,
      // while reporting an error so the visitor does not receive false success.
      logError(`Get Connected email delivery failed (${requestId}) [${getSafeErrorName(error)}]`);
      return { status: "error", fieldErrors: { form: "generic" }, values };
   }

   return { status: "sent" };
}
