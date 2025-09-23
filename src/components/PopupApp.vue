<template>
  <div class="popup-container">
    <!-- 头部 -->
    <!-- <div class="header"> -->
    <!-- <div class="logo">
        <div class="logo-icon">📱</div>
        <span class="logo-text">挖掘小助手</span>
      </div> -->

    <!-- 平台切换 -->
    <!-- <div class="platform-tabs"> -->
    <!-- <button
          :class="['tab', { active: state.platform === 'douyin' }]"
          @click="state.platform = 'douyin'"
        >
          抖音
        </button> -->
    <!-- <button
          :class="['tab', { active: state.platform === 'kuaishou' }]"
          @click="state.platform = 'kuaishou'"
        >
          快手
        </button> -->
    <!-- </div>
    </div> -->

    <!-- 搜索类型 -->
    <div class="search-type">
      <label class="radio-item">
        <input type="radio" v-model="state.searchType" value="search" />
        <span>搜索结果页挖掘</span>
      </label>
      <label class="radio-item">
        <input type="radio" v-model="state.searchType" value="profile" />
        <span>博主主页挖掘</span>
      </label>
    </div>

    <!-- 搜索关键词 -->
    <div class="form-group" v-if="state.searchType === 'search'">
      <label class="form-label"
        >搜索页关键词 <span class="required">*</span></label
      >
      <input
        type="text"
        v-model="state.keyword"
        class="form-input"
        placeholder="请输入关键词"
      />
    </div>

    <!-- 筛选条件 -->
    <div class="filters">
      <div class="form-group" v-if="state.searchType === 'search'">
        <label class="form-label">排序依据</label>
        <select
          v-model="state.sort_type"
          class="form-select"
          placeholder="请选择"
        >
          <option
            v-for="item in sort_type"
            :key="item.value"
            :value="item.value"
          >
            {{ item.title }}
          </option>
        </select>
      </div>

      <div class="form-group" v-if="state.searchType === 'search'">
        <label class="form-label">发布时间</label>
        <select
          v-model="state.publish_time"
          class="form-select"
          placeholder="请选择"
        >
          <option
            v-for="item in publish_time"
            :key="item.value"
            :value="item.value"
          >
            {{ item.title }}
          </option>
        </select>
      </div>

      <div class="form-group" v-if="state.searchType === 'search'">
        <label class="form-label">视频时长</label>
        <select
          v-model="state.filter_duration"
          class="form-select"
          placeholder="请选择"
        >
          <option
            v-for="item in filter_duration"
            :key="item.value"
            :value="item.value"
          >
            {{ item.title }}
          </option>
        </select>
      </div>

      <!-- <div class="form-group" v-if="state.searchType === 'search'">
        <label class="form-label">搜索范围</label>
        <select v-model="state.search_range" class="form-select">
          <option value="">下拉选择</option>
          <option value="all">全部</option>
          <option value="verified">认证用户</option>
          <option value="popular">热门</option>
        </select>
      </div> -->

      <div class="form-group" v-if="state.searchType === 'search'">
        <label class="form-label">内容形式</label>
        <select
          v-model="state.contentFormat"
          class="form-select"
          placeholder="请选择"
        >
          <option value="0">不限</option>
          <option value="1">视频</option>
          <option value="2">图文</option>
        </select>
      </div>
      <div class="form-group" v-if="state.searchType === 'profile'">
        <label class="form-label"
          >博主主页链接<span class="required">*</span></label
        >
        <input type="text" v-model="state.profileUrl" class="form-input" />
        <span class="form-hint">请确保博主主页链接正确</span>
        <span class="form-hint"
          >例如：https://www.douyin.com/user/MS4wLjABAAAA9Q6</span
        >
      </div>

      <div class="form-group">
        <label class="form-label">内容版式</label>
        <select
          v-model="state.contentVersion"
          class="form-select"
          placeholder="请选择"
        >
          <option value="0">竖屏</option>
          <option value="1">横屏</option>
        </select>
      </div>
    </div>

    <!-- 每日挖掘上限 -->
    <div class="form-group">
      <label class="form-label"
        >每日挖掘上限 <span class="required">*</span></label
      >
      <input
        type="number"
        v-model.number="state.maxDownloads"
        class="form-input"
        min="1"
        max="999"
      />
    </div>

    <!-- 操作按钮 -->
    <div class="actions">
      <button class="btn btn-secondary" @click="handleCancel">取消</button>
      <button
        class="btn btn-primary"
        @click="toggleCapture"
        :disabled="
          (!state.keyword && state.searchType === 'search') ||
          (!state.profileUrl && state.searchType === 'profile')
        "
      >
        {{ state.running ? "停止" : "确定" }}
      </button>
    </div>

    <!-- 统计信息 -->
    <div class="stats">
      <div class="stat-item">
        <div class="stat-value">{{ state.captured }}</div>
        <div class="stat-label">已捕获</div>
      </div>
      <div class="stat-item">
        <div class="stat-value">{{ state.downloaded }}</div>
        <div class="stat-label">已下载</div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { reactive, onMounted, watch } from "vue";
