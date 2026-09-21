export const LAUNCH_LOCKED = true;
export const LAUNCH_HOME = '/deposit';

const LAUNCH_PATHS = ['/deposit', '/earn/vaults', '/referrals'];

export const isLaunchAllowed = (pathname: string): boolean => {
  if (!LAUNCH_LOCKED) return true;
  const path = String(pathname || '');
  return LAUNCH_PATHS.some((allowed) => path === allowed || path.startsWith(`${allowed}/`));
};
