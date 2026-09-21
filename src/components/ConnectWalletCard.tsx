import { useEffect, useRef } from 'react';
import { AuthCard, useAuthContext } from '@account-kit/react';

const ConnectWalletCard = () => {
  const { setAuthStep } = useAuthContext();
  const jumped = useRef(false);

  useEffect(() => {
    if (jumped.current) return;
    jumped.current = true;
    setAuthStep({ type: 'pick_eoa' });
  }, [setAuthStep]);

  return <AuthCard />;
};

export default ConnectWalletCard;
