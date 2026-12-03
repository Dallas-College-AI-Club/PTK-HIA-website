"use client"

import { CheckCircle2 } from "lucide-react"
import { useLocale } from "next-intl"
import { useActionState, useCallback, useEffect, useRef, useState } from "react"

import {
  submitContactRequest,
  type ContactFormState,
} from "@/app/[locale]/(frontend)/get-connected/actions"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useLanguage } from "@/components/ui/language-provider"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Textarea } from "@/components/ui/textarea"
import { helpTopics, situations } from "@/lib/contact-request"
import {
  clearResolvedErrorsOnChange,
  createInitialContactValues,
  getFirstInvalidField,
  validateContactFieldOnBlur,
  validateContactValues,
  type ContactFieldErrors,
  type ContactFieldName,
  type ContactFormValues,
} from "@/lib/contact-request-client"
import { getMessages } from "@/lib/i18n"
import { isLanguageCode, languages } from "@/lib/i18n/languages"

const initialState: ContactFormState = { status: "idle" }

/**
 * The Get Connected form (issue #11).
 *
 * Baseline UX:
 * - Touch-friendly fields (`min-h-12`, 48px+), 16px+ text (`text-base`), full width on phones.
 * - Client-side `onBlur` validation using the shared `contactRequestSchema` and immediate
 *   error clearing on change; server validation remains authoritative.
 * - Focuses the first invalid field (or form-level error alert) on failed submit, and focuses
 *   the localized thank-you status panel on success.
 */
