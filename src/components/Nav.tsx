import { A } from "@solidjs/router";
import { OcLinkexternal2 } from "solid-icons/oc";
import { Show, createSignal } from "solid-js";

import Warnings from "../components/Warnings";
import { config } from "../config";
import { networkLabel } from "../configs/network";
import { useGlobalContext } from "../context/Global";
import "../style/nav.scss";
import ExternalLink from "./ExternalLink";

const Nav = (props: { network: string }) => {
    // SwapSha: English only for now, so there is no language menu.
    const { t, setHideHero } = useGlobalContext();
    const [hamburger, setHamburger] = createSignal(false);

    return (
        <nav>
            <Warnings />
            <div class="nav-inner">
                <A id="logo" href="/" onClick={() => setHideHero(false)}>
                    <img src="/swapsha-lockup.svg" alt="SwapSha" />
                </A>
                <Show when={props.network !== "mainnet"}>
                    <div id="network" class="btn btn-small">
                        {networkLabel(props.network)}
                    </div>
                </Show>
                <div id="collapse" class={hamburger() ? "active" : ""}>
                    <A href="/swap" onClick={() => setHamburger(false)}>
                        {t("swap")}
                    </A>
                    <A href="/rescue" onClick={() => setHamburger(false)}>
                        {t("rescue")}
                    </A>
                    <A href="/history" onClick={() => setHamburger(false)}>
                        {t("history")}
                    </A>
                    <A href="/guide" onClick={() => setHamburger(false)}>
                        {t("guide")}
                    </A>
                    <Show when={config.supportUrl}>
                        <ExternalLink class="external" href={config.supportUrl}>
                            {t("help")}
                            <OcLinkexternal2 size={23} />
                        </ExternalLink>
                    </Show>
                </div>
                <svg
                    id="hamburger"
                    viewBox="0 0 100 100"
                    width="45"
                    class={hamburger() ? "active" : ""}
                    onClick={() => setHamburger(!hamburger())}>
                    <path
                        class="line top"
                        d="m 70,33 h -40 c 0,0 -8.5,-0.149796 -8.5,8.5 0,8.649796 8.5,8.5 8.5,8.5 h 20 v -20"
                    />
                    <path class="line middle" d="m 70,50 h -40" />
                    <path
                        class="line bottom"
                        d="m 30,67 h 40 c 0,0 8.5,0.149796 8.5,-8.5 0,-8.649796 -8.5,-8.5 -8.5,-8.5 h -20 v 20"
                    />
                </svg>
            </div>
        </nav>
    );
};

export default Nav;
