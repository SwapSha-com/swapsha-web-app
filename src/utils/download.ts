export const rescueFileTypes =
    "application/json,image/png,imagine/jpg,image/jpeg";

export const getExportFileName = () =>
    `swapsha-export-${Math.floor(Date.now() / 1000)}`;

/** How long a saved file's Blob address is kept for the browser to read */
export const blobAddressLifetimeMs = 60_000;

const clickSaveLink = (file: string, address: string) => {
    const link = document.createElement("a");
    link.download = file;
    link.href = address;
    link.style.display = "none";
    // In the page, and no new tab: the browser saves the file where it is
    document.body.appendChild(link);
    try {
        link.click();
    } finally {
        link.remove();
    }
};

/**
 * Hands a text file to the browser to save.
 *
 * SwapSha (Dec 20): the file goes out as a Blob behind a link that is in
 * the page. Before, the link carried the whole file in a data: address and
 * asked for a new tab (target="_blank"). On the first day of the test a
 * tester's Tor Browser closed at exactly that step, each time. Where a
 * browser has no Blob addresses, the data: address is still used, without
 * the new tab.
 */
export const download = (
    file: string,
    text: string,
    type = "application/json",
) => {
    if (typeof URL.createObjectURL !== "function") {
        clickSaveLink(
            file,
            `data:${type};charset=utf-8,${encodeURIComponent(text)}`,
        );
        return;
    }

    const address = URL.createObjectURL(new Blob([text], { type }));
    try {
        clickSaveLink(file, address);
    } finally {
        // The browser reads the Blob after the click, so it is kept a while
        setTimeout(() => URL.revokeObjectURL(address), blobAddressLifetimeMs);
    }
};

export const downloadJson = <T>(
    file: string,
    content: T extends Promise<T> ? never : T,
    pretty: boolean = false,
) => {
    download(`${file}.json`, JSON.stringify(content, null, pretty ? 2 : 0));
};
