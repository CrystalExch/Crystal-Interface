import React, { useState } from 'react';
import cancelOrder from '../../../scripts/cancelOrder';
import { useLanguage } from '../../../contexts/LanguageContext';
import { resolveCore } from '../../../utils/cores';
import './CancelButton.css';

interface CancelButtonProps {
  order: any;
  router: any;
  refetch: any;
  sendUserOperationAsync: any;
  setChain: any;
  market: any;
  className?: string;
  onCancelFailed?: (error: any, order?: any) => void;
}

const CancelButton: React.FC<CancelButtonProps> = ({ order, router, refetch, sendUserOperationAsync, setChain, market, className = 'cancel-button', onCancelFailed }) => {
  const { t } = useLanguage();
  const [isSigning, setIsSigning] = useState(false);

  const handleCancel = async () => {
    if (isSigning) return;
    // the order is cancelled on the core its market lives on
    const orderRouter = resolveCore(activechain, market?.core, router);
    if (!orderRouter) return;
    try {
      await setChain();
      setIsSigning(true);
      await cancelOrder(
        sendUserOperationAsync,
        orderRouter,
        order[3] == 1
          ? market.quoteAddress
          : market.baseAddress,
        order[3] == 1
          ? market.baseAddress
          : market.quoteAddress,
        BigInt(order[0]),
        BigInt(order[1]),
        BigInt(Math.floor(Date.now() / 1000) + 900)
      );
      refetch()
    } catch (error) {
      onCancelFailed?.(error, order);
    } finally {
      setIsSigning(false);
    }
  };

  return (
    <div className={`${className} ${isSigning ? 'signing' : ''}`} onClick={handleCancel}>
      {isSigning ? (
                <div className="cancel-button-content">
        <div className="cancel-button-loading-spinner"></div>
        </div>
      ) : (
        <span>{t('cancel')}</span>
      )}
    </div>
  );
};

export default CancelButton;