function GetConnectedForm() {
  const locale = useLocale()
  const t = getMessages(locale).getConnected
  const { current } = useLanguage()
  // Default to the language this page is in (e.g. Arabic on /ar), issue #55.
  const pageLanguage = isLanguageCode(locale) ? locale : current
  const [state, formAction, pending] = useActionState(submitContactRequest, initialState)

  const [values, setValues] = useState<ContactFormValues>(() =>
    createInitialContactValues(pageLanguage),
  )
  const [errors, setErrors] = useState<ContactFieldErrors>({})
  const [prevState, setPrevState] = useState<ContactFormState>(state)
  const [prevPageLanguage, setPrevPageLanguage] = useState(pageLanguage)
  const [languageEdited, setLanguageEdited] = useState(false)

  const phoneTouchedRef = useRef(false)
  const fullNameRef = useRef<HTMLInputElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  const phoneRef = useRef<HTMLInputElement>(null)
  const preferredLanguageRef = useRef<HTMLSelectElement>(null)
  const situationRef = useRef<HTMLSelectElement>(null)
  const helpWithRef = useRef<HTMLSelectElement>(null)
  const notesRef = useRef<HTMLTextAreaElement>(null)
  const formErrorRef = useRef<HTMLDivElement>(null)
  const thankYouRef = useRef<HTMLDivElement>(null)

  if (pageLanguage !== prevPageLanguage) {
    setPrevPageLanguage(pageLanguage)
    if (!languageEdited) {
      setValues((prev) => ({ ...prev, preferredLanguage: pageLanguage }))
    }
  }

  if (state !== prevState) {
    setPrevState(state)
    if (state.status === "error") {
      setErrors((state.fieldErrors ?? {}) as ContactFieldErrors)
    } else if (state.status === "sent") {
      setErrors({})
    }
  }

  const focusFirstError = useCallback((fieldErrors: ContactFieldErrors) => {
    const firstInvalid = getFirstInvalidField(fieldErrors)
    const refMap: Record<
      ContactFieldName,
      React.RefObject<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null>
    > = {
      fullName: fullNameRef,
      email: emailRef,
      phone: phoneRef,
      preferredLanguage: preferredLanguageRef,
      situation: situationRef,
      helpWith: helpWithRef,
      notes: notesRef,
    }

    if (firstInvalid) {
      refMap[firstInvalid].current?.focus()
      return
    }

    if (fieldErrors.form) {
      formErrorRef.current?.focus()
    }
  }, [])

  useEffect(() => {
    if (state.status === "error") {
      focusFirstError((state.fieldErrors ?? {}) as ContactFieldErrors)
    } else if (state.status === "sent") {
      thankYouRef.current?.focus()
    }
  }, [state, focusFirstError])

  if (state.status === "sent") {
    return (
      <div
        ref={thankYouRef}
        role="status"
        tabIndex={-1}
        className="w-full max-w-xl rounded-2xl border-2 border-brand-line bg-brand-tint/40 p-6 outline-none"
      >
        <div className="flex items-start gap-3">
          <CheckCircle2 aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-brand-navy" />
          <div>
            <h2 className="text-xl font-bold text-brand-navy">{t.thankYouTitle}</h2>
            <p className="mt-2 text-base">{t.thankYouBody}</p>
          </div>
        </div>
      </div>
    )
  }

  const errorFor = (field: ContactFieldName | "form") => {
    const key = errors[field]
    return key ? t.errors[key] : undefined
  }

  const handleFieldChange = (field: ContactFieldName, nextValue: string) => {
    if (field === "preferredLanguage") {
      setLanguageEdited(true)
    }
    const nextValues = { ...values, [field]: nextValue }
    setValues(nextValues)
    setErrors((prev) => clearResolvedErrorsOnChange(field, nextValues, prev))
  }

  const handleFieldBlur = (field: ContactFieldName) => {
    if (field === "phone") {
      phoneTouchedRef.current = true
    }
    setErrors((prev) =>
      validateContactFieldOnBlur(field, values, prev, {
        phoneTouched: phoneTouchedRef.current,
      }),
    )
  }

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    const { valid, fieldErrors } = validateContactValues(values)
    if (!valid) {
      event.preventDefault()
      setErrors(fieldErrors)
      focusFirstError(fieldErrors)
      return
    }
    setErrors({})
  }

  return (
    <form action={formAction} onSubmit={handleSubmit} noValidate className="w-full max-w-xl">
      <FieldGroup>
        <Field data-invalid={!!errorFor("fullName")}>
          <FieldLabel htmlFor="fullName" className="text-base">
            {t.fields.fullName}
          </FieldLabel>
          {/* dir="auto": a name typed in Arabic reads right to left, one typed in English left to right. */}
          <Input
            ref={fullNameRef}
            id="fullName"
            name="fullName"
            autoComplete="name"
            required
            dir="auto"
            className="min-h-12 px-4 text-base md:text-base"
            value={values.fullName}
            onChange={(e) => handleFieldChange("fullName", e.target.value)}
            onBlur={() => handleFieldBlur("fullName")}
            aria-invalid={!!errorFor("fullName")}
            aria-describedby={errorFor("fullName") ? "fullName-error" : undefined}
          />
          <FieldError id="fullName-error">{errorFor("fullName")}</FieldError>
        </Field>

        <FieldDescription id="contact-hint" className="text-base">
          {t.fields.contactHint}
        </FieldDescription>
        <Field data-invalid={!!errorFor("email")}>
          <FieldLabel htmlFor="email" className="text-base">
            {t.fields.email}
          </FieldLabel>
          {/* Email addresses and phone numbers are always written left to right,
              even on Arabic pages. rtl:text-right keeps them lined up with the other fields. */}
          <Input
            ref={emailRef}
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            dir="ltr"
            className="min-h-12 px-4 text-base md:text-base rtl:text-right"
            value={values.email}
            onChange={(e) => handleFieldChange("email", e.target.value)}
            onBlur={() => handleFieldBlur("email")}
            aria-invalid={!!errorFor("email")}
            aria-describedby={errorFor("email") ? "contact-hint email-error" : "contact-hint"}
          />
          <FieldError id="email-error">{errorFor("email")}</FieldError>
        </Field>
        <Field data-invalid={!!errorFor("phone")}>
          <FieldLabel htmlFor="phone" className="text-base">
            {t.fields.phone}
          </FieldLabel>
          <Input
            ref={phoneRef}
            id="phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            dir="ltr"
            className="min-h-12 px-4 text-base md:text-base rtl:text-right"
            value={values.phone}
            onChange={(e) => handleFieldChange("phone", e.target.value)}
            onBlur={() => handleFieldBlur("phone")}
            aria-invalid={!!errorFor("phone")}
            aria-describedby={errorFor("phone") ? "contact-hint phone-error" : "contact-hint"}
          />
          <FieldError id="phone-error">{errorFor("phone")}</FieldError>
        </Field>

        <Field data-invalid={!!errorFor("preferredLanguage")}>
          <FieldLabel htmlFor="preferredLanguage" className="text-base">
            {t.fields.preferredLanguage}
          </FieldLabel>
          {/* Starts on the language the visitor picked in the top bar. */}
          <NativeSelect
            ref={preferredLanguageRef}
            id="preferredLanguage"
            name="preferredLanguage"
            className="w-full"
            selectClassName="min-h-12 ps-4 pe-10 text-base"
            value={values.preferredLanguage}
            onChange={(e) => handleFieldChange("preferredLanguage", e.target.value)}
            onBlur={() => handleFieldBlur("preferredLanguage")}
            aria-invalid={!!errorFor("preferredLanguage")}
            aria-describedby={errorFor("preferredLanguage") ? "preferredLanguage-error" : undefined}
          >
            {languages.map((language) => (
              <NativeSelectOption key={language.code} value={language.code} lang={language.code}>
                {language.nativeName}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldError id="preferredLanguage-error">{errorFor("preferredLanguage")}</FieldError>
        </Field>

        <Field data-invalid={!!errorFor("situation")}>
          <FieldLabel htmlFor="situation" className="text-base">
            {t.fields.situation}
          </FieldLabel>
          <NativeSelect
            ref={situationRef}
            id="situation"
            name="situation"
            className="w-full"
            selectClassName="min-h-12 ps-4 pe-10 text-base"
            value={values.situation}
            onChange={(e) => handleFieldChange("situation", e.target.value)}
            onBlur={() => handleFieldBlur("situation")}
            aria-invalid={!!errorFor("situation")}
            aria-describedby={errorFor("situation") ? "situation-error" : undefined}
          >
            <NativeSelectOption value="" disabled>
              {t.fields.choose}
            </NativeSelectOption>
            {situations.map((key) => (
              <NativeSelectOption key={key} value={key}>
                {t.situations[key]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldError id="situation-error">{errorFor("situation")}</FieldError>
        </Field>

        <Field data-invalid={!!errorFor("helpWith")}>
          <FieldLabel htmlFor="helpWith" className="text-base">
            {t.fields.helpWith}
          </FieldLabel>
          <NativeSelect
            ref={helpWithRef}
            id="helpWith"
            name="helpWith"
            className="w-full"
            selectClassName="min-h-12 ps-4 pe-10 text-base"
            value={values.helpWith}
            onChange={(e) => handleFieldChange("helpWith", e.target.value)}
            onBlur={() => handleFieldBlur("helpWith")}
            aria-invalid={!!errorFor("helpWith")}
            aria-describedby={errorFor("helpWith") ? "helpWith-error" : undefined}
          >
            <NativeSelectOption value="" disabled>
              {t.fields.choose}
            </NativeSelectOption>
            {helpTopics.map((key) => (
              <NativeSelectOption key={key} value={key}>
                {t.helpTopics[key]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldError id="helpWith-error">{errorFor("helpWith")}</FieldError>
        </Field>

        <Field data-invalid={!!errorFor("notes")}>
          <FieldLabel htmlFor="notes" className="text-base">
            {t.fields.notes}
          </FieldLabel>
          <Textarea
            ref={notesRef}
            id="notes"
            name="notes"
            rows={4}
            dir="auto"
            className="min-h-32 px-4 py-3 text-base md:text-base"
            value={values.notes}
            onChange={(e) => handleFieldChange("notes", e.target.value)}
            onBlur={() => handleFieldBlur("notes")}
            aria-invalid={!!errorFor("notes")}
            aria-describedby={errorFor("notes") ? "notes-error" : undefined}
          />
          <FieldError id="notes-error">{errorFor("notes")}</FieldError>
        </Field>

        <FieldError ref={formErrorRef} tabIndex={-1} className="outline-none">
          {errorFor("form")}
        </FieldError>
        <p className="text-sm text-brand-muted">{t.privacyNote}</p>

        <button
          type="submit"
          disabled={pending}
          className="min-h-12 w-full rounded-full bg-brand-navy px-6 text-base font-bold text-white disabled:opacity-60 sm:w-auto"
        >
          {pending ? t.sending : t.submit}
        </button>
      </FieldGroup>
    </form>
  )
}

export { GetConnectedForm }
