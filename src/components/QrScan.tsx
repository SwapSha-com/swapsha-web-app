import log from "loglevel";
import QrScanner from "qr-scanner";
import { Show, createSignal, onCleanup, onMount } from "solid-js";

import { Side } from "../consts/Enums";
import { useCreateContext } from "../context/Create";
import { useGlobalContext } from "../context/Global";
import "../style/qrscan.scss";
import { drawCameraPreview } from "../utils/cameraPreview";
import {
    DestinationInputStatus,
    DestinationInputType,
    parseDestinationInput,
} from "../utils/destinationInput";

const QrScan = () => {
    let qrRef!: HTMLVideoElement;
    let previewRef!: HTMLCanvasElement;
    let qrScanner: QrScanner | undefined;
    let stopPreview: (() => void) | undefined;

    const {
        pair,
        setPair,
        minerFee,
        setAddressValid,
        setOnchainAddress,
        setInvoice,
        setAmountChanged,
        setReceiveAmount,
        setSendAmount,
    } = useCreateContext();
    const { t, notify, pairs } = useGlobalContext();

    const [camera, setCamera] = createSignal<boolean>(false);
    const [scanning, setScanning] = createSignal(false);

    onMount(async () => {
        const hasCamera = await QrScanner.hasCamera();
        log.debug("Has camera to scan QR codes:", hasCamera);
        setCamera(hasCamera);
    });

    const handleScan = async (data: string) => {
        const scannedValue = data.trim();
        log.debug("scanned qr code:", scannedValue);

        setAddressValid(false);

        const result = await parseDestinationInput(
            scannedValue,
            pair(),
            pairs(),
            minerFee(),
        );

        if (result.status === DestinationInputStatus.Invalid) {
            notify("error", t("invalid_address", { asset: pair().toAsset }));
        }

        if (result.status !== DestinationInputStatus.Valid) {
            return;
        }

        if (result.amount !== undefined) {
            setAmountChanged(Side.Receive);
            setReceiveAmount(result.amount.receiveAmount);
            setSendAmount(result.amount.sendAmount);
        }

        if (result.switched) {
            setPair(result.nextPair);
            notify("success", t("switch_paste"));
        }

        if (result.destination.type === DestinationInputType.Invoice) {
            setOnchainAddress("");
            setInvoice(result.destination.invoice);
        } else {
            setAddressValid(true);
            setOnchainAddress(result.destination.address);
        }
    };

    // Dec 24 (a reviewer): on an iPhone the camera came on but its picture
    // never showed, only the scan frame over the page. The area shows before
    // the camera starts, on a dark background, and the live view is drawn on
    // a canvas (drawCameraPreview): showing the area first did not bring the
    // picture back by itself.
    const startScan = () => {
        setScanning(true);
        if (qrScanner === undefined) {
            qrScanner = new QrScanner(
                qrRef,
                (result) => {
                    void handleScan(result.data);
                    stopScan();
                },
                {
                    // The library's own pace: scanning every frame would
                    // take time from drawing the live view
                    maxScansPerSecond: 25,
                    highlightScanRegion: true,
                    onDecodeError: () => {},
                },
            );
        }
        stopPreview?.();
        stopPreview = drawCameraPreview(qrRef, previewRef);
        qrScanner
            .start()
            .then(() => {
                log.debug("qr scanner started");
                try {
                    void qrRef.play()?.catch(() => undefined);
                } catch {
                    // Playing is the browser's to refuse; the scanner runs on
                }
            })
            .catch((err) => {
                log.error("error starting qr scanner: ", err);
                notify("error", t("error_starting_qr_scanner"));
                stopScan();
            });
    };

    const stopScan = () => {
        stopPreview?.();
        stopPreview = undefined;
        if (qrScanner !== undefined) {
            log.debug("stopping qr scanner");
            qrScanner.destroy();
            qrScanner = undefined;
        }
        setScanning(false);
    };

    onCleanup(() => {
        stopScan();
    });

    // Dec 24: a camera button at the right end of the address box, in place
    // of the full-width Scan QR Code button. The camera area covers the
    // swap's card (positioned against .frame, not the address box).
    return (
        <Show when={camera()}>
            <button
                type="button"
                class="qr-scan-button"
                data-testid="qr-scan-button"
                aria-label={t("scan_qr_code")}
                title={t("scan_qr_code")}
                onClick={startScan}>
                <svg
                    viewBox="0 0 24 24"
                    width="22"
                    height="22"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true">
                    <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
                    <circle cx="12" cy="13" r="3.6" />
                </svg>
            </button>
            <div
                id="video-wrapper"
                data-testid="qr-video-wrapper"
                style={scanning() ? "display: block" : "display: none"}>
                <video id="qr-scanner" ref={qrRef} playsinline muted autoplay />
                <canvas
                    class="qr-preview"
                    data-testid="qr-preview"
                    ref={previewRef}
                    aria-hidden="true"
                />
                <p class="qr-hint">{t("scan_qr_hint")}</p>
                <button
                    type="button"
                    class="close-qr"
                    aria-label={t("close_qr_scanner")}
                    onClick={stopScan}>
                    X
                </button>
            </div>
        </Show>
    );
};

export default QrScan;
