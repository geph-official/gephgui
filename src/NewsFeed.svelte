<script lang="ts">
  import { safeHtml } from "./lib/safe-html";
  import { curr_lang, l10n } from "./lib/l10n";
  import { onMount } from "svelte";
  import { persistentSelfRefreshingStore } from "./lib/user";

  import Popup from "./lib/Popup.svelte";
  import { native_gate } from "./native-gate";
  import { ProgressBar } from "@skeletonlabs/skeleton";
  import { slide } from "svelte/transition";

  type NewsItem = {
    title: string;
    date_unix: number;
    contents: string;
    thumbnail: string;
    important: boolean;
  };

  let newsLoadingSlow = $state(false);

  let all_news = $derived(persistentSelfRefreshingStore(
    "news_" + $curr_lang,
    async () => {
      const loadingLol = setTimeout(() => {
        newsLoadingSlow = true;
      }, 500);
      try {
        const gate = await native_gate();
        const resp = (await gate.daemon_rpc("latest_news", [
          $curr_lang,
        ])) as NewsItem[];
        return resp;
      } finally {
        clearTimeout(loadingLol);
        newsLoadingSlow = false;
      }
    },
    60 * 60 * 1000,
    null
  ));

  let latestReadDate = $state(0);
  let popupOpen = $state(false);
  let currentNewsItem: NewsItem | null = $state(null);

  onMount(() => {
    if (typeof localStorage !== "undefined") {
      const stored = localStorage.getItem("latestReadDate");
      if (stored) {
        latestReadDate = Math.max(latestReadDate, parseInt(stored) || 0);
      }
    }
  });

  const launchNews = (item: NewsItem) => {
    if (typeof localStorage !== "undefined") {
      const stored = localStorage.getItem("latestReadDate");
      const currentMax = stored ? parseInt(stored) : 0;
      if (item.date_unix > currentMax) {
        localStorage.setItem("latestReadDate", item.date_unix.toString());
        latestReadDate = item.date_unix;
      }
    }
    currentNewsItem = item;
    popupOpen = true;
  };

  const formatDate = (timestamp: number) => {
    const now = new Date();
    const date = new Date(timestamp * 1000);
    const diffMs = now.getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffDays < 7) {
      return {
        text:
          diffDays === 0
            ? l10n($curr_lang, "today")
            : diffDays === 1
              ? l10n($curr_lang, "yesterday")
              : `${diffDays} ${l10n($curr_lang, "days-ago")}`,
        isRecent: diffDays < 3,
      };
    } else {
      return {
        text: date.toLocaleDateString($curr_lang, {
          year: "numeric",
          month: "short",
          day: "numeric",
        }),
        isRecent: false,
      };
    }
  };
</script>

<div class="my-4 outer grow flex flex-col card p-3">
  <h2 class="text-primary-700 uppercase font-semibold text-sm mb-2">
    {l10n($curr_lang, "news")}
  </h2>
  {#if newsLoadingSlow}
    <div transition:slide><ProgressBar /></div>
  {/if}
  <div class="flex flex-col overflow-y-auto">
    {#if $all_news}
      {#each $all_news as item}
        {@const dateInfo = formatDate(item.date_unix)}
        <button
          class={"flex flex-row text-start justify-between items-center mb-3 py-2  " +
            (item.date_unix > latestReadDate
              ? "unread-news text-primary-800"
              : "read-news")}
          onclick={() => launchNews(item)}
        >
          <div class=" news-left news-content">
            <div class="font-medium">{item.title}</div>
            <div class="text-sm flex flex-row gap-2 tnum">
              <div
                class={"flex flex-row items-center gap-[0.1rem] font-semibold " +
                  (dateInfo.isRecent ? "text-green-700" : "opacity-[0.7]")}
              >
                {dateInfo.text}
              </div>
              {#if item.important}
                <div>
                  <span
                    class="chip variant-ghost-warning p-[0.2rem] px-[0.3rem] text-xs font-medium"
                  >
                    {l10n($curr_lang, "important")}
                  </span>
                </div>
              {/if}
            </div>
          </div>

          <!-- <div class="rounded bg-gray-300">
            <img class="w-11 h-11 block" src={item.thumbnail} alt="thumb" />
          </div> -->
        </button>
      {/each}
    {/if}
  </div>
</div>

<!-- News Popup -->
<Popup
  open={popupOpen}
  title={currentNewsItem?.title || ""}
  fullScreen={false}
  onClose={() => (popupOpen = false)}
>
  {#if currentNewsItem}
    <div class="news-content text-sm overflow-y-auto">
      {@html safeHtml(currentNewsItem.contents)}
    </div>
  {/if}
</Popup>

<style>
  .outer {
    overflow-y: auto;
  }

  :global(.news-content p) {
    margin-bottom: 1rem;
  }

  :global(.news-content a) {
    color: rgb(var(--color-primary-600));
  }

  /* Pulsate animation for unread items */
  @keyframes pulsate {
    0% {
      opacity: 0.5;
      color: inherit;
    }
    50% {
      opacity: 1;
      /* color: maroon; */
    }
    100% {
      opacity: 0.5;
      color: inherit;
    }
  }

  .unread-news .news-content {
    animation: pulsate 2s infinite ease-in-out;
    font-weight: 500;
  }

  .read-news {
    opacity: 0.8;
  }
</style>
