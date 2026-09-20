import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LAUNCH_HOME, isLaunchAllowed } from '../launchMode';

const LaunchGate = () => {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (isLaunchAllowed(location.pathname)) return;
    navigate(LAUNCH_HOME, { replace: true });
    const timer = setTimeout(() => {
      if (!isLaunchAllowed(window.location.pathname)) window.location.replace(LAUNCH_HOME);
    }, 400);
    return () => clearTimeout(timer);
  }, [location.pathname, navigate]);

  return null;
};

export default LaunchGate;
