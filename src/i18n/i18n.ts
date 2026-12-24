const dict = {
    en: {
        language: "English",
        or: "or",
        status: "Status",
        error: "Error",
        error_subline: "Invalid response from the API, something is wrong.",
        history: "History",
        swap: "Swap",
        guide: "Guide",
        guide_lead:
            "Read this once before your first swap. It takes three minutes and covers what can go wrong and how you get your coins back.",
        guide_what_title: "What this is",
        guide_what_1:
            "SwapSha swaps Bitcoin (BLAKE2b) and Spamcoin (SHA-256) without holding your coins. You and SwapSha each lock coins that only the other can take, and that go back to their owner after a time limit if the swap does not complete.",
        guide_what_2:
            "This is test software and has not been audited. Swap only amounts you can afford to lose. The smallest and largest amounts are shown on the swap form.",
        guide_trust_title: "Who you are relying on",
        guide_trust_1:
            "This page comes from one operator's server, and it reads both chains through that operator's nodes. What it shows you about blocks, fees and confirmations is that server's word.",
        guide_trust_2:
            "Your way out does not depend on the operator: with your rescue key and a swap's rescue file you can take your coins back yourself, with any node of the chain, once the time limit has passed.",
        guide_key_title: "Your rescue key",
        guide_key_1:
            "Before your first swap the page gives you a rescue key of 12 words and asks you to save it. Keep it private and do not lose it. Everything that lets you claim or refund comes from it.",
        guide_key_2:
            "For each swap, also save its rescue file and the offline rescue page when the page offers them. Together with the key they work even if this site is gone.",
        guide_key_no_file:
            "If your browser cannot save files, both steps offer another way: the key's 12 words to write down, and the swap file's text to copy. Rescue takes both back: you can type the words and paste the text there.",
        guide_key_3:
            "Your swaps are kept in this browser only. A private window, another browser or cleared site data starts empty. To find your swaps again, open Rescue and select your rescue key.",
        guide_coins_title: "Paying with Spamcoin: check your coins first",
        guide_coins_1:
            "Spamcoin whose history also exists on the BLAKE2b chain could be spent there a second time. SwapSha accepts a payment only when it can prove that the coins exist on the SHA-256 chain alone, and refuses it otherwise.",
        guide_coins_2:
            "So before you pay, open Check my Spamcoin and enter the address your coins are at. It runs the same check and tells you whether they would pass.",
        guide_coins_3:
            "Coins that came straight from some exchanges do not pass. The check page gives the steps to make them pass: get one coin that passes and send your whole balance to yourself in one transaction. In tests, Spamcoin bought on BasicSwap's market has passed.",
        guide_time_title: "How long a swap takes, and keeping the page open",
        guide_time_1:
            "Pay within 20 minutes of making the swap: its price holds that long, and a payment SwapSha sees later is not swapped but comes back by refund. A payment needs two confirmations, on either chain. Then SwapSha checks the payment, which takes minutes and sometimes longer for coins with a long history, and locks its own coins.",
        guide_time_2:
            "Keep this page open until the swap says it is complete. It is this page, in your browser, that claims your coins once SwapSha's lockup has confirmed. If you have to close it, come back within minutes: the time left to claim can be as short as half an hour.",
        guide_time_3:
            "If you come back too late to claim, your own payment has not been taken: you get it back by refund.",
        guide_refused_title: "If SwapSha refuses your payment",
        guide_refused_1:
            "SwapSha may refuse after you have paid: the coins could not be proven, too little time was left, or one of the chains was running at an unusual pace. The swap's page says which, in plain words.",
        guide_refused_2:
            "Your payment is still yours. Use the refund on the swap's page: with SwapSha's help it goes through right away, without waiting for the time limit.",
        guide_failed_title: "If a swap fails and nobody answers",
        guide_failed_1:
            "If SwapSha is unreachable, your payment stays locked until the swap's time limit and can then be refunded by you alone. That limit is about two and a half to three days after the swap was made.",
        guide_failed_2:
            "Refund from Rescue on this page, or with the offline rescue page, your rescue key and the swap's rescue file. Neither needs SwapSha to answer.",
        guide_fees_title: "Fees",
        guide_fees_1:
            "The swap form shows what you send and what you receive. The network fee of your claim is set when you claim: if fees on that chain have risen since the swap began, you receive a little less, at most 2 percent, and the page tells you. Above that the page waits for fees to fall.",
        guide_report_title: "When something looks wrong",
        guide_report_1:
            "Stop, do not pay again, and tell the person who gave you this address what you saw: the swap's ID from its page is enough to find it. Do not send anyone your rescue key.",
        refund: "Refund",
        support: "Support",
        onion: "Onion",
        blockexplorer: "Open {{ typeLabel }}",
        blockexplorer_lockup_address: "lockup address",
        blockexplorer_lockup_tx: "Lockup Transaction",
        blockexplorer_claim_tx: "claim transaction",
        blockexplorer_refund_tx: "refund transaction",
        help: "Help",
        network_fee: "Network fee",
        swap_fees: "Swap fees",
        fee: "Provider fee",
        denomination: "Denomination",
        send: "Send",
        receive: "Receive",
        max: "Max",
        minimum_amount: "Minimum amount is {{ amount }} {{ denomination }}",
        maximum_amount: "Maximum amount is {{ amount }} {{ denomination }}",
        create_swap: "Create Swap",
        new_swap: "New Swap",
        feecheck:
            "Network fee was updated based on network situation, please confirm new amounts and continue with swap.",
        amount_limits_changed:
            "Swap limits changed. Please confirm new amounts and continue with swap.",
        create_and_paste:
            "Paste a Lightning invoice, BOLT12 or LNURL to receive funds",
        invoice_cleared_amount_changed:
            "Invoice cleared because the amount changed.",
        congrats: "Congratulations!",
        successfully_swapped:
            "You successfully received {{ amount }} {{ denomination }}!",
        timeout_eta: "Timeout ETA",
        pay_invoice: "Swap: {{ id }}",
        swap_route: "{{ send }} to {{ receive }}",
        pay_swap_404: "Swap not found!",
        pay_timeout_blockheight: "Timeout Block Height ({{ network }})",
        send_to: "Send {{ amount }} {{ denomination }} to",
        pay_chain_only: "Pay this on the {{ chain }} chain only.",
        pay_chain_only_why:
            "The other chain uses the same address format, and a payment made there by mistake does not count for this swap and cannot be moved with this page.",
        send_between:
            "Send between {{ min }} and {{ max }} {{ denomination }} to",
        pay_invoice_to:
            "Pay this invoice about {{ amount }} {{ denomination }}",
        lockup_failed: "Lockup Failed!",
        failure_reason: "Failure reason",
        failure_replay:
            "The provider did not lock its coins. It could not prove that your payment exists on its own chain only, so the same coins might also be spendable on the other chain. Your payment is still yours: refund it below. Coins with a long history, such as some exchange withdrawals, may not be provable.",
        failure_provider_coins:
            "The provider did not lock its coins. It could not check its own coins at that moment. Your payment is still yours: refund it below.",
        failure_chain_pace:
            "The provider did not lock its coins. One of the two chains was running much faster or slower than usual, or its newest block was too old or dated into the future, and a swap's time limits cannot be relied on then. Your payment is still yours: refund it below.",
        failure_quote_expired:
            "SwapSha did not lock its coins: your payment came after the 20 minutes this swap's price holds. Your payment is still yours: refund it below, then make a new swap at the current price.",
        failure_open_lockups:
            "SwapSha did not lock its coins: it already holds as much as it allows for swaps that users have not claimed yet. Your payment is still yours: refund it below, then try a new swap in a few minutes.",
        failure_timeout_gap:
            "SwapSha did not lock its coins: by the time your payment was ready, your swap's time limits no longer left you safe room. Your payment is still yours: refund it below.",
        pay_deadline: "Pay within {{ minutes }} minutes, by {{ time }}.",
        pay_deadline_why:
            "This price holds only for a payment SwapSha sees by then. A later payment is not swapped: it comes back by refund. Paying from an exchange can take longer than that.",
        failure_unconfirmed:
            "The provider did not lock its coins. Your payment did not get the confirmations it needs while there was still time to lock. Your payment is still yours: refund it below.",
        failure_time_limit:
            "The provider did not lock its coins. Too little time was left before this swap's time limit when your payment was ready. Your payment is still yours: refund it below.",
        failure_restarted:
            "The provider restarted before it locked its coins, and it does not lock late. Your payment is still yours: refund it below.",
        failure_no_new_quote: "No new quote",
        swap_rescue_file: "Save this swap's rescue file",
        swap_rescue_file_subline:
            "With your rescue key, this file gets your funds back if the provider is gone.",
        swap_rescue_file_explanation:
            "It holds this swap's addresses and time limits. Keep it with your rescue key until the swap has completed. The payment address is shown once you have saved it.",
        swap_rescue_file_no_key:
            "The file holds no key, so by itself it cannot spend anything.",
        swap_rescue_file_save: "Save rescue file",
        swap_rescue_text_hint:
            "Saving a file does not work in this browser? Take the file as text.",
        swap_rescue_text_show: "Show the file's text to copy instead",
        swap_rescue_text_explanation:
            'This is the whole file as text. Copy all of it and keep it with your rescue key, in a note or in a text file. When you need it, open Rescue, or the offline rescue page, and choose "or paste its text".',
        swap_rescue_text_copy: "Copy the text",
        swap_rescue_text_copied:
            "Copied. Paste it where you keep your rescue key, then go on.",
        swap_rescue_text_not_copied:
            "The browser did not copy it. The text is selected: copy it by hand.",
        swap_rescue_text_saved: "I have saved this text",
        exchange_coin_notice_title: "Paying with Spamcoin from an exchange?",
        exchange_coin_notice:
            "The swap will likely be turned down. Before the provider locks its coins it checks that the coin you pay with cannot be spent a second time on the other chain, and a coin that came out of an exchange usually has too long a history for that check. Without a check beforehand you find out only after paying, and then take your payment back with the refund on this page.",
        check_coins_open: "Check your Spamcoin before you pay",
        check_coins: "Check my Spamcoin",
        check_coins_explanation:
            "Before the provider locks its coins for a swap, it checks that the Spamcoin you paid with cannot be spent a second time on the other chain. This runs that check now, before any swap is made, so you know whether a swap paid with these coins would be turned down.",
        check_coins_one_address:
            "Enter the address your Spamcoin is at. The check covers the coins at this one address; a wallet usually has several, so check the one your payment will come from. This SwapSha's own SHA-256 node looks the coins up, which can take several minutes.",
        check_coins_address: "A Spamcoin address of yours",
        check_coins_run: "Check",
        check_coins_scanning:
            "Your SHA-256 node is looking for coins at this address. This can take several minutes, up to a quarter of an hour.",
        check_coins_checking:
            "Checking coin {{ done }} of {{ of }}: {{ transactions }} transactions of its history read so far. One coin can take up to five minutes.",
        check_coins_verdict_all:
            "These coins pass. A swap paid from this address is not turned down by this check. The provider runs it once more when you pay.",
        check_coins_verdict_some:
            "Not every coin here passes. Your wallet picks which coins pay, and a payment made only with coins that fail is turned down. To be sure, do the steps below first.",
        check_coins_verdict_none:
            "These coins do not pass. A swap paid with them would be turned down, and you would wait for a refund. Do the steps below first.",
        check_coins_verdict_empty:
            "Your node sees no confirmed coins at this address. A payment needs one confirmation before it shows here.",
        check_coins_coin_proven: "Passes.",
        check_coins_coin_too_long:
            "Does not pass: its history is too long to check. This is usual for a coin that came out of an exchange.",
        check_coins_coin_shared:
            "Does not pass: its history shows it can be spent on the other chain too.",
        check_coins_coin_not_found:
            "Not checked: the node could not find its transaction.",
        check_coins_coin_busy:
            "Not checked: the check gave way to a swap or ran out of time.",
        check_coins_skipped:
            "{{ count }} smaller coins at this address were not checked.",
        check_coins_again:
            "A coin that was not checked can be checked again: press Check once more in a minute.",
        check_coins_fix: "How to make these coins pass",
        check_coins_fix_1:
            "Get a small amount of Spamcoin that passes into the same wallet. A BTC to Spamcoin swap here pays out Spamcoin that passes, and so does Spamcoin you mined yourself.",
        check_coins_fix_have:
            "You already have Spamcoin that passes at this address, so there is none to get first.",
        check_coins_fix_2:
            "In your wallet, send your whole Spamcoin balance to an address of your own, in one transaction. Most wallets call this send all or send max.",
        check_coins_fix_3:
            "After one confirmation, check that address here again. Then pay your swap from it.",
        check_coins_fix_why:
            "Why this works: a transaction that spends one coin the other chain cannot have, cannot happen on the other chain. So the coin it makes passes, whatever else went into it.",
        rescue_with_file: "Rescue with a swap's rescue file",
        rescue_with_file_explanation:
            "For a swap this page no longer knows, or one the provider denies. With your rescue key and the swap's rescue file it builds a refund or a claim here. This install's own nodes find the lockup and send the transaction; the provider is not asked.",
        rescue_with_file_open: "Open the rescue form",
        offline_rescue: "Offline rescue page",
        offline_rescue_explanation:
            "One file for your own disk. With your rescue key and a swap's rescue file it builds a refund or a claim without this site and without the provider, and it works with the network switched off. To be sure nothing leaves your computer, open it with the network off. Save it now and keep it with your rescue key.",
        offline_rescue_with_file:
            "The offline rescue page is what reads this file when this site is gone. Save it as well, and keep the two with your rescue key.",
        offline_rescue_download: "Download the offline rescue page",
        market_rate_label: "Rate",
        market_rate_value: "1 BTC = {{ rate }} SPM",
        market_rate_source_label: "Source",
        market_rate_operator:
            "This rate was set by the operator. It is not the market rate.",
        market_rate_waiting:
            "New swaps wait for a market price. Swaps already made carry on.",
        swaps_alert_off: "This SwapSha is not making new swaps.",
        swaps_alert_paused: "New swaps are paused by the operator.",
        swaps_alert_explanation:
            "Please do not start one now. Swaps you have already made are not affected: finish them as usual.",
        swaps_closed_button: "New swaps are paused",
        price_alert_stale: "The price is not updating.",
        price_alert_none: "There is no market price yet.",
        price_alert_explanation:
            "New swaps are paused until a fresh price arrives, so please do not start one now. Swaps you have already made are not affected: finish them as usual.",
        price_alert_held: "The market price just moved a lot.",
        price_alert_held_explanation:
            "New swaps wait a few minutes until the new price has held, so please do not start one now. Swaps you have already made are not affected: finish them as usual.",
        market_rate_held:
            "New swaps are paused: the market price just moved a lot and has to hold for a few minutes first. Swaps already made carry on.",
        market_rate_paused:
            "New swaps are paused: the market price is too old. Swaps already made carry on.",
        invoice_payment_failure: "Could not pay your lightning invoice",
        onchain_address: "Enter {{ asset }} address to receive funds",
        onchain_address_no_asset: "Enter address",
        invalid_refund_file: "Invalid rescue key",
        invalid_invoice:
            "Please provide a valid Lightning invoice, BOLT12 or LNURL",
        invalid_0_amount: "Invoices without amount are not supported",
        copy_invoice: "Lightning invoice",
        copy_address: "Address",
        copy_amount: "Amount",
        copy_bip21: "BIP21",
        rescue_a_swap_mnemonic:
            "Enter your rescue key to rescue a swap that is not available in this browser’s swap history.",
        refund_past_swaps: "Past swaps",
        refund_past_swaps_subline:
            "Swaps that got saved into your browsers storage",
        history_no_swaps: "Looks like you didn't do any swaps yet.",
        refund_address_header:
            "Enter a {{ asset }} address to receive your refund on:",
        refund_address_header_no_asset:
            "Enter an address to receive your refund on:",
        history_export: "Export",
        refund_clear: "Delete storage",
        delete_storage:
            "Are you sure you want to clear your storage?\nYour swap information and you refund / claim private keys will be lost.",
        delete_storage_single_swap:
            "Are you sure you want to clear Swap {{ id }} from your storage?\nYour swap information and you refund / claim private keys will be lost.",
        delete_logs: "Are you sure you want to clear your logs?",
        chain_step: "Step {{ step }} of {{ steps }} \u00b7 Nothing to do",
        swap_title: "{{ from }} to {{ to }}",
        swap_id: "Swap ID: {{ id }}",
        roadmap_title: "Your swap, step by step",
        swap_limits_line: "Swaps from {{ min }} to {{ max }} {{ unit }}",
        fees_and_rate: "Fees and rate",
        fees_and_rate_show: "Show",
        fees_and_rate_hide: "Hide",
        fees_taken_from:
            "Fees are taken from what you receive, so they are in {{ coin }}.",
        fees_need_amount: "Type an amount to see the fees.",
        roadmap_keep_open:
            "Keep this page open. If it closes, open it again: your swap waits for you, and only this page claims your coins.",
        roadmap_key: "Rescue key saved",
        roadmap_file: "This swap's rescue file saved",
        roadmap_send: "Send your {{ coin }}",
        roadmap_sent: "You sent your {{ coin }}",
        roadmap_send_note:
            "Pay the address shown, from your own wallet, within 20 minutes.",
        roadmap_paid: "Your payment confirmed",
        roadmap_paid_note: "It is in the mempool. Waiting for a block.",
        roadmap_checked: "SwapSha checked your payment",
        roadmap_checked_note: "SwapSha is checking it before it locks.",
        roadmap_checked_note_more:
            "SwapSha is checking it, and waits until it has {{ n }} confirmations.",
        roadmap_locked: "SwapSha locked its coins",
        roadmap_locked_note:
            "Confirmations so far: {{ have }} of {{ needed }}. The page claims when all are there.",
        roadmap_locked_note_unknown:
            "The page claims once SwapSha's lockup has {{ needed }} confirmations.",
        roadmap_locked_note_one:
            "Only 1 confirmation is needed. Waiting for it now.",
        roadmap_claim: "Claim sent",
        roadmap_claim_note: "The page is sending your claim.",
        roadmap_received: "Received",
        roadmap_received_note: "Waiting for your claim's first confirmation.",
        chain_locked_one: "1 confirmation needed",
        claim_sent: "Your claim is sent",
        claim_sent_sub:
            "Waiting for its first confirmation on the {{ chain }} chain. Your coins show in your wallet once it has one.",
        tx_id_payment: "Your payment's transaction ID",
        tx_id_claim: "Your claim's transaction ID",
        tx_id_hint:
            "To follow it yourself, look it up on {{ explorer }}, a block explorer of the {{ asset }} chain.",
        copy_txid: "Copy",
        chain_paid_mempool: "Your payment is in the mempool",
        chain_paid_mempool_sub:
            "Waiting for it to confirm on the {{ chain }} chain.",
        chain_paid_confirmed: "Your payment is confirmed",
        chain_paid_confirmed_sub:
            "SwapSha is checking it before it locks its own coins. This takes a few minutes, and longer for coins with a long history.",
        chain_paid_confirmed_more:
            "It also waits until your payment has {{ n }} confirmations.",
        chain_locked: "SwapSha has locked its coins",
        chain_locked_sub:
            "This page claims your coins by itself once SwapSha's lockup has {{ n }} confirmations on the {{ chain }} chain.",
        chain_locked_sub_one:
            "This page claims your coins by itself once SwapSha's lockup is in a block on the {{ chain }} chain.",
        chain_locked_progress:
            "Confirmations so far: {{ have }} of {{ needed }}",
        tx_in_mempool: "Transaction is in mempool",
        tx_in_mempool_subline: "Waiting for confirmation to complete the swap.",
        tx_in_mempool_warning:
            "Keep this page open, otherwise your swap can't complete!",
        invoice_pending: "Transaction received, paying invoice.",
        invoice_expired: "Invoice expired, try again!",
        create_invoice_webln: "Create invoice via WebLN",
        pay_invoice_webln: "Pay invoice via WebLN",
        select_asset_send: "Select send asset",
        select_asset_receive: "Select receive asset",
        tx_confirmed: "Transaction confirmed",
        tx_ready_to_claim: "Claiming transaction now...",
        refunded: "Swap has been refunded successfully!",
        locktime_not_satisfied: "Locktime requirement not satisfied",
        already_refunded: "Swap already refunded",
        refund_waiting_provider:
            "SwapSha is taking its own coins back from this swap first. Your refund can go out once that has a confirmation, usually within a few minutes. This page tries again every minute by itself: keep it open.",
        refund_provider_still_pending:
            "SwapSha has still not taken its own coins back. Your payment is safe and stays yours: press Refund again later.",
        api_offline: "API is offline",
        api_offline_msg:
            "Could not connect to the provider's API, please try again later",
        refund_explainer: "You will be able to refund after the swap timeout!",
        created: "Created",
        view: "View",
        id: "ID",
        beta_caution: "BETA - USE WITH CAUTION!",
        pro: "pro",
        warning_return:
            "Return to this page after paying the invoice! The payment might show pending until you return to this page.",
        warning_expiry:
            "Pay soon. SwapSha locks its side only while enough blocks are left before this swap's refund height. A payment that confirms too late is not swapped: it comes back by refund.",
        claim_no_amount:
            "This swap has no amount of its own to hold the provider to, so this page does not claim it. Nothing has been given to the provider. Your payment comes back by refund once the swap's time limit has passed.",
        claim_extra_fee:
            "Network fees rose since this swap began: the claim paid {{ extra }} {{ unit }} more than the swap set aside, so you receive that much less.",
        not_found: "404 - Not Found",
        not_found_subline: "This page seems to have vanished.",
        back_to_home: "Back to Home",
        wallet_request_rejected: "Request was rejected in your wallet.",
        invalid_address: "Invalid {{ asset }} address",
        enter_address: "Enter your {{ asset }} address",
        scan_qr_code: "Scan QR Code",
        scan_qr_hint: "Point the camera at the address QR code",
        close_qr_scanner: "Close the camera",
        flip_assets: "Swap the two coins",
        version: "Version",
        commithash: "Commit Hash",
        open_in_wallet: "Open in Wallet",
        regtest: "Regtest",
        broadcasting_claim: "Broadcasting claim transaction...",
        paste_invalid:
            "Clipboard contains invalid characters or maximum amount is exceeded",
        switch_paste: "Switched swap direction/asset based on pasted content",
        settings: "Settings",
        decimal_separator: "Decimal Separator",
        denomination_tooltip:
            "Choose the unit for amounts: the whole coin, or its small unit (sats for Bitcoin, Spamsuits for Spamcoin)",
        decimal_tooltip:
            "Choose your preferred decimal separator: dot or comma",
        swap_completed: "Swap {{ id }} completed successfully!",
        claim_fail: "Failed to claim swap: {{ id }}",
        logs: "Logs",
        logs_tooltip: "Logs of the web app, useful for debugging",
        privacy_mode: "Privacy Mode",
        privacy_mode_tooltip:
            "Hides swap IDs for privacy in demos and recordings",
        error_no_quote:
            "A quote could not be obtained. Please check your connection and try again.",
        error_zero_quote: "Increase send amount",
        on: "on",
        off: "off",
        invalid_pair: "Invalid pair",
        invalid_send_asset: "Invalid send asset",
        error_starting_qr_scanner:
            "Couldn't access camera, please check permissions!",
        block: "block",
        accept: "Accept",
        sent: "Sent",
        will_receive: "Will receive",
        no_lockup_transaction: "No lockup transaction found",
        routing_fee_limit: "Routing Fee Limit",
        download_rescue_key: "SwapSha Rescue Key",
        download_rescue_key_subline:
            "Back up all your swaps with a single Rescue Key.",
        download_rescue_key_subline_second:
            "This key works on any device and for all swaps created with it.",
        download_rescue_key_subline_backup: "To continue, please back it up.",
        download_rescue_key_subline_privacy:
            "**Careful:** Privacy-focused browsers may delete downloaded files when closed.",
        download_rescue_key_subline_save:
            "Save the Rescue Key in a **SECURE** and **PERMANENT** location!",
        download_rescue_key_subline_warning:
            "Failing to do so may lead to **LOSS OF FUNDS**.",
        download_new_key: "Download rescue key",
        download_rescue_key_no_file:
            "Saving a file does not work in this browser? Write the 12 words down.",
        verify_rescue_key: "Verify SwapSha Rescue Key",
        verify_rescue_key_subline:
            "Please select your previously saved SwapSha Rescue Key to verify it.",
        verify_key: "Verify key",
        verify_key_failed:
            "Verification of the SwapSha Rescue Key failed. We recommend downloading a new SwapSha Rescue Key to continue.",
        rescue_key: "Rescue Key",
        reset_rescue_key_prompt:
            "WARNING: This will delete ALL your swap data and generate a new Rescue Key.\n\nDon't proceed unless you have a backup of your existing Rescue Key or you're absolutely sure you won't need it. \n\nType 'confirm' to proceed:",
        reset_rescue_key_invalid_confirmation:
            "Invalid confirmation. Please type 'confirm' to proceed.",
        reset_rescue_key_error:
            "An error occurred while resetting the Rescue Key. Please reload this page and try again.\n\nError: {{ error }}",
        reset_rescue_key_success: "New Rescue Key generated successfully!",
        no_swaps_found: "No swaps found",
        back: "Back",
        next: "Next",
        pagination_info: "Page {{ start }} of {{ end }}",
        show_rescue_key_instead: "Show the 12-word rescue key instead",
        backup_rescue_key: "Back Up SwapSha Rescue Key",
        backup_rescue_key_subline_second:
            "This new key works on any device and works for all swaps created with it.",
        backup_rescue_key_subline_third:
            "Please write down or copy this key and store it in a secure and permanent location.",
        backup_rescue_key_reminder: "Keep this safe. Do not share.",
        copy_rescue_key: "Copy rescue key",
        user_saved_key: "I have saved the rescue key",
        verify_mnemonic_word: {
            start: "What is the word at ",
            strong: "position {{ number }}",
            end: " of your rescue key?",
        },
        incorrect_word: "Incorrect word. Please double-check your rescue key.",
        enter_mnemonic: "Enter rescue key",
        hint_paste_mnemonic: "Hint: you can paste all 12 words at once.",
        refresh_for_refund:
            "If you sent Bitcoin into this swap, refresh the page to check for a refund.",
        applied_routing_hint:
            "Your recipient supports receiving {{ asset }} directly. This saves you fees and they still get the full amount.",
        optimized_route_amount:
            "Swap route optimized, saving you ~{{ amount }} {{ denomination }}",
        claim: "Claim",
        claimed: "Swap has been claimed successfully!",
        rescue: "Rescue",
        rescue_swaps: "Rescue swaps",
        failed_get_swap: "Could not get swap {{ id }}",
        failed_get_swap_subline:
            "Please re-insert the rescue key and try again.",
        in_progress: "In progress",
        completed: "Completed",
        get_refundable_error:
            "Failed to load UTXO data. Refresh to try again or check your internet connection if the problem persists.",
        min_amount_destination:
            "Minimum amount for the destination address is {{ amount }} {{ denomination }}",
        max_amount_destination:
            "Maximum amount for the destination address is {{ amount }} {{ denomination }}",
        exact_amount_destination:
            "Invoice amount must be exactly {{ amount }} {{ denomination }}",
        destination: "Destination",
        destination_address: "{{ address }}",

        // Products page
        display: "Display",
        security: "Security",
        failed: "Failed",
        swaps_found: "Scanning swaps ({{ count }} found)",
        rescue_external_select_method: "Select at least one rescue method",
        rescue_external_subtitle:
            "Use this page to rescue swaps that are not available in the history tab.",
        rescue_external_coverage: "Rescuable with the provided rescue methods",
        rescue_external_requires_rescue_key: "Requires rescue key",
        stop_scanning: "Stop scanning",
        upload_rescue_key: "Select Rescue Key",
    },
};

type NestedKeyOf<T> = {
    [K in keyof T & string]: T[K] extends object
        ? `${K}.${NestedKeyOf<T[K]>}`
        : K;
}[keyof T & string];

export type DictKey = NestedKeyOf<typeof dict.en>;

export type Language = keyof typeof dict;

export const rawDict = JSON.parse(JSON.stringify(dict));

export default dict;
