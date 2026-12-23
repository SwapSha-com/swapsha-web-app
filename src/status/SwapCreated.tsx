import { SwapType } from "boltz-swaps/types";
import { Show } from "solid-js";

import PayInvoice from "../components/PayInvoice";
import PayOnchain from "../components/PayOnchain";
import { usePayContext } from "../context/Pay";
import type { ChainSwap, ReverseSwap } from "../utils/swapCreator";

const SwapCreated = () => {
    const { swap } = usePayContext();

    const chain = swap() as ChainSwap;
    const reverse = swap() as ReverseSwap;

    return (
        <Show
            when={swap()!.type === SwapType.Chain}
            fallback={
                <PayInvoice
                    sendAmount={reverse.sendAmount}
                    invoice={reverse.invoice}
                />
            }>
            <PayOnchain
                type={chain.type}
                assetSend={chain.assetSend}
                assetReceive={chain.assetReceive}
                expectedAmount={chain.lockupDetails.amount}
                address={chain.lockupDetails.lockupAddress}
                bip21={chain.lockupDetails.bip21!}
                madeAt={chain.date}
            />
        </Show>
    );
};

export default SwapCreated;
