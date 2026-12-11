<script lang="ts">
  import { safeHtml } from "./lib/safe-html";
  import { ProgressBar } from "@skeletonlabs/skeleton";
  import Popup from "./lib/Popup.svelte";
  import { curr_lang, l10n } from "./lib/l10n";
  import { clearAccountCache, curr_valid_secret } from "./lib/user";
  import { native_gate, broker_rpc } from "./native-gate";

  type VoucherInfo = {
    code: string;
    explanation: Record<string, string>;
  };

  const fetchVoucher = async () => {
    try {
      const gate = await native_gate();
      const info = (await broker_rpc("get_free_voucher", [
        $curr_valid_secret,
      ])) as VoucherInfo | null;
      if (localStorage.getItem("dismissedFreeVoucher") !== info?.code) {
        popupOpen = true;
      }
      return info;
    } catch (e: any) {
      alert("failed to fetch voucher " + e.to_string());
    }
  };

  let applyingVoucher = $state(false);

  const applyVoucher = async (voucher: string) => {
    applyingVoucher = true;
    try {
      const gate = await native_gate();
      await broker_rpc("redeem_voucher", [$curr_valid_secret, voucher]);
      popupOpen = false;
      applied = true;
      clearAccountCache();
    } finally {
      applyingVoucher = false;
    }
  };

  // Helper function to get explanation text with fallback to "en"
  const getExplanation = (voucher: VoucherInfo | null) => {
    if (!voucher) return "";
    return (
      voucher.explanation[$curr_lang] ||
      voucher.explanation["en"] ||
      Object.values(voucher.explanation)[0] ||
      ""
    );
  };

  const isNotificationVoucher = (voucher: VoucherInfo | null) =>
    voucher?.code.includes("!") ?? false;

  let popupOpen = $state(false);
  let applied = $state(false);
</script>

{#await fetchVoucher() then voucher}
  {#if voucher}
    {#if !applied}
      <button
        class="btn btn-sm variant-ghost-warning -my-2 attention-button"
        onclick={() => (popupOpen = true)}
      >
        {l10n($curr_lang, "free-plus")}
      </button>
    {/if}

    <Popup
      bind:open={popupOpen}
      fullScreen={false}
      onClose={() => {
        localStorage.setItem("dismissedFreeVoucher", voucher?.code);
        popupOpen = false;
      }}
      title={l10n($curr_lang, "free-plus")}
    >
      <div class="flex flex-col gap-2">
        <div class="mb-5 explanation">{@html safeHtml(getExplanation(voucher))}</div>
        {#if applyingVoucher}
          <ProgressBar />
        {:else if isNotificationVoucher(voucher)}
          <button
            class="btn variant-ghost-primary"
            onclick={() => applyVoucher(voucher?.code)}
            >{l10n($curr_lang, "voucher-notification-ok")}</button
          >
        {:else}
          <button
            class="btn variant-ghost-primary"
            onclick={() => applyVoucher(voucher?.code)}
            >{l10n($curr_lang, "apply-voucher")}</button
          >
          <button
            class="btn variant-ghost"
            onclick={() => {
              localStorage.setItem("dismissedFreeVoucher", voucher?.code);
              popupOpen = false;
            }}>{l10n($curr_lang, "use-later")}</button
          >
        {/if}
      </div>
    </Popup>
  {/if}
{/await}

<style>
  :global(.explanation a) {
    color: rgb(var(--color-primary-700));
    font-weight: 600;
  }

  .attention-button {
    animation:
      pulsate 1.5s ease-in-out infinite,
      vibrate 1s linear infinite;
  }

  @keyframes pulsate {
    0% {
      transform: scale(1);
      box-shadow: 0 0 0 0 rgba(72, 187, 120, 0.7);
    }
    70% {
      transform: scale(1.05);
      box-shadow: 0 0 0 10px rgba(72, 187, 120, 0);
    }
    100% {
      transform: scale(1);
      box-shadow: 0 0 0 0 rgba(72, 187, 120, 0);
    }
  }

  @keyframes vibrate {
    0% {
      transform: translate(0);
    }
    20% {
      transform: translate(-1px, 1px);
    }
    40% {
      transform: translate(1px, -1px);
    }
    60% {
      transform: translate(-1px, -1px);
    }
    80% {
      transform: translate(1px, 1px);
    }
    100% {
      transform: translate(0);
    }
  }
</style>
