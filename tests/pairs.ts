import type { Pairs } from "boltz-swaps/client";

// SwapSha: upstream test pairs with Liquid renamed to Spamcoin (SHA256) and
// the Ethereum-side pairs removed (D52). The figures are fixtures, not the
// provider's real fees.

export const pairs: Pairs = {
    submarine: {
        BTC: {
            BTC: {
                hash: "e31136f0bc5e7d0da49f352e4b1702865dd9aecb11d85a975c18fabaaf2bb09f",
                rate: 1,
                limits: {
                    maximal: 4294967,
                    minimal: 50000,
                    maximalZeroConf: 0,
                },
                fees: {
                    percentage: 0.1,
                    minerFees: 6800,
                },
            },
        },
        SHA256: {
            BTC: {
                hash: "edddd7f91540d4dd8cb256a82a89c945c26e782c81fb6d4137e385a6841e6a77",
                rate: 1,
                limits: {
                    maximal: 4294967,
                    minimal: 10000,
                    maximalZeroConf: 0,
                    minimalBatched: 21,
                },
                fees: {
                    percentage: 0.1,
                    minerFees: 19,
                },
            },
        },
    },
    reverse: {
        BTC: {
            BTC: {
                hash: "d56335bf280db60b12c188748f93e274718d1f42b06970eb8f01edb074713a82",
                rate: 1,
                limits: {
                    maximal: 4294967,
                    minimal: 50000,
                },
                fees: {
                    percentage: 0.5,
                    minerFees: {
                        claim: 5520,
                        lockup: 6120,
                    },
                },
            },
            SHA256: {
                hash: "0749fd629a855f6ffb91d8ecf266c0016b5d0b305f6195a2fa554b6a7f095ee9",
                rate: 1,
                limits: {
                    maximal: 4294967,
                    minimal: 10000,
                },
                fees: {
                    percentage: 0.25,
                    minerFees: {
                        claim: 152,
                        lockup: 276,
                    },
                },
            },
        },
    },
    chain: {
        BTC: {
            SHA256: {
                hash: "721782fd58c8f7c71f48ec5cf02c3860907cfa9e00dda3a8d564acde038b4e70",
                rate: 1,
                limits: {
                    maximal: 40294967,
                    minimal: 50000,
                    maximalZeroConf: 0,
                },
                fees: {
                    percentage: 0.1,
                    minerFees: {
                        server: 11376,
                        user: {
                            claim: 143,
                            lockup: 15400,
                        },
                    },
                },
            },
        },
        SHA256: {
            BTC: {
                hash: "4529619084bb742bf533a1245e41e91402c9d44609005ced2956342fe2f33f0d",
                rate: 1,
                limits: {
                    maximal: 40294967,
                    minimal: 50000,
                    maximalZeroConf: 40294967,
                },
                fees: {
                    percentage: 0.1,
                    minerFees: {
                        server: 15543,
                        user: {
                            claim: 11100,
                            lockup: 276,
                        },
                    },
                },
            },
        },
    },
};
