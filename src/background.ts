import type { Message, AppState, DownloadTask } from "./types";

// 存储活跃的标签页ID
let activeTabId: number | null = null;
const DOWNLOADED_FILES_KEY = "douyin_downloaded_files";

// 清理下载记录
async function clearDownloadHistory(): Promise<void> {
  try {
    await chrome.storage.local.remove(DOWNLOADED_FILES_KEY);
    console.log("[下载记录] 已清理所有下载记录");
  } catch (error) {
    console.error("清理下载记录失败:", error);
  }
}
// 获取已下载文件列表
async function getDownloadedFiles(): Promise<Set<string>> {
  try {
    const result = await chrome.storage.local.get(DOWNLOADED_FILES_KEY);
    const stored = result[DOWNLOADED_FILES_KEY];
    return stored ? new Set(stored) : new Set();
  } catch (error) {
    console.error("读取下载记录失败:", error);
    return new Set();
  }
}

// 保存已下载文件列表
async function saveDownloadedFiles(
  downloadedFiles: Set<string>
): Promise<void> {
  try {
    await chrome.storage.local.set({
      [DOWNLOADED_FILES_KEY]: [...downloadedFiles],
    });
  } catch (error) {
    console.error("保存下载记录失败:", error);
  }
}

// 标记文件为已下载
async function markFileAsDownloaded(fileId: string): Promise<void> {
  const downloadedFiles = await getDownloadedFiles();
  downloadedFiles.add(fileId);
  await saveDownloadedFiles(downloadedFiles);
  console.log(`[下载记录] 标记文件已下载: ${fileId}`);
}

// 检查文件是否已下载
async function isFileDownloaded(fileId: string): Promise<boolean> {
  const downloadedFiles = await getDownloadedFiles();
  console.log(
    `[下载记录] 检查文件是否已下载: ${fileId}，结果: ${downloadedFiles.has(
      fileId
    )}`
  );
  return downloadedFiles.has(fileId);
}

// 生成文件唯一标识（基于URL和文件名）
function generateFileId(url: string): string {
  // 使用URL的最后部分和文件名生成唯一标识
  const match = url.match(/^([^?]*)/);
  const urlPart = match ? match[1] : url;
  const parts = urlPart.split("/");
  // 过滤掉空字符串，取最后一个
  const nonEmptyParts = parts.filter((part) => part.length > 0);
  return nonEmptyParts[nonEmptyParts.length - 1];
}

// 监听来自popup和content script的消息
chrome.runtime.onMessage.addListener(
  (message: Message, sender, sendResponse) => {
    switch (message.type) {
      case "START_CAPTURE":
        // 记录当前标签页ID
        if (sender.tab?.id) {
          activeTabId = sender.tab.id;

          // 重置全局状态
          seenVideoIds.clear();
          processQueue = [];
          isProcessing = false;
          pageDownloadIds.clear();

          // 在页面上下文执行Hook
          injectXhrHook(sender.tab.id);
        }
        sendResponse({ success: true });
        break;
      case "STOP_CAPTURE":
        // 停止捕获
        stopCapture();
        sendResponse({ success: true });
        break;
      case "UPDATE_STATE":
        // 转发状态更新到popup
        chrome.runtime.sendMessage(message).catch((error) => {
          console.log("[Background] 转发消息失败:", error);
        });
        break;
      case "GET_STATE":
        // 返回当前状态
        chrome.storage.local
          .get("appState")
          .then((result) => {
            sendResponse(result.appState || {});
          })
          .catch((error) => {
            console.error("[Background] 获取状态失败:", error);
            sendResponse({});
          });
        return true; // 保持消息通道开放
    }
  }
);
let isStoppingCapture = false;
// 停止捕获
// 修改 stopCapture 函数
function stopCapture() {
  if (isStoppingCapture) {
    console.log("[Background] stopCapture 已在执行中，跳过重复调用");
    return;
  }

  isStoppingCapture = true;
  chrome.storage.local.get("appState").then((result) => {
    const state: AppState = result.appState || {};
    state.running = false;

    chrome.storage.local.set({ appState: state });

    // 清理处理状态
    isProcessing = false;
    processQueue = [];
    seenVideoIds.clear();
    pageDownloadIds.clear();

    // 重置activeTabId
    activeTabId = null;

    // 通知popup更新状态
    chrome.runtime
      .sendMessage({
        type: "UPDATE_STATE",
        data: state,
      })
      .catch(() => {});

    // 通知所有抖音标签页的content script停止
    chrome.tabs.query({}).then((tabs) => {
      tabs.forEach((tab) => {
        if (tab.id && tab.url?.includes("douyin.com")) {
          chrome.tabs
            .sendMessage(tab.id, {
              type: "STOP_CAPTURE",
            })
            .catch(() => {});
        }
      });
    });

    // 移除XHR hook
    if (activeTabId) {
      removeXhrHook(activeTabId);
    }

    console.log("[Background] 采集已完全停止，所有状态已重置");
    // 重置停止标志，允许下次正常调用
    isStoppingCapture = false;
  });
}

