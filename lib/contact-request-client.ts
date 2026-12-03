import { contactRequestSchema, type ContactRequestErrorKey } from "@/lib/contact-request";

export const CONTACT_FIELD_ORDER = [
   "fullName",
   "email",
   "phone",
   "preferredLanguage",
   "situation",
   "helpWith",
   "notes",
] as const;

export type ContactFieldName = (typeof CONTACT_FIELD_ORDER)[number];
export type ContactFormValues = Record<ContactFieldName, string>;
export type ContactFieldErrors = Partial<Record<ContactFieldName | "form", ContactRequestErrorKey>>;

export function createInitialContactValues(defaultLanguage: string): ContactFormValues {
   return {
      fullName: "",
      email: "",
      phone: "",
      preferredLanguage: defaultLanguage,
      situation: "",
      helpWith: "",
      notes: "",
   };
}

/**
 * Runs the shared Zod contactRequestSchema and returns the first error per field,
 * matching server-side `submitContactRequest` behavior.
 */
export function validateContactValues(values: ContactFormValues): {
   valid: boolean;
   fieldErrors: ContactFieldErrors;
} {
   const result = contactRequestSchema.safeParse(values);
   if (result.success) {
      return { valid: true, fieldErrors: {} };
   }

   const fieldErrors: ContactFieldErrors = {};
   for (const issue of result.error.issues) {
      const field = String(issue.path[0]) as ContactFieldName;
      fieldErrors[field] ??= issue.message as ContactRequestErrorKey;
   }
   return { valid: false, fieldErrors };
}

/**
 * Validates a single field on blur using `contactRequestSchema`.
 *
 * For the paired email/phone rule (`contactRequired`), blurring an empty `email`
 * before the visitor has reached `phone` only checks email syntax unless
 * `phoneTouched` is true; blurring `phone` when both are empty surfaces
 * `contactRequired` on `email`.
 */
export function validateContactFieldOnBlur(
   field: ContactFieldName,
   values: ContactFormValues,
   currentErrors: ContactFieldErrors,
   options: { phoneTouched?: boolean } = {},
): ContactFieldErrors {
   const { fieldErrors } = validateContactValues(values);
   const next: ContactFieldErrors = { ...currentErrors };
   delete next.form;

   if (field === "email") {
      if (fieldErrors.email === "emailInvalid") {
         next.email = "emailInvalid";
      } else if (fieldErrors.email === "contactRequired" && options.phoneTouched) {
         next.email = "contactRequired";
      } else {
         delete next.email;
      }
      return next;
   }

   if (field === "phone") {
      if (fieldErrors.phone) {
         next.phone = fieldErrors.phone;
      } else {
         delete next.phone;
      }

      if (fieldErrors.email === "contactRequired") {
         next.email = "contactRequired";
      } else if (next.email === "contactRequired") {
         delete next.email;
      }
      return next;
   }

   if (fieldErrors[field]) {
      next[field] = fieldErrors[field];
   } else {
      delete next[field];
   }

   return next;
}

/**
 * Clears visible errors for a field as soon as the updated value passes
 * `contactRequestSchema` for that field (and clears `contactRequired` when
 * either `email` or `phone` becomes non-empty).
 */
export function clearResolvedErrorsOnChange(
   field: ContactFieldName,
   values: ContactFormValues,
   currentErrors: ContactFieldErrors,
): ContactFieldErrors {
   const next: ContactFieldErrors = { ...currentErrors };
   delete next.form;

   const { fieldErrors } = validateContactValues(values);

   if (!fieldErrors[field]) {
      delete next[field];
   }

   // Providing either email or phone satisfies `contactRequired` on `email`.
   if ((field === "email" || field === "phone") && next.email === "contactRequired") {
      if (fieldErrors.email !== "contactRequired") {
         delete next.email;
      }
   }

   return next;
}

/**
 * Returns the first invalid field name in visual form order, or null if none.
 */
export function getFirstInvalidField(fieldErrors: ContactFieldErrors): ContactFieldName | null {
   for (const field of CONTACT_FIELD_ORDER) {
      if (fieldErrors[field]) {
         return field;
      }
   }
   return null;
}
