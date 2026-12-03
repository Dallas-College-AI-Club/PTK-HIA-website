"use server";

import { getDb } from "@/lib/db";
import { contactRequestsTable } from "@/lib/db/schema";
import { createRequestId, emailContactRequest } from "@/lib/server/contact-request-email";
import {
   processContactRequest,
   type ContactFormState,
} from "@/lib/server/contact-request-submission";

export type { ContactFormState };

/**
 * Runs on the server when the Get Connected form is sent.
 * Flow: browser form -> validate -> persist to Neon (`contact_requests`)
 * -> email PTK & Success Coaches with the same `requestId` -> return state.
 */
export async function submitContactRequest(
   _previous: ContactFormState,
   formData: FormData,
): Promise<ContactFormState> {
   return processContactRequest(formData, {
      createRequestId,
      insertContactRequest: async (row) => {
         await getDb().insert(contactRequestsTable).values(row);
      },
      sendContactEmail: emailContactRequest,
   });
}