import type { AppState, Message } from "../types";
// import { sort_type, filter_duration, publish_time } from "../types";
import "../utils/chrome-mock";

const sort_type = [
  {
    title: "综合排序",
    value: "0",
    log_value: "top_all",
  },
  {
    title: "最新发布",
    value: "2",
    log_value: "top_time",
  },
  {
    title: "最多点赞",
    value: "1",
    log_value: "top_likes",
  },
];

const search_range = [
  {
    title: "不限",
    value: "0",
    log_value: "time_all",
  },
  {
    title: "关注的人",
    value: "3",
  },
  {
    title: "最近看过",
    value: "1",
  },
  {
    title: "还未看过",
    value: "2",
  },
];

const publish_time = [
  {
    title: "不限",
    value: "0",
    log_value: "time_all",
  },
  {
    title: "一天内",
    value: "1",
    log_value: "within_day",
  },
  {
    title: "一周内",
    value: "7",
    log_value: "within_week",
  },
  {
    title: "半年内",
    value: "180",
    log_value: "within_half_year",
  },
];

const filter_duration = [
  {
    title: "不限",
    value: "",
    log_value: "不限",
  },
  {
    title: "1分钟以下",
    value: "0-1",
    log_value: "1分钟以下",
  },
  {
    title: "1-5分钟",
    value: "1-5",
    log_value: "1-5分钟",
  },
  {
    title: "5分钟以上",
    value: "5-10000",
    log_value: "5分钟以上",
  },
];

const MEDIA_TYPE = [
  {
    title: "不限",
    value: "0",
    log_value: "type_all",
  },
  {
    title: "视频",
    value: "1",
    log_value: "video",
  },
  {
    title: "图文",
    value: "2",
    show_dot: 1964793600,
    log_value: "picture",
  },
];
const state = reactive<AppState>({
  running: false,
  keyword: "",
  maxDownloads: 30,
  platform: "douyin",
  searchType: "search",
  sort_type: "",
  filter_duration: "",
  publish_time: "",
  search_range: "",
  contentFormat: "",
  contentVersion: "",
  dailyLimit: 30,
  captured: 0,
  downloaded: 0,
  queue: [],
  seenIds: {},
  profileUrl: "",
});
watch(
  () => state.searchType,
  async () => {
    resetSettings();
    if (state.running) {
      await toggleCapture();
    }
  }
);
// 检查Chrome API是否可用
const isChromeExtension = () => {
  return (
    typeof chrome !== "undefined" &&
    chrome.storage &&
    chrome.tabs &&
    chrome.runtime
  );
};

// 加载保存的状态
onMounted(async () => {
  try {
    if (isChromeExtension()) {
      const result = await chrome.storage.local.get("appState");
      if (result.appState) {
        Object.assign(state, result.appState);
      }
    } else {
      // 开发环境下使用localStorage
      const saved = localStorage.getItem("appState");
      if (saved) {
        Object.assign(state, JSON.parse(saved));
      }
    }
  } catch (error) {
    console.error("Failed to load state:", error);
  }
});

// 保存状态
const saveState = async () => {
  try {
    if (isChromeExtension()) {
      await chrome.storage.local.set({ appState: state });
    } else {
      // 开发环境下使用localStorage
      localStorage.setItem("appState", JSON.stringify(state));
    }
  } catch (error) {
    console.error("Failed to save state:", error);
  }
};

const formValidate = () => {
  if (!state.keyword && state.searchType === "search") {
    alert("请输入关键词");
    return false;
  }

  if (!state.profileUrl && state.searchType === "profile") {
    alert("请输入博主主页链接");
    return false;
  }

  if (!state.maxDownloads && state.searchType === "search") {
    alert("请输入每日挖掘上限");
    return false;
  }

  return true;
};

// 开始/停止抓取
const toggleCapture = async () => {
  const wasRunning = state.running;
  state.running = !state.running;

  // 如果是开始采集，重置计数
  if (state.running) {
    state.captured = 0;
    state.downloaded = 0;
    state.queue = [];
    state.seenIds = {};
  }

  await saveState();

  if (!isChromeExtension()) {
    console.log("开发环境模拟:", state.running ? "开始抓取" : "停止抓取");
    return;
  }

  // 如果是停止操作，直接发送停止消息，不需要验证表单
  if (wasRunning && !state.running) {
    try {
      await chrome.runtime.sendMessage({
        type: "STOP_CAPTURE",
      });
      console.log("[Popup] 采集已停止，关键词输入框已解锁");
    } catch (error) {
      console.error("[Popup] 停止采集失败:", error);
    }
    return;
  }

  // 开始采集时才需要验证表单
  if (!formValidate()) {
    state.running = false; // 验证失败时重置状态
    await saveState();
    return;
  }

  // 发送消息到content script
  const message: Message = {
    type: state.running ? "START_CAPTURE" : "STOP_CAPTURE",
    data: state,
  };

  try {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });

    if (!tab.id) {
      throw new Error("无法获取当前标签页ID");
    }

    // 检查是否在抖音页面
    if (!tab.url?.includes("douyin.com")) {
      alert("请在抖音页面上使用此扩展！\n当前页面: " + tab.url);
      state.running = false; // 重置状态
      await saveState();
      return;
    }

    try {
      await chrome.tabs.sendMessage(tab.id, message);
    } catch (sendError) {
      console.log("[Popup] 直接发送失败，尝试注入content script:", sendError);

      // 尝试手动注入content script
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ["content.js"],
        });

        // 等待一下让content script初始化
        await new Promise((resolve) => setTimeout(resolve, 1000));

        await chrome.tabs.sendMessage(tab.id, message);
      } catch (injectError) {
        alert(
          `无法注入content script: ${injectError.message}\n请刷新抖音页面后重试`
        );
        state.running = false; // 重置状态
        await saveState();
      }
    }
  } catch (error) {
    console.error("[Popup] 发送消息失败:", error);
    alert(`操作失败: ${error.message}`);
    state.running = false; // 重置状态
    await saveState();
  }
};

