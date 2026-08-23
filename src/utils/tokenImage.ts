// nadfun serves token art at full resolution — commonly 1024x1024 and up to
// 1.2 MB — with no cache headers, and every one of those is decoded and
// downscaled by the browser to a ~44px avatar. a 1024x1024 png costs about 4 MB
// of memory to decode, so a list of dozens of tokens spends its frame budget
// painting art nobody sees at that size, and rescrolling refetches all of it.
//
// routing through an image resizer returns a few-KB webp thumbnail with a one
// year cache instead. measured on a real token: 1212 KB -> 2 KB.
const RESIZER = 'https://wsrv.nl/';

export const tokenImageUrl = (url: string | undefined | null, size = 96): string => {
  const raw = String(url ?? '');
  // only proxy real remote images; data uris and local assets are already cheap
  if (!raw.startsWith('https://') || raw.startsWith(RESIZER)) return raw;
  // we = never upscale, so an image smaller than the box is passed through
  return `${RESIZER}?url=${encodeURIComponent(raw)}&w=${size}&h=${size}&fit=cover&we&output=webp&q=80`;
};
