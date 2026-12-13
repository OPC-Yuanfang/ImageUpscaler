import { toolGuides } from '@/lib/upscaler/llms';

export const revalidate = 3600;

export function GET() {
  return new Response(toolGuides(), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
