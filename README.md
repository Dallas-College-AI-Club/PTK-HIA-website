# PTK HIA

**Honors in Action** · Phi Theta Kappa × Dallas College AI Club

A multilingual, mobile-first website that helps refugees, immigrants, and people whose first language isn't English find ESL classes, start college, pay for college, and connect with a real person at Dallas College.

**Live site:** https://dallas-refugee-center.vercel.app

For the timeline, decisions, and background, see [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md).

## Contents

1. [About](#about)
2. [Who It's For](#who-its-for)
3. [What the Site Does](#what-the-site-does)
4. [Site Pages](#site-pages)
5. [How the Chatbot Works](#how-the-chatbot-works)
6. [Design Principles](#design-principles)
7. [Privacy](#privacy)
8. [Tech Stack](#tech-stack)
9. [Getting Started](#getting-started)
10. [Project Structure](#project-structure)
11. [Deploying](#deploying)
12. [Documentation](#documentation)
13. [What's Next](#whats-next)
14. [Team](#team)

---

## About

**The problem:** Information about ESL, admissions, and financial aid is mostly in English, which makes it confusing, intimidating, or overwhelming for people whose first language isn't English.

**The solution:** A website with an AI chatbot that answers questions in the visitor's own language, using only resources collected by PTK. When it can't answer, it points to **Talk to Someone**, where visitors can ask a real person at Dallas College to contact them.

---

## Who It's For

### Refugees and Immigrants

| Persona | Background | Need | Full Description |
|---|---|---|---|
| **John** | From Burma; working; stopped ESL classes | Find and register for night ESL classes; get connected to a counselor/admissions officer | He has come from Burma with his wife and three children. He's got a job and is doing well but has stopped taking English classes. He would like to know how to take English as a Second Language (ESL) classes but doesn't know where to start, how to register, and just having every resource in English is overwhelming and demotivating for him. It would help John to find the website and ask the chatbot about the current ESL night programs at DC as well as getting connected to a counselor/admissions officer. |
| **Amina** | From Syria; former pharmacist; mother of two | Learn how prior education is evaluated; find evening and childcare options; get connected to an advisor (in Arabic) | She is a mother of two from Syria who arrived two years ago. She was a pharmacist back home, but her degree isn't recognized in the U.S., and she works part-time while her kids are in school. She wants to go back to school but doesn't know whether her previous education counts for anything, and childcare is her biggest barrier. It would help Amina to ask the chatbot, in Arabic, how previous education is evaluated, what childcare or evening options exist, and to be connected to an advisor. |
| **Dawit** | From Eritrea; 19; first in family to attend college | Understand financial aid, scholarships, and the free student pass in plain language; get a peer mentor with a similar background | He is 19 and came from Eritrea three years ago with his family. He recently finished high school and assumes college is too expensive since no one in his family has gone. Information about financial aid is confusing and only in English. It would help Dawit to learn about aid, scholarships, and the free student pass in plain language and to be matched with a peer mentor who has a similar background. |
| **Maria** | From Mexico; 34; works full-time days and cleans offices at night | Find weekend certificate programs and how to register (in Spanish) | She is a 34-year-old from Mexico who works full-time during the day and cleans offices at night. She speaks some English, but formal documents and websites feel intimidating. She wants to earn a certificate to get a better job, but only weekends work for her schedule. It would help Maria to ask the chatbot, in Spanish, which programs have weekend classes and how to register. |
| **Hoa** | From Vietnam; 52; relies on her children to translate | Explore English classes privately before contacting anyone | She is a 52-year-old from Vietnam and has lived in Dallas for 10 years. She has always relied on her children to translate. She wants to take English classes for herself so she can gain independence, but is embarrassed to ask in person. A private, judgment-free chatbot lets her explore her options at her own pace and in her own language before deciding to contact someone. |

### Support-Side

| Persona | Role | Need | Full Description |
|---|---|---|---|
| **Sara** | Community caseworker | One shareable link that works in many languages | Works with newly arrived families and needs one link she can share that works in many languages, so she doesn't have to explain college steps individually. |
| **Chris** | PTK/AI club admin | Keep schedules and deadlines accurate without writing code | Uploads updated ESL schedules and scholarship deadlines and needs an easy way to keep the database accurate. |

---

## What the Site Does

- **Five languages:** English, Spanish, Arabic, Burmese, and Swahili.
  - Every page is translated, and each language has its own address (`/es`, `/ar`, `/my`, `/sw`).
  - First-time visitors get a **"Choose your language"** box; the choice is remembered.
  - The language button in the top bar switches the same page to another language.
  - Arabic pages read **right to left**.
- **AI chatbot ("Ask a Question"):**
  - Answers only from PTK's resources, in the language the question is asked in.
  - Shows the source links under each answer.
  - Says so when it doesn't know, and suggests Talk to Someone.
- **"Not sure where to start?"** (`/start`): two quick picture questions. The chatbot then opens with matching starter questions and tailors its answers.
- **Talk to Someone:** a short form. Each request is emailed to the PTK team and Dallas College Success Coaches, and saved in Neon (`contact_requests`).
- **Information pages:** Learn English, Start College, Pay for College, and Privacy, with links to the right Dallas College pages.

---

## Site Pages

| Page | Address | Contents |
|---|---|---|
| **Home** | `/` | Welcome, "Ask a question" box, "Not sure where to start?" button, cards for the main pages, more help |
| **Ask a Question** | `/chatbot` | The chatbot, starter questions, "Was this helpful?", Talk to a real person |
| **Not sure where to start?** | `/start` | Two picture questions that tailor the chatbot |
| **Learn English** | `/esl` | Night and weekend programs, registration steps, locations |
| **Start College** | `/start-college` | Link to Dallas College registration |
| **Pay for College** | `/financial-aid` | Financial aid, the free DART bus pass, scholarships |
| **Talk to Someone** | `/get-connected` | Contact form, peer mentors, contact PTK |
| **Privacy** | `/privacy` | What the site collects and where it goes |

Add `/es`, `/ar`, `/my`, or `/sw` in front of any address for another language (e.g. `/ar/esl`).

---

## How the Chatbot Works

1. The student asks a question, in any language.
2. **Search:** the server turns the question into numbers (an "embedding") with the **Xenova/multilingual-e5-small** model and finds the closest PTK resource chunks in **Neon** (pgvector). Because it compares meaning, not words, a Spanish question can find an English document.
3. **Answer:** the AI (through **OpenRouter**) writes a short answer using only those chunks, in the student's language.
4. The page shows the answer with its source links.

The search always runs before the AI answers. Safety rules are in `lib/server/chatbot-prompt.ts`: the chatbot never asks about immigration status, and it points to 911 or 988 in an emergency. Each visitor is limited to 10 questions a minute.

More detail: [docs/AI_TOOLS_GUIDE.md](docs/AI_TOOLS_GUIDE.md).

---

## Design Principles

- Few words per screen
- Icons next to text
- Mobile-first (many users will be on phones)
- High contrast
- Simple design with solid colors and common, easy-to-read fonts
- Navy and gold chapter branding (blue and yellow)
- Footer: "Powered by PTK and AI Club at Dallas College" with a link to PTK's Instagram

---

## Privacy

- The site never asks about immigration status.
- No accounts, ads, or tracking tools.
- Talk to Someone requests are emailed to the PTK team and Success Coaches, and saved in Neon.
- Chatbot conversations aren't saved by the site. Questions are sent to the AI service to write the answer.

The public version is the site's **Privacy** page (`/privacy`, text in `privacy` in `lib/i18n`). **If the site starts collecting or keeping something new, update that page in the same pull request.**

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Framework** | Next.js 16, React 19, TypeScript |
| **UI** | Tailwind CSS 4, shadcn/ui |
| **Languages** | next-intl (one address per language, right to left for Arabic) |
| **AI** | OpenRouter, Vercel AI SDK |
| **Search** | Xenova/multilingual-e5-small (via `@huggingface/transformers`), Neon pgvector |
| **Database** | Neon (Postgres), Drizzle ORM |
| **Email** | Gmail via Nodemailer |
| **Data pipeline** | Python, uv, SQLAlchemy (`apps/data/`) |
| **Hosting** | Vercel |

---

## Getting Started

### 1. Install

You need **Node.js 20.9 or newer** and **Git**.

```bash
git clone https://github.com/Dallas-College-AI-Club/PTK-HIA-website.git
cd PTK-HIA-website
npm install
```

### 2. Add your settings

Copy `.env.example` to a new file named `.env.local` and fill it in. **Never commit `.env.local`.** Keys and passwords only go there and in Vercel.

| Setting | What it is |
|---|---|
| `DATABASE_URL` | Neon connection string (the chatbot's search and Talk to Someone use it) |
| `OPENROUTER_API_KEY` | Your OpenRouter key |
| `LLM_MODEL_NAME` | An OpenRouter model that supports tools |
| `GMAIL_USER` | The Gmail address that sends Talk to Someone emails |
| `GMAIL_APP_PASSWORD` | That account's **App Password** (not its normal password) |
| `CONTACT_EMAIL_TO` | Who receives the requests (separate several with commas) |

### 3. Run it

```bash
npm run dev
```

Open http://localhost:3000.

### 4. Before a pull request

```bash
npm run lint
npm run build
```

### Database changes

Table definitions for the website are in `lib/db/schema.ts`, and their migrations are in `drizzle/`. To apply new migrations to the database in your `.env.local`:

```bash
npx drizzle-kit migrate
```

The resource and chunk tables the chatbot searches are created by the Python pipeline. See [apps/data/README.md](apps/data/README.md).

---

## Project Structure

| Folder | What's inside |
|---|---|
| `app/[locale]/(frontend)/` | The site's pages |
| `app/api/chat/` | The chatbot endpoint |
| `components/ui/` | Shared page parts (top bar, footer, chat, forms) and shadcn components |
| `components/onboarding/` | The "Not sure where to start?" questions |
| `lib/i18n/` | All page text, one file per language |
| `lib/server/` | Server-only code: AI rules, search, embeddings, email, rate limit |
| `lib/db/` | Neon connection and table definitions |
| `drizzle/` | Database migrations |
| `i18n/`, `proxy.ts` | Language routing (next-intl) |
| `public/` | Logo and images |
| `apps/data/` | Python pipeline that prepares PTK resources and loads them into Neon |
| `docs/` | Guides and meeting notes |

---

## Deploying

The site runs on **Vercel**. Every merge to `main` updates the live site, and every pull request gets a preview link.

- Add the settings from [Getting Started](#2-add-your-settings) in **Vercel → Settings → Environment Variables**.
- `next.config.ts` makes sure the search model's runtime files are included in the chatbot endpoint on Vercel. Read its comments before changing it.
- The first chatbot question after a quiet period is slower, because the server downloads the search model.

---

## Documentation

| Guide | About |
|---|---|
| [AI_TOOLS_GUIDE.md](docs/AI_TOOLS_GUIDE.md) | How the chatbot and its search tool work, and how to add a tool |
| [LANGUAGES.md](docs/LANGUAGES.md) | Adding a language, right-to-left rules, per-language conventions |
| [ONBOARDING.md](docs/ONBOARDING.md) | "Not sure where to start?": how it works and how to change its questions |
| [SITE_ARTWORK.md](docs/SITE_ARTWORK.md) | Logo, tab icons, Home picture, footer links |
| [HOW_TO_CONVERT_RESOURCES.md](docs/HOW_TO_CONVERT_RESOURCES.md) | Turning PTK resources into the chatbot's knowledge base |
| [apps/data/README.md](apps/data/README.md) | Python data pipeline setup |
| [AGENTS.md](AGENTS.md) | Rules for AI coding assistants on this project |
| [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) | Timeline, decisions, and background |

Meeting notes are also in `docs/`.

---

## What's Next

Open work is tracked in [GitHub issues](https://github.com/Dallas-College-AI-Club/PTK-HIA-website/issues). Beyond those:

- **Native speaker review** of the Spanish, Arabic, Burmese, and Swahili text
- **Saving "Was this helpful?" answers**, so the team can see which answers need work

### Later Phases

- Credential-evaluation guidance
- Childcare resource maps
- Text/WhatsApp access
- Funding plan for 3-year website maintenance

---

## Team

### AI Club

| Member | Focus |
|---|---|
| **Neftali** | Backend / RAG |
| **Deivi** | Database and backend; Spanish testing |
| **Yared** | Database and backend support |
| **Thanh** | Project documentation |
| **Jason** | Anything and everything |
| **Angie** | Frontend |
| **Varun** | Frontend (ESL page) |
| **Camrin** | Database and backend |
| **Tajh** | Data pipeline setup |
| **Azmin** | Backend / Guardrails |

Work is claimed through GitHub issues: create an issue and describe what you're working on.

### PTK

| Member | Role |
|---|---|
| **PTK President** | Main contact for decisions; forwards builds to officers for testing |
| **PTK officers** | Provide resource documents; test design, conversation flow, and languages |

**Advisor:** Prof. David Bracewell
