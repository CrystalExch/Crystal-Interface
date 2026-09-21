export const LAUNCH_LOCKED = true;
export const LAUNCH_HOME = '/referrals';

const LAUNCH_PATHS = ['/referrals'];

export const isLaunchAllowed = (pathname: string): boolean => {
  if (!LAUNCH_LOCKED) return true;
  const path = String(pathname || '');
  return LAUNCH_PATHS.some((allowed) => path === allowed || path.startsWith(`${allowed}/`));
};
