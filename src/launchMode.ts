export const LAUNCH_LOCKED = false;
export const DEPOSIT_PAGE_ENABLED = false;
export const LAUNCH_HOME = '/deposit/0x020f863A6212A9ED5cAa73A087E62aCD371B7334';

const LAUNCH_PATHS = ['/deposit', '/referrals'];

export const isLaunchAllowed = (pathname: string): boolean => {
  if (!LAUNCH_LOCKED) return true;
  const path = String(pathname || '');
  return LAUNCH_PATHS.some((allowed) => path === allowed || path.startsWith(`${allowed}/`));
};
