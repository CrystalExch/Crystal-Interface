// nadfun serves token art at full resolution — commonly 1024x1024 and up to
// 1.2 MB — with no cache headers, and every one of those is decoded and
// downscaled by the browser to a ~44px avatar. a 1024x1024 png costs about 4 MB
// of memory to decode, so a list of dozens of tokens spends its frame budget
// painting art nobody sees at that size, and rescrolling refetches all of it.
//
// nadapp fronts its own storage with cloudflare image resizing, so art it hosts
// is resized by the origin that already holds it. that keeps the request on one
// host and avoids the cold miss a proxy pays, where it has to pull the full size
// original itself before it can answer at all. measured: 142 KB -> 669 B.
const NADAPP = 'https://storage.nadapp.net/';
// a couple thousand tokens keep their art on ipfs gateways and one off hosts
// that cannot resize anything. those still need a proxy or the browser eats the
// full size original
const RESIZER = 'https://wsrv.nl/';

export const tokenImageUrl = (url: string | undefined | null, size = 100, quality = 25): string => {
  const raw = String(url ?? '');
  // only proxy real remote images; data uris and local assets are already cheap
  if (!raw.startsWith('https://') || raw.startsWith(RESIZER)) return raw;

  if (raw.startsWith(NADAPP)) {
    const path = raw.slice(NADAPP.length);
    // an already transformed url would otherwise get a second set of params
    if (path.startsWith('cdn-cgi/')) return raw;
    return `${NADAPP}cdn-cgi/image/width=${size},height=${size},fit=cover,quality=${quality},format=auto/${path}`;
  }

  // we = never upscale, so an image smaller than the box is passed through
  return `${RESIZER}?url=${encodeURIComponent(raw)}&w=${size}&h=${size}&fit=cover&we&output=webp&q=80`;
};
