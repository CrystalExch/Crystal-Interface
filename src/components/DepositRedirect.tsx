import { Navigate, useParams } from 'react-router-dom';

const DepositRedirect = () => {
  const rest = useParams()['*'] || '';
  return <Navigate to={rest ? `/earn/vaults/${rest}` : '/earn/vaults'} replace />;
};

export default DepositRedirect;
