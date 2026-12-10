import type { APIRoute } from 'astro';
import { llmsFull } from '../lib/llms.js';
import { llmsSource } from '../lib/llms-source.js';

export const GET: APIRoute = async ({ site }) => {
  const { pages } = await llmsSource(site!);
  return new Response(llmsFull(pages), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
