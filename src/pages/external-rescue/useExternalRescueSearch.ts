import { useNavigate } from "@solidjs/router";
import { createMemo, createResource, createSignal, onCleanup } from "solid-js";
import { createStore, reconcile } from "solid-js/store";

import type {
    RescueFileError,
    RescueFileResult,
} from "../../components/RescueFileUpload";
import { useGlobalContext } from "../../context/Global";
import { useRescueContext } from "../../context/Rescue";
import type { DictKey } from "../../i18n/i18n";
import { formatError } from "../../utils/errors";
import {
    RescueAction,
    RescueNoAction,
    createRescueList,
} from "../../utils/rescue";
import type { RescueFile } from "../../utils/rescueFile";
import type { SomeSwap } from "../../utils/swapCreator";
import { hydrateRestorableSwapsMetadata } from "../../utils/swapMetadata";
import {
    fetchPaginatedRestorableSwaps,
    getSwapDate,
    mapHydratedRestorableSwaps,
    sortUnifiedResults,
} from "./scan";
import {
    BtcSearchState,
    RecoveryMethod,
    type RecoveryOption,
    RescueResultSource,
    type UnifiedRescueResult,
} from "./types";

// SwapSha: the rescue key restores swaps from the provider's API and lists
// what can be claimed or refunded. Upstream's Ethereum log scans, wallet
// method and gas-abstraction sweeps are gone (D52).

type FileState = {
    rescueFile?: RescueFile;
    rescueFileName?: string;
    rescueFileNameKey?: DictKey;
    refundInvalid?: RescueFileError;
};

type SearchState = {
    hasSearched: boolean;
    isSearching: boolean;
    error?: string;
};

type BtcState = {
    loadedSwaps: number;
    searchState: BtcSearchState;
    error?: string;
    swaps: Partial<SomeSwap>[];
    listLoading: boolean;
};

type ExternalRescueState = {
    file: FileState;
    search: SearchState;
    btc: BtcState;
};

const initialExternalRescueState = (): ExternalRescueState => ({
    file: {},
    search: {
        hasSearched: false,
        isSearching: false,
    },
    btc: {
        loadedSwaps: 0,
        searchState: BtcSearchState.Idle,
        swaps: [],
        listLoading: false,
    },
});

