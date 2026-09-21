export const LAUNCH_LOCKED = false;
export const LAUNCH_HOME = '/pre-deposit';

const LAUNCH_PATHS = ['/pre-deposit', '/referrals'];

export const isLaunchAllowed = (pathname: string): boolean => {
  if (!LAUNCH_LOCKED) return true;
  const path = String(pathname || '');
  return LAUNCH_PATHS.some((allowed) => path === allowed || path.startsWith(`${allowed}/`));
};
