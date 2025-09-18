// ==UserScript==
// @name         Douyin Search Auto Downloader (Keyword → Auto Scroll → Capture → Download)
// @namespace    https://tampermonkey.net/
// @version      1.2.0
// @description  自动：输入关键词→打开抖音搜索→滚动加载→抓取真实视频地址→批量下载（含限速队列）
// @author       you
// @match        https://www.douyin.com/*
// @run-at       document-idle
// @grant        GM_download
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addStyle
// @connect      douyin.com
// @connect      amemv.com
// @connect      snssdk.com
// @connect      douyinvod.com
// ==/UserScript==

(function () {
  "use strict";

  /***********************
   * Minimal UI + State
   ***********************/
  const DEFAULTS = {
    running: false,
    keyword: "",
    maxDownloads: 30,
    autoOpenSearch: true,
    autoScroll: true,
    scrollIntervalMs: 3000,
    downloadDelayMs: 3000, // 每个下载之间的间隔，避免过快
  };

  const STATE = loadState();

  function loadState() {
    const s = GM_getValue("DY_STATE", null);
    return s
      ? JSON.parse(s)
      : { ...DEFAULTS, seenIds: {}, queue: [], downloaded: 0, captured: 0 };
  }
  function saveState() {
    GM_setValue("DY_STATE", JSON.stringify(STATE));
  }

  function setRunning(flag) {
    STATE.running = flag;
    if (!flag) stopAll();
    saveState();
    render();
  }

  function stopAll() {
    clearInterval(scrollTimer);
    clearInterval(uiTimer);
  }

  /***********************
   * UI Panel
   ***********************/
  GM_addStyle(`
      #dy-down-panel{position:fixed; right:14px; top:14px; z-index:999999; font:12px/1.4 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial; background:#111; color:#fff; border:1px solid #333; border-radius:10px; padding:10px 12px; width:280px; box-shadow:0 8px 24px rgba(0,0,0,.3)}
      #dy-down-panel h3{margin:0 0 8px; font-size:13px}
      #dy-down-panel input[type="text"], #dy-down-panel input[type="number"]{width:100%; box-sizing:border-box; padding:6px 8px; background:#1a1a1a; border:1px solid #333; border-radius:6px; color:#fff; margin:4px 0 8px}
      #dy-down-panel label{display:flex; align-items:center; gap:6px; margin:6px 0}
      #dy-down-panel button{padding:6px 10px; border:0; border-radius:6px; cursor:pointer; background:#2d7; color:#000; font-weight:600}
      #dy-down-panel .muted{color:#aaa}
      #dy-down-panel .row{display:flex; gap:8px; align-items:center; justify-content:space-between}
      #dy-down-panel .row button.stop{background:#f55; color:#fff}
      #dy-down-panel .row button.gray{background:#444; color:#ddd}
      #dy-down-panel .stats{margin-top:6px; display:grid; grid-template-columns:1fr 1fr; gap:6px}
      #dy-down-panel .badge{background:#222; border:1px solid #333; padding:6px 8px; border-radius:6px; text-align:center}
      #dy-down-panel .hr{height:1px; background:#222; border-top:1px solid #2a2a2a; margin:8px 0}
    `);

  const panel = document.createElement("div");
  panel.id = "dy-down-panel";
  panel.innerHTML = `
      <h3>抖音搜索批量下载</h3>
      <div class="muted">流程：关键词 → 自动跳转搜索页 → 自动滚动 → 抓取 → 下载</div>
      <div class="hr"></div>
      <div>关键词</div>
      <input id="dy-keyword" type="text" placeholder="例如：国风美女"/>
      <div>下载上限（条）</div>
      <input id="dy-max" type="number" min="1" max="999" value="${STATE.maxDownloads}"/>
      <label><input id="dy-open" type="checkbox"> 打开搜索页</label>
      <label><input id="dy-scroll" type="checkbox"> 自动滚动加载</label>
      <div class="row">
        <button id="dy-start">开始</button>
        <button id="dy-stop" class="stop">停止</button>
        <button id="dy-clear" class="gray">清空计数</button>
      </div>
      <div class="stats">
        <div class="badge">已捕获<br><b id="dy-captured">0</b></div>
        <div class="badge">已下载<br><b id="dy-downloaded">0</b></div>
      </div>
      <div class="hr"></div>
      <div class="muted">提示：下载间隔 ${DEFAULTS.downloadDelayMs}ms，可在代码中修改。</div>
    `;
  GM_addStyle(`#dy-down-panel * { pointer-events:auto !important; }`);

  window.addEventListener("load", () => {
    document.body.appendChild(panel);
    render();
    if (STATE.running) {
      bootScrollIfNeeded();
      bootDownloader();
    }
  });

  const ui = {
    kw: panel.querySelector("#dy-keyword"),
    max: panel.querySelector("#dy-max"),
    open: panel.querySelector("#dy-open"),
    scroll: panel.querySelector("#dy-scroll"),
    startBtn: panel.querySelector("#dy-start"),
    stopBtn: panel.querySelector("#dy-stop"),
    clearBtn: panel.querySelector("#dy-clear"),
    captured: panel.querySelector("#dy-captured"),
    downloaded: panel.querySelector("#dy-downloaded"),
  };

  ui.startBtn.addEventListener("click", () => {
    STATE.keyword = ui.kw.value.trim();
    STATE.maxDownloads = Math.max(
      1,
      Number(ui.max.value || DEFAULTS.maxDownloads)
    );
    STATE.autoOpenSearch = ui.open.checked;
    STATE.autoScroll = ui.scroll.checked;
    STATE.downloaded = 0;
    STATE.captured = 0;
    STATE.queue = [];
    STATE.seenIds = {};
    saveState();
    setRunning(true);
    maybeNavigateToSearch();
    bootScrollIfNeeded();
    bootDownloader();
  });

  ui.stopBtn.addEventListener("click", () => setRunning(false));
  ui.clearBtn.addEventListener("click", () => {
    STATE.downloaded = 0;
    STATE.captured = 0;
    STATE.queue = [];
    STATE.seenIds = {};
    saveState();
    render();
  });

  function render() {
    ui.kw.value = STATE.keyword || "";
    ui.max.value = STATE.maxDownloads;
    ui.open.checked = STATE.autoOpenSearch;
    ui.scroll.checked = STATE.autoScroll;
    ui.captured.textContent = String(STATE.captured);
    ui.downloaded.textContent = String(STATE.downloaded);
    ui.startBtn.disabled = STATE.running;
    ui.stopBtn.disabled = !STATE.running;
  }
  let uiTimer = setInterval(render, 500);

  /***********************
   * Navigation & Scroll
   ***********************/
  function searchUrlOf(kw) {
    return `https://www.douyin.com/search/${encodeURIComponent(kw)}?type=video`;
  }
  function isOnSearchPageFor(kw) {
    return (
      location.href.startsWith("https://www.douyin.com/search/") &&
      (kw
        ? decodeURIComponent(location.pathname.split("/").pop() || "").includes(
            kw
          )
        : true)
    );
  }

  function maybeNavigateToSearch() {
    if (!STATE.running) return;
    if (!STATE.keyword) return;
    if (STATE.autoOpenSearch && !isOnSearchPageFor(STATE.keyword)) {
      location.href = searchUrlOf(STATE.keyword);
    }
  }

  let scrollTimer = null;
  function bootScrollIfNeeded() {
    clearInterval(scrollTimer);
    if (!STATE.running || !STATE.autoScroll) return;
    // 定时向下滚动，触发加载更多
    scrollTimer = setInterval(() => {
      try {
        window.scrollBy(0, Math.max(400, Math.round(window.innerHeight * 0.8)));
      } catch {}
    }, STATE.scrollIntervalMs || DEFAULTS.scrollIntervalMs);
  }

  /***********************
   * Capture Layer
   * - Hook fetch + XHR
   * - Parse aweme data
   ***********************/
  //   const ORIG = { fetch: window.fetch };
  //   window.fetch = async function (...args) {
  //     const res = await ORIG.fetch.apply(this, args);
  //     tryHandleResponse(args[0], res);
  //     return res;
  //   };

  // Hook XHR
  (function hookXHR() {
    const open = XMLHttpRequest.prototype.open;
    const send = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (...args) {
      this.__url = args[1] || "";
      return open.apply(this, args);
    };
    XMLHttpRequest.prototype.send = function (...args) {
      this.addEventListener("load", () => {
        try {
          const url = this.__url || "";
          // 只对 JSON 尝试解析
          const ct =
            (this.getResponseHeader &&
              this.getResponseHeader("content-type")) ||
            "";
          if (
            ct.includes("application/json") &&
            this.responseText &&
            url.includes("aweme/v1/web/search/item")
          ) {
            tryParseAndCollect(url, this.responseText);
          }
        } catch {}
      });
      return send.apply(this, args);
    };
  })();

  function tryHandleResponse(urlLike, response) {
    const url = String(urlLike);
    // 只对关键接口克隆解析
    if (
      !/\/aweme\/v1\/web\//.test(url) &&
      !/\/aweme\/v1\/\w+\/detail/.test(url)
    )
      return;

    console.log(url, "urlLike");
    console.log(response, "response");
    try {
      const cloned = response.clone();
      cloned
        .text()
        .then((txt) => tryParseAndCollect(url, txt))
        .catch(() => {});
    } catch {}
  }

  function tryParseAndCollect(url, text) {
    // 关键：搜索接口、详情接口都尝试
    if (!STATE.running) return;

    // 只处理 JSON
    if (typeof text !== "string" || text[0] !== "{") return;

    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return;
    }

    console.log(url, data, "video data");

    // 1) 搜索：/aweme/v1/web/general/search/single/  (结构：data: [ { aweme_info } ])
    if (Array.isArray(data?.data)) {
      data.data.forEach((item) => {
        if (item?.aweme_info) handleAweme(item.aweme_info);
      });
    }

    // 2) 详情：/aweme/v1/web/aweme/detail  (结构：aweme_detail: {...})
    if (data?.aweme_detail) handleAweme(data.aweme_detail);

    // 3) 其他可能：aweme_list
    if (Array.isArray(data?.aweme_list)) {
      data.aweme_list.forEach(handleAweme);
    }
  }

  function handleAweme(aweme) {
    if (!aweme) return;
    const id = String(aweme.aweme_id || aweme.id || "");
    if (id && STATE.seenIds[id]) return;

    const desc = (
      aweme?.desc ||
      aweme?.share_info?.share_title ||
      "douyin"
    ).slice(0, 50);
    const urls = pickBestVideoUrls(aweme?.video);
    if (!urls.length) return;

    // 入队一个即可（选择首个最优）
    const url = urls[0];
    if (!url) return;

    // 记录
    if (id) STATE.seenIds[id] = 1;
    STATE.captured++;
    saveState();
    // 入下载队列
    enqueueDownload({
      id,
      url,
      filename: sanitize(`${desc}_${id || Date.now()}.mp4`),
    });
  }

  function pickBestVideoUrls(videoObj) {
    if (!videoObj) return [];
    // 优先无水印 play_addr，其次 download_addr，兜底动态字段
    const candidates = [];
    pushUrlList(candidates, videoObj.play_addr?.url_list);
    pushUrlList(candidates, videoObj.play_addr_265?.url_list);
    pushUrlList(candidates, videoObj.play_addr_h264?.url_list);
    pushUrlList(candidates, videoObj.download_addr?.url_list);
    // 去重与过滤（仅常见直链/mp4/m3u8）
    const uniq = Array.from(new Set(candidates)).filter(
      (u) => /^https?:\/\//.test(u) && /(mp4|m3u8)/.test(u)
    );
    return uniq;
  }
  function pushUrlList(arr, list) {
    if (Array.isArray(list))
      list.forEach((u) => u && arr.push(normalizeUrl(u)));
  }
  function normalizeUrl(u) {
    // 去掉 \u0026 编码
    try {
      return decodeURIComponent(u.replace(/\\u0026/g, "&"));
    } catch {
      return u.replace(/\\u0026/g, "&");
    }
  }
  function sanitize(name) {
    return name.replace(/[\\/:*?"<>|]+/g, "_").trim();
  }

  /***********************
   * Download Queue
   ***********************/
  const QUEUE = { busy: false };
  function enqueueDownload(task) {
    if (!STATE.running) return;
    if (STATE.downloaded >= STATE.maxDownloads) {
      setRunning(false);
      console.log("[DY] 达到下载上限，已停止。");
      return;
    }
    STATE.queue.push(task);
    saveState();
    processQueue();
  }

  function processQueue() {
    if (QUEUE.busy) return;
    if (!STATE.running) return;
    const task = STATE.queue.shift();
    if (!task) return;

    QUEUE.busy = true;

    const filename = task.filename || `douyin_${Date.now()}.mp4`;
    console.log("[DY] 下载：", task.url);

    // 发送 Referer 更稳妥
    GM_download({
      url: task.url,
      name: filename,
      headers: { Referer: "https://www.douyin.com/" },
      onload: () => {
        STATE.downloaded++;
        saveState();
        setTimeout(() => {
          QUEUE.busy = false;
          processQueue();
        }, STATE.downloadDelayMs || DEFAULTS.downloadDelayMs);
      },
      onerror: (e) => {
        console.warn("[DY] 下载失败，跳过：", task.url, e);
        setTimeout(() => {
          QUEUE.busy = false;
          processQueue();
        }, 800);
      },
      ontimeout: () => {
        console.warn("[DY] 下载超时，跳过：", task.url);
        QUEUE.busy = false;
        setTimeout(processQueue, 500);
      },
      saveAs: false,
      conflictAction: "uniquify",
    });
  }

  function bootDownloader() {
    processQueue();
  }

  /***********************
   * Auto boot if already on search page
   ***********************/
  // 初次渲染 UI 值
  document.addEventListener("DOMContentLoaded", () => {
    render();
    if (STATE.running) {
      // 如果已经在跑，并且当前就在搜索页，继续滚动与下载
      bootScrollIfNeeded();
      bootDownloader();
    }
  });
})();
