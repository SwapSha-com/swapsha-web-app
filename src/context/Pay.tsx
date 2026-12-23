import {
    type LockupTransaction,
    getChainSwapTransactions,
    getReverseTransaction,
    postChainSwapDetails,
} from "boltz-swaps/client";
import { SwapType } from "boltz-swaps/types";
import { getTransaction } from "boltz-swaps/utxo";
import log from "loglevel";
import {
    type Accessor,
    type JSX,
    type Setter,
    createContext,
    createEffect,
    createSignal,
    on,
    useContext,
} from "solid-js";

import { hiddenInformation } from "../components/settings/PrivacyMode";
import { BTC, SHA256, smallUnitName } from "../consts/Assets";
import { swapStatusPending, swapStatusSuccess } from "../consts/SwapStatus";
import { createSwapModifier } from "../hooks/useModifySwap";
import { getTransactionOutSpend } from "../utils/blockchain";
import {
    isPositivePersistedAmount,
    withChainSwapQuoteLock,
} from "../utils/chainSwapQuote";
import {
    claim,
    createSubmarineSignature,
    createTheirPartialChainSwapSignature,
    findSwapOutputVout,
} from "../utils/claim";
import { formatError } from "../utils/errors";
import { getPair } from "../utils/helper";
import { isSwapClaimable } from "../utils/rescue";
import {
    SwapCheckError,
    SwapCheckProgress,
    SwapCheckWait,
    assertProviderLockupClaimable,
} from "../utils/swapChecks";
import type {
    ChainSwap,
    ReverseSwap,
    SomeSwap,
    SubmarineSwap,
} from "../utils/swapCreator";
import { useGlobalContext } from "./Global";

type SwapStatus = {
    id: string;
    status: string;

    failureReason?: string;
    transaction?: SwapStatusTransaction;
};

export type PayContextType = {
    failureReason: Accessor<string>;
    setFailureReason: Setter<string>;
    swap: Accessor<SomeSwap | null>;
    setSwap: Setter<SomeSwap | null>;
    swapStatus: Accessor<string>;
    setSwapStatus: Setter<string>;
    swapStatusTransaction: Accessor<SwapStatusTransaction>;
    setSwapStatusTransaction: Setter<SwapStatusTransaction>;
    refundableUTXOs: Accessor<
        (Partial<LockupTransaction> & Pick<LockupTransaction, "hex">)[]
    >;
    setRefundableUTXOs: Setter<
        (Partial<LockupTransaction> & Pick<LockupTransaction, "hex">)[]
    >;
    shouldIgnoreBackendStatus: Accessor<boolean>;
    setShouldIgnoreBackendStatus: Setter<boolean>;
    claimSwap: (swapId: string, data: SwapStatus) => Promise<void>;
    isSwapClaiming: (swapId: string) => boolean;
    /** What a swap's claim is waiting for right now, if anything */
    claimWait: (swapId: string) => ClaimWait | undefined;
};

/**
 * Why a claim has not gone out yet. With `confirmations` and `needed` it is
 * the swap's normal course (the provider's lockup confirming) and the swap's
 * page shows it as progress; without, it is something to tell the user.
 */
export type ClaimWait = {
    message: string;
    confirmations?: number;
    needed?: number;
};

const PayContext = createContext<PayContextType>();

type SwapStatusTransaction = {
    hex?: string;
    id?: string;
};

// Lockups whose provider claim the page helps sign cooperatively (MuSig2).
// The provider sends the message to sign, SIGHASH_UNIFIED (0x21) for a BTC
// lockup on the BLAKE2b chain, and the page adds its partial signature.
const coopClaimableSymbols = [BTC, SHA256];

/** B4 (D67): how long the page waits before it tries a held claim again */
export const claimRetryMs = 15_000;