// 在页面上下文注入XHR Hook
async function injectXhrHook(tabId: number) {
  try {
    // 使用scripting API在页面上下文执行代码
    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: () => {
        // 检查是否已经Hook过
        if ((window as any).xhrHooked) {
          return;
        }

        // 保存原始方法
        const originalOpen = XMLHttpRequest.prototype.open;
        const originalSend = XMLHttpRequest.prototype.send;

        // Hook open方法
        XMLHttpRequest.prototype.open = function (...args: any[]) {
          // 处理URL类型转换
          const url = args[1];
          (this as any).__url =
            typeof url === "string" ? url : url ? url.toString() : "";
          return originalOpen.apply(this, args);
        };

        // Hook send方法
        XMLHttpRequest.prototype.send = function (...args: any[]) {
          const xhr = this as any;
          // 保存请求参数
          if (
            xhr.__url &&
            (xhr.__url.includes("aweme/v1/web/search/item") ||
              xhr.__url.includes("aweme/v1/web/general/search/single"))
          ) {
            // 尝试解析URL中的查询参数
            try {
              let fullUrl = xhr.__url;
              // 如果是相对URL，构造完整URL
              if (!xhr.__url.startsWith("http")) {
                fullUrl = new URL(xhr.__url, window.location.origin).href;
              }

              const urlObj = new URL(fullUrl);
              (xhr as any).__params = {};

              for (const [key, value] of urlObj.searchParams) {
                (xhr as any).__params[key] = value;
              }
            } catch (e) {
              console.error("[页面Hook] 解析URL参数失败:", e);
              console.error("[页面Hook] 问题URL:", xhr.__url);
              // 备用方案：手动解析查询字符串
              try {
                const queryString = xhr.__url.split("?")[1];
                if (queryString) {
                  (xhr as any).__params = {};
                  const pairs = queryString.split("&");
                  for (const pair of pairs) {
                    const [key, value] = pair.split("=");
                    if (key) {
                      (xhr as any).__params[decodeURIComponent(key)] =
                        decodeURIComponent(value || "");
                    }
                  }
                }
              } catch (fallbackError) {
                console.error("[页面Hook] 备用解析也失败:", fallbackError);
              }
            }
          }

          // 直接添加load事件监听器
          xhr.addEventListener("load", function () {
            try {
              const url = xhr.__url || "";

              // 只对特定的aweme搜索接口进行处理
              if (
                url.includes("aweme/v1/web/search/item") ||
                url.includes("aweme/v1/web/aweme/post") ||
                url.includes("aweme/v1/web/general/search/single")
              ) {
                // 获取响应类型
                const contentType =
                  (xhr.getResponseHeader &&
                    xhr.getResponseHeader("content-type")) ||
                  "";

                // 检查是否是JSON响应
                if (
                  contentType.includes("application/json") &&
                  xhr.responseText
                ) {
                  // 获取请求参数
                  const params = (xhr as any).__params || {};

                  // 检查请求参数是否符合用户设置的筛选条件
                  // 由于在页面上下文中无法直接访问chrome.storage，我们需要通过其他方式传递筛选条件
                  // 这里先简单地发送消息，在background中再进行参数匹配
                  try {
                    // 使用CustomEvent与content script通信
                    (window as any).dispatchEvent(
                      new CustomEvent("douyinXhrResponse", {
                        detail: {
                          url: url,
                          responseText: xhr.responseText,
                          params: params, // 添加请求参数
                        },
                      })
                    );
                  } catch (error) {
                    console.error("[页面Hook] 发送消息失败:", error);
                  }
                }
              }
            } catch (error) {
              console.error("[页面Hook] XHR Load处理错误:", error);
            }
          });

          return originalSend.apply(this, args);
        };

        // 标记已经Hook过
        (window as any).xhrHooked = true;

        // 监听来自XHR的响应事件
        (window as any).douyinXhrListener = (event: CustomEvent) => {
          try {
            // 通过postMessage与content script通信
            (window as any).postMessage(
              {
                type: "DOUYIN_XHR_RESPONSE",
                data: event.detail,
              },
              "*"
            );
          } catch (error) {
            console.error("[页面Hook] 发送消息到content script失败:", error);
          }
        };

        (window as any).addEventListener(
          "douyinXhrResponse",
          (window as any).douyinXhrListener
        );
      },
      world: "MAIN", // 在MAIN世界中执行，这样可以访问页面的JavaScript上下文
    });
  } catch (error) {
    console.error("[Background] XHR Hook注入失败:", error);
  }
}

