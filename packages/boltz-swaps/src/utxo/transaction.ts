import { hex } from "@scure/base";
import {
    Address,
    Transaction as BtcTransaction,
    OutScript,
} from "@scure/btc-signer";
import type { TransactionOutput } from "@scure/btc-signer/psbt.js";
import type { BTC_NETWORK } from "@scure/btc-signer/utils.js";
import {
    type ClaimDetails,
    Networks,
    type RefundDetails,
    constructClaimTransaction,
    constructRefundTransaction,
    targetFee,
} from "boltz-core";

import { getSighashMode } from "../config.ts";
import { cooperativeKeyPathWitness } from "./musig.ts";

// SwapSha: both chains are Bitcoin-style; upstream's Liquid transactions,
// confidential addresses and blinding are gone (D52).
export type UtxoNetwork = "mainnet" | "testnet" | "regtest";

export type DecodedAddress = { script: Uint8Array };

export type TransactionInterface = BtcTransaction;

export const getNetwork = (network: UtxoNetwork): BTC_NETWORK => {
    switch (network) {
        case "mainnet":
            return Networks.bitcoin;
        case "testnet":
            return Networks.testnet;
        case "regtest":
            return Networks.regtest;
        default:
            throw new Error(`unknown network: ${String(network)}`);
    }
};

export const decodeAddress = (
    addr: string,
    network: UtxoNetwork,
): DecodedAddress => {
    const btcAddr = Address(getNetwork(network));
    const decoded = btcAddr.decode(addr);
    if (decoded === undefined) {
        throw new Error(`could not decode address: ${addr}`);
    }
    return { script: OutScript.encode(decoded) };
};

export const getTransaction = () => ({
    fromHex: (hexStr: string) =>
        BtcTransaction.fromRaw(hex.decode(hexStr), {
            allowUnknownOutputs: true,
            allowUnknownInputs: true,
        }),
});

// Claims and refunds are signed with the chain's sighash mode: unified (0x21)
// for BTC on the BLAKE2b chain, legacy for Spamcoin.
export const getConstructClaimTransaction =
    (asset: string) =>
    (
        utxos: ClaimDetails[],
        destinationScript: Uint8Array,
        fee: number,
        isRbf?: boolean,
    ) =>
        constructClaimTransaction(
            utxos,
            destinationScript,
            BigInt(fee),
            isRbf,
            undefined,
            false,
            getSighashMode(asset),
        );

export const getConstructRefundTransaction =
    (asset: string) =>
    (
        refundDetails: RefundDetails[],
        outputScript: Uint8Array,
        timeoutBlockHeight: number,
        feePerVbyte: number,
        isRbf: boolean,
    ) =>
        targetFee(feePerVbyte, (fee) =>
            constructRefundTransaction(
                refundDetails,
                outputScript,
                timeoutBlockHeight,
                fee,
                isRbf,
                getSighashMode(asset),
            ),
        );

export const getOutputAmount = (output: TransactionOutput): Promise<number> =>
    Promise.resolve(Number(output.amount));

export const txToHex = (transaction: TransactionInterface): string =>
    transaction.hex;

export const txToId = (transaction: TransactionInterface): string =>
    transaction.id;

export const setCooperativeWitness = (
    asset: string,
    tx: TransactionInterface,
    index: number,
    aggregatedSignature: Uint8Array,
) => {
    tx.updateInput(index, {
        finalScriptWitness: cooperativeKeyPathWitness(
            asset,
            aggregatedSignature,
        ),
    });
};
