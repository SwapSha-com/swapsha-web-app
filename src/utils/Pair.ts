import BigNumber from "bignumber.js";
import type {
    ChainPairTypeTaproot,
    Pairs,
    ReversePairTypeTaproot,
    SubmarinePairTypeTaproot,
} from "boltz-swaps/client";
import { SwapType } from "boltz-swaps/types";
import log from "loglevel";

import { config } from "../config";
import { BTC, LN } from "../consts/Assets";
import {
    calculateBoltzFeeOnSend,
    calculateReceiveAmount,
    calculateSendAmount,
    directionRate,
    sendLimits,
} from "./calculate";
import { coalesceLn } from "./helper";

// SwapSha: every pair is one swap with the provider: a chain swap between
// Spamcoin (SHA256) and BTC (BLAKE2b), or a submarine or reverse swap with
// BTC Lightning (blueprint D28). Upstream's multi-hop routes (DEX hops and
// bridges) are gone (D52).

export const enum RequiredInput {
    Address,
    Invoice,
    Unknown,
}

type Hop = {
    type: SwapType.Submarine | SwapType.Reverse | SwapType.Chain;
    from: string;
    to: string;
    pair:
        | SubmarinePairTypeTaproot
        | ReversePairTypeTaproot
        | ChainPairTypeTaproot;
};

export type CreationData = {
    type: SwapType;
    sendAmount: BigNumber;
    receiveAmount: BigNumber;
    from: string;
    to: string;
    pairHash: string;
};

export default class Pair {
    private readonly hop: Hop | undefined;

    constructor(
        public readonly pairs: Pairs | undefined,
        private readonly from: string,
        private readonly to: string,
    ) {
        if (config.assets?.[from]?.canSend === false) {
            log.info(`Send asset ${from} is not allowed`);
            return;
        }

        if (
            config.assets?.[from]?.disabled === true ||
            config.assets?.[to]?.disabled === true
        ) {
            log.info(`Pair ${from} -> ${to} contains disabled asset`);
            return;
        }

        const found = Pair.findPair(pairs, from, to);
        if (found === undefined) {
            log.info(`No pair found for ${from} -> ${to}`);
            return;
        }

        this.hop = { ...found, from, to };
    }

    private static findPair = (
        pairs: Pairs | undefined,
        from: string,
        to: string,
    ): Pick<Hop, "type" | "pair"> | undefined => {
        if (pairs === undefined) {
            return undefined;
        }

        // Wrap in a try/catch to prevent throws when reading properties of undefined
        try {
            if (to === LN) {
                const pair = pairs[SwapType.Submarine][from][BTC];
                return pair === undefined
                    ? undefined
                    : { type: SwapType.Submarine, pair };
            }
            if (from === LN) {
                const pair = pairs[SwapType.Reverse][BTC][to];
                return pair === undefined
                    ? undefined
                    : { type: SwapType.Reverse, pair };
            }
            const pair = pairs[SwapType.Chain][from][to];
            return pair === undefined
                ? undefined
                : { type: SwapType.Chain, pair };
        } catch {
            return undefined;
        }
    };

    public get isRoutable() {
        return this.hop !== undefined;
    }

    public get requiredInput() {
        if (this.hop === undefined) {
            return RequiredInput.Unknown;
        }

        return this.hop.type === SwapType.Submarine
            ? RequiredInput.Invoice
            : RequiredInput.Address;
    }

    // The user locks coins on-chain in submarine and chain swaps, so a
    // rescue key backup is needed before paying.
    public get needsBackup() {
        return (
            this.hop !== undefined &&
            (this.hop.type === SwapType.Submarine ||
                this.hop.type === SwapType.Chain)
        );
    }

    public get fromAsset() {
        return this.from;
    }

    public get toAsset() {
        return this.to;
    }

    // Follow-up review N1 (Dec 19): no swap without an amount. With no
    // amount of its own, the page would take the provider's lockup as the
    // promised amount and claim whatever was locked.
    public get canZeroAmount() {
        return false;
    }

    public get feePercentage() {
        return this.hop?.pair.fees.percentage ?? 0;
    }

    public get maxRoutingFee() {
        if (this.hop?.type !== SwapType.Submarine) {
            return undefined;
        }

        const fee = (this.hop.pair as SubmarinePairTypeTaproot).fees
            .maximalRoutingFee;
        return fee === undefined || fee === 0 ? undefined : fee;
    }

