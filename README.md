# SwapSha swap page

The web page for [SwapSha](https://swapsha.com): swaps between Spamcoin (SPM) on
the SHA-256 chain and Bitcoin (BTC) on the BLAKE2b chain, on-chain both ways,
and with BTC Lightning on one side.

SwapSha is in development and being tested on testnet4. Do not use it with funds
you are not prepared to lose.

The page is a client of one swap provider: by default the SwapSha install that
serves it, or another provider's API. It is a fork of the
[Boltz web app](https://github.com/BoltzExchange/boltz-web-app) (v2.2.1), with
everything outside SwapSha's two chains removed.

## Run it locally

You need [Bun](https://bun.sh).

```sh
bun install
```

Create `.env.local` with the provider's API address and network, for example:

```sh
VITE_SWAPSHA_API_URL=https://192.168.1.10:54238
VITE_SWAPSHA_NETWORK=testnet4
```

The network must match the provider's: `mainnet`, `testnet4` or `regtest`
(`testnet` is read as testnet4). Without it the page is on mainnet; any other
value stops the page from loading.

Then start the page:

```sh
bun run start:swapsha
```

and open http://localhost:5173/.

## The offline rescue page

`bun run build` also makes `dist/rescue.html`: one file that builds a refund or
a claim from a rescue key and a swap's rescue file, with nobody asked. The swap
page offers it for download on the Rescue tab and where a swap's rescue file is
saved.

It is built apart from the swap page (`vite.rescue.config.mjs`), from
`rescue.html` and `src/rescue`. `build-rescue.mjs` puts the one script into the
file and stops the build unless the file needs no other file, holds no call that
reaches the network, and carries a policy that makes the browser refuse every
request. To check a finished file:

```sh
node build-rescue.mjs --check dist/rescue.html
```

The same form is also part of the swap page, at `/rescue/file` (linked from the
Rescue tab): `src/pages/RescueWithFile.tsx` shows the markup and style of
`rescue.html` in a shadow root and hands it this install's own two nodes
(`src/rescue/online.ts`, the client service under `/chain/`), so there it finds
a swap's lockup and sends the finished transaction itself. The offline file is
built without that part and holds no code that reaches a network.

## Checks

```sh
bun run tsc
bun run lint
bun run lint:style
bun run test
```

## License

AGPL-3.0, as upstream (see `LICENSE`). The bundled swap library in
`packages/boltz-swaps` is MIT. If you serve a modified copy of this page, the
AGPL asks you to offer its source to the people using it; the page footer links
the commit it was built from.
