import { ArrowLeft, Check, Crop, Globe2, ImagePlus, Info, MessageCircle, Send, X } from "lucide-react";
import type React from "react";
import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { decodeEventLog, encodeFunctionData, parseEther } from "viem";

import { CrystalRouterAbi } from "../../../abis/CrystalRouterAbi";
import monadicon from "../../../assets/monad.svg";
import { useLanguage } from "../../../contexts/LanguageContext";
import { settings } from "../../../settings";
import { showLoadingPopup, updatePopup } from "../../MemeTransactionPopup/MemeTransactionPopupManager";
import ImageCropModal from "./ImageCropModal";
import "./Launchpad.css";

interface LaunchpadFormData {
  name: string;
  ticker: string;
  description: string;
  image: File | null;
  telegram: string;
  discord: string;
  twitter: string;
  website: string;
}

interface LaunchLog {
  topics?: `0x${string}`[];
  data?: `0x${string}`;
}

interface LaunchResult {
  receipt?: {
    logs?: LaunchLog[];
    status?: string | number;
  };
}

interface LaunchAccount {
  connected: boolean;
  address?: string;
  chainId?: number;
  logout?: () => void;
}

interface LaunchpadProps {
  address: `0x${string}` | undefined;
  sendUserOperationAsync: (
    params: unknown,
    gasLimit?: bigint,
    priorityFee?: bigint,
    mainWallet?: boolean,
    privateKey?: string,
    nonce?: number,
    noReceipt?: boolean,
    returnReceipt?: boolean,
    retryCount?: number,
    address?: string,
  ) => Promise<LaunchResult>;
  account: LaunchAccount;
  setChain: () => void;
  setpopup: (n: number) => void;
  activechain: number;
  onTokenCreated?: (seed: {
    address: string;
    name: string;
    symbol: string;
    imageUrl: string;
    description: string;
    creator: string;
  }) => void;
}

const UPLOADER_URL = "https://launchpad-api.bhealthyfences.workers.dev/";
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const IMAGE_MIME_EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

const readImageSize = (file: File): Promise<{ w: number; h: number }> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ w: img.naturalWidth, h: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("unreadable image"));
    };
    img.src = url;
  });

const getErrorMessage = (error: unknown) => {
  if (error && typeof error === "object") {
    const candidate = error as { shortMessage?: unknown; message?: unknown };
    if (typeof candidate.shortMessage === "string") return candidate.shortMessage;
    if (typeof candidate.message === "string") return candidate.message;
  }
  return "The launch did not complete. Please try again.";
};

async function uploadToR2(key: string, body: File, contentType: string): Promise<string> {
  const response = await fetch(`${UPLOADER_URL}/${key}`, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body,
  });
  if (!response.ok) throw new Error(`Image upload failed (${response.status})`);
  const data = await response.json();
  return data.url;
}

