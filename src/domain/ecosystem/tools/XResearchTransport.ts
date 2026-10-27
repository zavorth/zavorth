import type { XResearchPost } from './XResearchClient.js';

/**
 * XResearchTransport — the injectable HTTP seam for the X research tools.
 * Tests inject a fake; production uses the global fetch.
 */

export interface XResearchTransport {
  request(
    url: string,
    init: { method: string; headers: Record<string, string> },
  ): Promise<{ status: number; body: () => Promise<unknown> }>;
}

/**
 * Renders posts for the LLM: readable, metric-bearing, token-disciplined.
 * Long posts are cut at the display limit; the id is always included so the
 * agent can chain x_read_post for the full context when needed.
 */
export function renderXResearchPosts(posts: XResearchPost[], context: string): string {
  if (posts.length === 0) {
    return `No X posts found ${context}.`;
  }
  const lines = posts.map((post, index) => {
    const when = post.createdAt ? ` at ${post.createdAt}` : '';
    const metrics = `[${post.likes} likes, ${post.reposts} reposts, ${post.replies} replies]`;
    const text = post.text.length > 280 ? `${post.text.slice(0, 277)}...` : post.text;
    return `${index + 1}. @${post.authorUsername} (${post.authorName})${when} ${metrics}\n   ${text}\n   https://x.com/i/status/${post.id}`;
  });
  return `X posts ${context}:\n\n${lines.join('\n\n')}`;
}