// 在页面上下文移除XHR Hook
async function removeXhrHook(tabId: number) {
  try {
    // 使用scripting API在页面上下文执行代码
    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: () => {
        // 这个函数将在页面上下文中执行

        // 检查是否已经Hook过
        if (!(window as any).xhrHooked) {
          return;
        }

        // 移除事件监听器
        if ((window as any).douyinXhrListener) {
          (window as any).removeEventListener(
            "douyinXhrResponse",
            (window as any).douyinXhrListener
          );
          (window as any).douyinXhrListener = null;
        }

        // 移除Hook标记
        (window as any).xhrHooked = false;
      },
      world: "MAIN", // 在MAIN世界中执行，这样可以访问页面的JavaScript上下文
    });
  } catch (error) {
    console.error("[Background] XHR Hook移除失败:", error);
  }
}

// 处理响应数据
// 添加全局变量来控制处理频率
let isProcessing = false;
let processQueue: any[] = [];
let lastProcessTime = 0;
const PROCESS_INTERVAL = 100; // 2秒间隔
let seenVideoIds = new Set<string>();

// 修改消息监听器
chrome.runtime.onMessage.addListener(
  (message: Message, sender, sendResponse) => {
    if (message.type === "PROCESS_RESPONSE") {
      try {
        const data = message.data;

        // 获取当前的筛选条件
        chrome.storage.local
          .get("appState")
          .then(async (result) => {
            const state: AppState = result.appState || {};

            // 检查请求参数是否符合用户设置的筛选条件
            if (isRequestParamsMatchUserSettings(data.params, state)) {
              // 解析响应数据
              console.log("[Background] 处理响应数据，URL:", data.url);
              const responseText = data.responseText;
              if (typeof responseText === "string" && responseText[0] === "{") {
                const jsonData = JSON.parse(responseText);
                // 使用队列处理而不是直接处理
                queueAwemeData(jsonData);
              }
            }
          })
          .catch(async (error) => {
            // 如果获取筛选条件失败，默认处理响应数据
            const responseText = data.responseText;
            if (typeof responseText === "string" && responseText[0] === "{") {
              const jsonData = JSON.parse(responseText);
              queueAwemeData(jsonData);
            }
          });
      } catch (error) {
        console.error("[Background] 处理响应数据失败:", error);
      }
    }
  }
);

// 队列处理函数
function queueAwemeData(data: any) {
  processQueue.push(data);

  // 如果当前没有在处理，启动处理
  if (!isProcessing) {
    processQueueWithThrottle();
  }
}

// 带节流的队列处理
async function processQueueWithThrottle() {
  if (isProcessing) return;

  isProcessing = true;

  while (processQueue.length > 0) {
    // 检查时间间隔
    const now = Date.now();
    if (now - lastProcessTime < PROCESS_INTERVAL) {
      await new Promise((resolve) =>
        setTimeout(resolve, PROCESS_INTERVAL - (now - lastProcessTime))
      );
    }

    // 检查是否还在运行
    const result = await chrome.storage.local.get("appState");
    const state: AppState = result.appState || {};
    if (!state.running) {
      processQueue = []; // 清空队列
      break;
    }

    // 处理一个数据
    const data = processQueue.shift();
    if (data) {
      await processAwemeData(data);
      lastProcessTime = Date.now();
    }
  }

  isProcessing = false;

  // 队列处理完成后，检查是否需要继续滚动
  await checkAndTriggerScroll();
}

