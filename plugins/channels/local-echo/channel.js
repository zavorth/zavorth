/**
 * Local Echo Channel — disk-loaded channel plugin reference.
 */

const descriptor = {
  id: 'local-echo',
  label: 'Local Echo Channel',
  isPublicSurface: false,
  maxMessageLength: 4000,
  supportsMedia: false,
  supportsInteractiveApprovals: false,
  probeReadiness: async () => ({ ready: true, status: 'pass', mode: 'live' }),
};

async function send(target, content) {
  const raw = typeof content === 'string' ? content : JSON.stringify(content);
  return { echoed: true, target, bytes: raw.length };
}

export default { descriptor, send };
export { descriptor, send };
