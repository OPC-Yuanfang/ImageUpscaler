import { toolDirectory } from '@/lib/upscaler/llms';

export const revalidate = 3600;

export function GET() {
  return new Response(toolDirectory(), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
