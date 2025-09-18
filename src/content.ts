import type { Message, AppState } from "./types";
import { setDYFilterCondition } from "./dom-utils";

class DouyinVideoCapture {
  private state: AppState | null = null;
  private scrollTimer: number | null = null;
  private filterApplied: boolean = false;
  private messageHandler: ((event: MessageEvent) => void) | null = null;

  constructor() {
    this.init();
  }

  private init() {
    console.log("[Content] DouyinVideoCapture 初始化");

    // 监听来自popup的消息
    chrome.runtime.onMessage.addListener(
      (message: Message, sender, sendResponse) => {
        console.log("[Content] 收到消息:", message);

        switch (message.type) {
          case "START_CAPTURE":
            this.startCapture(message.data as AppState);
            sendResponse({ success: true });
            break;
          case "STOP_CAPTURE":
            this.stopCapture();
            sendResponse({ success: true });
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
        console.log("[Content] 收到来自页面的XHR响应:", event.data.data);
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
      // 检查是否有运行中的状态需要恢复
      const response = await chrome.runtime.sendMessage({ type: "GET_STATE" });
      if (response && response.running) {
        console.log("[Content] 恢复运行状态:", response);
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

    console.log("[Content] 开始抓取视频:", appState);

    // 通知background在页面上下文Hook XHR
    chrome.runtime.sendMessage({
      type: "START_CAPTURE",
      data: appState,
    });

    // 如果不在搜索页面，跳转到搜索页面
    if (appState.keyword && !this.isOnSearchPage(appState.keyword)) {
      console.log("[Content] 跳转到搜索页面:", appState.keyword);
      this.navigateToSearch(appState.keyword);
      return;
    }

    // 如果在搜索页面，根据是否有筛选条件来决定是否应用筛选条件
    if (appState.keyword && this.isOnSearchPage(appState.keyword)) {
      // 检查用户是否选择了任何可选参数
      if (this.hasFilterOptions(appState)) {
        await new Promise((resolve) => setTimeout(resolve, 5000));
        console.log("[Content] 用户设置了筛选条件，应用筛选条件");
        await setDYFilterCondition(appState);
        // 等待筛选条件应用后稍作延迟
        console.log("[Content] 筛选条件应用完成，开始滚动");
      } else {
        console.log("[Content] 用户未设置筛选条件，直接开始滚动");
      }

      // 开始自动滚动
      this.startAutoScroll();
    }
  }

  private stopCapture() {
    console.log("[Content] 停止抓取视频");

    this.state = null;
    this.filterApplied = false;

    // 清除滚动定时器
    if (this.scrollTimer) {
      console.log("[Content] 清除滚动定时器");
      clearInterval(this.scrollTimer);
      this.scrollTimer = null;
    }

    // 移除消息事件监听器
    if (this.messageHandler) {
      console.log("[Content] 移除消息事件监听器");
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

  private navigateToSearch(keyword: string) {
    const searchUrl = `https://www.douyin.com/search/${encodeURIComponent(
      keyword
    )}?type=video`;
    window.location.href = searchUrl;
  }

  private startAutoScroll() {
    // 清除已存在的滚动定时器
    if (this.scrollTimer) {
      console.log("[Content] 滚动定时器已存在，清除旧的");
      clearInterval(this.scrollTimer);
      this.scrollTimer = null;
    }

    console.log("[Content] 开始自动滚动");
    this.scrollTimer = window.setInterval(() => {
      // 检查状态是否还在运行
      if (!this.state?.running) {
        console.log("[Content] 状态不是运行中，停止滚动");
        // 清除定时器
        if (this.scrollTimer) {
          clearInterval(this.scrollTimer);
          this.scrollTimer = null;
        }
        return;
      }

      try {
        const scrollAmount = Math.max(
          400,
          Math.round(window.innerHeight * 0.8)
        );
        console.log("[Content] 滚动:", scrollAmount, "px");
        window.scrollBy(0, scrollAmount);
      } catch (error) {
        console.error("[Content] 滚动错误:", error);
      }
    }, 3000); // 3秒间隔滚动
  }
}

// 初始化视频捕获器
new DouyinVideoCapture();

// 在全局对象上标记content script已加载
(window as any).douyinCaptureLoaded = true;

console.log("[Content] 挖掘小助手 Content Script 已加载");