const PayProvider = (props: { children: JSX.Element }) => {
    const {
        t,
        deriveKey,
        getSwap,
        privacyMode,
        notify,
        pairs,
        modifySwapStorage,
        zeroConf,
        getSwaps,
    } = useGlobalContext();
    const [failureReason, setFailureReason] = createSignal<string>("");
    const [swap, setSwap] = createSignal<SomeSwap | null>(null, {
        // To allow updating properties of the swap object without replacing it completely
        equals: () => false,
    });

    // Locked read-modify-write of a stored swap that also keeps the displayed
    // swap signal in sync. PayProvider cannot call usePayContext on itself, so
    // it builds the helper directly from the factory.
    const modifySwap = createSwapModifier(modifySwapStorage, swap, setSwap);
    const [swapStatus, setSwapStatus] = createSignal<string>("");
    const [swapStatusTransaction, setSwapStatusTransaction] =
        createSignal<SwapStatusTransaction>({});
    const [refundableUTXOs, setRefundableUTXOs] = createSignal<
        (Partial<LockupTransaction> & Pick<LockupTransaction, "hex">)[]
    >([]);
    const [shouldIgnoreBackendStatus, setShouldIgnoreBackendStatus] =
        createSignal<boolean>(false);

    const helpServerClaim = async (swap: ChainSwap) => {
        if (swap.claimTx === undefined) {
            log.warn(
                `Not helping server claim Chain Swap ${swap.id} because we have not claimed yet`,
            );
            return;
        }

        try {
            log.debug(
                `Helping server claim ${swap.assetSend} of Chain Swap ${swap.id}`,
            );
            const sig = await createTheirPartialChainSwapSignature(
                deriveKey,
                swap,
            );
            if (sig === undefined) {
                return;
            }
            await postChainSwapDetails(swap.id, undefined, sig);
        } catch (e) {
            log.warn(
                `Helping server claim Chain Swap ${swap.id} failed: ${formatError(e)}`,
            );
        }
    };

    const pendingServerClaimHelp = new Set<string>();
    const helpingServerClaims = new Set<string>();
    const maybeHelpServerClaim = async (chainSwap: ChainSwap) => {
        if (!pendingServerClaimHelp.has(chainSwap.id)) {
            return;
        }

        if (helpingServerClaims.has(chainSwap.id)) {
            return;
        }

        if (chainSwap.claimTx === undefined) {
            log.debug(
                `Deferred server claim help for Chain Swap ${chainSwap.id} is still waiting for claimTx`,
            );
            return;
        }

        helpingServerClaims.add(chainSwap.id);
        try {
            log.info(
                `Retrying deferred server claim help for Chain Swap ${chainSwap.id}`,
            );
            await helpServerClaim(chainSwap);
        } finally {
            pendingServerClaimHelp.delete(chainSwap.id);
            helpingServerClaims.delete(chainSwap.id);
        }
    };

    const [claimingSwaps, setClaimingSwaps] = createSignal(new Set<string>(), {
        equals: false,
    });
    const isSwapClaiming = (swapId: string) => claimingSwaps().has(swapId);

    // SwapSha B4 (D67): a claim that cannot pass its checks yet (a node not
    // answering or not in sync, or not showing the provider's lockup in a
    // block) is tried again, for as long as the swap stays where it is. The
    // time limit check ends it at the latest: with too few blocks left the
    // claim is refused for good. The reason is shown once per reason.
    const claimRetries = new Map<string, ReturnType<typeof setTimeout>>();
    const claimWaitShown = new Map<string, string>();
    // Dec 21: the wait is also kept for the swap's page to show where the
    // swap stands (a tester: the page looked stuck while it was waiting)
    const [claimWaits, setClaimWaits] = createSignal<Record<string, ClaimWait>>(
        {},
    );
    const claimWait = (swapId: string): ClaimWait | undefined =>
        claimWaits()[swapId];
    const setClaimWait = (swapId: string, wait: ClaimWait | undefined) => {
        setClaimWaits((all) => {
            const next = { ...all };
            if (wait === undefined) {
                delete next[swapId];
            } else {
                next[swapId] = wait;
            }
            return next;
        });
    };
    const forgetClaimWait = (swapId: string) => {
        claimWaitShown.delete(swapId);
        setClaimWait(swapId, undefined);
    };
    const retryClaimLater = (swapId: string, data: SwapStatus) => {
        if (claimRetries.has(swapId)) {
            return;
        }
        claimRetries.set(
            swapId,
            setTimeout(() => {
                claimRetries.delete(swapId);
                void (async () => {
                    const latest = await getSwap(swapId);
                    if (
                        latest === null ||
                        latest.claimTx !== undefined ||
                        (latest.status !== undefined &&
                            latest.status !== data.status)
                    ) {
                        forgetClaimWait(swapId);
                        return;
                    }
                    await claimSwap(swapId, data);
                })().catch((e) => {
                    log.warn(
                        `Retrying the claim of swap ${swapId} failed: ${formatError(e)}`,
                    );
                });
            }, claimRetryMs),
        );
    };

    const claimSwap = async (swapId: string, data: SwapStatus) => {
        if (claimingSwaps().has(swapId)) {
            return;
        }

        const currentSwap = await getSwap(swapId);
        if (currentSwap === null) {
            log.warn(`claimSwap: swap ${swapId} not found`);
            return;
        }

        if (
            currentSwap.type === SwapType.Chain &&
            data.status === swapStatusPending.TransactionClaimPending &&
            coopClaimableSymbols.includes((currentSwap as ChainSwap).assetSend)
        ) {
            const chainSwap = currentSwap as ChainSwap;
            pendingServerClaimHelp.add(chainSwap.id);

            if (chainSwap.claimTx === undefined) {
                log.info(
                    `Deferring server claim help for Chain Swap ${chainSwap.id} until claimTx is known`,
                );
                return;
            }

            await maybeHelpServerClaim(chainSwap);
            return;
        }

        if (
            (currentSwap.type === SwapType.Reverse &&
                zeroConf() &&
                data.status === swapStatusPending.TransactionMempool) || // necessary for the autoclaim when zeroConf is toggled with a pending swap
            data.status === swapStatusSuccess.InvoiceSettled
        ) {
            data.transaction = await getReverseTransaction(currentSwap.id);
        } else if (
            // SwapSha B3 (D66): no claim of a chain swap while the provider's
            // lockup is unconfirmed, so its transaction is not fetched then
            currentSwap.type === SwapType.Chain &&
            data.status === swapStatusSuccess.TransactionClaimed
        ) {
            data.transaction = (
                await getChainSwapTransactions(currentSwap.id)
            ).serverLock.transaction;
        }

        if (
            currentSwap.claimTx === undefined &&
            data.transaction !== undefined &&
            isSwapClaimable({
                status: data.status,
                type: currentSwap.type,
                includeSuccess: true,
                zeroConf: zeroConf(),
            })
        ) {
            try {
                setClaimingSwaps((swaps) => {
                    swaps.add(swapId);
                    return swaps;
                });

                const transaction = data.transaction as { hex: string };
                const res = await withChainSwapQuoteLock(swapId, async () => {
                    const claimableSwap = await getSwap<
                        ReverseSwap | ChainSwap
                    >(swapId);
                    if (
                        claimableSwap === null ||
                        claimableSwap.claimTx !== undefined
                    ) {
                        return undefined;
                    }
                    if (
                        !isPositivePersistedAmount(claimableSwap.receiveAmount)
                    ) {
                        if (claimableSwap.type !== SwapType.Chain) {
                            throw new Error(
                                `swap ${swapId} has an invalid persisted receive amount`,
                            );
                        }
                        // Follow-up review N1 (Dec 19): the amount is not
                        // taken from the provider's own lockup
                        throw new SwapCheckError(t("claim_no_amount"));
                    }

                    // SwapSha B3 (D66): claiming reveals the preimage, so the
                    // provider's lockup is checked once more right before
                    if (claimableSwap.type === SwapType.Chain) {
                        await assertProviderLockupClaimable(
                            claimableSwap as ChainSwap,
                            transaction.hex,
                        );
                    }

                    const result = await claim(
                        deriveKey,
                        claimableSwap,
                        transaction,
                        true,
                    );
                    if (result === undefined) {
                        return undefined;
                    }
                    const claimedSwap = await modifySwap(result.id, (s) => {
                        s.claimTx = result.claimTx;
                        s.claimExtraFee = result.claimExtraFee;
                    });
                    return claimedSwap === null ? undefined : result;
                });
                if (res === undefined) {
                    return;
                }
                forgetClaimWait(swapId);

                // Review finding M1: fees rose since the swap began and the
                // claim paid the difference out of what is received
                if ((res.claimExtraFee ?? 0) > 0) {
                    notify(
                        "error",
                        t("claim_extra_fee", {
                            extra: res.claimExtraFee,
                            unit: smallUnitName(
                                currentSwap.type === SwapType.Chain
                                    ? (currentSwap as ChainSwap).assetReceive
                                    : undefined,
                            ),
                        }),
                    );
                }

                notify(
                    "success",
                    t("swap_completed", {
                        id: privacyMode() ? hiddenInformation : res.id,
                    }),
                );
            } catch (e) {
                if (e instanceof SwapCheckWait) {
                    // Not yet: the page waits and tries again (D67)
                    log.info(
                        `Waiting to claim swap ${currentSwap.id}: ${e.message}`,
                    );
                    if (e instanceof SwapCheckProgress) {
                        // The provider's lockup is confirming: the swap's
                        // page shows the count; nothing is wrong, so no
                        // notice in the colour of an error
                        setClaimWait(swapId, {
                            message: e.message,
                            confirmations: e.confirmations,
                            needed: e.needed,
                        });
                    } else {
                        setClaimWait(swapId, { message: e.message });
                        if (claimWaitShown.get(swapId) !== e.message) {
                            claimWaitShown.set(swapId, e.message);
                            notify("error", e.message);
                        }
                    }
                    retryClaimLater(swapId, data);
                    return;
                }

                if (e instanceof SwapCheckError) {
                    // Not claimed on purpose: say why, in the check's words
                    log.warn(
                        `Not claiming swap ${currentSwap.id}: ${e.message}`,
                    );
                    forgetClaimWait(swapId);
                    notify("error", e.message);
                    return;
                }

                if (
                    typeof e === "string" &&
                    (e.includes("bad-txns-inputs-missingorspent") ||
                        e.includes("Transaction outputs already in utxo set") ||
                        e.includes("Inputs missing or spent"))
                ) {
                    if (
                        data.transaction === undefined ||
                        data.transaction.hex === undefined
                    ) {
                        return;
                    }
                    const lockupTx = getTransaction().fromHex(
                        data.transaction.hex,
                    );
                    const vout = findSwapOutputVout(
                        deriveKey,
                        currentSwap as ReverseSwap | ChainSwap,
                        lockupTx,
                    );

                    if (vout !== undefined) {
                        try {
                            log.debug(
                                `swap ${currentSwap.id}: checking for spent status of tx output ${data.transaction.id}:${vout}`,
                            );
                            if (data.transaction.id === undefined) {
                                return;
                            }
                            const outspend = await getTransactionOutSpend(
                                currentSwap.assetReceive,
                                data.transaction.id,
                                vout,
                            );

                            if (outspend?.spent && outspend.txid) {
                                log.debug(
                                    `swap ${currentSwap.id}: lockup tx was already claimed, updating claimTx id to ${outspend.txid}`,
                                );
                                const claimTxId = outspend.txid;
                                await modifySwap(currentSwap.id, (s) => {
                                    s.claimTx = claimTxId;
                                });

                                return;
                            }
                            log.debug(
                                `got bad-txns-inputs-missingorspent when claiming swap ${currentSwap.id} but tx ${data.transaction.id} is not spent`,
                            );
                        } catch (e) {
                            log.error(
                                `could not check if lockup tx from swap ${currentSwap.id} is spent: ${formatError(e)}`,
                            );
                        }
                    }
                }

                const msg = t("claim_fail", {
                    id: privacyMode() ? hiddenInformation : currentSwap.id,
                });
                log.error(msg, e);
                notify("error", msg);
            } finally {
                setClaimingSwaps((swaps) => {
                    swaps.delete(swapId);
                    return swaps;
                });
            }
        } else if (
            currentSwap.type === SwapType.Submarine &&
            data.status === swapStatusPending.TransactionClaimPending &&
            currentSwap.receiveAmount >=
                (getPair(
                    pairs(),
                    currentSwap.type,
                    currentSwap.assetSend,
                    currentSwap.assetReceive,
                )?.limits.minimal ?? Number.MAX_SAFE_INTEGER)
        ) {
            try {
                await createSubmarineSignature(
                    deriveKey,
                    currentSwap as SubmarineSwap,
                );
                notify(
                    "success",
                    t("swap_completed", {
                        id: privacyMode() ? hiddenInformation : currentSwap.id,
                    }),
                );
            } catch (e) {
                if (e === "swap not eligible for a cooperative claim") {
                    log.debug(
                        `Server did not want help claiming ${currentSwap.id}`,
                    );
                    return;
                }

                const msg =
                    "creating cooperative signature for submarine swap claim failed";
                log.warn(msg, e);
                notify("error", msg);
            }
        }
    };

    createEffect(
        on([zeroConf], async () => {
            if (!zeroConf()) {
                return;
            }

            // Attempt to claim eligible swaps when zeroConf changes to true
            const swaps = await getSwaps();
            for (const swap of swaps) {
                if (swap.status === undefined) {
                    continue;
                }
                if (
                    isSwapClaimable({
                        status: swap.status,
                        type: swap.type,
                        zeroConf: zeroConf(),
                        swap,
                    })
                ) {
                    try {
                        await claimSwap(swap.id, {
                            id: swap.id,
                            status: swap.status,
                        });
                    } catch (e) {
                        log.warn(
                            `Error claiming swap ${swap.id}: ${formatError(e)}`,
                        );
                        continue;
                    }
                }
            }
        }),
    );

    createEffect(
        on([swap, swapStatus], ([currentSwap, currentStatus]) => {
            if (
                currentSwap === null ||
                currentSwap.type !== SwapType.Chain ||
                currentStatus !== swapStatusPending.TransactionClaimPending
            ) {
                return;
            }

            void maybeHelpServerClaim(currentSwap as ChainSwap);
        }),
    );

    return (
        <PayContext.Provider
            value={{
                failureReason,
                setFailureReason,
                swap,
                setSwap,
                swapStatus,
                setSwapStatus,
                swapStatusTransaction,
                setSwapStatusTransaction,
                refundableUTXOs,
                setRefundableUTXOs,
                shouldIgnoreBackendStatus,
                setShouldIgnoreBackendStatus,
                claimSwap,
                isSwapClaiming,
                claimWait,
            }}>
            {props.children}
        </PayContext.Provider>
    );
};

const usePayContext = () => {
    const context = useContext(PayContext);
    if (!context) {
        throw new Error("usePayContext: cannot find a PayContext");
    }
    return context;
};

export { usePayContext, PayProvider, SwapStatusTransaction };
