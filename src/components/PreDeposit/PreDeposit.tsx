import type React from "react";
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import PreDepositVaults, { type PreDepositVaultsProps } from "./PreDepositVaults";

type PreDepositProps = Omit<PreDepositVaultsProps, "currentRoute" | "onRouteChange"> & {
  setVaultListStatusFilter: (filter: "Active" | "Closed" | "All") => void;
  setVaultListSearchQuery: (query: string) => void;
};

const PreDeposit: React.FC<PreDepositProps> = ({ setVaultListStatusFilter, setVaultListSearchQuery, ...props }) => {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setVaultListStatusFilter("Active");
    setVaultListSearchQuery("");
  }, [setVaultListStatusFilter, setVaultListSearchQuery]);

  return (
    <div className="predeposit-root">
      <PreDepositVaults {...props} currentRoute={location.pathname} onRouteChange={(route) => navigate(route)} />
    </div>
  );
};

export default PreDeposit;
