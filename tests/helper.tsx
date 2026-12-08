import { Route, Router } from "@solidjs/router";
import type { JSX } from "solid-js";

import {
    type CreateContextType,
    CreateProvider,
    useCreateContext,
} from "../src/context/Create";
import { FiatProvider } from "../src/context/Fiat";
import {
    type GlobalContextType,
    GlobalProvider,
    useGlobalContext,
} from "../src/context/Global";
import {
    type PayContextType,
    PayProvider,
    usePayContext,
} from "../src/context/Pay";
import { RescueProvider } from "../src/context/Rescue";
import { pairs as testPairs } from "./pairs";

export let signals: CreateContextType;
export let globalSignals: GlobalContextType;
export let payContext: PayContextType;

export const TestComponent = () => {
    const createSignals = useCreateContext();
    payContext = usePayContext();
    globalSignals = useGlobalContext();

    // Keep test behavior stable by providing default routable pairs.
    if (globalSignals.pairs() === undefined) {
        globalSignals.setPairs(testPairs);
    }
    if (globalSignals.regularPairs() === undefined) {
        globalSignals.setRegularPairs(testPairs);
    }

    signals = createSignals;

    return "";
};

const createContextWrapper =
    // SwapSha: the flag only reached the removed Web3 provider (D52).
    (_noFetch: boolean) => (props: { children: JSX.Element }) => {
        const App = () => (
            <GlobalProvider>
                <FiatProvider>
                    <CreateProvider>
                        <PayProvider>
                            <RescueProvider>
                                <Router>
                                    <Route
                                        path="/"
                                        component={() => props.children}
                                    />
                                </Router>
                            </RescueProvider>
                        </PayProvider>
                    </CreateProvider>
                </FiatProvider>
            </GlobalProvider>
        );

        return (
            <Router root={App}>
                <Route path="/" component={() => props.children} />
            </Router>
        );
    };

export const contextWrapper = createContextWrapper(true);
export const fetchingContextWrapper = createContextWrapper(false);
