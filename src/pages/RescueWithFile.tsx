import { onMount } from "solid-js";

import rescuePage from "../../rescue.html?raw";
import { useGlobalContext } from "../context/Global";
import { embeddedRescuePage } from "../rescue/embed";
import { makeOnlineHelp } from "../rescue/online";
import { mount } from "../rescue/page";
import {
    getOwnNodeFeeRate,
    getOwnNodeHeight,
    getOwnNodeTransaction,
    scanOwnNodeAddress,
    sendOwnNodeTransaction,
} from "../utils/ownNodes";

// SwapSha B5 stage 2b (blueprint D68): the rescue form inside the swap page.
// It is the offline rescue page's own form (rescue.html and src/rescue),
// shown in a shadow root so that neither page's styles reach the other, and
// given what the offline file cannot have: this install's own two nodes, to
// find a swap's lockup and to send the finished transaction. The provider is
// not asked, so this also rescues a swap the provider denies (the case D67
// left open).
const RescueWithFile = () => {
    const { rescueFile } = useGlobalContext();
    let host: HTMLDivElement | undefined;

    onMount(() => {
        if (host === undefined) {
            return;
        }

        const shadow = host.attachShadow({ mode: "open" });
        shadow.innerHTML = embeddedRescuePage(rescuePage);
        mount(
            shadow,
            __GIT_COMMIT__,
            makeOnlineHelp(
                {
                    scan: (asset, address) =>
                        scanOwnNodeAddress(asset, address),
                    transaction: getOwnNodeTransaction,
                    height: getOwnNodeHeight,
                    feeRate: getOwnNodeFeeRate,
                    send: sendOwnNodeTransaction,
                },
                // The key this browser holds, for the swaps made here
                () => rescueFile()?.mnemonic,
            ),
        );
    });

    return (
        <div
            id="rescue-with-file"
            data-testid="rescue-with-file-form"
            ref={host}
        />
    );
};

export default RescueWithFile;
