import type React from "react";
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useLanguage } from "../../contexts/LanguageContext";
import PreDepositVaults, { type PreDepositVaultsProps } from "./PreDepositVaults";

import "../Earn/Earn.css";

type PreDepositProps = Omit<PreDepositVaultsProps, "currentRoute" | "onRouteChange"> & {
  setVaultListStatusFilter: (filter: "Active" | "Closed" | "All") => void;
  setVaultListSearchQuery: (query: string) => void;
};

const PreDeposit: React.FC<PreDepositProps> = ({ setVaultListStatusFilter, setVaultListSearchQuery, ...props }) => {
  const { t } = useLanguage();

  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setVaultListStatusFilter("Active");
    setVaultListSearchQuery("");
  }, [setVaultListStatusFilter, setVaultListSearchQuery]);

  return (
    <div className="earn-page-container">
      <div className="portfolio-top-row">
        <div className="portfolio-tab-selector" style={{ height: "100%" }}>
          <div className="earn-toggle" data-active="pre-deposit">
            <button
              type="button"
              className="earn-toggle-tab active"
              onClick={() => {
                props.setSelectedVaultStrategy(null);
                navigate("/pre-deposit");
              }}
            >
              {t("preDeposit")}
            </button>
          </div>
        </div>
      </div>

      <div className="earn-content">
        <PreDepositVaults {...props} currentRoute={location.pathname} onRouteChange={(route) => navigate(route)} />
      </div>
    </div>
  );
};

export default PreDeposit;
