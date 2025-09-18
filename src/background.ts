import type { Message, AppState, DownloadTask } from "./types";

// 存储活跃的标签页ID
let activeTabId: number | null = null;

// 监听来自popup和content script的消息
chrome.runtime.onMessage.addListener(
  (message: Message, sender, sendResponse) => {
    console.log(
      "[Background] 收到消息:",
      message,
      "来自:",
      sender.tab?.url || "popup",
      "发送者:",
      sender
    );

    switch (message.type) {
      case "START_CAPTURE":
        console.log("[Background] 处理 START_CAPTURE 消息");
        // 记录当前标签页ID
        if (sender.tab?.id) {
          activeTabId = sender.tab.id;
          console.log("[Background] 记录标签页ID:", activeTabId);
          // 在页面上下文执行Hook
          injectXhrHook(sender.tab.id);
        }
        sendResponse({ success: true });
        break;
      case "STOP_CAPTURE":
        console.log("[Background] 处理 STOP_CAPTURE 消息");
        // 停止捕获
        stopCapture();
        sendResponse({ success: true });
        break;
      case "UPDATE_STATE":
        console.log("[Background] 处理 UPDATE_STATE 消息");
        // 转发状态更新到popup
        chrome.runtime.sendMessage(message).catch((error) => {
          console.log("[Background] 转发消息失败:", error);
        });
        break;
      case "GET_STATE":
        console.log("[Background] 处理 GET_STATE 消息");
        // 返回当前状态
        chrome.storage.local
          .get("appState")
          .then((result) => {
            console.log("[Background] 返回状态:", result.appState);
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

// 停止捕获
function stopCapture() {
  console.log("[Background] 停止捕获");
  
  // 更新状态
  chrome.storage.local.get("appState").then((result) => {
    const state: AppState = result.appState || {};
    state.running = false;
    
    chrome.storage.local.set({ appState: state });
    
    // 通知popup更新状态
    chrome.runtime.sendMessage({
      type: "UPDATE_STATE",
      data: state,
    });
    
    // 通知content script停止滚动并移除XHR hook
    chrome.tabs.query({active: true, currentWindow: true}).then((tabs) => {
      if (tabs[0]?.id) {
        chrome.tabs.sendMessage(tabs[0].id, {
          type: "STOP_CAPTURE"
        }).catch((error) => {
          console.log("[Background] 通知content script失败:", error);
        });
        
        // 移除XHR hook
        removeXhrHook(tabs[0].id);
      }
    });
  });
}

// 在页面上下文注入XHR Hook
async function injectXhrHook(tabId: number) {
  try {
    console.log("[Background] 开始在标签页", tabId, "中注入XHR Hook");
    
    // 使用scripting API在页面上下文执行代码
    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: () => {
        // 这个函数将在页面上下文中执行
        console.log("[页面Hook] 开始Hook XMLHttpRequest");
        
        // 检查是否已经Hook过
        if ((window as any).xhrHooked) {
          console.log("[页面Hook] XHR已经被Hook过了");
          return;
        }
        
        // 保存原始方法
        const originalOpen = XMLHttpRequest.prototype.open;
        const originalSend = XMLHttpRequest.prototype.send;
        
        // Hook open方法
        XMLHttpRequest.prototype.open = function (...args: any[]) {
          // 处理URL类型转换
          const url = args[1];
          (this as any).__url = typeof url === "string" ? url : url ? url.toString() : "";
          return originalOpen.apply(this, args);
        };
        
        // Hook send方法
        XMLHttpRequest.prototype.send = function (...args: any[]) {
          const xhr = this as any;
          
          // 保存请求参数
          if (xhr.__url && xhr.__url.includes("aweme/v1/web/search/item")) {
            // 尝试解析URL中的查询参数
            try {
              const urlObj = new URL(xhr.__url);
              (xhr as any).__params = {};
              for (const [key, value] of urlObj.searchParams) {
                (xhr as any).__params[key] = value;
              }
            } catch (e) {
              console.error("[页面Hook] 解析URL参数失败:", e);
            }
          }
          
          // 直接添加load事件监听器
          xhr.addEventListener("load", function() {
            try {
              const url = xhr.__url || "";
              
              // 只对特定的aweme搜索接口进行处理
              if (url.includes("aweme/v1/web/search/item")) {
                console.log("[页面Hook] 捕获到搜索接口响应:", url);
                
                // 获取响应类型
                const contentType =
                  (xhr.getResponseHeader && xhr.getResponseHeader("content-type")) ||
                  "";
                
                // 检查是否是JSON响应
                if (contentType.includes("application/json") && xhr.responseText) {
                  console.log("[页面Hook] 响应内容长度:", xhr.responseText.length);
                  
                  // 获取请求参数
                  const params = (xhr as any).__params || {};
                  
                  // 检查请求参数是否符合用户设置的筛选条件
                  // 由于在页面上下文中无法直接访问chrome.storage，我们需要通过其他方式传递筛选条件
                  // 这里先简单地发送消息，在background中再进行参数匹配
                  try {
                    // 使用CustomEvent与content script通信
                    (window as any).dispatchEvent(new CustomEvent('douyinXhrResponse', {
                      detail: {
                        url: url,
                        responseText: xhr.responseText,
                        params: params  // 添加请求参数
                      }
                    }));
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
        console.log("[页面Hook] XHR Hook完成");
        
        // 监听来自XHR的响应事件
        (window as any).douyinXhrListener = (event: CustomEvent) => {
          try {
            // 通过postMessage与content script通信
            (window as any).postMessage({
              type: 'DOUYIN_XHR_RESPONSE',
              data: event.detail
            }, '*');
          } catch (error) {
            console.error("[页面Hook] 发送消息到content script失败:", error);
          }
        };
        
        (window as any).addEventListener('douyinXhrResponse', (window as any).douyinXhrListener);
      },
      world: "MAIN" // 在MAIN世界中执行，这样可以访问页面的JavaScript上下文
    });
    
    console.log("[Background] XHR Hook注入完成");
  } catch (error) {
    console.error("[Background] XHR Hook注入失败:", error);
  }
}

// 在页面上下文移除XHR Hook
async function removeXhrHook(tabId: number) {
  try {
    console.log("[Background] 开始在标签页", tabId, "中移除XHR Hook");
    
    // 使用scripting API在页面上下文执行代码
    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: () => {
        // 这个函数将在页面上下文中执行
        console.log("[页面Hook] 开始移除XHR Hook");
        
        // 检查是否已经Hook过
        if (!(window as any).xhrHooked) {
          console.log("[页面Hook] XHR没有被Hook过");
          return;
        }
        
        // 移除事件监听器
        if ((window as any).douyinXhrListener) {
          (window as any).removeEventListener('douyinXhrResponse', (window as any).douyinXhrListener);
          (window as any).douyinXhrListener = null;
        }
        
        // 移除Hook标记
        (window as any).xhrHooked = false;
        console.log("[页面Hook] XHR Hook移除完成");
      },
      world: "MAIN" // 在MAIN世界中执行，这样可以访问页面的JavaScript上下文
    });
    
    console.log("[Background] XHR Hook移除完成");
  } catch (error) {
    console.error("[Background] XHR Hook移除失败:", error);
  }
}

// 处理响应数据
chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
  if (message.type === "PROCESS_RESPONSE") {
    try {
      const data = message.data;
      console.log("[Background] 处理响应数据:", data.url);
      
      // 获取当前的筛选条件
      chrome.storage.local.get("appState").then((result) => {
        const state: AppState = result.appState || {};
        
        // 检查请求参数是否符合用户设置的筛选条件
        if (isRequestParamsMatchUserSettings(data.params, state)) {
          console.log("[Background] 请求参数匹配用户设置，处理响应数据");
          
          // 解析响应数据
          const responseText = data.responseText;
          if (typeof responseText === "string" && responseText[0] === "{") {
            const jsonData = JSON.parse(responseText);
            processAwemeData(jsonData);
          }
        } else {
          console.log("[Background] 请求参数不匹配用户设置，跳过处理");
        }
      }).catch((error) => {
        console.error("[Background] 获取筛选条件失败:", error);
        // 如果获取筛选条件失败，默认处理响应数据
        const responseText = data.responseText;
        if (typeof responseText === "string" && responseText[0] === "{") {
          const jsonData = JSON.parse(responseText);
          processAwemeData(jsonData);
        }
      });
    } catch (error) {
      console.error("[Background] 处理响应数据失败:", error);
    }
  }
});

// 处理aweme数据
async function processAwemeData(data: any) {
  try {
    console.log("[Background] 开始处理aweme数据");
    
    // 检查是否还在运行状态
    const result = await chrome.storage.local.get("appState");
    const state: AppState = result.appState || {};
    if (!state.running) {
      console.log("[Background] 已停止，跳过处理");
      return;
    }
    
    const videos: any[] = [];
    
    // 1) 搜索：/aweme/v1/web/general/search/single/ (结构：data: [ { aweme_info } ])
    if (Array.isArray(data?.data)) {
      console.log("[Background] 发现搜索结果数据，条目数:", data.data.length);
      data.data.forEach((item: any) => {
        if (item?.aweme_info) {
          videos.push(item.aweme_info);
        } else if (item && typeof item === 'object') {
          // 如果item本身就是一个aweme对象
          videos.push(item);
        }
      });
    }

    // 2) 详情：/aweme/v1/web/aweme/detail (结构：aweme_detail: {...})
    if (data?.aweme_detail) {
      console.log("[Background] 发现详情数据");
      videos.push(data.aweme_detail);
    }

    // 3) 其他可能：aweme_list
    if (Array.isArray(data?.aweme_list)) {
      console.log("[Background] 发现aweme_list数据，条目数:", data.aweme_list.length);
      data.aweme_list.forEach((aweme: any) => {
        videos.push(aweme);
      });
    }

    // 4) 直接是aweme对象的情况
    if (data?.aweme_id || data?.id) {
      console.log("[Background] 发现单个aweme数据");
      videos.push(data);
    }
    
    console.log("[Background] 总共发现视频数量:", videos.length);
    
    // 处理每个视频
    for (const aweme of videos) {
      // 再次检查状态和限制
      const result = await chrome.storage.local.get("appState");
      const state: AppState = result.appState || {};
      if (!state.running) {
        console.log("[Background] 已停止，跳过处理");
        return;
      }
      
      // 检查是否达到下载上限
      if (state.captured >= state.maxDownloads) {
        console.log("[Background] 达到下载上限，停止处理");
        stopCapture();
        return;
      }
      
      await handleAweme(aweme);
    }
  } catch (error) {
    console.error("[Background] 处理aweme数据失败:", error);
  }
}

// 处理单个视频
async function handleAweme(aweme: any) {
  try {
    console.log("[Background] 处理单个视频:", aweme?.aweme_id || aweme?.id);
    
    if (!aweme) {
      console.log("[Background] aweme为空");
      return;
    }

    const id = String(aweme.aweme_id || aweme.id || "");
    const desc = (
      aweme?.desc ||
      aweme?.share_info?.share_title ||
      "douyin"
    ).slice(0, 50);

    console.log("[Background] 视频标题:", desc);

    const urls = pickBestVideoUrls(aweme?.video);
    console.log("[Background] 提取到的视频URLs:", urls);

    if (!urls.length) {
      console.log("[Background] 没有找到有效的视频URL");
      return;
    }

    // 选择首个最优URL
    const url = urls[0];
    if (!url) return;

    // 创建下载任务
    const downloadTask: DownloadTask = {
      id,
      url,
      filename: sanitizeFilename(`${desc}_${id || Date.now()}.mp4`),
      title: desc,
    };

    console.log("[Background] 发送下载任务:", downloadTask);

    // 更新状态计数
    const result = await chrome.storage.local.get("appState");
    const state: AppState = result.appState || {};
    
    // 检查是否达到下载上限
    if (state.captured >= state.maxDownloads) {
      console.log("[Background] 达到下载上限，停止处理");
      stopCapture();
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
async function handleDownload(task: DownloadTask) {
  try {
    console.log(`开始下载: ${task.title}`, task);
    
    // 首先尝试在页面上下文中直接下载
    if (activeTabId) {
      try {
        await downloadInPageContext(activeTabId, task);
        return;
      } catch (pageError) {
        console.log("[Background] 页面上下文下载失败，回退到background下载:", pageError);
      }
    }
    
    // 回退到background下载
    await downloadInBackground(task);
  } catch (error) {
    console.error("下载失败:", error);
  }
}

// 在页面上下文中下载（使用fetch + Blob）
async function downloadInPageContext(tabId: number, task: DownloadTask) {
  console.log("[Background] 尝试在页面上下文中下载:", task.title);
  
  // 使用scripting API在页面上下文中执行下载代码
  await chrome.scripting.executeScript({
    target: { tabId: tabId },
    func: async (downloadUrl: string, filename: string) => {
      // 这个函数将在页面上下文中执行，模拟油猴脚本的行为
      try {
        console.log("[页面下载] 开始fetch请求:", downloadUrl);
        
        // 使用fetch获取数据
        const response = await fetch(downloadUrl, {
          method: 'GET',
          headers: {
            'Referer': 'https://www.douyin.com/',
            // 继承页面的其他headers
          },
          // 重要：不重定向，保持在当前页面上下文
          redirect: 'follow'
        });
        
        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        console.log("[页面下载] fetch完成，开始创建Blob");
        
        // 获取响应的Blob
        const blob = await response.blob();
        
        // 创建Blob URL
        const blobUrl = URL.createObjectURL(blob);
        
        // 创建隐藏的a标签触发下载
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = filename;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        
        // 清理Blob URL
        URL.revokeObjectURL(blobUrl);
        
        console.log("[页面下载] 下载完成:", filename);
      } catch (error) {
        console.error("[页面下载] 下载失败:", error);
        throw error;
      }
    },
    args: [task.url, task.filename],
    world: "MAIN" // 在MAIN世界中执行
  });
  
  console.log("[Background] 页面上下文下载完成:", task.title);
  
  // 更新下载计数
  const result = await chrome.storage.local.get("appState");
  const state: AppState = result.appState || {};
  state.downloaded = (state.downloaded || 0) + 1;

  await chrome.storage.local.set({ appState: state });

  // 通知popup更新状态
  chrome.runtime.sendMessage({
    type: "UPDATE_STATE",
    data: state,
  });
}

// 在background中下载
async function downloadInBackground(task: DownloadTask) {
  try {
    console.log(`开始background下载: ${task.title}`, task);
    
    // 使用Chrome下载API（不设置危险的请求头）
    const downloadId = await chrome.downloads.download({
      url: task.url,
      filename: `douyin_videos/${task.filename}`,
      conflictAction: "uniquify",
      saveAs: false
    });

    console.log(`background下载已启动: ${task.title} (ID: ${downloadId})`);
  } catch (error) {
    console.error("background下载失败:", error);
    throw error;
  }
}

// 监听下载完成事件
chrome.downloads.onChanged.addListener((downloadDelta) => {
  if (downloadDelta.state && downloadDelta.state.current === "complete") {
    console.log("下载完成:", downloadDelta.id);
    
    // 更新下载计数
    chrome.storage.local.get("appState").then((result) => {
      const state: AppState = result.appState || {};
      state.downloaded = (state.downloaded || 0) + 1;
      
      chrome.storage.local.set({ appState: state });
      
      // 通知popup更新状态
      chrome.runtime.sendMessage({
        type: "UPDATE_STATE",
        data: state,
      });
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
function isRequestParamsMatchUserSettings(requestParams: any, userSettings: AppState): boolean {
  // 如果没有用户设置，默认认为匹配
  if (!userSettings) {
    return true;
  }
  
  // 如果用户没有设置任何筛选条件，则默认匹配所有请求
  if (!hasFilterOptions(userSettings)) {
    console.log("[Background] 用户未设置筛选条件，匹配所有请求");
    return true;
  }
  
  // 检查排序类型
  if (userSettings.sort_type && requestParams.sort_type !== userSettings.sort_type) {
    console.log(`[Background] 排序类型不匹配: 请求=${requestParams.sort_type}, 用户设置=${userSettings.sort_type}`);
    return false;
  }
  
  // 检查发布时间
  if (userSettings.publish_time && requestParams.publish_time !== userSettings.publish_time) {
    console.log(`[Background] 发布时间不匹配: 请求=${requestParams.publish_time}, 用户设置=${userSettings.publish_time}`);
    return false;
  }
  
  // 检查时长筛选
  if (userSettings.filter_duration && requestParams.filter_duration !== userSettings.filter_duration) {
    console.log(`[Background] 时长筛选不匹配: 请求=${requestParams.filter_duration}, 用户设置=${userSettings.filter_duration}`);
    return false;
  }
  
  // 检查搜索范围
  if (userSettings.search_range && requestParams.search_range !== userSettings.search_range) {
    console.log(`[Background] 搜索范围不匹配: 请求=${requestParams.search_range}, 用户设置=${userSettings.search_range}`);
    return false;
  }
  
  // 检查媒体类型（主要处理视频类型）
  // contentFormat: "1" 表示视频，"2" 表示图文
  // search_channel: "aweme_video" 表示视频，"aweme_image" 表示图文
  if (userSettings.contentFormat) {
    const expectedChannel = userSettings.contentFormat === "1" ? "aweme_video" : 
                           userSettings.contentFormat === "2" ? "aweme_image" : "";
    
    if (expectedChannel && requestParams.search_channel !== expectedChannel) {
      console.log(`[Background] 媒体类型不匹配: 请求=${requestParams.search_channel}, 用户设置=${expectedChannel}`);
      return false;
    }
  }
  
  console.log("[Background] 请求参数匹配用户设置");
  return true;
}

// 扩展安装时的初始化
chrome.runtime.onInstalled.addListener(() => {
  console.log("挖掘小助手已安装");
});