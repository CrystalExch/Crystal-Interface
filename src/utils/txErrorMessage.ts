const txErrorMessage = (error: any, fallback = 'Transaction failed'): string => {
  const short = error?.shortMessage || error?.cause?.shortMessage;
  if (typeof short === 'string' && short.trim()) return short.trim();
  const raw = String(error?.message ?? '');
  if (!raw.trim()) return fallback;
  const cut = raw.search(/Request Arguments:|Arguments:|Contract Call:|Raw Call Arguments:|Details:|Version: viem/);
  const head = (cut >= 0 ? raw.slice(0, cut) : raw).trim();
  const line = head.split('\n').map((l) => l.trim()).filter(Boolean)[0] || '';
  return line || fallback;
};

export default txErrorMessage;
