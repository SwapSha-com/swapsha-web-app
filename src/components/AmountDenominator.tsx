import { unitSignCoin } from "../consts/Assets";
import { Denomination } from "../consts/Enums";

const iconDenominators = new Set<string>([Denomination.Btc, Denomination.Sat]);

const joinClasses = (...classes: Array<string | undefined>) =>
    classes.filter((value): value is string => value !== undefined).join(" ");

type AmountDenominatorProps = {
    class?: string;
    value: string;
    /** The coin the amount is in: its sign is drawn in that coin's colour */
    asset?: string;
};

const AmountDenominator = (props: AmountDenominatorProps) => {
    return (
        <>
            {iconDenominators.has(props.value) ? (
                <span
                    class={joinClasses("denominator", props.class)}
                    data-denominator={props.value}
                    data-coin={
                        props.asset === undefined
                            ? undefined
                            : unitSignCoin(props.asset)
                    }
                />
            ) : (
                <span class={joinClasses("denominator-text", props.class)}>
                    {props.value}
                </span>
            )}
        </>
    );
};

export default AmountDenominator;
