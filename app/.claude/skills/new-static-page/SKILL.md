---
name: new-static-page
description: "Create a static content page (privacy policy, refund policy, cookies, about, etc.) as locale-suffixed MDX in src/content/pages/, rendered by the (pages)/[slug] dynamic route. Use when the user asks for a legal page, info page, static page, or says 'add a page for...', 'I need a refund policy', 'create an about page'."
argument-hint: "<page type and any specific details>"
user-invocable: true
---

# New Static Page — $ARGUMENTS

Create a static MDX content page based on the user's description.

## Step 1: Determine Page Details

From "$ARGUMENTS", figure out:
- **Page type:** privacy policy, terms of service, refund policy, cookies policy, about, FAQ, contact, etc.
- **Route slug:** e.g., `refund-policy`, `cookies`, `about`, `faq`
- **Content specifics:** any details the user mentioned (e.g., "30-day refund window", "we use Google Analytics cookies")

## Step 2: Register the Slug

All content pages render through one dynamic route, `src/app/[locale]/(pages)/[slug]/page.tsx`. Add the new slug to its `PAGE_SLUGS` array — unregistered slugs 404:

```ts
const PAGE_SLUGS = ['privacy-policy', 'terms-of-service', '<slug>'] as const;
```

## Step 3: Create the MDX Files

Create one locale-suffixed file per locale in `src/content/pages/` (`en` is required — it is the fallback for missing locales):

- `src/content/pages/<slug>.en.mdx`
- `src/content/pages/<slug>.zh.mdx`

The route gives every page a back link, a centered layout (max-w-3xl), and typography from `mdx-components.tsx`.

**MDX template** — the `meta` export drives the page header (title, description, last-updated date) and SEO:

```mdx
export const meta = {
  title: 'Page Title',
  description: 'One-line summary for search engines.',
  updated_at: 'YYYY-MM-DD',
};

## Section 1

Content here...

## Section 2

- List item 1
- List item 2

## Contact

If you have questions, please contact us at <SupportEmail>the email address provided on our website</SupportEmail>.
```

`<SupportEmail>` is registered in `mdx-components.tsx` and needs no import: with `SUPPORT_EMAIL` set it renders a mailto link; unset, it renders the fallback text between the tags. Write the fallback in the page's own language (e.g., zh pages get Chinese fallback text).

## Step 4: Generate Content

Write professional, complete content in Markdown. Guidelines:

- **Plain Markdown** — custom components like `<SupportEmail>` are available without imports
- **Be thorough** — cover all standard sections for that page type
- **Use standard Markdown** — `##` for headings, `-` for lists, `**text**` for emphasis
- **Keep it generic enough** to work for any SaaS but specific enough to be useful
- **Title, description, and updated date live in the `meta` export**, not in body headings
- **Include a "Contact" section** using `<SupportEmail>`

### Content guidelines by type:

**Refund Policy:** cancellation process, refund timeframe, eligible/ineligible items, how to request
**Cookie Policy:** what cookies are used, types (essential, analytics, marketing), how to manage, third-party cookies
**About:** company mission, what the product does, team info placeholder
**FAQ:** common questions about the service, billing, accounts, data
**Contact:** support hours, response time expectations, `<SupportEmail>` for the address

## Step 5: Verify

Run `pnpm build` to verify.

## Step 6: Report

Tell the user:
- Page URL: `/<slug>` (and `/<locale>/<slug>` for non-default locales)
- File locations: `src/content/pages/<slug>.{en,zh}.mdx`
- Suggest adding a link in the landing page footer (`src/blocks/footer.tsx`)

## Rules

1. **Locale-suffixed MDX in `src/content/pages/`** — `<slug>.en.mdx` + `<slug>.zh.mdx`, no `.tsx` pages in `(pages)/`
2. **Register every slug in `PAGE_SLUGS`** (`[slug]/page.tsx`) — unregistered slugs 404
3. **`meta` export carries title/description/date** — do not duplicate them as top-level headings
4. **`<SupportEmail>` for contact emails** — never hardcode an email address in MDX
5. **Slug format** — lowercase, hyphenated (e.g., `refund-policy`, not `refundPolicy`)
6. **`pnpm build` must pass** after creating the page
