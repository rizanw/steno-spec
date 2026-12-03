import type { APIRoute } from 'astro';
import { llmsShort } from '../lib/llms.js';
import { llmsSource } from '../lib/llms-source.js';

export const GET: APIRoute = async ({ site }) => {
  const { info, pages } = await llmsSource(site!);
  return new Response(llmsShort(info, pages), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