// 新增：检查并触发滚动的函数
async function checkAndTriggerScroll() {
  try {
    const result = await chrome.storage.local.get("appState");
    const state: AppState = result.appState || {};

    // 检查条件：还在运行 && 队列已空 && 未达到采集上限
    if (
      state.running &&
      processQueue.length === 0 &&
      !isProcessing &&
      state.captured < state.maxDownloads
    ) {
      // 通知content script可以滚动了
      if (activeTabId) {
        chrome.tabs
          .sendMessage(activeTabId, {
            type: "TRIGGER_SCROLL",
          })
          .catch(() => {});
      }
    }
  } catch (error) {
    console.error("[Background] 检查滚动条件失败:", error);
  }
}

// 修改 processAwemeData 函数，添加去重逻辑
async function processAwemeData(data: any) {
  console.log("[Background] 处理aweme数据:", data);

  try {
    // 检查是否还在运行状态
    const result = await chrome.storage.local.get("appState");
    const state: AppState = result.appState || {};
    if (!state.running) {
      return;
    }

    const videos: any[] = [];

    // 1) 搜索：/aweme/v1/web/general/search/single/ (结构：data: [ { aweme_info } ])
    if (Array.isArray(data?.data)) {
      data.data.forEach((item: any) => {
        if (item?.aweme_info) {
          videos.push(item.aweme_info);
        } else if (item && typeof item === "object") {
          videos.push(item);
        }
      });
    }

    // 2) 详情：/aweme/v1/web/aweme/detail (结构：aweme_detail: {...})
    if (data?.aweme_detail) {
      videos.push(data.aweme_detail);
    }

    // 3) 其他可能：aweme_list
    if (Array.isArray(data?.aweme_list)) {
      data.aweme_list.forEach((aweme: any) => {
        videos.push(aweme);
      });
    }

    // 4) 直接是aweme对象的情况
    if (data?.aweme_id || data?.id) {
      videos.push(data);
    }
    if (!videos.length && state.running) {
      stopCapture();
      return;
    }
    // 处理每个视频（添加去重）
    for (const aweme of videos) {
      const videoId = String(aweme.aweme_id || aweme.id || "");

      // 去重检查
      if (!videoId || seenVideoIds.has(videoId)) {
        continue;
      }

      // 再次检查状态和限制
      const result = await chrome.storage.local.get("appState");
      const state: AppState = result.appState || {};
      if (!state.running) {
        return;
      }

      // 检查是否达到下载上限
      if (state.captured >= state.maxDownloads) {
        console.log(
          `[Background] 已达到采集上限 ${state.maxDownloads}，停止处理`
        );
        if (state.running) {
          stopCapture();
        }
        return;
      }

      // 标记为已处理
      seenVideoIds.add(videoId);
      if (aweme.aweme_type === 0) {
        await handleAweme(aweme);
      }
      if (aweme.aweme_type === 68) {
        for (const image of aweme.images) {
          await handleAwemeImg(image, aweme);
        }
      }

      // 处理完一个视频后稍作延迟
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  } catch (error) {
    console.error("[Background] 处理aweme数据失败:", error);
  }
}

// 处理单个视频
async function handleAweme(aweme: any) {
  try {
    console.log("[Background] 处理单个视频，aweme:", aweme);
    if (!aweme) {
      return;
    }
    const appState = await chrome.storage.local.get("appState");
    const currentState: AppState = appState.appState || {};
    if (
      currentState.contentVersion === "0" &&
      aweme.video?.width > aweme.video?.height
    ) {
      console.log(
        "[Background] 处理单个视频，内容版本为竖屏，宽度大于高度，跳过:",
        aweme
      );
      return;
    }
    if (
      currentState.contentVersion === "1" &&
      aweme.video?.width < aweme.video?.height
    ) {
      console.log(
        "[Background] 处理单个视频，内容版本为横屏，宽度小于高度，跳过:",
        aweme
      );
      return;
    }
    const id = String(aweme.aweme_id || aweme.id || "");
    const desc = (
      aweme?.desc ||
      aweme?.share_info?.share_title ||
      "douyin"
    ).slice(0, 50);

    const urls = pickBestVideoUrls(aweme?.video);
    console.log("[Background] 处理单个视频，选择的URL:", urls);
    if (!urls.length) {
      return;
    }

    // 选择首个最优URL
    const url = urls[0];
    if (!url) return;
    // 检查文件是否已存在，如果存在则跳过整个捕获过程
    const fileId = generateFileId(url);
    if (await isFileDownloaded(fileId)) {
      console.log(`[捕获跳过] 文件已存在，跳过捕获: ${desc}_${id}.mp4`);
      return;
    }
    // 创建下载任务
    const downloadTask: DownloadTask = {
      id,
      url,
      filename: sanitizeFilename(`${desc}_${id || Date.now()}.mp4`),
      title: desc,
    };

    // 更新状态计数
    const result = await chrome.storage.local.get("appState");
    const state: AppState = result.appState || {};

    // 检查是否达到下载上限
    if (state.captured >= state.maxDownloads) {
      if (state.running) {
        stopCapture();
      }
      return;
    }

    state.captured = (state.captured || 0) + 1;
    await chrome.storage.local.set({ appState: state });

    // 通知popup更新状态
    chrome.runtime.sendMessage({
      type: "UPDATE_STATE",
      data: state,
    });

    // 执行下载
    await handleDownload(downloadTask);
  } catch (error) {
    console.error("[Background] 处理单个视频失败:", error);
  }
}
// 处理单个视频
async function handleAwemeImg(aweme: any, awemeInfo: any) {
  try {
    console.log("[Background] 处理图片，aweme:", aweme);
    if (!aweme) {
      return;
    }
    const appState = await chrome.storage.local.get("appState");
    const currentState: AppState = appState.appState || {};
    if (currentState.contentVersion === "0" && aweme?.width > aweme?.height) {
      console.log(
        "[Background] 处理单个视频，内容版本为竖屏，宽度大于高度，跳过:",
        aweme
      );
      return;
    }
    if (currentState.contentVersion === "1" && aweme?.width < aweme?.height) {
      console.log(
        "[Background] 处理单个图片，内容版本为横屏，宽度小于高度，跳过:",
        aweme
      );
      return;
    }
    const id = String(aweme.uri || "");
    const desc = (
      awemeInfo?.desc ||
      awemeInfo?.share_info?.share_title ||
      "douyin"
    ).slice(0, 50);

    const urls = pickBestImageUrls(aweme);
    console.log("[Background] 处理单个图片，选择的URL:", urls);
    if (!urls.length) {
      return;
    }

    // 选择首个最优URL
    const url = urls[0];
    if (!url) return;
    // 检查文件是否已存在，如果存在则跳过整个捕获过程
    const fileId = generateFileId(url);
    if (await isFileDownloaded(fileId)) {
      console.log(`[捕获跳过] 文件已存在，跳过捕获: ${desc}_${id}.webp`);
      return;
    }
    // 创建下载任务
    const downloadTask: DownloadTask = {
      id,
      url,
      filename: sanitizeFilename(`${desc}_${id || Date.now()}.webp`),
      title: desc,
    };

    // 更新状态计数
    const result = await chrome.storage.local.get("appState");
    const state: AppState = result.appState || {};

    // 检查是否达到下载上限
    if (state.captured >= state.maxDownloads) {
      if (state.running) {
        stopCapture();
      }
      return;
    }

    state.captured = (state.captured || 0) + 1;
    await chrome.storage.local.set({ appState: state });

    // 通知popup更新状态
    chrome.runtime.sendMessage({
      type: "UPDATE_STATE",
      data: state,
    });

    // 执行下载
    await handleDownload(downloadTask);
  } catch (error) {
    console.error("[Background] 处理单个图片失败:", error);
  }
}
// 选择最佳视频URL
function pickBestVideoUrls(videoObj: any): string[] {
  if (!videoObj) return [];

  // 优先无水印play_addr，其次download_addr，兜底动态字段
  const candidates: string[] = [];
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
// 选择最佳图片URL
function pickBestImageUrls(videoObj: any): string[] {
  if (!videoObj) return [];

  // 优先无水印play_addr，其次download_addr，兜底动态字段
  const candidates: string[] = [];
  pushUrlList(candidates, videoObj.url_list);
  pushUrlList(candidates, videoObj.download_url_list);

  // 去重与过滤（仅常见直链/jpg/jpeg/png/webp）
  const uniq = Array.from(new Set(candidates)).filter(
    (u) => /^https?:\/\//.test(u) && /(jpg|jpeg|png|webp)/.test(u)
  );
  // 包含p9的放在前面
  uniq.sort((a, b) => {
    if (a.includes("https://p9") && !b.includes("https://p9")) {
      return -1;
    }
    if (!a.includes("https://p9") && b.includes("https://p9")) {
      return 1;
    }
    return 0;
  });
  return uniq;
}
// 添加URL到列表
function pushUrlList(arr: string[], list: any) {
  if (Array.isArray(list)) {
    list.forEach((u) => u && arr.push(normalizeUrl(u)));
  }
}

// 标准化URL
function normalizeUrl(url: string): string {
  try {
    return decodeURIComponent(url.replace(/\u0026/g, "&"));
  } catch {
    return url.replace(/\u0026/g, "&");
  }
}

// 标准化文件名
function sanitizeFilename(filename: string): string {
  return filename.replace(/[\/:*?"<>|]+/g, "_").trim();
}

// 处理视频下载
// 添加全局变量跟踪下载方式
let pageDownloadIds = new Set<string>();

async function handleDownload(task: DownloadTask) {
  try {
    // 生成文件唯一标识
    const fileId = generateFileId(task.url);

    // 检查是否已下载（现在是异步的）
    if (await isFileDownloaded(fileId)) {
      console.log(`[下载跳过] 文件已存在，跳过下载: ${task.filename}`);
      return;
    }

    console.log("[Background] 处理下载，task:", task);

    // 首先尝试在页面上下文中直接下载
    if (activeTabId) {
      try {
        // 标记为页面下载
        pageDownloadIds.add(task.id);
        await downloadInPageContext(activeTabId, task);

        // 下载成功后标记为已下载
        await markFileAsDownloaded(fileId);
        return;
      } catch (pageError) {
        // 移除页面下载标记
        pageDownloadIds.delete(task.id);
        console.log(
          "[Background] 页面上下文下载失败，回退到background下载:",
          pageError
        );
      }
    }

    // 回退到background下载
    await downloadInBackground(task);

    // 下载成功后标记为已下载
    await markFileAsDownloaded(fileId);
  } catch (error) {
    console.error("下载失败:", error);
  }
}

// 在页面上下文中下载（使用fetch + Blob）
async function downloadInPageContext(tabId: number, task: DownloadTask) {
  // 先在background中检查
  const fileId = generateFileId(task.url);
  if (await isFileDownloaded(fileId)) {
    console.log(`[页面下载] 文件已存在，跳过下载: ${task.filename}`);
    return;
  }

  // 使用scripting API在页面上下文中执行下载代码
  await chrome.scripting.executeScript({
    target: { tabId: tabId },
    func: async (downloadUrl: string, filename: string) => {
      try {
        // 使用fetch获取数据
        const response = await fetch(downloadUrl, {
          method: "GET",
          headers: {
            Referer: "https://www.douyin.com/",
          },
          redirect: "follow",
        });

        console.log("[页面下载] fetch响应状态:", response);
        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        // 获取响应的Blob
        const blob = await response.blob();

        // 创建Blob URL
        const blobUrl = URL.createObjectURL(blob);

        // 创建隐藏的a标签触发下载
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = filename;
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);

        // 清理Blob URL
        URL.revokeObjectURL(blobUrl);
      } catch (error) {
        console.error("[页面下载] 下载失败:", error);
        throw error;
      }
    },
    args: [task.url, task.filename],
    world: "MAIN", // 在MAIN世界中执行
  });
  // 下载成功后在background中标记
  await markFileAsDownloaded(fileId);
  // 更新下载计数
  const result = await chrome.storage.local.get("appState");
  const state: AppState = result.appState || {};
  state.downloaded = (state.downloaded || 0) + 1;

  await chrome.storage.local.set({ appState: state });
  // 检查是否达到上限
  if (state.downloaded >= state.maxDownloads) {
    console.log(`[Background] 已达到下载上限 ${state.maxDownloads}，停止采集`);
    // 通知popup更新状态
    chrome.runtime.sendMessage({
      type: "UPDATE_STATE",
      data: state,
    });
    stopCapture();
    return;
  }
  // 通知popup更新状态
  chrome.runtime.sendMessage({
    type: "UPDATE_STATE",
    data: state,
  });
}

// 在background中下载
async function downloadInBackground(task: DownloadTask) {
  try {
    // 使用Chrome下载API（不设置危险的请求头）
    await chrome.downloads.download({
      url: task.url,
      filename: `douyin_videos/${task.filename}`,
      conflictAction: "uniquify",
      saveAs: false,
    });
  } catch (error) {
    console.error("background下载失败:", error);
    throw error;
  }
}

// 监听下载完成事件
chrome.downloads.onChanged.addListener((downloadDelta) => {
  if (downloadDelta.state && downloadDelta.state.current === "complete") {
    chrome.downloads.search({ id: downloadDelta.id }).then((downloads) => {
      if (downloads[0] && downloads[0].filename.includes("douyin_videos/")) {
        // 检查是否是页面下载（页面下载已经计数了）
        const isPageDownload = Array.from(pageDownloadIds).some((id) =>
          downloads[0].filename.includes(id)
        );

        if (!isPageDownload) {
          // 只有background下载才在这里计数
          chrome.storage.local.get("appState").then((result) => {
            const state: AppState = result.appState || {};
            state.downloaded = (state.downloaded || 0) + 1;

            chrome.storage.local.set({ appState: state });

            // 检查是否达到下载上限
            if (state.downloaded >= state.maxDownloads) {
              console.log(
                `[Background] 已达到下载上限 ${state.maxDownloads}，停止采集`
              );
              stopCapture();
              return;
            }

            // 通知popup更新状态
            chrome.runtime.sendMessage({
              type: "UPDATE_STATE",
              data: state,
            });
          });
        }

        // 清理页面下载标记
        pageDownloadIds.forEach((id) => {
          if (downloads[0].filename.includes(id)) {
            pageDownloadIds.delete(id);
          }
        });
      }
    });
  }
});

// 判断用户是否设置了任何筛选条件
function hasFilterOptions(userSettings: AppState): boolean {
  // 检查用户是否设置了任何筛选条件
  return !!(
    userSettings.sort_type ||
    userSettings.publish_time ||
    userSettings.filter_duration ||
    userSettings.search_range ||
    userSettings.contentFormat ||
    userSettings.contentVersion
  );
}

// 判断请求参数是否符合用户设置的筛选条件
function isRequestParamsMatchUserSettings(
  requestParams: any,
  userSettings: AppState
): boolean {
  console.log(
    "[Background] 检查请求参数是否符合用户设置:",
    requestParams,
    userSettings
  );
  // 如果没有用户设置，默认认为匹配
  if (!userSettings) {
    return true;
  }
  const { filter_selected } = requestParams;
  const filter = JSON.parse(filter_selected || "{}");
  const {
    sort_type,
    publish_time,
    content_type,
    filter_duration,
    search_range,
  } = filter;
  requestParams = {
    ...requestParams,
    sort_type,
    publish_time,
    content_type,
    filter_duration,
    search_range,
  };
  // 如果用户没有设置任何筛选条件，则默认匹配所有请求
  if (!hasFilterOptions(userSettings)) {
    return true;
  }

  // 检查排序类型
  if (
    userSettings.sort_type &&
    requestParams.sort_type !== userSettings.sort_type
  ) {
    return false;
  }

  // 检查发布时间
  if (
    userSettings.publish_time &&
    requestParams.publish_time !== userSettings.publish_time
  ) {
    return false;
  }

  // 检查时长筛选
  if (
    userSettings.filter_duration &&
    requestParams.filter_duration !== userSettings.filter_duration
  ) {
    return false;
  }

  // 检查搜索范围
  if (
    userSettings.search_range &&
    requestParams.search_range !== userSettings.search_range
  ) {
    return false;
  }

  // 检查媒体类型（主要处理视频类型）
  // contentFormat: "1" 表示视频，"2" 表示图文
  // search_channel: "aweme_video" 表示视频，"aweme_image" 表示图文
  // 检查搜索范围
  if (
    userSettings.contentFormat &&
    requestParams.content_type !== userSettings.contentFormat
  ) {
    return false;
  }

  return true;
}

// 扩展安装时的初始化
chrome.runtime.onInstalled.addListener(() => {
  console.log("挖掘小助手已安装");
});