// 监听来自background的状态更新
if (isChromeExtension()) {
  chrome.runtime.onMessage.addListener((message: Message) => {
    if (message.type === "UPDATE_STATE" && message.data) {
      // 确保状态正确同步，特别是running状态
      Object.assign(state, message.data);

      // 如果采集已停止，确保UI状态正确
      if (!message.data.running) {
        console.log("[Popup] 收到停止状态更新，关键词输入框已解锁");
      }

      // 保存更新后的状态
      saveState();
    }
  });
}

// 重置设置
const resetSettings = () => {
  state.keyword = "";
  state.sort_type = "";
  state.publish_time = "";
  state.filter_duration = "";
  state.search_range = "";
  state.contentFormat = "";
  state.contentVersion = "";
  state.maxDownloads = 30;
  state.profileUrl = "";
  saveState();
};
const handleCancel = async () => {
  if (state.running) {
    await toggleCapture();
  }
  resetSettings();
};
</script>

<style scoped>
.popup-container {
  padding: 16px;
  background: #f8f9fa;
  min-height: 500px;
  width: 383px;
  overflow-y: auto;
}

.header {
  margin-bottom: 16px;
}

.logo {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.logo-icon {
  width: 24px;
  height: 24px;
  background: linear-gradient(45deg, #4285f4, #34a853);
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
}

.logo-text {
  font-size: 16px;
  font-weight: 600;
  color: #202124;
}

.platform-tabs {
  display: flex;
  background: #e8f0fe;
  border-radius: 8px;
  padding: 2px;
}

.tab {
  flex: 1;
  padding: 8px 16px;
  border: none;
  background: transparent;
  border-radius: 6px;
  font-size: 14px;
  cursor: pointer;
  transition: all 0.2s;
}

.tab.active {
  background: #1976d2;
  color: white;
}

.search-type {
  display: flex;
  gap: 16px;
  margin-bottom: 16px;
}

.radio-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  cursor: pointer;
}

.radio-item input[type="radio"] {
  margin: 0;
}

.form-group {
  margin-bottom: 12px;
}

.form-label {
  display: block;
  font-size: 14px;
  color: #5f6368;
  margin-bottom: 4px;
}

.required {
  color: #ea4335;
}

.form-input,
.form-select {
  width: 100%;
  padding: 8px 12px;
  border: 1px solid #dadce0;
  border-radius: 6px;
  font-size: 14px;
  background: white;
  box-sizing: border-box;
}

.form-input:focus,
.form-select:focus {
  outline: none;
  border-color: #1976d2;
  box-shadow: 0 0 0 2px rgba(25, 118, 210, 0.1);
}

.filters {
  background: white;
  padding: 12px;
  border-radius: 8px;
  margin-bottom: 16px;
  border: 1px solid #e8eaed;
}

.actions {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
}

.btn {
  flex: 1;
  padding: 10px 16px;
  border: none;
  border-radius: 6px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-secondary {
  background: #f8f9fa;
  color: #5f6368;
  border: 1px solid #dadce0;
}

.btn-secondary:hover:not(:disabled) {
  background: #f1f3f4;
}

.btn-primary {
  background: #1976d2;
  color: white;
}

.btn-primary:hover:not(:disabled) {
  background: #1565c0;
}

.stats {
  display: flex;
  gap: 8px;
}

.stat-item {
  flex: 1;
  background: white;
  padding: 12px;
  border-radius: 8px;
  text-align: center;
  border: 1px solid #e8eaed;
}

.stat-value {
  font-size: 20px;
  font-weight: 600;
  color: #1976d2;
}

.stat-label {
  font-size: 12px;
  color: #5f6368;
  margin-top: 2px;
}
.form-hint {
  display: block;
  font-size: 12px;
  color: #5f6368;
  margin-top: 4px;
  line-height: 1.4;
  word-wrap: break-word;
  word-break: break-all;
  white-space: normal;
}
</style>
