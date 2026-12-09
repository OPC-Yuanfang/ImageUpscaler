import { ArrowUpRight } from 'lucide-react';

import { Link } from '@/core/i18n/navigation';
import { cn } from '@/lib/utils';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { buttonVariants } from '@/components/ui/button';

export interface ToolSectionTable {
  headers: string[];
  rows: string[][];
}

export interface ToolSection {
  heading: string;
  body: string[];
  table?: ToolSectionTable;
  /** Paragraph(s) rendered directly below the table, if any. */
  after?: string | string[];
}

export interface ToolFaqItem {
  q: string;
  a: string;
}

export interface RelatedToolCard {
  href: string;
  name: string;
  description: string;
}

export interface ToolPageViewProps {
  shortName: string;
  homeLabel: string;
  h1: string;
  intro: string;
  workbench: React.ReactNode;
  sections: ToolSection[];
  stepsTitle: string;
  steps: string[];
  faqTitle: string;
  faq: ToolFaqItem[];
  relatedTitle: string;
  relatedNote: string;
  relatedTools: RelatedToolCard[];
  ctaLabel: string;
}

/**
 * Renders a body string that may contain `[label](/target)` inline links.
 * Internal targets use the locale-aware Link; http(s) targets open in a new tab.
 */
function InlineText({ text }: { text: string }) {
  const parts = text.split(/(\[[^\]]+\]\([^)]+\))/g);
  return (
    <>
      {parts.map((part, i) => {
        const match = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        if (!match) return part;
        const [, label, href] = match;
        const className =
          'text-primary font-medium underline underline-offset-2 hover:opacity-80';
        if (href.startsWith('http')) {
          return (
            <a
              key={i}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className={className}
            >
              {label}
            </a>
          );
        }
        return (
          <Link key={i} href={href} className={className}>
            {label}
          </Link>
        );
      })}
    </>
  );
}

function SectionTable({ table }: { table: ToolSectionTable }) {
  return (
    <div className="border-border/60 mt-4 overflow-x-auto rounded-xl border">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            {table.headers.map((header) => (
              <th
                key={header}
                className="text-muted-foreground bg-muted/50 border-border/60 border-b px-3.5 py-2.5 text-left font-semibold"
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, ri) => (
            <tr
              key={ri}
              className="border-border/40 not-last:border-b"
            >
              {row.map((cell, ci) => (
                <td
                  key={ci}
                  className={cn(
                    'border-border/40 px-3.5 py-2.5 align-top tabular-nums',
                    ci === 0 ? 'font-medium' : 'text-foreground/85'
                  )}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ToolPageView({
  shortName,
  homeLabel,
  h1,
  intro,
  workbench,
  sections,
  stepsTitle,
  steps,
  faqTitle,
  faq,
  relatedTitle,
  relatedNote,
  relatedTools,
  ctaLabel,
}: ToolPageViewProps) {
  return (
    <>
      <section className="px-4 pt-6 pb-12 sm:pt-8 sm:pb-14">
        <div className="mx-auto max-w-6xl">
          {/* Breadcrumb */}
          <nav
            aria-label="Breadcrumb"
            className="text-muted-foreground flex items-center gap-1.5 text-xs"
          >
            <Link href="/" className="hover:text-foreground transition-colors">
              {homeLabel}
            </Link>
            <span aria-hidden="true">›</span>
            <span className="text-foreground/75">{shortName}</span>
          </nav>

          <h1 className="mt-4 max-w-3xl text-3xl leading-[1.15] font-bold tracking-tight sm:text-4xl">
            {h1}
          </h1>
          <p className="text-muted-foreground mt-3 max-w-3xl text-base leading-relaxed sm:text-lg">
            {intro}
          </p>

          <div className="mt-8">{workbench}</div>
        </div>
      </section>

      {/* Dedicated sections */}
      <section className="px-4 pb-4 sm:px-6">
        <div className="mx-auto max-w-3xl space-y-6">
          {sections.map((section) => (
            <section
              key={section.heading}
              className="bg-muted/35 border-border/40 rounded-2xl border p-5 sm:p-7"
            >
              <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
                {section.heading}
              </h2>
              {section.body.map((paragraph) => (
                <p
                  key={paragraph.slice(0, 32)}
                  className="text-muted-foreground mt-3 leading-relaxed first:mt-3"
                >
                  <InlineText text={paragraph} />
                </p>
              ))}
              {section.table && <SectionTable table={section.table} />}
              {section.after &&
                (Array.isArray(section.after) ? section.after : [section.after]).map(
                  (paragraph) => (
                    <p
                      key={paragraph.slice(0, 32)}
                      className="text-muted-foreground mt-3 text-sm leading-relaxed"
                    >
                      <InlineText text={paragraph} />
                    </p>
                  )
                )}
            </section>
          ))}

          {/* Steps */}
          <section className="border-border/40 rounded-2xl border p-5 sm:p-7">
            <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
              {stepsTitle}
            </h2>
            <ol className="mt-4 space-y-4">
              {steps.map((step, i) => (
                <li key={step.slice(0, 32)} className="flex gap-4">
                  <span className="text-primary shrink-0 font-mono text-sm font-semibold tabular-nums">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <p className="text-muted-foreground text-sm leading-relaxed">
                    {step}
                  </p>
                </li>
              ))}
            </ol>
          </section>

          {/* FAQ */}
          <section>
            <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
              {faqTitle}
            </h2>
            <Accordion className="bg-card border-border/60 mt-4 rounded-2xl border px-5">
              {faq.map((item) => (
                <AccordionItem key={item.q} value={item.q}>
                  <AccordionTrigger className="text-sm font-medium sm:text-base">
                    {item.q}
                  </AccordionTrigger>
                  <AccordionContent className="text-muted-foreground text-sm leading-relaxed">
                    {item.a}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </section>

          {/* Related tools */}
          <section>
            <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
              {relatedTitle}
            </h2>
            <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
              {relatedNote}
            </p>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {relatedTools.map((tool) => (
                <Link
                  key={tool.href}
                  href={tool.href}
                  className="group bg-card border-border/60 hover:border-primary/60 rounded-xl border p-4 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{tool.name}</span>
                    <ArrowUpRight className="text-muted-foreground group-hover:text-primary size-4 shrink-0 transition-colors" />
                  </div>
                  <p className="text-muted-foreground mt-1.5 text-sm leading-relaxed">
                    {tool.description}
                  </p>
                </Link>
              ))}
            </div>
          </section>

          {/* Back-to-workbench CTA */}
          <div className="pb-16 text-center sm:pb-20">
            <a href="#workbench" className={cn(buttonVariants())}>
              {ctaLabel}
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