export const useExternalRescueSearch = () => {
    const { t } = useGlobalContext();
    const navigate = useNavigate();
    const { setRescuableSwaps, setRescueFile: setContextRescueFile } =
        useRescueContext();

    const [state, setState] = createStore<ExternalRescueState>(
        initialExternalRescueState(),
    );
    const setFileState = (file: FileState) => {
        setState((current) => ({ ...current, file }));
    };
    const setSearchState = (search: Partial<SearchState>) => {
        setState((current) => ({
            ...current,
            search: { ...current.search, ...search },
        }));
    };
    const setBtcState = (btc: Partial<BtcState>) => {
        setState((current) => ({
            ...current,
            btc: { ...current.btc, ...btc },
        }));
    };
    const [currentResultPage, setCurrentResultPage] = createSignal(1);
    const [currentResults, setCurrentResultsStore] = createStore<
        UnifiedRescueResult[]
    >([]);
    const setCurrentResults = (results: UnifiedRescueResult[]) => {
        setCurrentResultsStore(reconcile(results, { key: "key" }));
    };

    let scanAbort: AbortController | undefined = undefined;

    const [btcRescueList] = createResource(
        () => state.btc.swaps,
        async (swaps) => {
            setBtcState({ listLoading: true });
            return await createRescueList(swaps as SomeSwap[], true).finally(
                () => setBtcState({ listLoading: false }),
            );
        },
    );

    const activeMethods = createMemo<RecoveryMethod[]>(() =>
        state.file.rescueFile !== undefined ? [RecoveryMethod.Key] : [],
    );

    const canSearch = () => activeMethods().length > 0;
    const showResultsPage = () =>
        state.search.hasSearched || state.search.isSearching;

    const canRecover = (option: RecoveryOption) =>
        option.methods.every((method) => activeMethods().includes(method));

    const searchText = () => {
        if (state.search.isSearching) {
            return t("stop_scanning");
        }
        if (!canSearch()) {
            return t("rescue_external_select_method");
        }
        return t("rescue");
    };

    const rescueFileDisplayName = () =>
        state.file.rescueFileName ??
        (state.file.rescueFileNameKey !== undefined
            ? t(state.file.rescueFileNameKey)
            : undefined);

    const fileErrorKey = (): DictKey | undefined =>
        state.file.refundInvalid !== undefined
            ? "invalid_refund_file"
            : undefined;

    const hasAnyResults = () => state.btc.swaps.length > 0;

    const unifiedResults = createMemo(() =>
        sortUnifiedResults(
            (btcRescueList() ?? []).map((swap): UnifiedRescueResult => {
                const action = swap.action ?? RescueAction.Pending;
                return {
                    source: RescueResultSource.Restore,
                    key: `restore:${swap.id}`,
                    action,
                    actionable: !RescueNoAction.includes(action),
                    sortValue: getSwapDate(swap),
                    swap,
                };
            }),
        ),
    );
    const resultDisplaySlotCount = createMemo(() => unifiedResults().length);

    const resetSearchResults = () => {
        setSearchState({ hasSearched: false, error: undefined });
        setBtcState({
            loadedSwaps: 0,
            searchState: BtcSearchState.Idle,
            error: undefined,
            swaps: [],
        });
        setCurrentResults([]);
        setCurrentResultPage(1);
        setRescuableSwaps([]);
    };

    const stopSearch = () => {
        if (scanAbort) {
            scanAbort.abort("scan stopped");
            scanAbort = undefined;
        }
        if (state.btc.searchState === BtcSearchState.Loading) {
            setBtcState({ searchState: BtcSearchState.Idle });
        }
        if (!hasAnyResults()) {
            setSearchState({ hasSearched: false });
        }
        setSearchState({ isSearching: false });
    };

    const backToMethodSelection = () => {
        stopSearch();
        resetSearchResults();
    };

    const handleFileValidated = (result: RescueFileResult) => {
        resetSearchResults();
        setFileState({
            refundInvalid: undefined,
            rescueFile: result.data,
            rescueFileName: result.fileName,
            rescueFileNameKey: result.fileNameKey,
        });
        setContextRescueFile(result.data);
    };

    const handleFileError = (error: RescueFileError) => {
        resetSearchResults();
        setFileState({
            refundInvalid: error,
            rescueFile: undefined,
            rescueFileName: undefined,
            rescueFileNameKey: undefined,
        });
    };

    const handleReset = () => {
        stopSearch();
        resetSearchResults();
        setFileState({
            refundInvalid: undefined,
            rescueFile: undefined,
            rescueFileName: undefined,
            rescueFileNameKey: undefined,
        });
    };

    const runBtcRestore = async (
        currentRescueFile: RescueFile,
        signal: AbortSignal,
    ) => {
        setBtcState({
            searchState: BtcSearchState.Loading,
            error: undefined,
        });

        try {
            const restorableSwaps = await fetchPaginatedRestorableSwaps(
                currentRescueFile,
                (loadedSwaps) => setBtcState({ loadedSwaps }),
                signal,
            );
            if (signal.aborted) {
                return;
            }

            const hydratedRestorableSwaps =
                await hydrateRestorableSwapsMetadata(
                    restorableSwaps,
                    currentRescueFile.mnemonic,
                );
            setRescuableSwaps(hydratedRestorableSwaps);

            setBtcState({
                swaps: mapHydratedRestorableSwaps(hydratedRestorableSwaps),
                searchState: BtcSearchState.Ready,
            });
        } catch (e) {
            if (signal.aborted) {
                return;
            }
            setBtcState({
                error: formatError(e),
                searchState: BtcSearchState.Errored,
            });
            throw e;
        }
    };

    const startSearch = async () => {
        if (state.search.isSearching) {
            stopSearch();
            return;
        }

        const currentRescueFile = state.file.rescueFile;
        if (!canSearch() || currentRescueFile === undefined) {
            return;
        }

        stopSearch();
        resetSearchResults();
        setSearchState({
            hasSearched: true,
            isSearching: true,
        });

        scanAbort = new AbortController();
        const signal = scanAbort.signal;

        try {
            await runBtcRestore(currentRescueFile, signal);
        } catch (e) {
            if (!signal.aborted) {
                setSearchState({ error: formatError(e) });
            }
        } finally {
            if (!signal.aborted) {
                setSearchState({ isSearching: false });
                scanAbort = undefined;
            }
        }
    };

    const openResult = (result: UnifiedRescueResult) => {
        if (!result.actionable) {
            return;
        }

        stopSearch();

        if (result.action === RescueAction.Claim) {
            navigate(`/rescue/claim/${result.swap.id}`);
            return;
        }

        navigate(`/rescue/refund/${result.swap.id}`, {
            state: {
                waitForSwapTimeout: result.swap.waitForSwapTimeout,
            },
        });
    };

    onCleanup(() => {
        stopSearch();
    });

    return {
        state,
        actions: {
            backToMethodSelection,
            handleFileError,
            handleFileValidated,
            handleReset,
            startSearch,
        },
        results: {
            all: unifiedResults,
            current: () => currentResults,
            currentPage: currentResultPage,
            displaySlotCount: resultDisplaySlotCount,
            hasAny: hasAnyResults,
            open: openResult,
            setCurrent: setCurrentResults,
            setCurrentPage: setCurrentResultPage,
        },
        selection: {
            activeMethods,
            canRecover,
            canSearch,
            fileErrorKey,
            rescueFileDisplayName,
            searchText,
            showResultsPage,
        },
    };
};

export type ExternalRescueSearch = ReturnType<typeof useExternalRescueSearch>;
