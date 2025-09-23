import type { Message, AppState } from "./types";
import { setDYFilterCondition } from "./dom-utils";

class DouyinVideoCapture {
  private state: AppState | null = null;
  private scrollTimer: number | null = null;
  private filterApplied: boolean = false;
  private messageHandler: ((event: MessageEvent) => void) | null = null;
  private hasRefreshed: boolean = false; // 添加刷新标记

  constructor() {
    this.init();
  }

  private init() {
    // 监听来自popup的消息
    chrome.runtime.onMessage.addListener(
      (message: Message, sender, sendResponse) => {
        switch (message.type) {
          case "START_CAPTURE":
            this.startCapture(message.data as AppState);
            sendResponse({ success: true });
            break;
          case "STOP_CAPTURE":
            this.stopCapture();
            sendResponse({ success: true });
            break;
          case "TRIGGER_SCROLL":
            // 收到滚动触发信号
            this.performSingleScroll();
            break;
        }
        return true; // 保持消息通道开放
      }
    );

    // 监听来自页面的消息
    this.messageHandler = (event: MessageEvent) => {
      // 确保消息来自同源
      if (event.source !== window) return;

      if (event.data && event.data.type === "DOUYIN_XHR_RESPONSE") {
        // 将响应数据发送到background处理
        chrome.runtime
          .sendMessage({
            type: "PROCESS_RESPONSE",
            data: event.data.data,
          })
          .catch((error) => {
            console.error("[Content] 发送响应数据到background失败:", error);
          });
      }
    };

    window.addEventListener("message", this.messageHandler);

    // 页面加载完成后检查是否需要恢复状态
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => {
        this.checkAndRestoreState();
      });
    } else {
      // 即使页面已经加载完成，也等待一小段时间再检查状态
      // 这样可以确保在页面跳转后有足够的时间来恢复状态
      setTimeout(() => {
        this.checkAndRestoreState();
      }, 1000);
    }
  }

  private async checkAndRestoreState() {
    try {
      // 检查是否刚刚刷新过
      const hasRefreshed = localStorage.getItem("douyinCaptureRefreshed");
      if (hasRefreshed) {
        this.hasRefreshed = true;
        localStorage.removeItem("douyinCaptureRefreshed");
      }

      // 检查是否有运行中的状态需要恢复
      const response = await chrome.runtime.sendMessage({ type: "GET_STATE" });
      if (response && response.running) {
        // 设置filterApplied为false，确保在页面跳转后能重新应用筛选条件
        this.filterApplied = false;
        this.startCapture(response);
      }
    } catch (error) {
      console.log("[Content] 无法获取状态:", error);
    }
  }

  private hasFilterOptions(appState: AppState): boolean {
    // 检查用户是否选择了任何可选参数
    return !!(
      appState.sort_type ||
      appState.publish_time ||
      appState.filter_duration ||
      appState.search_range ||
      appState.contentFormat ||
      appState.contentVersion
    );
  }

  private async startCapture(appState: AppState) {
    this.state = appState;

    // 检查是否需要刷新页面（只在未刷新过的情况下检查）
    if (!this.hasRefreshed && this.shouldRefreshPage(appState)) {
      console.log("[Content] 检测到相同的采集目标，刷新页面");
      this.hasRefreshed = true;
      // 在localStorage中设置标记，防止刷新后再次触发
      localStorage.setItem("douyinCaptureRefreshed", "true");
      window.location.reload();
      return;
    }

    // 通知background在页面上下文Hook XHR
    chrome.runtime.sendMessage({
      type: "START_CAPTURE",
      data: appState,
    });
    if (appState.searchType === "search") {
      // 如果不在搜索页面，跳转到搜索页面
      if (appState.keyword && !this.isOnSearchPage(appState.keyword)) {
        this.navigateToSearch(appState.keyword);
        return;
      }

      // 如果在搜索页面，根据是否有筛选条件来决定是否应用筛选条件
      if (appState.keyword && this.isOnSearchPage(appState.keyword)) {
        // 检查用户是否选择了任何可选参数
        if (this.hasFilterOptions(appState)) {
          await new Promise((resolve) => setTimeout(resolve, 3000));
          await setDYFilterCondition(appState);
          // 等待筛选条件应用后稍作延迟
        } else {
        }

        // 开始自动滚动
        this.startAutoScroll();
      }
    }
    if (appState.searchType === "profile") {
      // 如果不在博主主页，跳转到博主主页
      if (appState.profileUrl && !this.isOnProfilePage(appState.profileUrl)) {
        this.navigateToProfile(appState.profileUrl);
        return;
      }
      if (appState.keyword && this.isOnProfilePage(appState.keyword)) {
        // 检查用户是否选择了任何可选参数
        if (this.hasFilterOptions(appState)) {
          await new Promise((resolve) => setTimeout(resolve, 3000));
          await setDYFilterCondition(appState);
          // 等待筛选条件应用后稍作延迟
        } else {
        }

        // 开始自动滚动
        this.startAutoScroll();
      }
    }
  }

  // 添加新的方法来检查是否需要刷新页面
  private shouldRefreshPage(appState: AppState): boolean {
    return true;
    // const currentUrl = window.location.href;

    // if (appState.searchType === "search" && appState.keyword) {
    //   // 检查搜索关键字是否与当前搜索页面相同
    //   if (this.isOnSearchPage(appState.keyword)) {
    //     const currentKeyword = decodeURIComponent(
    //       location.pathname.split("/").pop() || ""
    //     );
    //     // 只有在关键字完全匹配且页面已经加载完成时才刷新
    //     return (
    //       currentKeyword === appState.keyword &&
    //       document.readyState === "complete"
    //     );
    //   }
    // }

    // if (appState.searchType === "profile" && appState.profileUrl) {
    //   // 检查博主主页链接是否与当前页面相同
    //   return (
    //     currentUrl === appState.profileUrl && document.readyState === "complete"
    //   );
    // }

    // return false;
  }

  private stopCapture() {
    this.state = null;
    this.filterApplied = false;
    this.hasRefreshed = false; // 重置刷新标记

    // 清除滚动定时器
    if (this.scrollTimer) {
      clearInterval(this.scrollTimer);
      this.scrollTimer = null;
    }

    // 移除消息事件监听器
    if (this.messageHandler) {
      window.removeEventListener("message", this.messageHandler);
      this.messageHandler = null;
    }

    // 通知background停止抓取
    chrome.runtime
      .sendMessage({
        type: "STOP_CAPTURE",
      })
      .catch((error) => {
        console.error("[Content] 通知background停止抓取失败:", error);
      });
  }

  private isOnSearchPage(keyword: string): boolean {
    return (
      location.href.startsWith("https://www.douyin.com/search/") &&
      (keyword
        ? decodeURIComponent(location.pathname.split("/").pop() || "").includes(
            keyword
          )
        : true)
    );
  }
  private isOnProfilePage(profileUrl: string): boolean {
    return location.href === profileUrl;
  }
  private navigateToProfile(profileUrl: string) {
    window.location.href = profileUrl;
  }
  private navigateToSearch(keyword: string) {
    const searchUrl = `https://www.douyin.com/search/${encodeURIComponent(
      keyword
    )}?type=general`;
    window.location.href = searchUrl;
  }

  // 移除原来的定时滚动，改为单次滚动
  private performSingleScroll() {
    // 检查状态是否还在运行
    if (!this.state?.running) {
      return;
    }

    try {
      const scrollAmount = Math.max(400, Math.round(window.innerHeight * 1.2));
      window.scrollBy(0, scrollAmount);
      console.log("[Content] 执行单次滚动");
    } catch (error) {
      console.error("[Content] 滚动错误:", error);
    }
  }

  // 修改startAutoScroll，不再使用定时器
  private startAutoScroll() {
    // 清除已存在的滚动定时器（如果有）
    if (this.scrollTimer) {
      clearInterval(this.scrollTimer);
      this.scrollTimer = null;
    }

    console.log("[Content] 滚动模式已切换为事件驱动");
    // 不再设置定时器，等待background的TRIGGER_SCROLL消息
  }
}

// 初始化视频捕获器
new DouyinVideoCapture();

// 在全局对象上标记content script已加载
(window as any).douyinCaptureLoaded = true;

console.log("[Content] 挖掘小助手 Content Script 已加载");
