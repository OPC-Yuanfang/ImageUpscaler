'use client';

import { useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import {
  importFromKieSpec,
  importFromOpenApi,
  parseModelDescriptor,
  type ModelDescriptor,
} from '@/lib/ai-model-config';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

// ─── component ───────────────────────────────────────────────────────────────

export function SpecEditor({
  value,
  onChange,
  endpointId,
  provider = 'fal',
  onModelIdSuggest,
}: {
  value: string;
  onChange: (spec: string) => void;
  endpointId: string;
  provider?: string;
  /** Lets the importer correct the form's model id (kie docs carry the
   * authoritative enum). Only wired in create mode — ids are immutable. */
  onModelIdSuggest?: (id: string) => void;
}) {
  const t = useTranslations('admin');
  const [importing, setImporting] = useState(false);
  const [kieUrl, setKieUrl] = useState('');

  const parsed: ModelDescriptor | null = parseModelDescriptor(value);

  /** The endpoint id on the form IS the source of truth for fal (the openapi
   * URL is built from it). For kie it seeds the docs reverse-lookup. */
  async function handleImport() {
    if (!endpointId) return;
    setImporting(true);
    try {
      const fetchVia = async (payload: Record<string, unknown>) => {
        const res = await fetch('/api/admin/ai-models/openapi', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (data.code !== 0) throw new Error(data.message || 'fetch failed');
        return data.data;
      };
      const capability = () => {
        const capabilitySelect = document.querySelector<HTMLButtonElement>(
          '[data-slot="select-trigger"][aria-label="capability"], [id="capability"]'
        );
        return (capabilitySelect?.textContent || 'image2video').trim();
      };

      let draft;
      if (provider === 'kie') {
        // Manual doc URL wins when present; otherwise reverse-lookup the
        // model id via the docs index server-side.
        const result = kieUrl.trim()
          ? await fetchVia({ url: kieUrl.trim() })
          : await fetchVia({ provider: 'kie', modelId: endpointId });
        draft = importFromKieSpec({
          spec: result.spec,
          modelId: endpointId,
          capability: capability(),
          pageUrl: result.pageUrl,
        });
        if (draft.descriptor.endpointId !== endpointId) {
          onModelIdSuggest?.(draft.descriptor.endpointId);
        }
      } else {
        // Two sources: queue openapi = schema base; model page = fal's own UI
        // overlay (important flags + richer enums). Page fetch failure is
        // non-fatal — base import still works, display just falls back.
        const openapi = await fetchVia({
          url: `https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=${endpointId}`,
        });
        let overlay = null;
        try {
          overlay = await fetchVia({
            url: `https://fal.ai/models/${endpointId}`,
          });
        } catch {
          /* overlay optional */
        }
        draft = importFromOpenApi(openapi, endpointId, capability(), overlay);
      }

      onChange(JSON.stringify(draft.descriptor, null, 2));
      for (const w of draft.warnings) toast.warning(w);
      toast.success(t('ai_models.spec_imported'));
    } catch (error: any) {
      toast.error(`${t('ai_models.spec_import_failed')}: ${error.message}`);
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <Label className="text-xs">{t('ai_models.spec_field')}</Label>
        <div className="flex items-center gap-1.5">
          {parsed ? (
            <Badge variant="default">
              {t('ai_models.spec_ok', { fields: parsed.fields.length })}
            </Badge>
          ) : (
            <Badge variant="secondary">{t('ai_models.spec_pending')}</Badge>
          )}
          <Button
            variant="outline"
            size="sm"
            className="h-7 px-2 text-xs"
            disabled={!endpointId || importing}
            onClick={handleImport}
          >
            <Download className="size-3" />
            {importing ? t('ai_models.importing') : t('ai_models.spec_import')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => {
              // Re-validate + bump revision on explicit refresh (doc §6.5.7).
              const current = parseModelDescriptor(value);
              if (!current) return;
              onChange(
                JSON.stringify(
                  { ...current, revision: `reviewed-${Date.now()}` },
                  null,
                  2
                )
              );
            }}
          >
            <RefreshCw className="size-3" />
            {t('ai_models.spec_review')}
          </Button>
        </div>
      </div>
      {provider === 'kie' && (
        <Input
          value={kieUrl}
          onChange={(e) => setKieUrl(e.target.value)}
          placeholder={t('ai_models.kie_doc_url_placeholder')}
          className="text-xs"
        />
      )}
      <Textarea
        rows={6}
        className="field-sizing-fixed font-mono text-xs"
        value={value}
        placeholder={t('ai_models.spec_placeholder')}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && !parsed && (
        <p className="text-destructive text-xs">
          {t('ai_models.spec_invalid')}
        </p>
      )}
    </div>
  );
}
