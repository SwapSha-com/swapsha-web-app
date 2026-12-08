import { makePersisted } from "@solid-primitives/storage";
import log from "loglevel";
import { createSignal } from "solid-js";

// SwapSha: storage starts at its own version 1. Upstream's migrations
// (gas abstraction, DEX hop and bridge shapes) only rewrote fields that
// SwapSha no longer has (D52).
export const latestStorageVersion = 1;

const storageVersionKey = "version";

const migrateSwapsFromLocalStorage = async (swapsForage: LocalForage) => {
    const [localStorageSwaps, setLocalStorageSwaps] = makePersisted(
        // eslint-disable-next-line solid/reactivity
        createSignal<{ id: string }[]>([], {
            // Because arrays are the same object when changed,
            // we have to override the equality checker
            equals: () => false,
        }),
        {
            name: "swaps",
        },
    );

    for (const swap of localStorageSwaps()) {
        await swapsForage.setItem(swap.id, swap);
    }

    const migratedSwapCount = localStorageSwaps().length;
    setLocalStorageSwaps([]);

    return migratedSwapCount;
};

export const migrateStorage = async (
    paramsForage: LocalForage,
    swapsForage: LocalForage,
) => {
    // Always check local storage for leftovers
    const localStorageMigratedCount =
        await migrateSwapsFromLocalStorage(swapsForage);
    if (localStorageMigratedCount > 0) {
        log.info(
            `Migrated ${localStorageMigratedCount} swaps from local storage`,
        );
    }

    const version = await paramsForage.getItem<number>(storageVersionKey);
    if (version !== latestStorageVersion) {
        log.info(`Setting storage version to ${latestStorageVersion}`);
        await paramsForage.setItem(storageVersionKey, latestStorageVersion);
    }
};