const Launchpad: React.FC<LaunchpadProps> = ({ sendUserOperationAsync, account, setChain, setpopup, activechain, onTokenCreated }) => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const fileId = useId();
  const [formData, setFormData] = useState<LaunchpadFormData>({
    name: "",
    ticker: "",
    description: "",
    image: null,
    telegram: "",
    discord: "",
    twitter: "",
    website: "",
  });
  const [dragActive, setDragActive] = useState(false);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const originalImageRef = useRef<File | null>(null);
  const setImageRef = useRef<(file?: File) => void>(() => undefined);
  const [isLaunching, setIsLaunching] = useState(false);
  const [prebuyAmount, setPrebuyAmount] = useState("");
  const [showSocials, setShowSocials] = useState(false);
  const [error, setError] = useState("");

  const updateField = (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name } = event.target;
    let { value } = event.target;
    if (name === "ticker")
      value = value
        .replace(/[^a-zA-Z0-9]/g, "")
        .toUpperCase()
        .slice(0, 10);
    setError("");
    setFormData((previous) => ({ ...previous, [name]: value }));
  };

  const setImage = (file?: File) => {
    if (!file) return;
    if (isLaunching) return;
    if (!IMAGE_MIME_EXTENSIONS[file.type]) {
      setError(t("funImageTypeError"));
      return;
    }
    if (file.size > MAX_IMAGE_SIZE) {
      setError(t("funImageSizeError"));
      return;
    }
    setError("");
    originalImageRef.current = file;
    readImageSize(file)
      .then(({ w, h }) => (w === h ? applyImage(file) : setCropFile(file)))
      .catch(() => applyImage(file));
  };

  const applyImage = (file: File, preview?: string) => {
    setFormData((previous) => ({ ...previous, image: file }));
    if (preview) {
      setImagePreview(preview);
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => setImagePreview(event.target?.result as string);
    reader.readAsDataURL(file);
  };

  setImageRef.current = setImage;

  const openCropForCurrent = () => {
    const source = originalImageRef.current ?? formData.image;
    if (source && !isLaunching) setCropFile(source);
  };

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.kind === "file" && item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            event.preventDefault();
            setImageRef.current(file);
          }
          return;
        }
      }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  const clearImage = () => {
    setFormData((previous) => ({ ...previous, image: null }));
    setImagePreview(null);
    setCropFile(null);
    originalImageRef.current = null;
    const input = document.getElementById(fileId) as HTMLInputElement | null;
    if (input) input.value = "";
  };

  const handleLaunch = async () => {
    if (!account.connected) return setpopup(4);
    if (account.chainId !== activechain) return setChain();
    if (!formData.name.trim() || !formData.ticker.trim() || !formData.image) {
      setError("Add a name, ticker, and coin image before launching.");
      return;
    }
    if (["crystal", "crystal exchange"].includes(formData.name.trim().replace(/\s+/g, " ").toLowerCase())) {
      setError("That coin name is reserved. Choose another name.");
      return;
    }

    const prebuyRaw = prebuyAmount.trim();
    if (prebuyRaw && (!/^\d*\.?\d*$/.test(prebuyRaw) || !(Number(prebuyRaw) >= 0))) {
      setError("Enter the initial buy as a plain number of MON.");
      return;
    }

    setError("");
    setIsLaunching(true);
    const timestamp = Date.now();
    const txId = `create-token-${timestamp}`;
    try {
      const buyAmount = prebuyRaw && Number(prebuyRaw) > 0 ? parseEther(prebuyRaw) : 0n;
      showLoadingPopup?.(txId, {
        title: "Launching coin",
        subtitle: `Creating ${formData.name} ($${formData.ticker})`,
      });

      const extension = IMAGE_MIME_EXTENSIONS[formData.image.type] || "png";
      const imageKey = `img/${formData.ticker}-${timestamp}.${extension}`;
      const uploadedImageUrl = await uploadToR2(imageKey, formData.image, formData.image.type);

      updatePopup?.(txId, {
        title: "Launching coin",
        subtitle: `Creating ${formData.name} ($${formData.ticker})`,
        variant: "info",
        tokenImage: uploadedImageUrl,
      });

      const result = await sendUserOperationAsync(
        {
          uo: {
            target: settings.chainConfig[activechain].launchpadRouter,
            data: encodeFunctionData({
              abi: CrystalRouterAbi,
              functionName: "createToken",
              args: [
                formData.name.trim(),
                formData.ticker.trim(),
                uploadedImageUrl,
                formData.description.trim(),
                formData.twitter.trim(),
                formData.website.trim(),
                formData.telegram.trim(),
                formData.discord.trim(),
              ],
            }),
            value: buyAmount,
          },
        },
        15000000n,
        0n,
        false,
        "",
        0,
        false,
        true,
      );

      const receiptStatus = result?.receipt?.status;
      if (receiptStatus === "reverted" || receiptStatus === 0 || receiptStatus === "0x0") {
        throw new Error("The launch transaction reverted on chain.");
      }

      let tokenAddress = "";
      for (const log of result?.receipt?.logs ?? []) {
        if (!log.topics?.[0] || !log.data) continue;
        try {
          const decoded = decodeEventLog({
            abi: CrystalRouterAbi,
            eventName: "TokenCreated",
            topics: log.topics as [`0x${string}`, ...`0x${string}`[]],
            data: log.data,
          });
          const args = decoded.args as { token?: string };
          if (args.token) {
            tokenAddress = args.token;
            break;
          }
        } catch {
          // Ignore unrelated receipt logs.
        }
      }
      const destination = tokenAddress ? `/launchpad/${tokenAddress}` : "/launchpad";

      if (tokenAddress && account.address) {
        onTokenCreated?.({
          address: tokenAddress,
          name: formData.name.trim(),
          symbol: formData.ticker.trim(),
          imageUrl: uploadedImageUrl,
          description: formData.description.trim(),
          creator: account.address,
        });
      }

      updatePopup?.(txId, {
        title: "Coin is live",
        subtitle: `${formData.name} is now trading on Crystal.fun`,
        variant: "success",
        isLoading: false,
        isClickable: true,
        onClick: () => navigate(destination),
      });
      navigate(destination);
    } catch (launchError: unknown) {
      const message = getErrorMessage(launchError);
      setError(message);
      updatePopup?.(txId, {
        title: "Launch failed",
        subtitle: message,
        variant: "error",
        isLoading: false,
      });
    } finally {
      setIsLaunching(false);
    }
  };

  const isFormValid = Boolean(formData.name.trim() && formData.ticker.trim() && formData.image);

  return (
    <main className="create-coin-page">
      <div className="launchpad-top-bar">
        
      <section className="create-coin-heading" aria-labelledby="create-coin-title">
        <h1 id="create-coin-title">{t("funLaunchACoin")}</h1>
      </section>
      <div className="create-coin-topbar">
        <button className="create-coin-back" onClick={() => navigate("/launchpad")} type="button">
          <X size={16} /> 
        </button>
      </div>

      </div>

      <div className="create-coin-layout">
        <section className="create-coin-form-card" aria-label="Coin launch details">
          <div className="create-form-section">
            <div className="create-section-title">
              <div>
                <strong>{t("funCoinDetails")}</strong>
                <small>{t("funCoinDetailsHint")}</small>
              </div>
            </div>

            <div className="create-coin-basics">
              <div className="create-form-field create-name-field">
                <label htmlFor="coin-name">
                  {t("funCoinName")}
                </label>
                <input
                  id="coin-name"
                  name="name"
                  value={formData.name}
                  onChange={updateField}
                  placeholder={t("funNamePlaceholder")}
                  maxLength={32}
                  disabled={isLaunching}
                  aria-required="true"
                  aria-describedby="coin-name-count"
                />
                <small id="coin-name-count">{formData.name.length}/32</small>
              </div>
              <div className="create-form-field create-ticker-field">
                <label htmlFor="coin-ticker">
                  {t("funTicker")}
                </label>
                <div className="create-ticker-input">
                  <span aria-hidden="true">$</span>
                  <input
                    id="coin-ticker"
                    name="ticker"
                    value={formData.ticker}
                    onChange={updateField}
                    placeholder="CRYS"
                    maxLength={10}
                    disabled={isLaunching}
                    aria-required="true"
                  />
                </div>
              </div>
            </div>

            <div className="create-form-field">
              <label htmlFor="coin-description">
                {t("funDescription")}
              </label>
              <textarea
                id="coin-description"
                name="description"
                value={formData.description}
                onChange={updateField}
                placeholder={t("funDescribeYourCoin")}
                rows={4}
                maxLength={280}
                disabled={isLaunching}
                aria-describedby="coin-description-count"
              />
              <small id="coin-description-count">{formData.description.length}/280</small>
            </div>
          </div>

          <div className="create-form-section create-image-section">
            <div className="create-section-title">
              <div>
                <strong>{t("funCoinImage")}</strong>
              </div>
            </div>

            <div
              className={`create-upload ${dragActive ? "dragging" : ""} ${imagePreview ? "has-image" : ""}`}
              onDragEnter={(event) => {
                event.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={(event) => {
                event.preventDefault();
                setDragActive(false);
              }}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                setDragActive(false);
                setImage(event.dataTransfer.files?.[0]);
              }}
            >
              <label className="create-upload-main" htmlFor={fileId}>
                <input
                  id={fileId}
                  type="file"
                  accept="image/png,image/jpeg,image/gif,image/webp"
                  onChange={(event) => setImage(event.target.files?.[0])}
                  disabled={isLaunching}
                  aria-label={imagePreview ? t("funReplaceImageAria") : t("funChooseImageAria")}
                />
                {imagePreview ? (
                  <>
                    <img src={imagePreview} alt="Coin artwork preview" />
                    <span className="create-upload-details">
                      <strong>{formData.image?.name}</strong>
                      <small>{t("funClickToReplace")}</small>
                    </span>
                    <span className="create-upload-browse">{t("funReplace")}</span>
                  </>
                ) : (
                  <>
                    <span className="create-upload-icon">
                      <ImagePlus size={24} />
                    </span>
                    <span className="create-upload-details">
                      <strong>{t("funUploadCoinImage")}</strong>
                      <small>{t("funImageFormats")} · {t("funPasteHint")}</small>
                    </span>
                    <span className="create-upload-browse">{t("funChooseFile")}</span>
                  </>
                )}
              </label>
              {imagePreview && (
                <>
                  <button
                    className="create-upload-remove create-upload-crop"
                    type="button"
                    onClick={openCropForCurrent}
                    disabled={isLaunching}
                    aria-label={t("funCropAdjust")}
                    title={t("funCropAdjust")}
                  >
                    <Crop size={16} />
                  </button>
                  <button
                    className="create-upload-remove"
                    type="button"
                    onClick={clearImage}
                    aria-label={t("funRemoveImage")}
                  >
                    <X size={16} />
                  </button>
                </>
              )}
            </div>
            {cropFile && (
              <ImageCropModal
                file={cropFile}
                onCancel={() => setCropFile(null)}
                onApply={(cropped, preview) => {
                  applyImage(cropped, preview);
                  setCropFile(null);
                }}
              />
            )}
          </div>

          <div className={`create-form-section create-social-section ${showSocials ? "open" : ""}`}>
            <button
              className={`create-social-toggle ${showSocials ? "open" : ""}`}
              onClick={() => setShowSocials((value) => !value)}
              type="button"
              aria-expanded={showSocials}
              aria-controls="create-social-fields"
            >
              <span className="create-section-title">
                <span>
                  <strong>{t("funLinksAndSocial")}</strong>
                </span>
              </span>
              <span className="create-social-action">{showSocials ? t("funHideLinks") : t("funAddLinks")}</span>
            </button>

            {showSocials && (
              <div className="create-social-grid" id="create-social-fields">
                <label>
                  <span className="create-sr-only">Website</span>
                  <input maxLength={200} name="website" value={formData.website} onChange={updateField} placeholder={t("funWebsiteUrl")} />
                </label>
                <label>
                  <span className="create-sr-only">X or Twitter</span>
                  <input maxLength={200} name="twitter" value={formData.twitter} onChange={updateField} placeholder={t("funTwitterUrl")} />
                </label>
                <label>
                  <span className="create-sr-only">Telegram</span>
                  <input maxLength={200} name="telegram" value={formData.telegram} onChange={updateField} placeholder={t("funTelegramUrl")} />
                </label>
                <label>
                  <span className="create-sr-only">Discord</span>
                  <input maxLength={200} name="discord" value={formData.discord} onChange={updateField} placeholder={t("funDiscordUrl")} />
                </label>
              </div>
            )}
          </div>

          <div className="create-form-section">
            <div className="create-section-title">
              <div>
                <strong>{t("funInitialBuy")}</strong>
                <small>{t("funInitialBuyHint")}</small>
              </div>
            </div>
            <div className="create-prebuy-row">
              <div className="create-prebuy-input">
                <input
                  type="number"
                  value={prebuyAmount}
                  onChange={(event) => setPrebuyAmount(event.target.value)}
                  placeholder="0.00"
                  min="0"
                  step="0.1"
                  disabled={isLaunching}
                  aria-label="Initial buy amount"
                />
                <span>
                  <img src={monadicon} alt="" /> MON
                </span>
              </div>
              <div className="create-prebuy-presets" aria-label="Initial buy presets">
                {[1, 5, 10, 25].map((amount) => (
                  <button key={amount} type="button" onClick={() => setPrebuyAmount(String(amount))}>
                    {amount}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {error && (
            <div className="create-error" role="alert">
              <Info size={15} />
              <span>{error}</span>
            </div>
          )}

          <div className="create-launch-dock">
            <button
              className="create-launch-button"
              onClick={handleLaunch}
              disabled={(account.connected && account.chainId === activechain && !isFormValid) || isLaunching}
              type="button"
            >
              {isLaunching ? (
                <>
                  <span className="create-spinner" /> {t("funConfirmInWallet")}
                </>
              ) : !account.connected ? (
                t("funConnectToLaunch")
              ) : account.chainId !== activechain ? (
                `Switch to ${settings.chainConfig[activechain].name}`
              ) : (
                <>{t("create")} {formData.ticker ? `$${formData.ticker}` : t("funCoinWord")}</>
              )}
            </button>
          </div>
        </section>

        <aside className="create-preview-column">
          <div className="create-preview-card">
            <div className="create-preview-art">
              {imagePreview ? (
                <img src={imagePreview} alt="Coin preview" />
              ) : (
                <div className="create-preview-placeholder">
                  <span>
                    <ImagePlus size={30} />
                  </span>
                  <small>{t("funCoinArtwork")}</small>
                </div>
              )}
              <span className="create-preview-live">
                <i /> Just launched
              </span>
            </div>
            <div className="create-preview-body">
              <div className="create-preview-name">
                <div>
                  <strong>{formData.name || t("funYourCoinName")}</strong>
                  <small>${formData.ticker || "TICKER"}</small>
                </div>
                <span>0s</span>
              </div>
              <p>{formData.description || t("funDescriptionPreview")}</p>
              <div className="create-preview-metrics">
                <span>
                  <small>{t("boardMarketCap")}</small>
                  <strong>0 MON</strong>
                </span>
                <span>
                  <small>{t("funBonding")}</small>
                  <strong>0%</strong>
                </span>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
};

export default Launchpad;
