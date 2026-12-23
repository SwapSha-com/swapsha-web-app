import { ImArrowDown } from "solid-icons/im";
import { batch } from "solid-js";

import { Side } from "../consts/Enums";
import { useCreateContext } from "../context/Create";
import { useGlobalContext } from "../context/Global";
import Pair from "../utils/Pair";

const Reverse = () => {
    const { pairs } = useGlobalContext();
    const {
        pair,
        setPair,
        setOnchainAddress,
        setInvoice,
        destinationLocked,
        receiveAmount,
        setSendAmount,
        setAmountChanged,
    } = useCreateContext();

    const setDirection = () => {
        setOnchainAddress("");
        if (!destinationLocked()) {
            setInvoice("");
        }
        // Dec 23 (a tester): the two amounts change places with the coins,
        // so what was to be received is now what is sent
        const received = receiveAmount();
        batch(() => {
            if (received.isFinite() && received.gt(0)) {
                setAmountChanged(Side.Send);
                setSendAmount(received);
            }
            setPair(new Pair(pairs(), pair().toAsset, pair().fromAsset));
        });
    };

    return (
        <button id="flip-assets" onClick={() => setDirection()}>
            <ImArrowDown size={14} />
        </button>
    );
};

export default Reverse;