    public get minerFees() {
        if (this.hop === undefined) {
            return 0;
        }

        switch (this.hop.type) {
            case SwapType.Submarine:
                return (this.hop.pair as SubmarinePairTypeTaproot).fees
                    .minerFees;
            case SwapType.Reverse: {
                const fees = (this.hop.pair as ReversePairTypeTaproot).fees
                    .minerFees;
                return fees.claim + fees.lockup;
            }
            case SwapType.Chain: {
                const fees = (this.hop.pair as ChainPairTypeTaproot).fees
                    .minerFees;
                return fees.server + fees.user.claim;
            }
        }
    }

    public get swapToCreate() {
        return this.hop;
    }

    // SwapSha (D19): how many coins the user receives for one coin sent,
    // before fees. Chain swaps only; the Lightning swap types stay one for
    // one until step B6.
    public get rate(): number {
        return this.hop?.type === SwapType.Chain
            ? directionRate(this.hop.pair.rate, this.hop.from)
            : 1;
    }

    public getMinimum = (): Promise<number> => {
        if (this.hop === undefined) {
            return Promise.resolve(0);
        }

        if (this.hop.type === SwapType.Chain) {
            return Promise.resolve(
                sendLimits(
                    this.hop.pair.limits,
                    this.hop.pair.rate,
                    this.hop.from,
                ).minimal,
            );
        }

        if (this.hop.type !== SwapType.Submarine) {
            return Promise.resolve(this.hop.pair.limits.minimal);
        }

        return Promise.resolve(
            calculateSendAmount(
                BigNumber(
                    (this.hop.pair as SubmarinePairTypeTaproot).limits
                        .minimalBatched || this.hop.pair.limits.minimal,
                ),
                this.feePercentage,
                this.minerFees,
                this.hop.type,
            ).toNumber(),
        );
    };

    public getMaximum = (): Promise<number> => {
        if (this.hop === undefined) {
            return Promise.resolve(0);
        }

        if (this.hop.type === SwapType.Chain) {
            return Promise.resolve(
                sendLimits(
                    this.hop.pair.limits,
                    this.hop.pair.rate,
                    this.hop.from,
                ).maximal,
            );
        }

        if (this.hop.type !== SwapType.Submarine) {
            return Promise.resolve(this.hop.pair.limits.maximal);
        }

        return Promise.resolve(
            calculateSendAmount(
                BigNumber(this.hop.pair.limits.maximal),
                this.feePercentage,
                this.minerFees,
                this.hop.type,
            ).toNumber(),
        );
    };

    public feeOnSend = (sendAmount: BigNumber) => {
        if (this.hop === undefined) {
            return BigNumber(0);
        }

        return calculateBoltzFeeOnSend(
            sendAmount,
            this.feePercentage,
            this.minerFees,
            this.hop.type,
            this.rate,
        );
    };

    public calculateReceiveAmount = (
        sendAmount: BigNumber,
        // TODO: only include lockup miner fees
        minerFees: number,
    ): Promise<BigNumber> => {
        if (this.hop === undefined) {
            return Promise.resolve(BigNumber(0));
        }

        return Promise.resolve(
            calculateReceiveAmount(
                sendAmount,
                this.hop.pair.fees.percentage,
                minerFees,
                this.hop.type,
                this.rate,
            ),
        );
    };

    public calculateSendAmount = (
        receiveAmount: BigNumber,
        minerFees: number,
    ): Promise<BigNumber> => {
        if (this.hop === undefined) {
            return Promise.resolve(BigNumber(0));
        }

        return Promise.resolve(
            calculateSendAmount(
                receiveAmount,
                this.hop.pair.fees.percentage,
                minerFees,
                this.hop.type,
                this.rate,
            ),
        );
    };

    public creationData = async (
        sendAmount: BigNumber,
        minerFees: number,
    ): Promise<CreationData | undefined> => {
        if (this.hop === undefined) {
            return undefined;
        }

        return {
            type: this.hop.type,
            sendAmount,
            receiveAmount: await this.calculateReceiveAmount(
                sendAmount,
                minerFees,
            ),
            from: coalesceLn(this.hop.from),
            to: coalesceLn(this.hop.to),
            pairHash: this.hop.pair.hash,
        };
    };
}
